import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  CreatorProfile,
  formatRub,
  getCategoryLabel,
  ServiceCategory,
  ServiceItem,
} from '../../shared/domain';

interface AdminCmsPanelProps {
  creatorProfile: CreatorProfile;
  services: ServiceItem[];
  onCreateService: (payload: {
    title: string;
    category: ServiceCategory;
    description: string;
    priceRub: number;
    executionDays: number;
    instructionsHint: string;
    imageUrl: string;
  }) => Promise<void>;
  onToggleService: (serviceId: string, active: boolean) => Promise<void>;
  onDeleteService: (serviceId: string) => Promise<void>;
  onUpdateProfile: (payload: Partial<CreatorProfile>) => Promise<void>;
}

const IMAGE_PRESETS = [
  {
    label: 'Фото Polaroid (Сигна)',
    url: '/src/assets/images/service_sign_polaroid_1796570317047.jpg',
  },
  {
    label: 'Каллиграфия под лампой',
    url: '/src/assets/images/service_sign_neon_1796570317822.jpg',
  },
  {
    label: 'Студийная камера (Видео)',
    url: '/src/assets/images/service_video_greeting_1796570317435.jpg',
  },
  {
    label: 'Разбор / Ноутбук',
    url: '/src/assets/images/service_profile_review_1796570317581.jpg',
  },
];

export function AdminCmsPanel({
  creatorProfile,
  services,
  onCreateService,
  onToggleService,
  onDeleteService,
  onUpdateProfile,
}: AdminCmsPanelProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ServiceCategory>('sign');
  const [description, setDescription] = useState('');
  const [priceRub, setPriceRub] = useState('1990');
  const [instructionsHint, setInstructionsHint] = useState('');
  const [imageUrl, setImageUrl] = useState(IMAGE_PRESETS[0].url);

  const [profName, setProfName] = useState(creatorProfile.name);
  const [profHandle, setProfHandle] = useState(creatorProfile.handle);
  const [profTagline, setProfTagline] = useState(creatorProfile.tagline);
  const [profBio, setProfBio] = useState(creatorProfile.bio);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    setBusy(true);
    try {
      await onCreateService({
        title,
        category,
        description,
        priceRub: Number(priceRub),
        executionDays: 3,
        instructionsHint: instructionsHint || 'Напишите никнейм и пожелания',
        imageUrl,
      });
      setTitle('');
      setDescription('');
      setInstructionsHint('');
      setMsg('Новая услуга добавлена в каталог Mini App');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка добавления услуги');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    setBusy(true);
    try {
      await onUpdateProfile({
        name: profName,
        handle: profHandle,
        tagline: profTagline,
        bio: profBio,
      });
      setMsg('Профиль блогера обновлён');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка обновления профиля');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {msg}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Add Service Form */}
        <form
          onSubmit={handleAddService}
          className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-white p-5 space-y-4"
        >
          <h2 className="font-display text-lg font-bold text-zinc-950">
            Добавить услугу или сигну
          </h2>

          <div className="space-y-1.5">
            <label htmlFor="cms-srv-title" className="block text-xs font-medium text-zinc-700">
              Название
            </label>
            <input
              id="cms-srv-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например: Именная сигна с автографом"
              className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="cms-srv-cat" className="block text-xs font-medium text-zinc-700">
                Категория
              </label>
              <select
                id="cms-srv-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as ServiceCategory)}
                className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 text-sm bg-white"
              >
                <option value="sign">Сигна</option>
                <option value="video">Видео-привет</option>
                <option value="review">Разбор</option>
                <option value="gaming">Совместная игра</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="cms-srv-price" className="block text-xs font-medium text-zinc-700">
                Цена (₽)
              </label>
              <input
                id="cms-srv-price"
                type="number"
                min={100}
                required
                value={priceRub}
                onChange={(e) => setPriceRub(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 font-mono-tabular text-sm font-semibold"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cms-srv-img" className="block text-xs font-medium text-zinc-700">
              Обложка карточки
            </label>
            <select
              id="cms-srv-img"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 text-sm bg-white"
            >
              {IMAGE_PRESETS.map((preset) => (
                <option key={preset.url} value={preset.url}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cms-srv-desc" className="block text-xs font-medium text-zinc-700">
              Описание
            </label>
            <textarea
              id="cms-srv-desc"
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Подробности формата, разрешение, особенности..."
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Опубликовать в каталоге
          </button>
        </form>

        {/* Existing Services + Creator Profile */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-zinc-950">
              Управление каталогом ({services.length})
            </h2>
            <div className="divide-y divide-zinc-100">
              {services.map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-900 truncate">{s.title}</p>
                    <p className="text-xs text-zinc-500">
                      {getCategoryLabel(s.category)} ·{' '}
                      <span className="font-mono-tabular">{formatRub(s.priceRub)}</span> ·{' '}
                      {s.active ? 'Активна' : 'Скрыта'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleService(s.id, !s.active)}
                      className="min-h-[36px] px-3 py-1 text-xs font-medium border border-zinc-300 rounded-lg hover:bg-zinc-50 cursor-pointer"
                    >
                      {s.active ? 'Скрыть' : 'Показать'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Удалить ${s.title}`}
                      onClick={() => onDeleteService(s.id)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center text-red-600 border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-zinc-950">
              Профиль автора в Mini App
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="prof-name" className="block text-xs font-medium text-zinc-700">
                  Имя блогера
                </label>
                <input
                  id="prof-name"
                  type="text"
                  value={profName}
                  onChange={(e) => setProfName(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="prof-handle" className="block text-xs font-medium text-zinc-700">
                  Ник в Telegram
                </label>
                <input
                  id="prof-handle"
                  type="text"
                  value={profHandle}
                  onChange={(e) => setProfHandle(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 text-sm"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="prof-tagline" className="block text-xs font-medium text-zinc-700">
                Заголовок витрины
              </label>
              <input
                id="prof-tagline"
                type="text"
                value={profTagline}
                onChange={(e) => setProfTagline(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-zinc-300 px-3 text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="prof-bio" className="block text-xs font-medium text-zinc-700">
                Описание студии
              </label>
              <textarea
                id="prof-bio"
                rows={2}
                value={profBio}
                onChange={(e) => setProfBio(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-zinc-900 rounded-xl hover:bg-zinc-800 cursor-pointer"
            >
              Сохранить профиль
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
