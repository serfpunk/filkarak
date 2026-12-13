import type { CrmLogEntry, ServiceItem } from '../shared/domain';

// The custom product shared by the creator. Older product links must not be reused.
export const TRIBUTE_TEST_URL = 'https://t.me/tribute/app?startapp=pNPF';
export const TRIBUTE_LEGACY_URL = 'https://web.tribute.tg/p/NM5';
export function isTributeTestService(service: ServiceItem): boolean {
  return ['Сигна обычная от Фила Каракурта', 'Персональная сигна от Киры Лариной'].includes(service.title.trim()) && service.priceRub === 100;
}
/** Only the current product link can be opened from stored orders. */
export function tributeCheckoutUrl(url: string | undefined): string | null {
  return url === TRIBUTE_TEST_URL ? url : null;
}

/** Text the buyer can optionally paste into Tribute's order-details field. */
export function tributeOrderDetails(orderId: string, instructions: string): string {
  return `Номер заказа: ${orderId}\nПожелания: ${instructions}`;
}

/** These events are candidates for review, not evidence of a match to an order. */
export function unmatchedTributePurchases(logs: CrmLogEntry[]): Array<{ purchaseId: string; log: CrmLogEntry }> {
  const refunded = new Set(logs.filter(l => l.id.startsWith('tribute-refund-')).map(l => l.id.slice('tribute-refund-'.length)));
  return logs.flatMap(log => {
    const match = /^tribute-purchase-([1-9]\d{0,19})$/.exec(log.id);
    return log.event === 'tribute.purchase_unmatched' && match && !refunded.has(match[1])
      ? [{ purchaseId: match[1], log }] : [];
  });
}
