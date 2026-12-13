import type { CrmLogEntry, Order } from '../src/shared/domain';

export function unresolvedDelivery(logs: CrmLogEntry[], orderId: string): CrmLogEntry | undefined {
  return logs.find(l => l.orderId === orderId && (l.event === 'delivery.reserved' || l.event === 'delivery.uncertain'));
}
export function eligibleForDelivery(order: Order): boolean {
  return order.status === 'in_progress' && order.paymentStatus === 'paid' && Boolean(order.paymentId?.startsWith('tribute:'));
}
export function canUseDeliveryAttempt(log: CrmLogEntry | undefined, orderId: string, permitExpiresAt: number | undefined, now: number): boolean {
  return !!log && log.orderId === orderId && log.event === 'delivery.reserved' && !!permitExpiresAt && permitExpiresAt > now;
}
