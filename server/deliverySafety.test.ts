import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CrmLogEntry, Order } from '../src/shared/domain';
import { unresolvedDelivery, eligibleForDelivery, canUseDeliveryAttempt } from './deliverySafety';
const order = {id:'o1',status:'in_progress',paymentStatus:'paid',paymentId:'tribute:4'} as Order;
const reserved = {id:'a1',orderId:'o1',event:'delivery.reserved'} as CrmLogEntry;
test('blocks unresolved, refunded and completed deliveries', () => {
 assert.equal(eligibleForDelivery(order),true);
 assert.equal(eligibleForDelivery({...order,paymentStatus:'refunded'}),false);
 assert.equal(eligibleForDelivery({...order,status:'completed'}),false);
 assert.equal(unresolvedDelivery([reserved],'o1')?.id,'a1');
 assert.equal(unresolvedDelivery([{...reserved,event:'delivery.uncertain'}],'o1')?.id,'a1');
 assert.equal(unresolvedDelivery([{...reserved,event:'delivery.cleared'}],'o1'),undefined);
});
test('permits require matching order, durable reservation and unexpired in-memory grant', () => {
 assert.equal(canUseDeliveryAttempt(reserved,'o1',200,100),true);
 assert.equal(canUseDeliveryAttempt(reserved,'o1',undefined,100),false);
 assert.equal(canUseDeliveryAttempt(reserved,'o1',100,100),false);
 assert.equal(canUseDeliveryAttempt(reserved,'o2',200,100),false);
 assert.equal(canUseDeliveryAttempt({...reserved,event:'delivery.sent'},'o1',200,100),false);
});
