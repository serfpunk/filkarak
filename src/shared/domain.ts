export const ORDER_EXECUTION_DAYS = 3;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type ServiceCategory = 'sign' | 'video' | 'review' | 'gaming';

export type OrderStatus =
  | 'awaiting_payment'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type IdeaStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'counter_offered'
  | 'counter_accepted'
  | 'counter_declined'
  | 'paid'
  | 'ordered';

export type PaymentMethodType = 'bank_card' | 'sbp';
export type PaymentProviderMode = 'disabled';

export interface CreatorProfile {
  name: string;
  handle: string;
  tagline: string;
  bio: string;
  avatarUrl: string;
  responseTimeLabel: string;
}

export interface ServiceItem {
  id: string;
  title: string;
  category: ServiceCategory;
  description: string;
  priceRub: number;
  executionDays: number;
  imageUrl: string;
  active: boolean;
  instructionsHint: string;
  createdAt: string;
}

export interface Order {
  id: string;
  userId: string;
  userName: string;
  telegramUsername: string;
  telegramChatId?: string;
  serviceId?: string;
  ideaId?: string;
  title: string;
  customInstructions: string;
  amountRub: number;
  paymentMethod?: PaymentMethodType;
  paymentStatus?: 'not_requested' | 'awaiting_confirmation' | 'paid' | 'refunded';
  acceptedAt?: string;
  executionDays?: number;
  paymentId?: string;
  paymentConfirmationUrl?: string;
  status: OrderStatus;
  createdAt: string;
  paidAt?: string;
  deadlineAt?: string;
  completedAt?: string;
  deliveryNote?: string;
  deliveryUrl?: string;
}

export interface CustomIdea {
  id: string;
  userId: string;
  userName: string;
  telegramUsername: string;
  telegramChatId?: string;
  title: string;
  description: string;
  proposedPriceRub: number;
  counterPriceRub?: number;
  authorComment?: string;
  status: IdeaStatus;
  linkedOrderId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  userName: string;
  senderRole: 'user' | 'admin';
  text: string;
  createdAt: string;
}

export interface BroadcastNotification {
  id: string;
  title: string;
  message: string;
  targetSegment: 'all' | 'buyers' | 'active_chat';
  buttonText?: string;
  deliveredInAppCount: number;
  deliveredTelegramCount: number;
  recipientIds?: string[];
  createdAt: string;
}

export interface CrmLogEntry {
  id: string;
  event: string;
  orderId?: string;
  ideaId?: string;
  summary: string;
  webhookStatus: 'not_configured' | 'sent' | 'failed';
  createdAt: string;
}

