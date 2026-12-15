import { queueAdminTestNotices } from './adminTestNotice';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'node:fs';
import type { RequestHandler } from 'express';
import pg from 'pg';
import type { PoolClient } from 'pg';
import type { BroadcastNotification, ChatMessage, CreatorProfile, CrmLogEntry, CustomIdea, Order, ServiceItem } from '../src/shared/domain';

export interface TelegramUserRecord {
  userId: string; userName: string; telegramUsername: string; chatId?: string; lastSeenAt: string;
}
export interface AppStore {
  creatorProfile: CreatorProfile; services: ServiceItem[]; orders: Order[]; ideas: CustomIdea[];
  messages: ChatMessage[]; broadcasts: BroadcastNotification[]; crmLogs: CrmLogEntry[];
  telegramUsers: TelegramUserRecord[]; crmWebhookUrl: string; adminCredentialHash?: string;
}

const specs = [
  { key: 'services', table: 'ch_services', pk: 'id', order: 'created_at DESC', columns: 'id title category description priceRub executionDays imageUrl active instructionsHint createdAt' },
  { key: 'orders', table: 'ch_orders', pk: 'id', order: 'created_at DESC', columns: 'id userId userName telegramUsername telegramChatId serviceId ideaId title customInstructions amountRub paymentMethod paymentStatus acceptedAt executionDays paymentId paymentConfirmationUrl status createdAt paidAt deadlineAt completedAt deliveryNote deliveryUrl' },
  { key: 'ideas', table: 'ch_ideas', pk: 'id', order: 'created_at DESC', columns: 'id userId userName telegramUsername telegramChatId title description proposedPriceRub counterPriceRub authorComment status linkedOrderId createdAt updatedAt' },
  { key: 'messages', table: 'ch_messages', pk: 'id', order: 'created_at ASC', columns: 'id userId userName senderRole text createdAt' },
  { key: 'broadcasts', table: 'ch_broadcasts', pk: 'id', order: 'created_at DESC', columns: 'id title message targetSegment buttonText deliveredInAppCount deliveredTelegramCount recipientIds createdAt' },
  { key: 'crmLogs', table: 'ch_crm_logs', pk: 'id', order: 'created_at DESC', columns: 'id event orderId ideaId summary webhookStatus createdAt' },
  { key: 'telegramUsers', table: 'ch_telegram_users', pk: 'userId', order: 'last_seen_at DESC', columns: 'userId userName telegramUsername chatId lastSeenAt' },
] as const;
const snake = (key: string) => key.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
const fields = (columns: string) => columns.split(' ');
const selectFields = (columns: string) => fields(columns).map(k => `"${snake(k)}" AS "${k}"`).join(', ');
const normalize = (row: Record<string, unknown>) => Object.fromEntries(
  Object.entries(row).filter(([,v]) => v !== null).map(([k,v]) => [k, v instanceof Date ? v.toISOString() : v])
);
let pool: pg.Pool;
interface TransactionContext { store: AppStore; before: AppStore; dirty: boolean; afterCommit: Array<() => void>; client?: PoolClient }
const context = new AsyncLocalStorage<TransactionContext>();

export async function initializeDatabase(): Promise<void> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error('DATABASE_URL не задан. Укажите адрес PostgreSQL в .env.');
  pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 10000,
    ...(process.env.DATABASE_SSL === 'true' ? { ssl: { rejectUnauthorized: true } } : {}) });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(1642900881)');
    await client.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
