import { verifyTributeSignature } from './tributeSignature';

export interface TributePurchase {
  purchaseId: string;
  productId: string;
  telegramUserId?: string;
  amount: number;
  currency: string;
}

export type TributeWebhookResult =
  | { kind: 'purchase' | 'refund'; purchase: TributePurchase }
  | { kind: 'ignored' }
  | { kind: 'error'; status: 400 | 401 | 503 };

/** Tribute documents RUB, EUR and USD product amounts in kopecks/cents. */
export function formatTributeReportedAmount(amount: number, currency: string): string {
  if (!Number.isSafeInteger(amount) || amount < 0) return 'неизвестно';
  if (!['RUB', 'EUR', 'USD'].includes(currency)) return `${amount} минимальных единиц ${currency}`;
  const value = BigInt(amount);
  const whole = (value / 100n).toLocaleString('ru-RU');
  const fraction = (value % 100n).toString().padStart(2, '0');
  return `${whole},${fraction} ${currency}`;
}

/** Validates the exact signed request; intentionally does not mark any order paid. */
export function parseTributeWebhook(raw: Buffer | undefined, signature: string | undefined,
  apiKey: string, allowedProductId: string): TributeWebhookResult {
  if (!apiKey || !/^\d+$/.test(allowedProductId)) return { kind: 'error', status: 503 };
  if (!raw || !verifyTributeSignature(raw, signature, apiKey)) return { kind: 'error', status: 401 };
  let event: any;
  try { event = JSON.parse(raw.toString('utf8')); } catch { return { kind: 'error', status: 400 }; }
  if (!event || typeof event !== 'object' || typeof event.name !== 'string') return { kind: 'error', status: 400 };
  if (event.name !== 'new_digital_product' && event.name !== 'digital_product_refunded') return { kind: 'ignored' };
  const kind = event.name === 'new_digital_product' ? 'purchase' : 'refund';
  const p = event.payload;
  const id = (v: unknown): string | undefined =>
    typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? String(v) :
    typeof v === 'string' && /^[1-9]\d{0,19}$/.test(v) ? v : undefined;
  const purchaseId = id(p?.purchase_id);
  const productId = id(p?.product_id);
  if (!purchaseId || !productId || !Number.isSafeInteger(p?.amount) || p.amount < 0 ||
      typeof p.currency !== 'string' || !/^[a-zA-Z]{3}$/.test(p.currency)) return { kind: 'error', status: 400 };
  if (productId !== allowedProductId) return { kind: 'ignored' };
  return { kind, purchase: {
    purchaseId, productId, telegramUserId: id(p.telegram_user_id), amount: p.amount, currency: p.currency.toUpperCase(),
  } };
}
