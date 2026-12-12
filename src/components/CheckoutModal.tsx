import { useState } from 'react';
import { X } from 'lucide-react';
import { isTributeTestService, TRIBUTE_TEST_URL } from '../lib/tributeTest';
import { formatRub, type Order, type PaymentMethodType, type PaymentProviderMode, type ServiceItem } from '../shared/domain';
interface CheckoutModalProps {
  service: ServiceItem | null; pendingOrder: Order | null; paymentMode: PaymentProviderMode;
  onClose: () => void;
  onCreateOrder: (id: string, instructions: string, method: PaymentMethodType) => Promise<void>;
  onConfirmSandboxPayment: (id: string) => Promise<void>;
}
export function CheckoutModal({ service, pendingOrder, onClose, onCreateOrder }: CheckoutModalProps) {
  const [instructions, setInstructions] = useState('');
  const [loading, setLoading] = useState(false); const [error, setError] = useState('');
  if (!service && !pendingOrder) return null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!service) return; setError(''); setLoading(true);
    try { await onCreateOrder(service.id, instructions, 'bank_card'); setInstructions(''); }
    catch (err) { setError(err instanceof Error ? err.message : 'Ошибка оформления'); }
    finally { setLoading(false); }
  };
  const openTribute = () => {
    const tg = window.Telegram?.WebApp;
    if (tg?.openTelegramLink) tg.openTelegramLink(TRIBUTE_TEST_URL);
    else window.location.assign(TRIBUTE_TEST_URL);
  };
  return <div role="dialog" aria-modal="true" aria-labelledby="checkout-title" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4">
    <div className="w-full sm:max-w-lg rounded-2xl bg-white p-5 space-y-4">
      <div className="flex items-center justify-between"><h2 id="checkout-title" className="font-bold text-lg">Оформление заказа</h2><button onClick={onClose} aria-label="Закрыть"><X /></button></div>
      {error && <p className="text-red-700 text-sm">{error}</p>}
      {service && isTributeTestService(service) ? <div className="space-y-4">
        <p>{service.title} · {formatRub(service.priceRub)}</p>
        <p className="text-sm">Откроется сообщение с товаром в Telegram. Нажмите кнопку в сообщении, чтобы перейти к оформлению через Tribute. Заказ не появится автоматически в разделе «Мои заказы».</p>
        <button type="button" onClick={openTribute} className="w-full rounded-xl bg-blue-700 text-white p-3">Открыть карточку в Telegram</button>
      </div> : service ? <form onSubmit={submit} className="space-y-4">
        <p>{service.title} · {formatRub(service.priceRub)} · до {service.executionDays} дней</p>
        <p className="text-sm">Оплата не подключена. Заказ будет оформлен без списания денег; срок начнётся сразу.</p>
        <label className="block text-sm">Пожелания к заказу<textarea className="block w-full border rounded-xl p-3 mt-2" value={instructions} onChange={e => setInstructions(e.target.value)} placeholder={service.instructionsHint} minLength={2} maxLength={600} required /></label>
        <button disabled={loading} className="w-full rounded-xl bg-blue-700 text-white p-3 disabled:opacity-60">{loading ? 'Оформляем…' : 'Оформить без оплаты'}</button>
      </form> : <p>Оплата пока не подключена. Обратитесь в поддержку.</p>}
    </div>
  </div>;
}