async function loadStore(client: PoolClient): Promise<AppStore> {
  const setting = (await client.query('SELECT * FROM ch_settings WHERE id=1')).rows[0];
  if (!setting) throw new Error('Настройки приложения отсутствуют');
  const store: Record<string, unknown> = {
    creatorProfile: { name: setting.name, handle: setting.handle, tagline: setting.tagline, bio: setting.bio, avatarUrl: setting.avatar_url, responseTimeLabel: setting.response_time_label },
    crmWebhookUrl: setting.crm_webhook_url, ...(setting.admin_credential_hash ? { adminCredentialHash: setting.admin_credential_hash } : {})
  };
  for (const spec of specs) {
    const rows = await client.query(`SELECT ${selectFields(spec.columns)} FROM ${spec.table} ORDER BY ${spec.order}`);
    store[spec.key] = rows.rows.map(normalize);
  }
  return store as unknown as AppStore;
}
async function persistChanges(client: PoolClient, state: TransactionContext): Promise<void> {
  const { store, before } = state;
  if (JSON.stringify([store.creatorProfile, store.crmWebhookUrl, store.adminCredentialHash]) !== JSON.stringify([before.creatorProfile, before.crmWebhookUrl, before.adminCredentialHash])) {
    const p = store.creatorProfile;
    await client.query('UPDATE ch_settings SET name=$1, handle=$2, tagline=$3, bio=$4, avatar_url=$5, response_time_label=$6, crm_webhook_url=$7, admin_credential_hash=$8 WHERE id=1', [p.name,p.handle,p.tagline,p.bio,p.avatarUrl,p.responseTimeLabel,store.crmWebhookUrl,store.adminCredentialHash ?? null]);
  }
  for (const spec of specs) {
    const current = store[spec.key] as unknown as Array<Record<string, unknown>>;
    const previous = before[spec.key] as unknown as Array<Record<string, unknown>>;
    const old = new Map(previous.map(row => [row[spec.pk], row]));
    const keys = new Set(current.map(row => row[spec.pk]));
    for (const row of previous) if (!keys.has(row[spec.pk])) await client.query(`DELETE FROM ${spec.table} WHERE "${snake(spec.pk)}"=$1`, [row[spec.pk]]);
    const columns = fields(spec.columns);
    const names = columns.map(k => `"${snake(k)}"`);
    const assignments = names.filter(n => n !== `"${snake(spec.pk)}"`).map(n => `${n}=EXCLUDED.${n}`);
    const sql = `INSERT INTO ${spec.table} (${names.join(',')}) VALUES (${columns.map((_,i)=>`$${i+1}`).join(',')}) ON CONFLICT ("${snake(spec.pk)}") DO UPDATE SET ${assignments.join(',')}`;
    for (const row of current) if (JSON.stringify(row) !== JSON.stringify(old.get(row[spec.pk]))) {
      await client.query(sql, columns.map(k => row[k] ?? null));
    }
  }
}

