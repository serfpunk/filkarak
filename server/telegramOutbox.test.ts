import test from 'node:test';
import assert from 'node:assert/strict';
import { sendNotice, retryDelaySeconds, processOneNotice } from './telegramOutbox';

test('Telegram notice results distinguish success, rejection and temporary errors', async () => {
  const response = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), {status})) as typeof fetch;
  assert.equal(await sendNotice('token','123','hi',response(200,{ok:true})), 'sent');
  assert.equal(await sendNotice('token','123','hi',response(200,{ok:false})), 'retry');
  assert.equal(await sendNotice('token','123','hi',response(403,{ok:false})), 'failed');
  assert.equal(await sendNotice('token','123','hi',response(429,{ok:false})), 'retry');
  assert.equal(await sendNotice('token','123','hi',response(401,{ok:false})), 'retry');
  assert.equal(await sendNotice('','123','hi'), 'retry');
  assert.equal(await sendNotice('token','123','hi',(async () => { throw Error('offline'); }) as typeof fetch), 'retry');
  assert.equal(retryDelaySeconds(1),15); assert.equal(retryDelaySeconds(4),120); assert.equal(retryDelaySeconds(99),3600);
});

test('worker claims a lease and persists retry, permanent failure or success', async () => {
  const oldFetch=globalThis.fetch, oldToken=process.env.TELEGRAM_BOT_TOKEN;
  try {
    process.env.TELEGRAM_BOT_TOKEN='dummy';
    for (const [status, expected] of [[200,'sent'],[403,'failed'],[500,'pending']] as const) {
      const queries: Array<{sql:string; params:unknown[]}> = [];
      const pool = { query: async (sql:string, params:unknown[]) => { queries.push({sql,params}); return queries.length === 1 ? {rows:[{id:'test-id',chat_id:'123',message:'x',attempts:1}]} : {rows:[]}; } };
      globalThis.fetch = (async () => new Response(JSON.stringify({ok:status===200}),{status})) as typeof fetch;
      assert.equal(await processOneNotice(pool as any), true);
      assert.match(queries[0].sql, /SKIP LOCKED/); assert.match(queries[1].sql, new RegExp(`status='${expected}'`));
      assert.equal(queries[1].params[1], queries[0].params[0]);
    }
  } finally { globalThis.fetch=oldFetch; if (oldToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN=oldToken; }
});
