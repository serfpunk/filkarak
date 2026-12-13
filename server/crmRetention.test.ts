import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CrmLogEntry } from '../src/shared/domain';
import { retainCrmLogs } from './crmRetention';
test('pruning preserves old payment and delivery records', () => {
 const ordinary = Array.from({length: 60}, (_,i) => ({id:`c${i}`,event:'order.updated'} as CrmLogEntry));
 const payment = {id:'p1',event:'tribute.purchase_matched'} as CrmLogEntry;
 const attempt = {id:'d1',event:'delivery.uncertain'} as CrmLogEntry;
 const retained = retainCrmLogs([...ordinary,payment,attempt]);
 assert.equal(retained.length,52);
 assert.ok(retained.includes(payment)); assert.ok(retained.includes(attempt));
});
