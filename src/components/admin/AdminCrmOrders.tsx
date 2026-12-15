import { useEffect, useState } from 'react';
import { Download, Link2 } from 'lucide-react';
import { unmatchedTributePurchases } from '../../lib/tributeTest';
import { validateDeliverySize } from '../../lib/deliverySize';
import { encodeCsv } from '../../lib/csv';
import {
  CrmLogEntry,
  formatRub,
  getDeadlineStatus,
  getOrderStatusLabel,
  Order,
  OrderStatus,
} from '../../shared/domain';

interface AdminCrmOrdersProps {
  orders: Order[];
  crmLogs: CrmLogEntry[];
  telegramNoticeCounts: { pending: number; failed: number; adminsConfigured: boolean; failedNotices: Array<{id: string; chatId: string}> };
  onRetryNotice: (id: string) => Promise<void>;
  onTestNotices: () => Promise<number>;
  crmWebhookUrl: string;
  onUpdateOrder: (
    orderId: string,
    payload: { status?: OrderStatus; deliveryNote?: string; deliveryUrl?: string }
  ) => Promise<void>;
  onSaveWebhook: (url: string) => Promise<void>;
  onConfirmTribute: (orderId: string, purchaseId: string, paidAt: string) => Promise<void>;
  onDeliverMedia: (orderId: string, kind: 'photo' | 'video' | 'video_note', file: File) => Promise<void>;
  onReviewDelivery: (orderId: string, decision: 'received' | 'not_received') => Promise<void>;
}

