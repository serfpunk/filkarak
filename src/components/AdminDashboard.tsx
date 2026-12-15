import { useEffect, useState } from 'react';
import { api, AdminDashboardPayload } from '../lib/api';
import type {
  BroadcastNotification,
  ChatMessage,
  CreatorProfile,
  CrmLogEntry,
  CustomIdea,
  Order,
  OrderStatus,
  ServiceCategory,
  ServiceItem,
} from '../shared/domain';
import { AdminAuthGate } from './admin/AdminAuthGate';
import { AdminCrmOrders } from './admin/AdminCrmOrders';
import { AdminIdeasModeration } from './admin/AdminIdeasModeration';
import { AdminCmsPanel } from './admin/AdminCmsPanel';
import { AdminSupportDesk } from './admin/AdminSupportDesk';
import { AdminBroadcastsAndSetup } from './admin/AdminBroadcastsAndSetup';

type AdminTab = 'crm' | 'ideas' | 'cms' | 'support' | 'broadcasts' | 'setup';

interface AdminDashboardProps {
  requiresSetup: boolean;
  adminToken: string | null;
  onAdminTokenChange: (token: string | null) => void;
  wsLatestEvent: { event: string; payload: unknown } | null;
  onPublicCatalogSynced: (services: ServiceItem[]) => void;
  onPublicProfileSynced: (profile: CreatorProfile) => void;
}