// One request = one transaction. App requests share an advisory lock to avoid lost updates.
// The response and realtime notifications are delivered only after the commit succeeds.
export const databaseRequest: RequestHandler = async (_req, res, next) => {
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(1642900881)');
    const store = await loadStore(client);
    if (res.destroyed) { await client.query('ROLLBACK'); client.release(); return; }
    const state: TransactionContext = { store, before: structuredClone(store), dirty: false, afterCommit: [], client };
    const db = client;
    context.run(state, () => {
      let ended = false;
      const originalEnd = res.end.bind(res) as (...args: any[]) => any;
      res.once('close', () => {
        if (ended) return;
        ended = true;
        void db.query('ROLLBACK').catch(() => {}).finally(() => db.release());
      });
      res.end = ((...args: any[]) => {
        if (ended) return res;
        ended = true;
        void (async () => {
          try {
            if (res.statusCode >= 400) await db.query('ROLLBACK');
            else {
              if (state.dirty) await persistChanges(db, state);
              await db.query('COMMIT');
              for (const task of state.afterCommit) { try { task(); } catch (error) { console.error('Realtime notification failed', error); } }
            }
            originalEnd(...args);
          } catch (error) {
            console.error('PostgreSQL transaction failed:', error);
            await db.query('ROLLBACK').catch(() => {});
            if (!res.headersSent) {
              res.statusCode = 503;
              res.removeHeader('Content-Length');
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              originalEnd(JSON.stringify({ error: 'Ошибка сохранения в базе данных. Повторите попытку.' }));
            } else originalEnd();
          } finally { db.release(); }
        })();
        return res;
      }) as typeof res.end;
      next();
    });
  } catch (error) {
    if (client) { await client.query('ROLLBACK').catch(() => {}); client.release(); }
    console.error('PostgreSQL request failed:', error);
    res.status(503).json({ error: 'База данных недоступна. Попробуйте позже.' });
  }
};
/** Enqueue in the current request transaction, so an event and its notice cannot split. */
export async function enqueueTelegramNotice(id: string, chatId: string, message: string): Promise<void> {
  const client = context.getStore()?.client;
  if (!client) throw new Error('Очередь доступна только внутри транзакции');
  await client.query(`INSERT INTO ch_telegram_outbox (id, chat_id, message) VALUES ($1,$2,$3)
    ON CONFLICT (id) DO NOTHING`, [id, chatId, message]);
}
/** Queue a rate-limited administrator test using the current database transaction. */
export async function enqueueAdminTestNotices(chatIds: string[], testId: string): Promise<boolean> {
  const client = context.getStore()?.client;
  if (!client) throw new Error('Очередь доступна только внутри транзакции');
  return queueAdminTestNotices(client, chatIds, testId);
}
export async function getTelegramNoticeCounts(): Promise<{ pending: number; failed: number; failedNotices: Array<{ id: string; chatId: string }> }> {
  const client = context.getStore()?.client;
  if (!client) throw new Error('Очередь доступна только внутри транзакции');
  const result = await client.query("SELECT status, COUNT(*)::int AS count FROM ch_telegram_outbox WHERE status IN ('pending','sending','failed') GROUP BY status");
  let pending = 0, failed = 0;
  for (const row of result.rows) { if (row.status === 'failed') failed += Number(row.count); else pending += Number(row.count); }
  const failures = await client.query("SELECT id, chat_id FROM ch_telegram_outbox WHERE status='failed' ORDER BY created_at DESC LIMIT 10");
  return { pending, failed, failedNotices: failures.rows.map(row => ({ id: row.id, chatId: row.chat_id })) };
}
export async function cancelPendingPaymentNotice(purchaseId: string): Promise<void> {
  const client = context.getStore()?.client;
  if (!client) throw new Error('Очередь доступна только внутри транзакции');
  await client.query("UPDATE ch_telegram_outbox SET status='cancelled', last_error='Оплата возвращена' WHERE id=$1 AND status IN ('pending','failed')", [`tribute-purchase-${purchaseId}:customer`]);
}
export async function retryFailedTelegramNotice(id: string): Promise<boolean> {
  const client = context.getStore()?.client;
  if (!client) throw new Error('Очередь доступна только внутри транзакции');
  const result = await client.query("UPDATE ch_telegram_outbox SET status='pending', next_attempt_at=NOW(), last_error=NULL WHERE id=$1 AND status='failed' RETURNING id", [id]);
  return result.rows.length > 0;
}
export function getDatabasePool(): pg.Pool { return pool; }
export function getStore(): AppStore {
  const state = context.getStore();
  if (!state) throw new Error('Хранилище доступно только внутри транзакции запроса');
  return state.store;
}
export function saveStore(store: AppStore): void {
  const state = context.getStore();
  if (!state || state.store !== store) throw new Error('Недопустимая транзакция хранилища');
  state.dirty = true;
}
export function afterCommit(task: () => void): void {
  const state = context.getStore();
  if (state) state.afterCommit.push(task); else task();
}
export function upsertTelegramUser(user: { userId: string; userName: string; telegramUsername: string; chatId?: string }): void {
  const store = getStore();
  const existing = store.telegramUsers.find(u => u.userId === user.userId);
  if (existing) {
    existing.userName = user.userName || existing.userName;
    existing.telegramUsername = user.telegramUsername || existing.telegramUsername;
    if (user.chatId) existing.chatId = user.chatId;
    existing.lastSeenAt = new Date().toISOString();
  } else store.telegramUsers.push({ ...user, lastSeenAt: new Date().toISOString() });
  saveStore(store);
}

/** One-time import into a fresh database; never overwrites an existing installation. */
export async function importLegacyStore(raw: unknown): Promise<void> {
  if (!raw || typeof raw !== 'object') throw new Error('Некорректный формат старого хранилища');
  const input = raw as Record<string, unknown>;
  const profile = input.creatorProfile as Record<string, unknown> | undefined;
  if (!profile || ['name','handle','tagline','bio','avatarUrl','responseTimeLabel'].some(k => typeof profile[k] !== 'string') ||
      typeof input.crmWebhookUrl !== 'string' || specs.some(s => !Array.isArray(input[s.key]))) {
    throw new Error('Старое хранилище имеет неподдерживаемую структуру');
  }
  for (const spec of specs) {
    for (const row of input[spec.key] as Array<Record<string, unknown>>) {
      if (!row || typeof row !== 'object' || typeof row[spec.pk] !== 'string' || !row[spec.pk]) throw new Error(`Некорректная запись ${spec.key}`);
    }
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(1642900881)');
    const before = await loadStore(client);
    if (specs.some(s => before[s.key].length > 0) || before.creatorProfile.name !== 'Ваш креатор' || before.crmWebhookUrl) {
      throw new Error('Импорт разрешён только в пустую, ещё не настроенную базу CreatorHub');
    }
    const store = input as unknown as AppStore;
    await persistChanges(client, { store, before, dirty: true, afterCommit: [] });
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
  finally { client.release(); }
}
export async function closeDatabase(): Promise<void> { if (pool) await pool.end(); }
