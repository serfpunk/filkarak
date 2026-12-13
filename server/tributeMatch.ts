import type { CrmLogEntry, Order } from '../src/shared/domain';

/** No heuristic matching: admins must independently verify the payer and payment in Tribute. */
export function validateTributeManualMatch(order: Order, orders: Order[], logs: CrmLogEntry[], purchaseId: string): string | null {
  if (!/^[1-9]\d{0,19}$/.test(purchaseId)) return 'Введите корректный ID покупки Tribute.';
  if (order.status !== 'awaiting_payment' || order.paymentStatus !== 'awaiting_confirmation') return 'Заказ не ожидает подтверждения оплаты Tribute.';
  if (!logs.some(l => l.id === `tribute-purchase-${purchaseId}` && l.event === 'tribute.purchase_unmatched')) return 'Подтверждённая покупка не найдена. Сначала проверьте webhook Tribute.';
  if (logs.some(l => l.id === `tribute-refund-${purchaseId}`)) return 'По этой покупке получено уведомление о возврате.';
  if (orders.some(o => o.paymentId === `tribute:${purchaseId}`)) return 'Эта покупка уже привязана к заказу.';
  return null;
}