export function AdminDashboard({
  requiresSetup,
  adminToken,
  onAdminTokenChange,
  wsLatestEvent,
  onPublicCatalogSynced,
  onPublicProfileSynced,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('crm');
  const [data, setData] = useState<AdminDashboardPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!adminToken) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .fetchAdminDashboard(adminToken)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Ошибка загрузки CRM');
          if (err instanceof Error && err.message.includes('авторизац')) {
            onAdminTokenChange(null);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [adminToken, onAdminTokenChange]);

  // Real-time WebSocket updates into Admin Dashboard state
  useEffect(() => {
    if (!wsLatestEvent || !data) return;
    const { event, payload } = wsLatestEvent;

    if (event === 'order:created') {
      const incoming = payload as Order;
      setData((prev) => {
        if (!prev || prev.orders.some((o) => o.id === incoming.id)) return prev;
        return { ...prev, orders: [incoming, ...prev.orders] };
      });
    } else if (event === 'order:updated') {
      const updated = payload as Order;
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)),
        };
      });
    } else if (event === 'idea:created') {
      const incoming = payload as CustomIdea;
      setData((prev) => {
        if (!prev || prev.ideas.some((i) => i.id === incoming.id)) return prev;
        return { ...prev, ideas: [incoming, ...prev.ideas] };
      });
    } else if (event === 'idea:updated') {
      const updated = payload as CustomIdea;
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          ideas: prev.ideas.map((i) => (i.id === updated.id ? updated : i)),
        };
      });
    } else if (event === 'chat:message') {
      const msg = payload as ChatMessage;
      setData((prev) => {
        if (!prev || prev.messages.some((m) => m.id === msg.id)) return prev;
        return { ...prev, messages: [...prev.messages, msg] };
      });
    } else if (event === 'crm:log') {
      const entry = payload as CrmLogEntry;
      setData((prev) => {
        if (!prev) return prev;
        const exists = prev.crmLogs.some((l) => l.id === entry.id);
        return { ...prev, crmLogs: exists ? prev.crmLogs.map((l) => l.id === entry.id ? entry : l) : [entry, ...prev.crmLogs] };
      });
    } else if (event === 'broadcast:new') {
      const brd = payload as BroadcastNotification;
      setData((prev) => {
        if (!prev || prev.broadcasts.some((b) => b.id === brd.id)) return prev;
        return { ...prev, broadcasts: [brd, ...prev.broadcasts] };
      });
    }
  }, [wsLatestEvent, data]);

  if (!adminToken) {
    return (
      <AdminAuthGate
        requiresSetup={requiresSetup}
        onAuthenticated={(token) => onAdminTokenChange(token)}
      />
    );
  }

  if (loading && !data) {
    return (
      <div className="py-16 text-center text-sm text-zinc-500">
        Загрузка CRM и панели управления...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const pendingIdeasCount = data.ideas.filter((i) => i.status === 'pending').length;

  const tabs: { id: AdminTab; label: string }[] = [
    { id: 'crm', label: `CRM Заказы (${data.orders.length})` },
    {
      id: 'ideas',
      label: pendingIdeasCount > 0 ? `Идеи (${pendingIdeasCount})` : 'Идеи и цены',
    },
    { id: 'cms', label: 'Контент и услуги' },
    { id: 'support', label: 'Чат поддержки' },
    { id: 'broadcasts', label: 'Рассылка' },
    { id: 'setup', label: 'Бот и оплата' },
  ];

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-zinc-950">
            Административная панель и CRM
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Все заказы, идеи покупателей и диалоги поддержки синхронизируются в реальном времени
          </p>
        </div>

        <button
          type="button"
          onClick={() => onAdminTokenChange(null)}
          className="min-h-[38px] px-3.5 py-1.5 text-xs font-medium text-zinc-700 bg-white border border-zinc-300 rounded-xl hover:bg-zinc-50 self-start sm:self-center cursor-pointer"
        >
          Выйти из админки
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Разделы панели администратора"
        className="flex items-center gap-1 p-1 bg-zinc-200/70 rounded-xl overflow-x-auto"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === tab.id
                ? 'bg-white text-zinc-950 shadow-sm'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'crm' && (
        <AdminCrmOrders
          orders={data.orders}
          crmLogs={data.crmLogs}
          telegramNoticeCounts={data.telegramNoticeCounts}
          onTestNotices={async () => {
            const result = await api.testAdminNotifications(adminToken);
            try { setData(await api.fetchAdminDashboard(adminToken)); } catch { /* queue succeeded; refresh separately */ }
            return result.queued;
          }}
          onRetryNotice={async (id) => { await api.retryTelegramNotice(adminToken, id); setData(await api.fetchAdminDashboard(adminToken)); }}
          crmWebhookUrl={data.crmWebhookUrl}
          onUpdateOrder={async (orderId, payload: { status?: OrderStatus; deliveryNote?: string; deliveryUrl?: string }) => {
            const res = await api.updateAdminOrder(adminToken, orderId, payload);
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    orders: prev.orders.map((o) => (o.id === res.order.id ? res.order : o)),
                  }
                : prev
            );
          }}
          onDeliverMedia={async (orderId, kind, file) => {
            try {
              const { attemptId } = await api.prepareDelivery(adminToken, orderId);
              const res = await api.deliverMedia(adminToken, orderId, kind, file, attemptId);
              if (!res.ok) throw new Error(res.error || 'Статус отправки неизвестен. Проверьте чат покупателя.');
            } finally {
              try { setData(await api.fetchAdminDashboard(adminToken)); } catch { /* reload manually */ }
            }
          }}
          onReviewDelivery={async (orderId, decision) => {
            await api.reviewDelivery(adminToken, orderId, decision);
            setData(await api.fetchAdminDashboard(adminToken));
          }}
          onConfirmTribute={async (orderId, purchaseId, paidAt) => {
            const res = await api.confirmTributePayment(adminToken, orderId, purchaseId, paidAt);
            setData(prev => prev ? { ...prev, orders: prev.orders.map(o => o.id === res.order.id ? res.order : o) } : prev);
          }}
          onSaveWebhook={async (url) => {
            const res = await api.saveCrmSettings(adminToken, url);
            setData((prev) => (prev ? { ...prev, crmWebhookUrl: res.crmWebhookUrl } : prev));
          }}
        />
      )}

      {activeTab === 'ideas' && (
        <AdminIdeasModeration
          ideas={data.ideas}
          onModerateIdea={async (ideaId, payload) => {
            const res = await api.moderateIdea(adminToken, ideaId, payload);
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    ideas: prev.ideas.map((i) => (i.id === res.idea.id ? res.idea : i)),
                  }
                : prev
            );
          }}
        />
      )}

      {activeTab === 'cms' && (
        <AdminCmsPanel
          creatorProfile={data.creatorProfile}
          services={data.services}
          onCreateService={async (payload: {
            title: string;
            category: ServiceCategory;
            description: string;
            priceRub: number;
            executionDays: number;
            instructionsHint: string;
            imageUrl: string;
          }) => {
            const res = await api.createService(adminToken, payload);
            setData((prev) => {
              if (!prev) return prev;
              const next = [res.service, ...prev.services];
              onPublicCatalogSynced(next.filter((s) => s.active));
              return { ...prev, services: next };
            });
          }}
          onToggleService={async (serviceId, active) => {
            const res = await api.updateService(adminToken, serviceId, { active });
            setData((prev) => {
              if (!prev) return prev;
              const next = prev.services.map((s) =>
                s.id === res.service.id ? res.service : s
              );
              onPublicCatalogSynced(next.filter((s) => s.active));
              return { ...prev, services: next };
            });
          }}
          onDeleteService={async (serviceId) => {
            await api.deleteService(adminToken, serviceId);
            setData((prev) => {
              if (!prev) return prev;
              const next = prev.services.filter((s) => s.id !== serviceId);
              onPublicCatalogSynced(next.filter((s) => s.active));
              return { ...prev, services: next };
            });
          }}
          onUpdateProfile={async (payload) => {
            const res = await api.updateProfile(adminToken, payload);
            onPublicProfileSynced(res.creatorProfile);
            setData((prev) =>
              prev ? { ...prev, creatorProfile: res.creatorProfile } : prev
            );
          }}
        />
      )}

      {activeTab === 'support' && (
        <AdminSupportDesk
          messages={data.messages}
          onReply={async (userId, text) => {
            const res = await api.sendAdminChatReply(adminToken, userId, text);
            setData((prev) => {
              if (!prev || prev.messages.some((m) => m.id === res.message.id)) return prev;
              return { ...prev, messages: [...prev.messages, res.message] };
            });
          }}
        />
      )}

      {(activeTab === 'broadcasts' || activeTab === 'setup') && (
        <AdminBroadcastsAndSetup
          section={activeTab}
          broadcasts={data.broadcasts}
          telegramUsersCount={data.telegramUsersCount}
          paymentConfig={data.paymentConfig}
          telegramConfig={data.telegramConfig}
          onCheckTribute={() => api.checkTributeProduct(adminToken)}
          onSendBroadcast={async (payload) => {
            const res = await api.sendBroadcast(adminToken, payload);
            setData((prev) =>
              prev
                ? { ...prev, broadcasts: [res.broadcast, ...prev.broadcasts] }
                : prev
            );
          }}
        />
      )}
    </div>
  );
}
