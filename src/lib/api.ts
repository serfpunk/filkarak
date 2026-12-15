import type {
  BroadcastNotification,
  ChatMessage,
  CreatorProfile,
  CrmLogEntry,
  CustomIdea,
  Order,
  PaymentMethodType,
  PaymentProviderMode,
  ServiceItem,
} from '../shared/domain';

export interface CustomerSession {
  userId: string;
  userName: string;
  telegramUsername: string;
  verifiedByTelegram: boolean;
}

export interface BootstrapPayload {
  customer: CustomerSession;
  creatorProfile: CreatorProfile;
  services: ServiceItem[];
  orders: Order[];
  ideas: CustomIdea[];
  messages: ChatMessage[];
  broadcasts: BroadcastNotification[];
  paymentConfig: {
    mode: PaymentProviderMode;
  };
  telegramConfig: {
    botTokenConfigured: boolean;
    appUrl: string;
  };
  adminAuthStatus: {
    hasEnvPassword: boolean;
    isClaimed: boolean;
    requiresSetup: boolean;
  };
}

export interface AdminDashboardPayload {
  creatorProfile: CreatorProfile;
  services: ServiceItem[];
  orders: Order[];
  ideas: CustomIdea[];
  messages: ChatMessage[];
  broadcasts: BroadcastNotification[];
  crmLogs: CrmLogEntry[];
  telegramNoticeCounts: { pending: number; failed: number; adminsConfigured: boolean; failedNotices: Array<{id: string; chatId: string}> };
  crmWebhookUrl: string;
  telegramUsersCount: number;
  telegramUsers: {
    userId: string;
    userName: string;
    telegramUsername: string;
    chatId?: string;
    lastSeenAt: string;
  }[];
  paymentConfig: {
    mode: PaymentProviderMode;
  };
  telegramConfig: {
    botTokenConfigured: boolean;
    appUrl: string;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        initDataUnsafe?: {
          user?: {
            id: number;
            first_name?: string;
            last_name?: string;
            username?: string;
          };
        };
        ready?: () => void;
        expand?: () => void;
        openLink?: (url: string) => void;
        openTelegramLink?: (url: string) => void;
      };
    };
  }
}

export function getTelegramContext(): {
  initData: string;
  userId: string;
  userName: string;
  telegramUsername: string;
} {
  const tg = window.Telegram?.WebApp;
  if (tg?.initData && tg.initDataUnsafe?.user) {
    const u = tg.initDataUnsafe.user;
    return {
      initData: tg.initData,
      userId: `tg_${u.id}`,
      userName: [u.first_name, u.last_name].filter(Boolean).join(' ') || 'Пользователь',
      telegramUsername: u.username ? `@${u.username}` : `id:${u.id}`,
    };
  }
  return {
    initData: '',
    userId: 'local_preview',
    userName: 'Локальный просмотр',
    telegramUsername: '@local_preview',
  };
}

