import crypto from 'node:crypto';
import type pg from 'pg';

export type NoticeResult = 'sent' | 'retry' | 'failed';
/** Only a positive Telegram response counts as success; do not log message contents. */
export async function sendNotice(token: string, chatId: string, message: string, send: typeof fetch = fetch): Promise<NoticeResult> {
  if (!token) return 'retry';
  try {
    const response = await send(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'HTML' }),
      signal: AbortSignal.timeout(5000),
    });
    const data = await response.json().catch(() => null) as { ok?: boolean } | null;
    if (response.ok && data?.ok === true) return 'sent';
    if (data?.ok === false && response.status >= 400 && response.status < 500 && response.status !== 429 && response.status !== 401) return 'failed';
    return 'retry';
  } catch { return 'retry'; }
}
export function retryDelaySeconds(attempts: number): number {
  return Math.min(3600, 15 * 2 ** Math.min(Math.max(attempts - 1, 0), 8));
}
/** At-least-once delivery: a crash after Telegram accepts a message may cause a duplicate. */
export async function processOneNotice(pool: pg.Pool): Promise<boolean> {
  const lease = crypto.randomUUID();
  const result = await pool.query(`UPDATE ch_telegram_outbox SET status='sending', lease_id=$1,
      next_attempt_at=NOW() + INTERVAL '90 seconds', attempts=attempts+1
    WHERE id = (SELECT id FROM ch_telegram_outbox WHERE status IN ('pending','sending') AND next_attempt_at <= NOW()
      ORDER BY next_attempt_at, created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING id, chat_id, message, attempts`, [lease]);
  const row = result.rows[0];
  if (!row) return false;
  const outcome = await sendNotice(process.env.TELEGRAM_BOT_TOKEN?.trim() || '', row.chat_id, row.message);
  if (outcome === 'sent') {
    await pool.query("UPDATE ch_telegram_outbox SET status='sent', sent_at=NOW(), lease_id=NULL, last_error=NULL WHERE id=$1 AND lease_id=$2", [row.id, lease]);
  } else if (outcome === 'failed') {
    await pool.query("UPDATE ch_telegram_outbox SET status='failed', lease_id=NULL, last_error='Telegram отклонил сообщение' WHERE id=$1 AND lease_id=$2", [row.id, lease]);
  } else {
    const next = new Date(Date.now() + retryDelaySeconds(Number(row.attempts)) * 1000).toISOString();
    await pool.query("UPDATE ch_telegram_outbox SET status='pending', next_attempt_at=$3, lease_id=NULL, last_error='Временная ошибка Telegram' WHERE id=$1 AND lease_id=$2", [row.id, lease, next]);
  }
  return true;
}
export function startTelegramOutbox(pool: pg.Pool): void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { for (let i = 0; i < 20; i++) if (!(await processOneNotice(pool))) break; }
    catch (error) { console.error('Telegram outbox error:', error instanceof Error ? error.message : error); }
    finally { running = false; }
  };
  void tick();
  setInterval(() => { void tick(); }, 15000).unref();
}
