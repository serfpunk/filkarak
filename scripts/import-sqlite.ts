// Reads the previous release's SQLite once; never used by the running app.
import 'dotenv/config';
import { DatabaseSync } from 'node:sqlite';
import { initializeDatabase, importLegacyStore, closeDatabase } from '../server/store';
async function main() {
  const file = process.argv[2];
  if (!file || process.argv[3] !== '--confirm') throw new Error('Использование: npm run import:sqlite -- /путь/к/creatorhub.sqlite --confirm');
  const sqlite = new DatabaseSync(file, { readOnly: true });
  let raw: unknown;
  try {
    const row = sqlite.prepare('SELECT json FROM app_state WHERE id=1').get() as { json: string } | undefined;
    if (!row) throw new Error('В SQLite нет данных приложения');
    raw = JSON.parse(row.json);
  } finally { sqlite.close(); }
  try {
    await initializeDatabase();
    await importLegacyStore(raw);
    console.log('Импорт завершён. Проверьте данные в админке; исходный файл не изменён.');
  } finally { await closeDatabase(); }
}
main().catch(e => { console.error('Импорт не выполнен:', e instanceof Error ? e.message : e); process.exitCode=1; });
