import { useState } from 'react';
import { Bell, Send } from 'lucide-react';
import {
  BroadcastNotification,
  PaymentProviderMode,
} from '../../shared/domain';

interface AdminBroadcastsAndSetupProps {
  section: 'broadcasts' | 'setup';
  broadcasts: BroadcastNotification[];
  telegramUsersCount: number;
  paymentConfig: {
    mode: PaymentProviderMode;
  };
  telegramConfig: {
    botTokenConfigured: boolean;
    appUrl: string;
  };
  onCheckTribute: () => Promise<{ kind: 'found' | 'not_found' | 'unavailable' | 'not_configured'; id?: string; name?: string; acceptsCards?: boolean | null; configured?: boolean; truncated?: boolean }>;
  onSendBroadcast: (payload: {
    title: string;
    message: string;
    targetSegment: 'all' | 'buyers' | 'active_chat';
    buttonText?: string;
  }) => Promise<void>;
}

export function AdminBroadcastsAndSetup({
  section,
  broadcasts,
  telegramUsersCount,
  paymentConfig,
  telegramConfig,
  onCheckTribute,
  onSendBroadcast,
}: AdminBroadcastsAndSetupProps) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [segment, setSegment] = useState<'all' | 'buyers' | 'active_chat'>('all');
  const [buttonText, setButtonText] = useState('Открыть каталог');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [tributeCheck, setTributeCheck] = useState('');
  const [checkingTribute, setCheckingTribute] = useState(false);


  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback('');
    setSending(true);
    try {
      await onSendBroadcast({
        title,
        message,
        targetSegment: segment,
        buttonText,
      });
      setTitle('');
      setMessage('');
      setFeedback('Рассылка отправлена в Mini App и через Telegram-бота!');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Ошибка отправки рассылки');
    } finally {
      setSending(false);
    }
  };

  if (section === 'broadcasts') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleBroadcast}
          className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-white p-5 space-y-4"
        >
          <div>
            <h2 className="font-display text-lg font-bold text-zinc-950">
              Новая рассылка уведомлений
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Доступно получателей в базе: {telegramUsersCount}
            </p>
          </div>

          {feedback && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              {feedback}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="brd-title" className="block text-xs font-medium text-zinc-700">
              Заголовок уведомления
            </label>
            <input
              id="brd-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Скидка 15% на сигны до воскресенья"
              className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="brd-msg" className="block text-xs font-medium text-zinc-700">
              Текст сообщения
            </label>
            <textarea
              id="brd-msg"
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Расскажите о новых слотах, акциях или открытии приёма идей..."
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="brd-seg" className="block text-xs font-medium text-zinc-700">
                Аудитория
              </label>
              <select
                id="brd-seg"
                value={segment}
                onChange={(e) =>
                  setSegment(e.target.value as 'all' | 'buyers' | 'active_chat')
                }
                className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 text-sm bg-white"
              >
                <option value="all">Все пользователи</option>
                <option value="buyers">Только покупатели</option>
                <option value="active_chat">Писали в поддержку</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="brd-btn" className="block text-xs font-medium text-zinc-700">
                Кнопка в Telegram
              </label>
              <input
                id="brd-btn"
                type="text"
                value={buttonText}
                onChange={(e) => setButtonText(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={sending}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {sending ? 'Отправка...' : 'Отправить рассылку'}
          </button>
        </form>

        <div className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-zinc-700" />
            <h2 className="font-display text-lg font-bold text-zinc-950">История рассылок</h2>
          </div>

          <div className="divide-y divide-zinc-100">
            {broadcasts.map((b) => (
              <div key={b.id} className="py-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-zinc-950">{b.title}</p>
                  <span className="font-mono-tabular text-[11px] text-zinc-500 shrink-0">
                    {new Date(b.createdAt).toLocaleString('ru-RU', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-xs text-zinc-600">{b.message}</p>
                <p className="text-[11px] text-zinc-500 font-mono-tabular">
                  Доставлено в Mini App: {b.deliveredInAppCount} · В Telegram Bot:{' '}
                  {b.deliveredTelegramCount}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-white p-5 space-y-2">
        <h2 className="font-bold">Тестовый товар Tribute</h2>
        <p className="text-sm">Ссылка на один тестовый товар настроена в приложении. Для работы также нужны API-ключ, числовой ID товара, адрес вебхука и Telegram ID администраторов. Остальные услуги не подключены к оплате.</p>
        <p className="text-sm">Проверка ищет товар в аккаунте по ссылке. Она не выполняет покупку и не показывает API-ключ.</p>
        <button type="button" disabled={checkingTribute} className="rounded-xl bg-zinc-900 px-3 py-2 text-sm text-white disabled:opacity-50" onClick={async () => {
          setCheckingTribute(true); setTributeCheck('');
          try {
            const r = await onCheckTribute();
            if (r.kind === 'not_configured') setTributeCheck('API-ключ Tribute не настроен на сервере.');
            else if (r.kind === 'unavailable') setTributeCheck('Не удалось получить данные Tribute. Проверьте ключ и доступность сервиса.');
            else if (r.kind === 'not_found') setTributeCheck(r.truncated ? 'Товар не найден в первых 300 товарах на заказ. Проверьте аккаунт и ссылку.' : 'Товар по заданной ссылке не найден. Проверьте аккаунт и ссылку.');
            else setTributeCheck(`Найден: ${r.name}. Числовой ID: ${r.id}. ${r.configured ? 'ID совпадает с настройкой сервера.' : 'Укажите этот ID как TRIBUTE_PRODUCT_ID на сервере.'} ${r.acceptsCards === true ? 'Карты включены.' : r.acceptsCards === false ? 'Карты отключены — проверьте настройки Tribute.' : 'Доступность оплаты картой проверьте в Tribute.'}`);
          } catch { setTributeCheck('Не удалось выполнить проверку.'); }
          finally { setCheckingTribute(false); }
        }}>Проверить товар в Tribute</button>
        {tributeCheck && <p role="status" className="text-sm">{tributeCheck}</p>}
      </div>
      <div className="rounded-2xl border bg-white p-5 space-y-2"><h2 className="font-bold">Telegram Mini App</h2><p className="text-sm">Токен бота: {telegramConfig.botTokenConfigured ? 'задан' : 'не задан'}. Публичный адрес: {telegramConfig.appUrl}.</p><p className="text-sm">Настройте TELEGRAM_BOT_TOKEN, APP_URL и TELEGRAM_WEBHOOK_SECRET на сервере. См. README.</p></div>
    </div>
  );
}
