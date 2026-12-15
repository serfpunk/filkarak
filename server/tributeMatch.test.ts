import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTributeManualMatch } from './tributeMatch';
import type { Order, CrmLogEntry } from '../src/shared/domain';
const order = {id:'o1',status:'awaiting_payment',paymentStatus:'awaiting_confirmation'} as Order;
const log = {id:'tribute-purchase-123',event:'tribute.purchase_unmatched'} as CrmLogEntry;
test('manual match needs a distinct signed event, pending order and no refund', () => {
 assert.equal(validateTributeManualMatch(order,[order],[log],'123'),null);
 assert.ok(validateTributeManualMatch(order,[order],[],'123'));
 assert.ok(validateTributeManualMatch(order,[order],[log],'not-an-id'));
 assert.ok(validateTributeManualMatch({...order,status:'cancelled'},[order],[log],'123'));
 assert.ok(validateTributeManualMatch(order,[order,{...order,id:'o2',paymentId:'tribute:123'}],[log],'123'));
 assert.ok(validateTributeManualMatch(order,[order],[log,{id:'tribute-refund-123'} as CrmLogEntry],'123'));
});

test('payment time is required, valid and not in the future', async () => {
 const { validateTributePaidAt } = await import('./tributeMatch');
 const now = Date.parse('2026-12-13T14:00:00.000Z');
 assert.equal(validateTributePaidAt('2026-12-13T13:45:00.000Z', now), null);
 assert.equal(validateTributePaidAt('2026-12-13T14:00:00.000Z', now), null);
 for (const value of [undefined, null, '', 0, '2026-12-13T13:45', '2026-02-30T00:00:00.000Z', '2026-12-13T14:00:00.001Z']) {
  assert.ok(validateTributePaidAt(value, now), `must reject ${value}`);
 }
});

test('deadline uses verified payment time even if confirmation is late', async () => {
 const { calculateDeadlineIso, getDeadlineStatus } = await import('../src/shared/domain');
 const paidAt = '2026-12-10T13:45:00.000Z';
 const deadline = calculateDeadlineIso(paidAt, 2);
 assert.equal(deadline, '2026-12-12T13:45:00.000Z');
 assert.equal(getDeadlineStatus(deadline, 'in_progress', Date.parse('2026-12-13T14:00:00.000Z'), 2).isOverdue, true);
});
