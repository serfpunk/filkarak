import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import type { ChatMessage } from '../shared/domain';

interface SupportChatViewProps {
  messages: ChatMessage[];
  wsConnected: boolean;
  onSendMessage: (text: string) => Promise<void>;
}

export function SupportChatView({
  messages,
  wsConnected,
  onSendMessage,
}: SupportChatViewProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const quickPrompts = [
    'Когда будет готов мой заказ?',
    'Хочу уточнить детали по тексту на сигне',
    'Хочу предложить свою идею',
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setError('');
    setSending(true);
    try {
      await onSendMessage(trimmed);
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка отправки сообщения');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto pb-24 md:pb-12">
      <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden flex flex-col h-[calc(100vh-11rem)] min-h-[480px]">
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-lg font-bold text-zinc-950">
              Поддержка в реальном времени
            </h1>
            <p className="text-xs text-zinc-500 mt-0.5">
              Прямой чат со студией автора — ответы приходят мгновенно
            </p>
          </div>

          <span className="text-xs font-medium text-zinc-600 whitespace-nowrap shrink-0">
            {wsConnected ? 'Чат подключён' : 'Подключение...'}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-zinc-50/60">
          {messages.length === 0 ? (
            <div className="text-center py-12 text-sm text-zinc-500">
              Напишите ваш вопрос ниже — оператор или автор ответит в реальном времени.
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.senderRole === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      isUser
                        ? 'bg-blue-700 text-white'
                        : 'bg-white border border-zinc-200 text-zinc-900'
                    }`}
                  >
                    <p>{msg.text}</p>
                  </div>
                  <span className="text-[11px] text-zinc-400 mt-1 px-1 font-mono-tabular">
                    {isUser ? 'Вы' : 'Поддержка'} ·{' '}
                    {new Date(msg.createdAt).toLocaleTimeString('ru-RU', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        <div className="px-4 pt-3 pb-2 border-t border-zinc-200 bg-white space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => setText(prompt)}
                className="px-3 py-1.5 text-xs font-medium text-zinc-700 bg-zinc-100 rounded-lg hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <form onSubmit={handleSubmit} className="flex items-center gap-2 pb-1">
            <label htmlFor="support-message-input" className="sr-only">
              Сообщение в поддержку
            </label>
            <input
              id="support-message-input"
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Напишите сообщение..."
              className="flex-1 min-h-[44px] rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label="Отправить сообщение"
              className="min-h-[44px] min-w-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Отправить</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
