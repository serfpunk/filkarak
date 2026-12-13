import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { formatTributeReportedAmount, parseTributeWebhook } from './tributeWebhook';

const key = 'test-secret';
const body = (payload: unknown) => Buffer.from(JSON.stringify(payload));
const sign = (raw: Buffer) => createHmac('sha256', key).update(raw).digest('hex');
const event = { name: 'new_digital_product', payload: { product_id: 456, purchase_id: 789, telegram_user_id: 123, amount: 10000, currency: 'rub' } };

test('validates signature, configuration, product and safe values', () => {
 const raw = body(event), signature = sign(raw);
 assert.deepEqual(parseTributeWebhook(raw, signature, key, '456'), {kind:'purchase', purchase: {purchaseId:'789',productId:'456',telegramUserId:'123',amount:10000,currency:'RUB'}});
 assert.equal(parseTributeWebhook(raw, signature, key, '').kind, 'error');
 assert.deepEqual(parseTributeWebhook(raw, '0'.repeat(64), key, '456'), {kind:'error',status:401});
 assert.deepEqual(parseTributeWebhook(Buffer.from(raw.toString()+' '), signature, key, '456'), {kind:'error',status:401});
 assert.deepEqual(parseTributeWebhook(raw, signature, key, '999'), {kind:'ignored'});
 const refund = body({...event,name:'digital_product_refunded'});
 assert.equal(parseTributeWebhook(refund, sign(refund), key, '456').kind, 'refund');
 const missingId = body({...event,payload:{...event.payload,purchase_id:null}});
 assert.deepEqual(parseTributeWebhook(missingId, sign(missingId), key, '456'), {kind:'error',status:400});
 const emailOnly = body({...event,payload:{...event.payload,telegram_user_id:null}});
 const result = parseTributeWebhook(emailOnly, sign(emailOnly), key, '456');
 assert.equal(result.kind, 'purchase');
 if (result.kind === 'purchase') assert.equal(result.purchase.telegramUserId, undefined);
});

test('renders documented minor units without changing or guessing the charged amount', () => {
 assert.equal(formatTributeReportedAmount(10000, 'RUB'), '100,00 RUB');
 assert.equal(formatTributeReportedAmount(11290, 'RUB'), '112,90 RUB');
 assert.equal(formatTributeReportedAmount(5, 'EUR'), '0,05 EUR');
 assert.equal(formatTributeReportedAmount(100, 'XYZ'), '100 минимальных единиц XYZ');
 assert.equal(formatTributeReportedAmount(-1, 'RUB'), 'неизвестно');
});
