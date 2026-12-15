import { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Clock, ExternalLink, AlertTriangle } from 'lucide-react';
import { tributeCheckoutUrl } from '../lib/tributeTest';
import {
  BroadcastNotification,
  formatRub,
  getDeadlineStatus,
  getOrderStatusLabel,
  Order,
} from '../shared/domain';

interface OrdersViewProps {
  orders: Order[];
  broadcasts: BroadcastNotification[];
  onResumePayment: (order: Order) => void;
  onGoToCatalog: () => void;
}

export function OrdersView({
  orders,
  broadcasts,
  onResumePayment,
  onGoToCatalog,
}: OrdersViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-24 md:pb-12">
      {/* Main Orders List */}
      <section className="lg:col-span-8 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-zinc-950">Мои заказы</h1>
            <p className="text-sm text-zinc-500 mt-0.5">
              Здесь отображаются заказы, оформленные в приложении. Оплата через Tribute требует подтверждения.
            </p>
          </div>
          <span className="font-mono-tabular text-xs font-medium text-zinc-500">
            Всего: {orders.length}
          </span>
        </div>

        {orders.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center space-y-4">
            <p className="text-sm text-zinc-600">У вас пока нет оформленных заказов.</p>
            <button
              type="button"
              onClick={onGoToCatalog}
              className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 transition-colors cursor-pointer"
            >
              Перейти в каталог
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const deadline = getDeadlineStatus(order.deadlineAt, order.status, nowMs, order.executionDays || 3);
              const statusTone =
                order.paymentStatus === 'refunded'
                  ? 'text-red-700'
                  : order.status === 'completed'
                  ? 'text-emerald-700'
                  : order.status === 'cancelled'
                  ? 'text-zinc-500'
                  : deadline.isOverdue
                  ? 'text-red-600'
                  : deadline.isUrgent
                  ? 'text-amber-700'
                  : 'text-blue-700';

              return (
                <article
                  key={order.id}
                  className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs text-zinc-500">
                        <span className="font-mono-tabular font-medium text-zinc-700">
                          {order.id}
                        </span>
                        {' · '}
                        <span>{new Date(order.createdAt).toLocaleDateString('ru-RU')}</span>
                        {' · '}
                        <span className={`font-semibold ${statusTone}`}>
                          {getOrderStatusLabel(order.status)}{order.paymentStatus === 'refunded' ? ' · уведомление о возврате' : ''}
                        </span>
                      </p>
                      <h2 className="font-display text-lg font-semibold text-zinc-950">
                        {order.title}
                      </h2>
                    </div>

                    <span className="font-mono-tabular text-base font-bold text-zinc-950">
                      {formatRub(order.amountRub)}
                    </span>
                  </div>

                  <p className="text-sm text-zinc-700 bg-zinc-50 rounded-xl px-3.5 py-2.5 border border-zinc-200/80">
                    {order.customInstructions}
                  </p>

                  {order.paymentStatus === 'refunded' && (
                    <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Получено уведомление о возврате оплаты. Если есть вопросы о заказе или зачислении денег, обратитесь в поддержку.</p>
                  )}

                  {/* Do not show an active countdown after a refund notification. */}
                  {order.status === 'in_progress' && order.paymentStatus !== 'refunded' && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className={`inline-flex items-center gap-1.5 font-semibold ${statusTone}`}>
                          {deadline.isOverdue ? (
                            <AlertTriangle className="w-4 h-4" />
                          ) : (
                            <Clock className="w-4 h-4" />
                          )}
                          <span className="font-mono-tabular">{deadline.label}</span>
                        </span>
                        <span className="text-zinc-500 font-mono-tabular">
                          Дедлайн:{' '}
                          {order.deadlineAt
                            ? new Date(order.deadlineAt).toLocaleString('ru-RU', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—'}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-zinc-100 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            deadline.isOverdue
                              ? 'bg-red-600'
                              : deadline.isUrgent
                              ? 'bg-amber-500'
                              : 'bg-blue-700'
                          }`}
                          style={{ width: `${deadline.progressPercent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {order.status === 'awaiting_payment' && (
                    order.paymentStatus === 'awaiting_confirmation' ? <div className="space-y-2">
                      <p className="text-xs text-zinc-500">Оплата пока не подтверждена. Если вы ещё не оплачивали заказ, откройте оплату ниже. Если уже оплатили, не платите повторно; при задержке обратитесь в поддержку.</p>
                      {tributeCheckoutUrl(order.paymentConfirmationUrl) ?
                        <button type="button" onClick={() => onResumePayment(order)} className="text-xs font-semibold text-blue-700 underline">Открыть оплату Tribute</button> :
                        <p className="text-xs text-amber-700">Ссылка этого заказа больше не используется. Обратитесь в поддержку.</p>}
                    </div> : <p className="text-xs text-zinc-500">Старый заказ ожидает обработки. Обратитесь в поддержку.</p>
                  )}

                  {order.status === 'completed' && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Заказ выполнен автором</span>
                      </div>
                      {order.deliveryNote && (
                        <p className="text-xs text-emerald-900">{order.deliveryNote}</p>
                      )}
                      {order.deliveryUrl && (
                        <a
                          href={order.deliveryUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 underline hover:text-emerald-950"
                        >
                          Открыть готовый результат
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Broadcast Notifications Feed */}
      <aside className="lg:col-span-4 space-y-4">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-zinc-700" />
          <h2 className="font-display text-lg font-bold text-zinc-950">Уведомления от автора</h2>
        </div>

        <div className="space-y-3">
          {broadcasts.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 text-xs text-zinc-500">
              Новых рассылок пока нет.
            </div>
          ) : (
            broadcasts.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-1.5"
              >
                <p className="text-[11px] text-zinc-400 font-mono-tabular">
                  {new Date(item.createdAt).toLocaleString('ru-RU', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
                <h3 className="text-sm font-semibold text-zinc-950">{item.title}</h3>
                <p className="text-xs text-zinc-600 leading-relaxed">{item.message}</p>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
