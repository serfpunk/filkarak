import { useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import type { ChatMessage } from '../../shared/domain';

interface AdminSupportDeskProps {
  messages: ChatMessage[];
  onReply: (userId: string, text: string) => Promise<void>;
}

export function AdminSupportDesk({ messages, onReply }: AdminSupportDeskProps) {
  const threads = useMemo(() => {
    const map = new Map<
      string,
      { userId: string; userName: string; messages: ChatMessage[]; lastAt: string }
    >();
    for (const msg of messages) {
      const existing = map.get(msg.userId);
      if (existing) {
        existing.messages.push(msg);
        if (Date.parse(msg.createdAt) >= Date.parse(existing.lastAt)) {
          existing.lastAt = msg.createdAt;
        }
      } else {
        map.set(msg.userId, {
          userId: msg.userId,
          userName: msg.userName,
          messages: [msg],
          lastAt: msg.createdAt,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt)
    );
  }, [messages]);

  const [selectedUserId, setSelectedUserId] = useState<string>(
    () => threads[0]?.userId || ''
  );
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  const activeThread =
    threads.find((t) => t.userId === selectedUserId) || threads[0] || null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    setSending(true);
    try {
      await onReply(activeThread.userId, replyText.trim());
      setReplyText('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-zinc-200 bg-white overflow-hidden min-h-[520px]">
      <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-zinc-200 divide-y divide-zinc-100">
        <div className="p-4 bg-zinc-50">
          <h2 className="font-display text-sm font-bold text-zinc-950">
            Диалоги с пользователями ({threads.length})
          </h2>
        </div>

        {threads.length === 0 ? (
          <p className="p-4 text-xs text-zinc-500">Сообщений пока нет.</p>
        ) : (
          threads.map((t) => {
            const last = t.messages[t.messages.length - 1];
            const isSelected = activeThread?.userId === t.userId;
            return (
              <button
                key={t.userId}
                type="button"
                onClick={() => setSelectedUserId(t.userId)}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  isSelected ? 'bg-blue-50/70' : 'hover:bg-zinc-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-zinc-950 truncate">
                    {t.userName}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-zinc-400 shrink-0">
                    {new Date(t.lastAt).toLocaleTimeString('ru-RU', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="text-xs text-zinc-600 truncate mt-1">{last?.text}</p>
              </button>
            );
          })
        )}
      </aside>

      <div className="lg:col-span-8 flex flex-col">
        {!activeThread ? (
          <div className="flex-1 flex items-center justify-center text-sm text-zinc-500 p-8">
            Выберите диалог слева
          </div>
        ) : (
          <>
            <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-zinc-950">{activeThread.userName}</p>
                <p className="text-[11px] font-mono-tabular text-zinc-500">
                  ID: {activeThread.userId}
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-zinc-50/50 max-h-[380px]">
              {activeThread.messages.map((msg) => {
                const isAdmin = msg.senderRole === 'admin';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isAdmin ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${
                        isAdmin
                          ? 'bg-zinc-900 text-white'
                          : 'bg-white border border-zinc-200 text-zinc-900'
                      }`}
                    >
                      {msg.text}
                    </div>
                    <span className="text-[11px] text-zinc-400 mt-1 font-mono-tabular">
                      {isAdmin ? 'Вы (поддержка)' : activeThread.userName} ·{' '}
                      {new Date(msg.createdAt).toLocaleTimeString('ru-RU', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleSend}
              className="p-4 border-t border-zinc-200 flex items-center gap-2 bg-white"
            >
              <label htmlFor="admin-chat-reply" className="sr-only">
                Ответ пользователю
              </label>
              <input
                id="admin-chat-reply"
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Ответить пользователю в реальном времени..."
                className="flex-1 min-h-[44px] rounded-xl border border-zinc-300 px-3.5 text-sm"
              />
              <button
                type="submit"
                disabled={sending || !replyText.trim()}
                className="min-h-[44px] px-4 inline-flex items-center gap-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Отправить
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
