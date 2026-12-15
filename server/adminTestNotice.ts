import type { PoolClient } from 'pg';

export function adminNoticeChatIds(config: string): string[] {
  return [...new Set(config.split(',').map(value => value.trim()).filter(value => /^-?[1-9]\d*$/.test(value)))];
}

/** Call only inside the serialized database request transaction. No Telegram network calls here. */
export async function queueAdminTestNotices(db: Pick<PoolClient, 'query'>, chatIds: string[], testId: string): Promise<boolean> {
  const recent = await db.query("SELECT id FROM ch_telegram_outbox WHERE id LIKE 'admin-test:%' AND created_at > NOW() - INTERVAL '1 minute' LIMIT 1");
  if (recent.rows.length) return false;
  const message = '🧪 Проверка уведомлений. Это тестовое сообщение: заказ и оплата не создавались.';
  for (const chatId of chatIds) {
    await db.query('INSERT INTO ch_telegram_outbox (id, chat_id, message) VALUES ($1,$2,$3)', [`admin-test:${testId}:${chatId}`, chatId, message]);
  }
  return true;
}
