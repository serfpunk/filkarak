import { useEffect, useState } from 'react';
import { Download, Link2 } from 'lucide-react';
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
  crmWebhookUrl: string;
  onUpdateOrder: (
    orderId: string,
    payload: { status?: OrderStatus; deliveryNote?: string; deliveryUrl?: string }
  ) => Promise<void>;
  onSaveWebhook: (url: string) => Promise<void>;
}

export function AdminCrmOrders({
  orders,
  crmLogs,
  crmWebhookUrl,
  onUpdateOrder,
  onSaveWebhook,
}: AdminCrmOrdersProps) {
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [deliveryUrl, setDeliveryUrl] = useState('');
  const [webhookInput, setWebhookInput] = useState(crmWebhookUrl);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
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

  const openEditor = (order: Order) => {
    setSelectedOrderId(order.id);
    setDeliveryNote(order.deliveryNote || '');
    setDeliveryUrl(order.deliveryUrl || '');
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
      o.title.replace(/"/g, '""'),
      String(o.amountRub),
      getOrderStatusLabel(o.status),
      o.createdAt,
      o.deadlineAt || '',
    ]);
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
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

      {feedback && (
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
                        <p className={`font-mono-tabular mt-0.5 ${timerTone}`}>{deadline.label}</p>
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {selectedOrder.status !== 'completed' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleComplete(selectedOrder.id, 'completed')}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                Отметить выполненным и отправить результат
              </button>
            )}
            {selectedOrder.status === 'awaiting_payment' && (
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
              <button
                type="button"
                disabled={busy}
                onClick={() => handleComplete(selectedOrder.id, 'cancelled')}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 disabled:opacity-60 cursor-pointer"
              >
                Отменить заказ
              </button>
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
