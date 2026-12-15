import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminNoticeChatIds, queueAdminTestNotices } from './adminTestNotice';

test('only configured numeric chat IDs are retained, without duplicates', () => {
  assert.deepEqual(adminNoticeChatIds('123, 456,123,wrong,0,-100'), ['123','456','-100']);
});
test('a test is queued for every configured chat, without creating orders', async () => {
  const calls: Array<{sql: string, values?: unknown[]}> = [];
  const db = {query: async (sql:string, values?:unknown[]) => { calls.push({sql,values}); return {rows:[]}; }};
  assert.equal(await queueAdminTestNotices(db as any, ['123','456'], 'abc'), true);
  assert.equal(calls.length,3);
  assert.deepEqual(calls.slice(1).map(c => c.values?.[1]), ['123','456']);
  assert.ok(calls.slice(1).every(c => String(c.values?.[2]).includes('тестовое сообщение')));
  assert.ok(calls.slice(1).every(c => c.sql.includes('ch_telegram_outbox')));
});
test('recent test prevents enqueueing another test', async () => {
  let queries=0; const db = {query: async () => {queries++; return {rows:[{id:'admin-test:previous'}]};}};
  assert.equal(await queueAdminTestNotices(db as any, ['123'], 'def'), false);
  assert.equal(queries,1);
});
