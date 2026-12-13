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