export function AdminCrmOrders({
  orders,
  crmLogs,
  telegramNoticeCounts,
  onRetryNotice,
  onTestNotices,
  crmWebhookUrl,
  onUpdateOrder,
  onSaveWebhook,
  onConfirmTribute,
  onDeliverMedia,
  onReviewDelivery,
}: AdminCrmOrdersProps) {
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [deliveryUrl, setDeliveryUrl] = useState('');
  const [tributePurchaseId, setTributePurchaseId] = useState('');
  const [tributePaidAt, setTributePaidAt] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [deliveryKind, setDeliveryKind] = useState<'photo' | 'video' | 'video_note'>('photo');
  const [deliveryFile, setDeliveryFile] = useState<File | null>(null);
  const [webhookInput, setWebhookInput] = useState(crmWebhookUrl);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [noticeFeedback, setNoticeFeedback] = useState('');
  const [noticeBusy, setNoticeBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    setWebhookInput(crmWebhookUrl);
  }, [crmWebhookUrl]);

  const filtered = filter === 'all' ? orders : orders.filter((o) => o.status === filter);
  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || null;
  const pendingDelivery = selectedOrder ? crmLogs.find(l => l.orderId === selectedOrder.id && (l.event === 'delivery.reserved' || l.event === 'delivery.uncertain')) : undefined;
  const unlinkedPurchases = unmatchedTributePurchases(crmLogs);

  const openEditor = (order: Order) => {
    setSelectedOrderId(order.id);
    setDeliveryNote(order.deliveryNote || '');
    setDeliveryUrl(order.deliveryUrl || '');
    setTributePurchaseId('');
    setTributePaidAt('');
    setConfirmCancel(false);
    setDeliveryFile(null);
    setDeliveryKind('photo');
    setFeedback('');
  };

  const handleComplete = async (orderId: string, status: OrderStatus) => {
    setBusy(true);
    setFeedback('');
    try {
      await onUpdateOrder(orderId, {
        status,
        deliveryNote,
        deliveryUrl,
      });
      setSelectedOrderId(null);
      setFeedback(`Статус заказа ${orderId} обновлён`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Ошибка обновления заказа');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback('');
    try {
      await onSaveWebhook(webhookInput);
      setFeedback('Настройки CRM-вебхука сохранены');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Ошибка сохранения URL');
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const headers = ['ID', 'Покупатель', 'Telegram', 'Услуга', 'Сумма', 'Статус', 'Создан', 'Дедлайн'];
    const rows = orders.map((o) => [
      o.id,
      o.userName,
      o.telegramUsername,
      o.title,
      String(o.amountRub),
      `${getOrderStatusLabel(o.status)}${o.paymentStatus === 'refunded' ? ' — уведомление о возврате' : ''}`,
      o.createdAt,
      o.deadlineAt || '',
    ]);
    const csv = encodeCsv([headers, ...rows]);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crm-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const inProgressCount = orders.filter((o) => o.status === 'in_progress').length;
  const totalRevenue = orders
    .filter((o) => o.status === 'in_progress' || o.status === 'completed')
    .reduce((sum, o) => sum + o.amountRub, 0);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-xs text-zinc-700">
        Уведомления об оплате и возврате: ожидают отправки — {telegramNoticeCounts.pending}; отклонены Telegram — {telegramNoticeCounts.failed}. Данные обновляются при повторном открытии админки.
        {!telegramNoticeCounts.adminsConfigured && <p className="mt-1 text-red-700">Не настроены Telegram ID администраторов: уведомления Филу и менеджеру не будут созданы.</p>}
        {telegramNoticeCounts.failed > 0 && <p className="mt-1 text-red-700">Проверьте, что получатели запустили и не заблокировали бота. После этого повторите отправку.</p>}
        <div className="mt-2">
          <button type="button" disabled={noticeBusy || !telegramNoticeCounts.adminsConfigured} className="rounded bg-zinc-900 px-2 py-1 text-white disabled:opacity-50" onClick={async () => {
            setNoticeBusy(true); setNoticeFeedback('');
            try { const count = await onTestNotices(); setNoticeFeedback(`Тест поставлен в очередь для ${count} получателей. Это ещё не доставка: проверьте чаты администраторов. Событие Tribute этим не проверяется.`); }
            catch (e) { setNoticeFeedback(e instanceof Error ? e.message : 'Не удалось поставить тест в очередь.'); }
            finally { setNoticeBusy(false); }
          }}>Проверить уведомления администраторам</button>
          {noticeFeedback && <p role="status" className="mt-2">{noticeFeedback}</p>}
        </div>
        {telegramNoticeCounts.failedNotices.map(notice => <div className="mt-2 flex flex-wrap items-center gap-2" key={notice.id}>
          <span>Событие {notice.id}, Telegram ID {notice.chatId}</span>
          <button type="button" className="rounded bg-zinc-900 px-2 py-1 text-white" onClick={async () => {
            try { await onRetryNotice(notice.id); setNoticeFeedback('Уведомление добавлено в очередь. Это ещё не подтверждает доставку.'); }
            catch (e) { setNoticeFeedback(e instanceof Error ? e.message : 'Не удалось повторить отправку.'); }
          }}>Повторить</button>
        </div>)}
      </div>
      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <p className="text-xs text-zinc-500">Заказов в работе</p>
          <p className="font-mono-tabular text-2xl font-bold text-zinc-950 mt-1">
            {inProgressCount}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <p className="text-xs text-zinc-500">Сумма заказов (не оплата)</p>
          <p className="font-mono-tabular text-2xl font-bold text-zinc-950 mt-1">
            {formatRub(totalRevenue)}
          </p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <p className="text-xs text-zinc-500">Всего заказов в CRM</p>
          <p className="font-mono-tabular text-2xl font-bold text-zinc-950 mt-1">
            {orders.length}
          </p>
        </div>
      </div>

      {feedback && !selectedOrder && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900">
          {feedback}
        </div>
      )}

      {/* Filter Bar + CSV Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-zinc-200/70 rounded-xl overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Все' },
              { id: 'in_progress', label: 'В работе' },
              { id: 'awaiting_payment', label: 'Ждут оплаты' },
              { id: 'completed', label: 'Выполнено' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-zinc-800 bg-white border border-zinc-300 rounded-xl hover:bg-zinc-50 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          Скачать CSV
        </button>
      </div>

      {/* Orders Table */}
      <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
                <th className="py-3 px-4">Заказ</th>
                <th className="py-3 px-4">Покупатель</th>
                <th className="py-3 px-4">ТЗ / Надпись</th>
                <th className="py-3 px-4">Статус и таймер</th>
                <th className="py-3 px-4 text-right">Сумма</th>
                <th className="py-3 px-4 text-right">Действие</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-zinc-500">
                    Заказов с таким статусом пока нет.
                  </td>
                </tr>
              ) : (
                filtered.map((order) => {
                  const deadline = getDeadlineStatus(order.deadlineAt, order.status, nowMs, order.executionDays || 3);
                  const timerTone =
                    order.status === 'completed'
                      ? 'text-emerald-700'
                      : deadline.isOverdue
                      ? 'text-red-600'
                      : deadline.isUrgent
                      ? 'text-amber-700'
                      : 'text-zinc-700';

                  return (
                    <tr key={order.id} className="hover:bg-zinc-50/70">
                      <td className="py-3 px-4 align-top">
                        <p className="font-mono-tabular text-xs font-semibold text-zinc-900">
                          {order.id}
                        </p>
                        <p className="text-xs text-zinc-700 font-medium mt-0.5">{order.title}</p>
                      </td>
                      <td className="py-3 px-4 align-top text-xs">
                        <p className="font-medium text-zinc-900">{order.userName}</p>
                        <p className="text-zinc-500">{order.telegramUsername}</p>
                      </td>
                      <td className="py-3 px-4 align-top text-xs text-zinc-700 max-w-xs">
                        <p className="line-clamp-2">{order.customInstructions}</p>
                      </td>
                      <td className="py-3 px-4 align-top text-xs">
                        <p className="font-semibold text-zinc-900">
                          {getOrderStatusLabel(order.status)}
                        </p>
                        {order.paymentStatus === 'refunded' ? <p className="mt-0.5 font-semibold text-red-700">Получено уведомление о возврате — проверьте заказ</p> : <p className={`font-mono-tabular mt-0.5 ${timerTone}`}>{deadline.label}</p>}
                      </td>
                      <td className="py-3 px-4 align-top text-right font-mono-tabular font-semibold text-zinc-950 whitespace-nowrap">
                        {formatRub(order.amountRub)}
                      </td>
                      <td className="py-3 px-4 align-top text-right">
                        <button
                          type="button"
                          onClick={() => openEditor(order)}
                          className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                        >
                          Обработать
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inline Order Processing Panel */}
      {selectedOrder && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h3 className="font-display text-lg font-bold text-zinc-950">
              Обработка заказа {selectedOrder.id} ({selectedOrder.userName})
            </h3>
            <button
              type="button"
              onClick={() => setSelectedOrderId(null)}
              className="text-xs font-medium text-zinc-500 hover:text-zinc-900 cursor-pointer"
            >
              Закрыть
            </button>
          </div>

          {feedback && <p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">{feedback}</p>}

          {(selectedOrder.paymentStatus === 'awaiting_confirmation' || selectedOrder.paymentId?.startsWith('tribute:')) ? (
            <p className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 text-sm text-zinc-700">Для заказа Tribute после подтверждения оплаты используйте форму отправки файла ниже. Поля комментария и ссылки относятся к другим заказам и при отправке файла Tribute не передаются.</p>
          ) : <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="crm-delivery-note" className="block text-xs font-medium text-zinc-700">
                Комментарий к результату для покупателя
              </label>
              <input
                id="crm-delivery-note"
                type="text"
                value={deliveryNote}
                onChange={(e) => setDeliveryNote(e.target.value)}
                placeholder="Например: Сигна готова! Ссылка ниже."
                className="w-full min-h-[42px] rounded-xl border border-zinc-300 px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="crm-delivery-url" className="block text-xs font-medium text-zinc-700">
                Ссылка на фото/видео результата (https://)
              </label>
              <input
                id="crm-delivery-url"
                type="url"
                value={deliveryUrl}
                onChange={(e) => setDeliveryUrl(e.target.value)}
                placeholder="https://disk.yandex.ru/..."
                className="w-full min-h-[42px] rounded-xl border border-zinc-300 px-3 text-sm"
              />
            </div>
          </div>}

          {selectedOrder.paymentStatus === 'awaiting_confirmation' && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 text-sm">
              <p>Дождитесь события Tribute после оплаты и активации товара. Сверьте покупателя, товар, сумму и ID покупки в Tribute. Без проверки не подтверждайте заказ.</p>
              <p>Покупатель может указать номер заказа в деталях Tribute. Используйте его только как подсказку: самостоятельно проверьте личность покупателя и оплату. Итоговая сумма в Tribute может отличаться от цены товара.</p>
              <div className="rounded-lg border border-amber-200 bg-white p-2 space-y-2">
                <p className="font-semibold">Покупки Tribute, ожидающие проверки</p>
                <p>Это общий список, а не платежи этого покупателя. Перед выбором проверьте данные в Tribute.</p>
                {unlinkedPurchases.length === 0 ? <p>Пока нет событий для проверки.</p> : <div className="max-h-48 overflow-y-auto space-y-2">
                  {unlinkedPurchases.map(({ purchaseId, log }) => <div key={log.id} className="border-t pt-2">
                    <p className="break-words">{log.summary}</p>
                    <button type="button" className="text-blue-700 underline" onClick={() => setTributePurchaseId(purchaseId)}>Вставить ID {purchaseId}</button>
                  </div>)}
                </div>}
              </div>
              <label className="block">ID покупки Tribute<input value={tributePurchaseId} onChange={e => setTributePurchaseId(e.target.value)} inputMode="numeric" className="block w-full border rounded-xl p-2 mt-1" /></label>
              <label className="block">Дата и время оплаты по данным Tribute
                <input type="datetime-local" value={tributePaidAt} onChange={e => setTributePaidAt(e.target.value)} className="block w-full border rounded-xl p-2 mt-1" />
              </label>
              <p>Время вводится в часовом поясе устройства ({Intl.DateTimeFormat().resolvedOptions().timeZone || 'локальное время'}). Если в Tribute указан другой часовой пояс, сначала переведите время. Если время оплаты неизвестно, уточните его до подтверждения.</p>
              <p>Срок выполнения будет отсчитываться от указанного времени оплаты, даже если подтверждение произошло позже.</p>
              <button type="button" disabled={busy || !tributePurchaseId.trim() || !tributePaidAt} className="rounded-xl bg-blue-700 text-white p-2 disabled:opacity-50" onClick={async () => {
                const paidDate = new Date(tributePaidAt);
                const [datePart, timePart] = tributePaidAt.split('T');
                const [year, month, day] = (datePart || '').split('-').map(Number);
                const [hour, minute] = (timePart || '').split(':').map(Number);
                if (!Number.isFinite(paidDate.getTime()) || paidDate.getFullYear() !== year || paidDate.getMonth() + 1 !== month || paidDate.getDate() !== day || paidDate.getHours() !== hour || paidDate.getMinutes() !== minute || paidDate.getTime() > Date.now()) {
                  setFeedback('Проверьте дату, время оплаты и часовой пояс устройства. Время не должно быть в будущем.');
                  return;
                }
                if (!window.confirm('Вы проверили в Tribute покупателя, оплату и указанное время? Срок выполнения будет рассчитан от времени оплаты.')) return;
                setBusy(true); setFeedback('');
                try { await onConfirmTribute(selectedOrder.id, tributePurchaseId.trim(), paidDate.toISOString()); setSelectedOrderId(null); setFeedback('Оплата вручную сопоставлена с заказом'); }
                catch (err) { setFeedback(err instanceof Error ? err.message : 'Ошибка сопоставления'); }
                finally { setBusy(false); }
              }}>Подтвердить проверенную оплату</button>
            </div>
          )}
          {selectedOrder.paymentStatus === 'refunded' && <p className="text-red-700 text-sm">По оплате получено уведомление о возврате. Выдача заблокирована до проверки.</p>}
          {selectedOrder.status === 'in_progress' && selectedOrder.paymentStatus === 'paid' && selectedOrder.paymentId?.startsWith('tribute:') && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 space-y-3 text-sm">
              <p className="font-semibold">Отправить готовый результат клиенту в Telegram</p>
              {pendingDelivery && <div className="rounded-xl border border-amber-400 bg-amber-50 p-3 space-y-2">
                <p>Статус предыдущей отправки неизвестен. Проверьте чат покупателя и подтвердите, получил ли он файл. Автоматический повтор заблокирован.</p>
                <div className="flex flex-wrap gap-2">{([['received', 'Клиент получил файл'], ['not_received', 'Файл не получен — разрешить повтор']] as const).map(([decision, label]) => <button key={decision} type="button" disabled={busy} className="rounded-lg border px-3 py-2" onClick={async () => {
                  if (!window.confirm(decision === 'received' ? 'Вы точно проверили, что клиент получил именно этот файл?' : 'Вы точно проверили, что файл не дошёл? Повторная отправка может создать дубликат.')) return;
                  setBusy(true); setFeedback('');
                  try { await onReviewDelivery(selectedOrder.id, decision); setFeedback('Результат проверки сохранён'); }
                  catch (err) { setFeedback(err instanceof Error ? err.message : 'Ошибка проверки'); }
                  finally { setBusy(false); }
                }}>{label}</button>)}</div>
              </div>}

              <label className="block">Вид результата<select value={deliveryKind} onChange={e => { setDeliveryKind(e.target.value as typeof deliveryKind); setDeliveryFile(null); }} className="block w-full border rounded-xl p-2 mt-1">
                <option value="photo">Фото (JPEG или PNG, до 10 МБ)</option><option value="video">Видео (MP4, до 20 МБ)</option><option value="video_note">Видеокружок (квадратный MP4, до 1 минуты и 20 МБ)</option>
              </select></label>
              <input key={deliveryKind} type="file" accept={deliveryKind === 'photo' ? 'image/jpeg,image/png' : 'video/mp4'} onChange={e => setDeliveryFile(e.target.files?.[0] || null)} aria-label="Выберите готовый файл" />
              <p className="text-xs">Фото и видео отправляются с номером заказа; видеокружок — без подписи. Дополнительный комментарий и ссылка не отправляются. Клиент должен запустить бота. При ошибке или потере связи проверьте чат перед повторной отправкой.</p>
              <button type="button" disabled={busy || !deliveryFile || !!pendingDelivery} className="rounded-xl bg-blue-700 text-white p-2 disabled:opacity-50" onClick={async () => {
                if (!deliveryFile) return;
                const sizeError = validateDeliverySize(deliveryKind, deliveryFile.size);
                if (sizeError) { setFeedback(sizeError); return; }
                if (!window.confirm('Отправить выбранный файл этому клиенту? Проверьте заказ и содержимое файла.')) return;
                setBusy(true); setFeedback('');
                try {
                  if (deliveryKind === 'video_note') {
                    const video = document.createElement('video'); const url = URL.createObjectURL(deliveryFile);
                    try {
                      await new Promise<void>((resolve, reject) => { video.onloadedmetadata = () => resolve(); video.onerror = () => reject(new Error('Не удалось прочитать видео.')); video.src = url; });
                      if (!Number.isFinite(video.duration) || video.duration > 60 || video.videoWidth !== video.videoHeight) throw new Error('Кружок должен быть квадратным MP4 длительностью не более 60 секунд.');
                    } finally { URL.revokeObjectURL(url); }
                  }
                  await onDeliverMedia(selectedOrder.id, deliveryKind, deliveryFile); setSelectedOrderId(null); setDeliveryFile(null); setFeedback('Результат отправлен в Telegram');
                } catch (err) { setFeedback(err instanceof Error ? err.message : 'Ошибка отправки'); }
                finally { setBusy(false); }
              }}>Отправить результат</button>
            </div>
          )}


          <div className="flex flex-wrap items-center gap-2.5">
            {selectedOrder.status !== 'completed' && selectedOrder.paymentStatus !== 'awaiting_confirmation' && selectedOrder.paymentStatus !== 'refunded' && !selectedOrder.paymentId?.startsWith('tribute:') && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleComplete(selectedOrder.id, 'completed')}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                Отметить выполненным и отправить результат
              </button>
            )}
            {selectedOrder.status === 'awaiting_payment' && selectedOrder.paymentStatus !== 'awaiting_confirmation' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleComplete(selectedOrder.id, 'in_progress')}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                Принять заказ без оплаты
              </button>
            )}
            {selectedOrder.status !== 'cancelled' && selectedOrder.status !== 'completed' && (
              !confirmCancel ? <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmCancel(true)}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 disabled:opacity-60 cursor-pointer"
              >
                Отменить заказ
              </button> : <div className="w-full rounded-xl border border-red-300 bg-red-50 p-3 space-y-2 text-sm text-red-900" role="alert">
                <p className="font-semibold">Отменить заказ в приложении?</p>
                <p>Это изменит только статус в приложении: заказ в Tribute не отменится, деньги автоматически не вернутся. Проверьте оплату в Tribute, даже если здесь она ещё не подтверждена. Возврат, если он необходим, нужно решать отдельно через Tribute.</p>
                <p>После отмены сопоставить покупку с этим заказом в приложении не получится.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => handleComplete(selectedOrder.id, 'cancelled')} className="rounded-lg bg-red-700 px-3 py-2 text-white disabled:opacity-50">Да, отменить в приложении</button>
                  <button type="button" disabled={busy} onClick={() => setConfirmCancel(false)} className="rounded-lg border border-red-300 bg-white px-3 py-2 disabled:opacity-50">Не отменять</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* External CRM Webhook & Real-Time Sync Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleSaveWebhook}
          className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3"
        >
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-zinc-700" />
            <h3 className="font-display text-base font-bold text-zinc-950">
              Внешняя CRM (AmoCRM / Bitrix24 Webhook)
            </h3>
          </div>
          <p className="text-xs text-zinc-600 leading-relaxed">
            Укажите HTTPS-вебхук вашей CRM: все заказы, оплаты и согласованные идеи будут
            мгновенно отправляться POST-запросом в реальном времени.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={webhookInput}
              onChange={(e) => setWebhookInput(e.target.value)}
              placeholder="https://your-crm.example.com/webhook"
              aria-label="URL вебхука внешней CRM"
              className="flex-1 min-h-[42px] rounded-xl border border-zinc-300 px-3 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-zinc-900 rounded-xl hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
            >
              Сохранить URL
            </button>
          </div>
        </form>

        <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-base font-bold text-zinc-950">
            Журнал CRM-событий в реальном времени
          </h3>
          <div className="max-h-48 overflow-y-auto divide-y divide-zinc-100 text-xs">
            {crmLogs.length === 0 ? (
              <p className="text-zinc-500 py-4">Событий пока нет.</p>
            ) : (
              crmLogs.slice(0, 12).map((log) => (
                <div key={log.id} className="py-2 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-900">{log.summary}</p>
                    <p className="text-[11px] text-zinc-400 font-mono-tabular">{log.event}</p>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-zinc-500 shrink-0">
                    {new Date(log.createdAt).toLocaleTimeString('ru-RU', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