export function formatRub(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${new Intl.NumberFormat('ru-RU').format(safe)} ₽`;
}

export function calculateDeadlineIso(
  paidAtIso: string,
  days: number = ORDER_EXECUTION_DAYS
): string {
  const baseMs = Date.parse(paidAtIso);
  if (Number.isNaN(baseMs)) {
    throw new Error('Некорректная дата оплаты');
  }
  const safeDays = Math.max(1, Math.min(30, Math.round(days)));
  return new Date(baseMs + safeDays * MS_PER_DAY).toISOString();
}

export interface DeadlineInfo {
  remainingMs: number;
  label: string;
  isUrgent: boolean;
  isOverdue: boolean;
  progressPercent: number;
}

export function getDeadlineStatus(
  deadlineIso: string | undefined,
  status: OrderStatus,
  nowMs: number = Date.now(),
  totalDays: number = ORDER_EXECUTION_DAYS
): DeadlineInfo {
  if (status === 'completed') {
    return {
      remainingMs: 0,
      label: 'Выполнено',
      isUrgent: false,
      isOverdue: false,
      progressPercent: 100,
    };
  }
  if (status === 'cancelled') {
    return {
      remainingMs: 0,
      label: 'Отменён',
      isUrgent: false,
      isOverdue: false,
      progressPercent: 0,
    };
  }
  if (status === 'awaiting_payment' || !deadlineIso) {
    return {
      remainingMs: totalDays * MS_PER_DAY,
      label: `Таймер ${totalDays} дня запустится после оплаты`,
      isUrgent: false,
      isOverdue: false,
      progressPercent: 0,
    };
  }

  const deadlineMs = Date.parse(deadlineIso);
  if (Number.isNaN(deadlineMs)) {
    return {
      remainingMs: 0,
      label: 'Срок не задан',
      isUrgent: false,
      isOverdue: false,
      progressPercent: 0,
    };
  }

  const totalMs = Math.max(MS_PER_DAY, totalDays * MS_PER_DAY);
  const remainingMs = deadlineMs - nowMs;

  if (remainingMs <= 0) {
    const overdueHours = Math.max(1, Math.floor(Math.abs(remainingMs) / (60 * 60 * 1000)));
    return {
      remainingMs: 0,
      label: `Просрочено на ${overdueHours} ч`,
      isUrgent: true,
      isOverdue: true,
      progressPercent: 100,
    };
  }

  const elapsedMs = Math.max(0, totalMs - remainingMs);
  const progressPercent = Math.min(99, Math.max(2, Math.round((elapsedMs / totalMs) * 100)));
  const totalMinutes = Math.floor(remainingMs / (60 * 1000));
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;

  let label = '';
  if (days > 0) {
    label = `Осталось ${days}д ${hours}ч ${minutes}м`;
  } else if (hours > 0) {
    label = `Осталось ${hours}ч ${minutes}м`;
  } else {
    label = `Осталось ${Math.max(1, minutes)}м`;
  }

  return {
    remainingMs,
    label,
    isUrgent: remainingMs < MS_PER_DAY,
    isOverdue: false,
    progressPercent,
  };
}

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus
): boolean {
  if (from === to) return false;
  const allowed: Record<OrderStatus, OrderStatus[]> = {
    awaiting_payment: ['in_progress', 'cancelled'],
    in_progress: ['completed', 'cancelled'],
    completed: [],
    cancelled: [],
  };
  return allowed[from].includes(to);
}

export function canTransitionIdeaStatus(
  from: IdeaStatus,
  to: IdeaStatus
): boolean {
  if (from === to) return false;
  const allowed: Record<IdeaStatus, IdeaStatus[]> = {
    pending: ['approved', 'rejected', 'counter_offered'],
    counter_offered: ['counter_accepted', 'counter_declined', 'rejected'],
    approved: ['paid', 'ordered'],
    counter_accepted: ['paid', 'ordered'],
    counter_declined: [],
    rejected: [],
    paid: [],
    ordered: [],
  };
  return allowed[from].includes(to);
}

export interface ValidationResult<T> {
  ok: boolean;
  error?: string;
  data?: T;
}

export function validateServiceInput(input: {
  title?: unknown;
  category?: unknown;
  description?: unknown;
  priceRub?: unknown;
  executionDays?: unknown;
  instructionsHint?: unknown;
}): ValidationResult<{
  title: string;
  category: ServiceCategory;
  description: string;
  priceRub: number;
  executionDays: number;
  instructionsHint: string;
}> {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  const instructionsHint =
    typeof input.instructionsHint === 'string' ? input.instructionsHint.trim() : '';
  const category = input.category as ServiceCategory;
  const validCategories: ServiceCategory[] = ['sign', 'video', 'review', 'gaming'];
  const priceRub = Number(input.priceRub);
  const executionDays = input.executionDays === undefined ? ORDER_EXECUTION_DAYS : Number(input.executionDays);

  if (title.length < 3 || title.length > 80) {
    return { ok: false, error: 'Название услуги должно быть от 3 до 80 символов' };
  }
  if (!validCategories.includes(category)) {
    return { ok: false, error: 'Выберите корректную категорию услуги' };
  }
  if (description.length < 10 || description.length > 500) {
    return { ok: false, error: 'Описание должно быть от 10 до 500 символов' };
  }
  if (!Number.isFinite(priceRub) || priceRub < 100 || priceRub > 500000) {
    return { ok: false, error: 'Цена должна быть от 100 ₽ до 500 000 ₽' };
  }
  if (!Number.isFinite(executionDays) || executionDays < 1 || executionDays > 14) {
    return { ok: false, error: 'Срок выполнения должен быть от 1 до 14 дней' };
  }

  return {
    ok: true,
    data: {
      title,
      category,
      description,
      priceRub: Math.round(priceRub),
      executionDays: Math.round(executionDays),
      instructionsHint: instructionsHint || 'Укажите никнейм и пожелания к заказу',
    },
  };
}

export function validateOrderInput(input: {
  customInstructions?: unknown;
  paymentMethod?: unknown;
}): ValidationResult<{
  customInstructions: string;
  paymentMethod: PaymentMethodType;
}> {
  const customInstructions =
    typeof input.customInstructions === 'string' ? input.customInstructions.trim() : '';
  const paymentMethod = input.paymentMethod === 'sbp' ? 'sbp' : 'bank_card';

  if (customInstructions.length < 2 || customInstructions.length > 600) {
    return {
      ok: false,
      error: 'Укажите пожелания или текст для сигны (от 2 до 600 символов)',
    };
  }
  return {
    ok: true,
    data: {
      customInstructions,
      paymentMethod,
    },
  };
}

export function validateIdeaInput(input: {
  title?: unknown;
  description?: unknown;
  proposedPriceRub?: unknown;
}): ValidationResult<{
  title: string;
  description: string;
  proposedPriceRub: number;
}> {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  const proposedPriceRub = Number(input.proposedPriceRub);

  if (title.length < 4 || title.length > 100) {
    return { ok: false, error: 'Название идеи должно быть от 4 до 100 символов' };
  }
  if (description.length < 10 || description.length > 800) {
    return { ok: false, error: 'Опишите идею подробнее (от 10 до 800 символов)' };
  }
  if (!Number.isFinite(proposedPriceRub) || proposedPriceRub < 200 || proposedPriceRub > 300000) {
    return { ok: false, error: 'Предлагаемый бюджет должен быть от 200 ₽ до 300 000 ₽' };
  }

  return {
    ok: true,
    data: {
      title,
      description,
      proposedPriceRub: Math.round(proposedPriceRub),
    },
  };
}

export function validateCounterOfferInput(input: {
  counterPriceRub?: unknown;
  authorComment?: unknown;
}): ValidationResult<{
  counterPriceRub: number;
  authorComment: string;
}> {
  const counterPriceRub = Number(input.counterPriceRub);
  const authorComment =
    typeof input.authorComment === 'string' ? input.authorComment.trim() : '';

  if (!Number.isFinite(counterPriceRub) || counterPriceRub < 200 || counterPriceRub > 500000) {
    return { ok: false, error: 'Укажите встречную цену от 200 ₽ до 500 000 ₽' };
  }
  if (authorComment.length > 400) {
    return { ok: false, error: 'Комментарий автора не должен превышать 400 символов' };
  }

  return {
    ok: true,
    data: {
      counterPriceRub: Math.round(counterPriceRub),
      authorComment,
    },
  };
}

export function getCategoryLabel(category: ServiceCategory): string {
  const labels: Record<ServiceCategory, string> = {
    sign: 'Сигна',
    video: 'Видео-привет',
    review: 'Разбор',
    gaming: 'Совместная игра',
  };
  return labels[category] || 'Услуга';
}

export function getOrderStatusLabel(status: OrderStatus): string {
  const labels: Record<OrderStatus, string> = {
    awaiting_payment: 'Ожидает оплаты',
    in_progress: 'В работе',
    completed: 'Выполнено',
    cancelled: 'Отменён',
  };
  return labels[status];
}

export function getIdeaStatusLabel(status: IdeaStatus): string {
  const labels: Record<IdeaStatus, string> = {
    pending: 'На рассмотрении',
    approved: 'Одобрено автором',
    rejected: 'Отклонено',
    counter_offered: 'Встречная цена автора',
    counter_accepted: 'Цена согласована',
    counter_declined: 'Покупатель отклонил цену',
    paid: 'Оплачено и в работе',
    ordered: 'Оформлено без оплаты',
  };
  return labels[status];
}
