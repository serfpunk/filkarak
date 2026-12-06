import { useState } from 'react';
import { Check, Coins, Send, X } from 'lucide-react';
import {
  CustomIdea,
  formatRub,
  getIdeaStatusLabel,
  PaymentMethodType,
} from '../shared/domain';

interface IdeasViewProps {
  ideas: CustomIdea[];
  onSubmitIdea: (payload: {
    title: string;
    description: string;
    proposedPriceRub: number;
  }) => Promise<void>;
  paymentsDeferred?: boolean;
  onRespondToIdea: (
    ideaId: string,
    action: 'accept' | 'decline' | 'pay_approved',
    paymentMethod?: PaymentMethodType
  ) => Promise<void>;
}

export function IdeasView({
  ideas,
  onSubmitIdea,
  onRespondToIdea,
  paymentsDeferred = false,
}: IdeasViewProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [proposedPriceRub, setProposedPriceRub] = useState('1500');
  const [submitting, setSubmitting] = useState(false);
  const [busyIdeaId, setBusyIdeaId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      await onSubmitIdea({
        title,
        description,
        proposedPriceRub: Number(proposedPriceRub),
      });
      setTitle('');
      setDescription('');
      setProposedPriceRub('1500');
      setSuccessMsg('Идея отправлена автору! Вы получите ответ здесь и в уведомлениях.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить идею');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async (
    ideaId: string,
    action: 'accept' | 'decline' | 'pay_approved'
  ) => {
    setError('');
    setBusyIdeaId(ideaId);
    try {
      await onRespondToIdea(ideaId, action, 'bank_card');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось обработать действие');
    } finally {
      setBusyIdeaId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-24 md:pb-12">
      {/* Propose Idea Form */}
      <section className="lg:col-span-5">
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 space-y-5 sticky top-20">
          <div>
            <h1 className="font-display text-2xl font-bold text-zinc-950">
              Предложить свою идею
            </h1>
            <p className="text-sm text-zinc-600 mt-1 leading-relaxed">
              Опишите задачу для автора и укажите бюджет. Автор может одобрить вашу сумму,
              отклонить заявку или предложить свою встречную цену.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              {successMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="idea-title" className="block text-sm font-medium text-zinc-900">
                Название идеи
              </label>
              <input
                id="idea-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Например: Сигна с виниловой пластинкой"
                className="w-full min-h-[44px] rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="idea-desc" className="block text-sm font-medium text-zinc-900">
                Подробное описание
              </label>
              <textarea
                id="idea-desc"
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Что нужно сделать, формат фото/видео, текст или особые пожелания..."
                className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="idea-price" className="block text-sm font-medium text-zinc-900">
                Предлагаемая сумма (₽)
              </label>
              <div className="relative">
                <input
                  id="idea-price"
                  type="number"
                  min={200}
                  max={300000}
                  step={50}
                  required
                  value={proposedPriceRub}
                  onChange={(e) => setProposedPriceRub(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-zinc-300 bg-white pl-3.5 pr-10 py-2 font-mono-tabular text-sm font-semibold text-zinc-950 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
                />
                <Coins className="w-4 h-4 text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Отправка...' : 'Отправить идею автору'}
            </button>
          </form>
        </div>
      </section>

      {/* Submitted Ideas List */}
      <section className="lg:col-span-7 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl font-bold text-zinc-950">Мои предложения</h2>
          <span className="font-mono-tabular text-xs font-medium text-zinc-500">
            Заявок: {ideas.length}
          </span>
        </div>

        {ideas.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-600">
            Вы ещё не предлагали индивидуальных идей. Заполните форму слева!
          </div>
        ) : (
          <div className="space-y-4">
            {ideas.map((idea) => {
              const statusTone =
                idea.status === 'approved' || idea.status === 'ordered' || idea.status === 'paid' || idea.status === 'counter_accepted'
                  ? 'text-emerald-700'
                  : idea.status === 'counter_offered'
                  ? 'text-amber-700'
                  : idea.status === 'rejected' || idea.status === 'counter_declined'
                  ? 'text-red-600'
                  : 'text-blue-700';

              return (
                <article
                  key={idea.id}
                  className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs text-zinc-500">
                        <span className="font-mono-tabular font-medium text-zinc-700">
                          {idea.id}
                        </span>
                        {' · '}
                        <span className={`font-semibold ${statusTone}`}>
                          {getIdeaStatusLabel(idea.status)}
                        </span>
                      </p>
                      <h3 className="font-display text-lg font-semibold text-zinc-950">
                        {idea.title}
                      </h3>
                    </div>

                    <div className="text-right">
                      <p className="text-[11px] text-zinc-500">Ваш бюджет</p>
                      <p className="font-mono-tabular text-base font-bold text-zinc-950">
                        {formatRub(idea.proposedPriceRub)}
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-zinc-700 leading-relaxed">{idea.description}</p>

                  {idea.authorComment && (
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3.5 text-xs text-zinc-700 space-y-1">
                      <p className="font-semibold text-zinc-900">Комментарий автора:</p>
                      <p>{idea.authorComment}</p>
                    </div>
                  )}

                  {/* Counter-offer negotiation block */}
                  {idea.status === 'counter_offered' && typeof idea.counterPriceRub === 'number' && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-amber-900">
                          Автор предложил свою стоимость выполнения:
                        </span>
                        <span className="font-mono-tabular text-lg font-bold text-amber-950">
                          {formatRub(idea.counterPriceRub)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={busyIdeaId === idea.id}
                          onClick={() => handleAction(idea.id, 'accept')}
                          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Check className="w-4 h-4" />
                          {paymentsDeferred ? 'Согласиться и оформить' : 'Согласиться и оплатить'}{' '}
                          {formatRub(idea.counterPriceRub)}
                        </button>

                        <button
                          type="button"
                          disabled={busyIdeaId === idea.id}
                          onClick={() => handleAction(idea.id, 'decline')}
                          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-zinc-700 bg-white border border-zinc-300 rounded-xl hover:bg-zinc-100 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <X className="w-4 h-4" />
                          Отклонить цену
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Approved at user's proposed price */}
                  {(idea.status === 'approved' || idea.status === 'counter_accepted') && (
                    <div className="flex items-center justify-between gap-4 pt-1 border-t border-zinc-100">
                      <span className="text-xs text-zinc-600">
                        {paymentsDeferred
                          ? 'После оформления запустится таймер выполнения на 3 дня'
                          : 'После оплаты запустится таймер выполнения на 3 дня'}
                      </span>
                      <button
                        type="button"
                        disabled={busyIdeaId === idea.id}
                        onClick={() => handleAction(idea.id, 'pay_approved')}
                        className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {paymentsDeferred ? 'Оформить' : 'Оплатить'}{' '}
                        {formatRub(
                          idea.status === 'counter_accepted' && idea.counterPriceRub
                            ? idea.counterPriceRub
                            : idea.proposedPriceRub
                        )}
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
