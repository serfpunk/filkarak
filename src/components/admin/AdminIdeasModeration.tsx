import { useState } from 'react';
import { Check, Coins, X } from 'lucide-react';
import { CustomIdea, formatRub, getIdeaStatusLabel } from '../../shared/domain';

interface AdminIdeasModerationProps {
  ideas: CustomIdea[];
  onModerateIdea: (
    ideaId: string,
    payload: {
      decision: 'approve' | 'reject' | 'counter';
      counterPriceRub?: number;
      authorComment?: string;
    }
  ) => Promise<void>;
}

export function AdminIdeasModeration({ ideas, onModerateIdea }: AdminIdeasModerationProps) {
  const [counterPrices, setCounterPrices] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const handleAction = async (
    idea: CustomIdea,
    decision: 'approve' | 'reject' | 'counter'
  ) => {
    setError('');
    setBusyId(idea.id);
    try {
      const counterVal = Number(counterPrices[idea.id] ?? idea.proposedPriceRub);
      await onModerateIdea(idea.id, {
        decision,
        counterPriceRub: decision === 'counter' ? counterVal : undefined,
        authorComment: comments[idea.id] || '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка модерации идеи');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-zinc-950">
          Идеи пользователей и встречные цены
        </h2>
        <p className="text-sm text-zinc-600 mt-0.5">
          Одобрите заявку по цене покупателя, отклоните её или впишите свою стоимость — покупатель
          сможет согласиться или отказаться в Mini App.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {ideas.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500">
          Предложений от пользователей пока нет.
        </div>
      ) : (
        <div className="space-y-4">
          {ideas.map((idea) => {
            const canModerate = idea.status === 'pending';
            return (
              <article
                key={idea.id}
                className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs text-zinc-500">
                      <span className="font-mono-tabular font-semibold text-zinc-800">
                        {idea.id}
                      </span>
                      {' · '}
                      <span>
                        {idea.userName} ({idea.telegramUsername})
                      </span>
                      {' · '}
                      <span className="font-semibold text-zinc-900">
                        {getIdeaStatusLabel(idea.status)}
                      </span>
                    </p>
                    <h3 className="font-display text-lg font-semibold text-zinc-950">
                      {idea.title}
                    </h3>
                  </div>

                  <div className="text-right">
                    <p className="text-[11px] text-zinc-500">Бюджет покупателя</p>
                    <p className="font-mono-tabular text-lg font-bold text-zinc-950">
                      {formatRub(idea.proposedPriceRub)}
                    </p>
                  </div>
                </div>

                <p className="text-sm text-zinc-700 bg-zinc-50 rounded-xl px-3.5 py-2.5 border border-zinc-200/80">
                  {idea.description}
                </p>

                {idea.status === 'counter_offered' && typeof idea.counterPriceRub === 'number' && (
                  <p className="text-xs font-medium text-amber-800">
                    Вы предложили встречную цену: {formatRub(idea.counterPriceRub)} — ожидаем ответа
                    покупателя.
                  </p>
                )}

                {canModerate && (
                  <div className="pt-2 border-t border-zinc-100 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label
                          htmlFor={`counter-price-${idea.id}`}
                          className="block text-xs font-medium text-zinc-700"
                        >
                          Своя цена автора (₽)
                        </label>
                        <input
                          id={`counter-price-${idea.id}`}
                          type="number"
                          min={200}
                          max={500000}
                          step={50}
                          value={counterPrices[idea.id] ?? String(idea.proposedPriceRub)}
                          onChange={(e) =>
                            setCounterPrices((prev) => ({
                              ...prev,
                              [idea.id]: e.target.value,
                            }))
                          }
                          className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 font-mono-tabular text-sm font-semibold"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor={`counter-comment-${idea.id}`}
                          className="block text-xs font-medium text-zinc-700"
                        >
                          Комментарий покупателю (необязательно)
                        </label>
                        <input
                          id={`counter-comment-${idea.id}`}
                          type="text"
                          value={comments[idea.id] ?? ''}
                          onChange={(e) =>
                            setComments((prev) => ({
                              ...prev,
                              [idea.id]: e.target.value,
                            }))
                          }
                          placeholder="Пояснение по срокам или цене"
                          className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 text-sm"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={busyId === idea.id}
                        onClick={() => handleAction(idea, 'approve')}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        Одобрить за {formatRub(idea.proposedPriceRub)}
                      </button>

                      <button
                        type="button"
                        disabled={busyId === idea.id}
                        onClick={() => handleAction(idea, 'counter')}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                      >
                        <Coins className="w-4 h-4" />
                        Предложить свою цену
                      </button>

                      <button
                        type="button"
                        disabled={busyId === idea.id}
                        onClick={() => handleAction(idea, 'reject')}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl hover:bg-red-100 disabled:opacity-60 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                        Отклонить
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
