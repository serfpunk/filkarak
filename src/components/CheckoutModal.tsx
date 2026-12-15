import { useState } from 'react';
import { X } from 'lucide-react';
import { isTributeTestService, tributeCheckoutUrl, tributeOrderDetails } from '../lib/tributeTest';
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
  const [copyStatus, setCopyStatus] = useState<{ orderId: string; message: string } | null>(null);
  if (!service && !pendingOrder) return null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!service) return; setError(''); setLoading(true);
    try { await onCreateOrder(service.id, instructions, 'bank_card'); setInstructions(''); }
    catch (err) { setError(err instanceof Error ? err.message : 'Ошибка оформления'); }
    finally { setLoading(false); }
  };
  const openTribute = () => {
    const tg = window.Telegram?.WebApp;
    const url = tributeCheckoutUrl(pendingOrder?.paymentConfirmationUrl);
    if (!url) { setError('Ссылка этого заказа недоступна. Обратитесь в поддержку.'); return; }
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.location.assign(url);
  };
  const copyDetails = async () => {
    if (!pendingOrder) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(tributeOrderDetails(pendingOrder.id, pendingOrder.customInstructions));
      setCopyStatus({ orderId: pendingOrder.id, message: 'Скопировано. Вставьте текст в детали заказа в Tribute.' });
    } catch {
      setCopyStatus({ orderId: pendingOrder.id, message: 'Не удалось скопировать автоматически. Выделите текст выше и скопируйте вручную.' });
    }
  };
  return <div role="dialog" aria-modal="true" aria-labelledby="checkout-title" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-4">
    <div className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-5 space-y-4">
      <div className="flex items-center justify-between"><h2 id="checkout-title" className="font-bold text-lg">Оформление заказа</h2><button onClick={onClose} aria-label="Закрыть"><X /></button></div>
      {error && <p className="text-red-700 text-sm">{error}</p>}
      {pendingOrder && pendingOrder.paymentStatus === 'awaiting_confirmation' ? <div className="space-y-4">
        <p>{pendingOrder.title} · цена товара {formatRub(pendingOrder.amountRub)}</p>
        <p className="text-sm">Заказ сохранён. Итоговая сумма к оплате может отличаться: проверьте её в Tribute до оплаты.</p>
        <label className="block text-sm">Данные для Tribute
          <textarea className="block w-full border rounded-xl p-3 mt-2 bg-gray-50" value={tributeOrderDetails(pendingOrder.id, pendingOrder.customInstructions)} readOnly rows={4} />
        </label>
        <button type="button" onClick={copyDetails} className="w-full rounded-xl border border-blue-700 text-blue-700 p-3">Скопировать данные заказа</button>
        {copyStatus?.orderId === pendingOrder.id && <p role="status" className="text-sm">{copyStatus.message}</p>}
        <p className="text-sm">Вставьте скопированный текст в поле «Детали заказа» в Tribute. Номер и пожелания помогут администратору найти ваш заказ. Если поля нет, обратитесь в поддержку.</p>
        <p className="text-sm">Если выберете вход по электронной почте, откройте письмо от Tribute и перейдите по ссылке для активации покупки. Если письмо не пришло, проверьте папку «Спам».</p>
        <p className="text-sm">После оплаты и активации товара в Tribute покупку проверит администратор. Если вы уже оплатили, не платите повторно; при задержке обратитесь в поддержку. Срок выполнения указан в условиях товара Tribute.</p>
        {tributeCheckoutUrl(pendingOrder.paymentConfirmationUrl) ?
          <button type="button" onClick={openTribute} className="w-full rounded-xl bg-blue-700 text-white p-3">Перейти к оплате в Tribute</button> :
          <p className="text-sm text-amber-800">Ссылка этого заказа больше не используется. Не оплачивайте повторно; обратитесь в поддержку.</p>}
      </div> : service && isTributeTestService(service) ? <form onSubmit={submit} className="space-y-4">
        <p>{service.title} · цена товара {formatRub(service.priceRub)} · срок выполнения указан в Tribute</p>
        <p className="text-sm">Сначала сохраните пожелания, затем перейдите к оплате в Tribute. Там итоговая сумма может отличаться, а пожелания может потребоваться ввести ещё раз. После оплаты и активации товара покупку проверит администратор.</p>
        <label className="block text-sm">Пожелания к заказу<textarea className="block w-full border rounded-xl p-3 mt-2" value={instructions} onChange={e => setInstructions(e.target.value)} placeholder={service.instructionsHint} minLength={2} maxLength={600} required /></label>
        <button disabled={loading} className="w-full rounded-xl bg-blue-700 text-white p-3 disabled:opacity-60">{loading ? 'Сохраняем…' : 'Сохранить пожелания'}</button>
      </form> : service ? <p className="text-sm">Оформление этой услуги временно недоступно: оплата пока не подключена.</p> : <p>Оплата пока не подключена. Обратитесь в поддержку.</p>}
    </div>
  </div>;
}
