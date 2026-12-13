import test from 'node:test';
import assert from 'node:assert/strict';
import { isTributeTestService, tributeCheckoutUrl, tributeOrderDetails, unmatchedTributePurchases, TRIBUTE_TEST_URL, TRIBUTE_LEGACY_URL } from './tributeTest';
import type { CrmLogEntry, ServiceItem } from '../shared/domain';
test('only the named 100-ruble services use the custom checkout', () => {
 for (const title of ['Персональная сигна от Киры Лариной','Сигна обычная от Фила Каракурта']) assert.equal(isTributeTestService({title,priceRub:100} as ServiceItem), true);
 assert.equal(isTributeTestService({title:'Персональная сигна от Киры Лариной',priceRub:500} as ServiceItem),false);
 assert.equal(isTributeTestService({title:'Другая услуга',priceRub:100} as ServiceItem),false);
 assert.equal(tributeCheckoutUrl(TRIBUTE_TEST_URL), TRIBUTE_TEST_URL);
 assert.equal(tributeCheckoutUrl(TRIBUTE_LEGACY_URL),null);
 assert.equal(tributeCheckoutUrl('https://evil.example'),null);assert.equal(tributeCheckoutUrl(undefined),null);
});
test('order details include the order number and the exact customer wishes', () => {
 assert.equal(tributeOrderDetails('order-123', 'Ник: кот\nЦвет: синий'), 'Номер заказа: order-123\nПожелания: Ник: кот\nЦвет: синий');
});
test('purchase review excludes refunds, matched entries and malformed IDs', () => {
 const log = (id: string, event: string) => ({ id, event } as CrmLogEntry);
 const entries = [
   log('tribute-purchase-123', 'tribute.purchase_unmatched'),
   log('tribute-purchase-456', 'tribute.purchase_unmatched'),
   log('tribute-refund-456', 'tribute.refunded'),
   log('tribute-purchase-789', 'tribute.purchase_matched'),
   log('tribute-purchase-abc', 'tribute.purchase_unmatched'),
 ];
 assert.deepEqual(unmatchedTributePurchases(entries).map(x => x.purchaseId), ['123']);
});
