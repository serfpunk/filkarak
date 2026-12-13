import { useState } from 'react';
import { isTributeTestService } from '../lib/tributeTest';
import { ArrowRight, Bell, Clock, ShieldCheck, Sparkles } from 'lucide-react';
import {
  BroadcastNotification,
  CreatorProfile,
  formatRub,
  getCategoryLabel,
  ServiceCategory,
  ServiceItem,
} from '../shared/domain';

interface CatalogViewProps {
  creatorProfile: CreatorProfile;
  services: ServiceItem[];
  latestBroadcast?: BroadcastNotification;
  paymentsDeferred?: boolean;
  onOrderService: (service: ServiceItem) => void;
  onOpenIdeas: () => void;
  onOpenOrders: () => void;
}

export function CatalogView({
  creatorProfile,
  services,
  latestBroadcast,
  paymentsDeferred = false,
  onOrderService,
  onOpenIdeas,
  onOpenOrders,
}: CatalogViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | ServiceCategory>('all');
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const hasTributeTest = services.some(isTributeTestService);

  const categories: { id: 'all' | ServiceCategory; label: string }[] = [
    { id: 'all', label: 'Все услуги' },
    { id: 'sign', label: 'Сигны' },
    { id: 'video', label: 'Видео-приветы' },
    { id: 'review', label: 'Разборы' },
  ];

  const filtered =
    categoryFilter === 'all'
      ? services
      : services.filter((s) => s.category === categoryFilter);

  return (
    <div className="space-y-10 pb-24 md:pb-12">
      {/* Slim announcement strip if a broadcast exists */}
      {latestBroadcast && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <Bell className="w-4 h-4 text-blue-700 shrink-0 mt-0.5 sm:mt-0" />
            <p className="text-zinc-700 truncate">
              <span className="font-semibold text-zinc-900">{latestBroadcast.title}</span>
              {' — '}
              <span>{latestBroadcast.message}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenOrders}
            className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
          >
            Все уведомления
          </button>
        </div>
      )}

      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-white p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <p className="text-xs font-medium text-zinc-500">
              {creatorProfile.handle} · Telegram Mini App · {creatorProfile.responseTimeLabel}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-zinc-950 text-balance max-w-2xl">
              {creatorProfile.name}: {creatorProfile.tagline}
            </h1>
            <p className="text-base leading-relaxed text-zinc-600 max-w-[65ch]">
              {creatorProfile.bio}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href="#services-grid"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              Выбрать сигну или услугу
              <ArrowRight className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={onOpenIdeas}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-zinc-900 bg-zinc-100 rounded-xl hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Предложить свою идею
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-zinc-900 overflow-hidden min-h-[260px] relative">
          {!imgErrors['hero'] ? (
            <img
              src={creatorProfile.avatarUrl}
              alt={creatorProfile.name}
              referrerPolicy="no-referrer"
              onError={() => setImgErrors((prev) => ({ ...prev, hero: true }))}
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
          ) : (
            <div className="w-full h-full min-h-[260px] flex items-center justify-center bg-zinc-800 text-zinc-200 p-6">
              <span className="font-display text-xl font-semibold">{creatorProfile.name}</span>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-5 text-white">
            <p className="text-sm font-semibold">{creatorProfile.name}</p>
            <p className="text-xs text-zinc-200">
              {hasTributeTest ? 'Оплата тестовой сигны — через Tribute' : 'Заказы оформляются без оплаты'}
            </p>
          </div>
        </div>
      </section>

      {/* Full-width 3-column Trust / Guarantees strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 flex items-start gap-3.5">
          <Clock className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Срок выполнения</h2>
            <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
              {hasTributeTest ? 'Для тестовой сигны срок указан в Tribute; для остальных заказов таймер начинается после оформления.' : 'Срок указан в карточке каждой услуги. Таймер начинается после оформления.'}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 flex items-start gap-3.5">
          <ShieldCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">
              {hasTributeTest ? 'Оплата тестовой сигны' : 'Оплата пока не подключена'}
            </h2>
            <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
              {hasTributeTest ? 'Тестовая сигна оплачивается на странице Tribute. Остальные заказы оформляются без оплаты.' : 'Сейчас заказ оформляется без списания денег. Оплату подключим позже.'}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5 flex items-start gap-3.5">
          <Sparkles className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-zinc-900">Своя идея и бюджет</h2>
            <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
              Предложите нестандартную задачу и цену: автор одобрит её или назовёт встречную стоимость.
            </p>
          </div>
        </div>
      </section>

      {/* Services Catalog */}
      <section id="services-grid" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-zinc-950">Каталог сигн и услуг</h2>
            <p className="text-sm text-zinc-500 mt-0.5">
              {hasTributeTest ? 'Выберите формат и ознакомьтесь с условиями оформления' : 'Выберите формат и укажите пожелания при оформлении'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Фильтр категорий"
            className="flex items-center gap-1 p-1 bg-zinc-200/70 rounded-xl overflow-x-auto"
          >
            {categories.map((cat) => {
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center">
            <p className="text-sm text-zinc-600">В этой категории пока нет активных услуг.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((service) => (
              <article
                key={service.id}
                className="rounded-2xl border border-zinc-200 bg-white overflow-hidden flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div>
                  <div className="aspect-[4/3] bg-zinc-100 overflow-hidden">
                    {!imgErrors[service.id] ? (
                      <img
                        src={service.imageUrl}
                        alt={service.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setImgErrors((prev) => ({ ...prev, [service.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-zinc-200 text-zinc-600 px-4 text-center text-sm font-medium">
                        {service.title}
                      </div>
                    )}
                  </div>

                  <div className="p-5 space-y-2.5">
                    <p className="text-xs text-zinc-500">
                      {getCategoryLabel(service.category)} · До {isTributeTestService(service) ? 2 : service.executionDays} дней
                    </p>
                    <h3 className="font-display text-lg font-semibold text-zinc-950 leading-snug">
                      {service.title}
                    </h3>
                    <p className="text-sm text-zinc-600 leading-relaxed line-clamp-3">
                      {service.description}
                    </p>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 border-t border-zinc-100 flex items-center justify-between gap-4">
                  <span className="font-mono-tabular text-base font-semibold text-zinc-950">
                    {formatRub(service.priceRub)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOrderService(service)}
                    disabled={!isTributeTestService(service)}
                    aria-label={isTributeTestService(service) ? `Заказать ${service.title}` : `Оформление ${service.title} недоступно: оплата не подключена`}
                    className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-zinc-900 rounded-xl hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:bg-zinc-400 disabled:cursor-not-allowed"
                  >
                    {isTributeTestService(service) ? 'Заказать' : 'Оплата не подключена'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