function buildCustomerHeaders(overrideUser?: {
  userId: string;
  userName: string;
  telegramUsername: string;
}): Record<string, string> {
  const ctx = getTelegramContext();
  const userId = overrideUser?.userId || ctx.userId;
  const userName = overrideUser?.userName || ctx.userName;
  const telegramUsername = overrideUser?.telegramUsername || ctx.telegramUsername;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-user-id': userId,
    'x-user-name': encodeURIComponent(userName),
    'x-user-handle': encodeURIComponent(telegramUsername),
  };
  if (ctx.initData) {
    headers['x-telegram-init-data'] = ctx.initData;
  }
  return headers;
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  adminToken?: string | null,
  overrideUser?: { userId: string; userName: string; telegramUsername: string }
): Promise<T> {
  const baseHeaders = buildCustomerHeaders(overrideUser);
  if (adminToken) {
    baseHeaders['Authorization'] = `Bearer ${adminToken}`;
  }
  const mergedHeaders = {
    ...baseHeaders,
    ...(options.headers as Record<string, string> | undefined),
  };

  const res = await fetch(url, {
    ...options,
    headers: mergedHeaders,
  });

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Ошибка сервера (${res.status})`);
  }
  return data;
}

export const api = {
  bootstrap: (user?: { userId: string; userName: string; telegramUsername: string }) =>
    apiRequest<BootstrapPayload>('/api/bootstrap', { method: 'GET' }, null, user),

  createOrder: (
    payload: {
      serviceId: string;
      customInstructions: string;
      paymentMethod: PaymentMethodType;
    },
    user?: { userId: string; userName: string; telegramUsername: string }
  ) =>
    apiRequest<{ order: Order; paymentMode: PaymentProviderMode }>(
      '/api/orders',
      { method: 'POST', body: JSON.stringify(payload) },
      null,
      user
    ),

  confirmSandboxPayment: (
    orderId: string,
    user?: { userId: string; userName: string; telegramUsername: string }
  ) =>
    apiRequest<{ order: Order }>(
      '/api/payments/sandbox-confirm',
      { method: 'POST', body: JSON.stringify({ orderId }) },
      null,
      user
    ),

  submitIdea: (
    payload: {
      title: string;
      description: string;
      proposedPriceRub: number;
    },
    user?: { userId: string; userName: string; telegramUsername: string }
  ) =>
    apiRequest<{ idea: CustomIdea }>(
      '/api/ideas',
      { method: 'POST', body: JSON.stringify(payload) },
      null,
      user
    ),

  respondToIdea: (
    ideaId: string,
    payload: { action: 'accept' | 'decline' | 'pay_approved'; paymentMethod?: PaymentMethodType },
    user?: { userId: string; userName: string; telegramUsername: string }
  ) =>
    apiRequest<{ idea: CustomIdea; order?: Order; paymentMode?: PaymentProviderMode }>(
      `/api/ideas/${encodeURIComponent(ideaId)}/respond-counter`,
      { method: 'POST', body: JSON.stringify(payload) },
      null,
      user
    ),

  sendSupportMessage: (
    text: string,
    user?: { userId: string; userName: string; telegramUsername: string }
  ) =>
    apiRequest<{ message: ChatMessage }>(
      '/api/chat/messages',
      { method: 'POST', body: JSON.stringify({ text }) },
      null,
      user
    ),

  claimAdminPassword: (password: string) =>
    apiRequest<{ token: string }>('/api/admin/claim', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  loginAdmin: (password: string) =>
    apiRequest<{ token: string }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  checkTributeProduct: (token: string) =>
    apiRequest<{ kind: 'found' | 'not_found' | 'unavailable' | 'not_configured'; id?: string; name?: string; acceptsCards?: boolean | null; configured?: boolean; truncated?: boolean }>('/api/admin/tribute/check-product', { method: 'POST' }, token),

  testAdminNotifications: (token: string) =>
    apiRequest<{ queued: number }>('/api/admin/notifications/test', { method: 'POST' }, token),

  retryTelegramNotice: (token: string, id: string) =>
    apiRequest<{ ok: boolean }>(`/api/admin/notifications/${encodeURIComponent(id)}/retry`, { method: 'POST' }, token),

  fetchAdminDashboard: (token: string) =>
    apiRequest<AdminDashboardPayload>('/api/admin/dashboard', { method: 'GET' }, token),

  prepareDelivery: (token: string, orderId: string) =>
    apiRequest<{ attemptId: string }>(`/api/admin/orders/${encodeURIComponent(orderId)}/prepare-delivery`, { method: 'POST' }, token),
  deliverMedia: (token: string, orderId: string, kind: 'photo' | 'video' | 'video_note', file: File, attemptId: string) =>
    apiRequest<{ ok: boolean; order?: Order; error?: string }>(`/api/admin/orders/${encodeURIComponent(orderId)}/deliver-media`,
      { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream', 'x-delivery-kind': kind, 'x-delivery-attempt': attemptId } }, token),
  reviewDelivery: (token: string, orderId: string, decision: 'received' | 'not_received') =>
    apiRequest<{ order: Order }>(`/api/admin/orders/${encodeURIComponent(orderId)}/review-delivery`, { method: 'POST', body: JSON.stringify({ decision }) }, token),

  confirmTributePayment: (token: string, orderId: string, purchaseId: string, paidAt: string) =>
    apiRequest<{ order: Order }>(`/api/admin/orders/${encodeURIComponent(orderId)}/confirm-tribute`,
      { method: 'POST', body: JSON.stringify({ purchaseId, paidAt }) }, token),

  updateAdminOrder: (
    token: string,
    orderId: string,
    payload: { status?: Order['status']; deliveryNote?: string; deliveryUrl?: string }
  ) =>
    apiRequest<{ order: Order }>(
      `/api/admin/orders/${encodeURIComponent(orderId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    ),

  moderateIdea: (
    token: string,
    ideaId: string,
    payload: {
      decision: 'approve' | 'reject' | 'counter';
      counterPriceRub?: number;
      authorComment?: string;
    }
  ) =>
    apiRequest<{ idea: CustomIdea }>(
      `/api/admin/ideas/${encodeURIComponent(ideaId)}/moderate`,
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  createService: (
    token: string,
    payload: {
      title: string;
      category: string;
      description: string;
      priceRub: number;
      executionDays: number;
      instructionsHint: string;
      imageUrl: string;
    }
  ) =>
    apiRequest<{ service: ServiceItem }>(
      '/api/admin/services',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  updateService: (
    token: string,
    serviceId: string,
    payload: Partial<ServiceItem>
  ) =>
    apiRequest<{ service: ServiceItem }>(
      `/api/admin/services/${encodeURIComponent(serviceId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    ),

  deleteService: (token: string, serviceId: string) =>
    apiRequest<{ ok: boolean }>(
      `/api/admin/services/${encodeURIComponent(serviceId)}`,
      { method: 'DELETE' },
      token
    ),

  updateProfile: (
    token: string,
    payload: Partial<CreatorProfile>
  ) =>
    apiRequest<{ creatorProfile: CreatorProfile }>(
      '/api/admin/profile',
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    ),

  sendAdminChatReply: (token: string, userId: string, text: string) =>
    apiRequest<{ message: ChatMessage }>(
      '/api/admin/chat/reply',
      { method: 'POST', body: JSON.stringify({ userId, text }) },
      token
    ),

  sendBroadcast: (
    token: string,
    payload: {
      title: string;
      message: string;
      targetSegment: 'all' | 'buyers' | 'active_chat';
      buttonText?: string;
    }
  ) =>
    apiRequest<{ broadcast: BroadcastNotification }>(
      '/api/admin/broadcasts',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  saveCrmSettings: (token: string, crmWebhookUrl: string) =>
    apiRequest<{ crmWebhookUrl: string }>(
      '/api/admin/crm-settings',
      { method: 'PATCH', body: JSON.stringify({ crmWebhookUrl }) },
      token
    ),
};
