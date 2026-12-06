import { useEffect, useRef, useState } from 'react';
import { api, BootstrapPayload, getTelegramContext } from './lib/api';
import type {
  BroadcastNotification,
  ChatMessage,
  CreatorProfile,
  CustomIdea,
  Order,
  PaymentMethodType,
  ServiceItem,
} from './shared/domain';
import { AppMode, CustomerTab, TopBar } from './components/TopBar';
import { CatalogView } from './components/CatalogView';
import { CheckoutModal } from './components/CheckoutModal';
import { OrdersView } from './components/OrdersView';
import { IdeasView } from './components/IdeasView';
import { SupportChatView } from './components/SupportChatView';
import { AdminDashboard } from './components/AdminDashboard';

export default function App() {
  const [mode, setMode] = useState<AppMode>('miniapp');
  const [activeTab, setActiveTab] = useState<CustomerTab>(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab === 'orders' || tab === 'ideas' || tab === 'support') return tab;
    return 'catalog';
  });

  const [bootstrap, setBootstrap] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // In-memory Admin token (never stored in localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  // Checkout Modal state
  const [checkoutService, setCheckoutService] = useState<ServiceItem | null>(null);
  const [pendingOrder, setPendingOrder] = useState<Order | null>(null);

  // WebSocket live connection
  const [wsConnected, setWsConnected] = useState(false);
  const [wsLatestEvent, setWsLatestEvent] = useState<{
    event: string;
    payload: unknown;
  } | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  // Initialize Telegram Mini App SDK if inside Telegram
  useEffect(() => {
    window.Telegram?.WebApp?.ready?.();
    window.Telegram?.WebApp?.expand?.();
  }, []);

  // Load initial state
  useEffect(() => {
    let cancelled = false;
    api
      .bootstrap()
      .then((res) => {
        if (!cancelled) {
          setBootstrap(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Ошибка загрузки приложения');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Real-time WebSocket connection with auto-reconnect
  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      const ctx = getTelegramContext();
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${proto}//${window.location.host}/ws`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        ws.send(JSON.stringify({ type: 'auth:customer', initData: ctx.initData }));
        if (adminToken) {
          ws.send(JSON.stringify({ type: 'auth:admin', token: adminToken }));
        }
      };

      ws.onmessage = (e) => {
        try {
          const parsed = JSON.parse(e.data) as { event: string; payload: unknown };
          setWsLatestEvent(parsed);

          setBootstrap((prev) => {
            if (!prev) return prev;
            if (parsed.event === 'order:created') {
              const incoming = parsed.payload as Order;
              if (incoming.userId !== prev.customer.userId) return prev;
              if (prev.orders.some((o) => o.id === incoming.id)) return prev;
              return { ...prev, orders: [incoming, ...prev.orders] };
            }
            if (parsed.event === 'order:updated') {
              const updated = parsed.payload as Order;
              if (updated.userId !== prev.customer.userId) return prev;
              return {
                ...prev,
                orders: prev.orders.map((o) => (o.id === updated.id ? updated : o)),
              };
            }
            if (parsed.event === 'idea:created') {
              const incoming = parsed.payload as CustomIdea;
              if (incoming.userId !== prev.customer.userId) return prev;
              if (prev.ideas.some((i) => i.id === incoming.id)) return prev;
              return { ...prev, ideas: [incoming, ...prev.ideas] };
            }
            if (parsed.event === 'idea:updated') {
              const updated = parsed.payload as CustomIdea;
              if (updated.userId !== prev.customer.userId) return prev;
              return {
                ...prev,
                ideas: prev.ideas.map((i) => (i.id === updated.id ? updated : i)),
              };
            }
            if (parsed.event === 'chat:message') {
              const msg = parsed.payload as ChatMessage;
              if (msg.userId !== prev.customer.userId) return prev;
              if (prev.messages.some((m) => m.id === msg.id)) return prev;
              return { ...prev, messages: [...prev.messages, msg] };
            }
            if (parsed.event === 'broadcast:new') {
              const brd = parsed.payload as BroadcastNotification;
              if (prev.broadcasts.some((b) => b.id === brd.id)) return prev;
              return { ...prev, broadcasts: [brd, ...prev.broadcasts] };
            }
            if (parsed.event === 'catalog:updated') {
              return { ...prev, services: parsed.payload as ServiceItem[] };
            }
            if (parsed.event === 'profile:updated') {
              return { ...prev, creatorProfile: parsed.payload as CreatorProfile };
            }
            return prev;
          });
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [adminToken]);

  // Authenticate existing WebSocket when admin logs in
  useEffect(() => {
    if (adminToken && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'auth:admin', token: adminToken }));
    }
  }, [adminToken]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F9] text-sm text-zinc-600">
        Загрузка Telegram Mini App...
      </div>
    );
  }

  if (loadError || !bootstrap) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F9] p-6">
        <div className="rounded-2xl border border-red-200 bg-white p-6 max-w-md text-center space-y-3">
          <p className="text-sm font-semibold text-red-700">{loadError || 'Ошибка загрузки'}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-zinc-900 rounded-xl cursor-pointer"
          >
            Обновить
          </button>
        </div>
      </div>
    );
  }

  const pendingIdeasActionCount = bootstrap.ideas.filter(
    (i) => i.status === 'counter_offered' || i.status === 'approved'
  ).length;

  return (
    <div className="min-h-screen bg-[#F7F7F9] text-[#141418]">
      <TopBar
        mode={mode}
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab)}
        onToggleMode={(nextMode) => setMode(nextMode)}
        ordersCount={bootstrap.orders.filter((o) => o.status === 'in_progress').length}
        pendingIdeasActionCount={pendingIdeasActionCount}
      />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 sm:pt-8">
        {mode === 'admin' ? (
          <AdminDashboard
            requiresSetup={bootstrap.adminAuthStatus.requiresSetup}
            adminToken={adminToken}
            onAdminTokenChange={(token) => {
              setAdminToken(token);
              if (token) {
                setBootstrap((prev) =>
                  prev
                    ? {
                        ...prev,
                        adminAuthStatus: {
                          ...prev.adminAuthStatus,
                          requiresSetup: false,
                          isClaimed: true,
                        },
                      }
                    : prev
                );
              }
            }}
            wsLatestEvent={wsLatestEvent}
            onPublicCatalogSynced={(services) =>
              setBootstrap((prev) => (prev ? { ...prev, services } : prev))
            }
            onPublicProfileSynced={(creatorProfile) =>
              setBootstrap((prev) => (prev ? { ...prev, creatorProfile } : prev))
            }
          />
        ) : (
          <>
            {activeTab === 'catalog' && (
              <CatalogView
                creatorProfile={bootstrap.creatorProfile}
                services={bootstrap.services}
                paymentsDeferred={bootstrap.paymentConfig.mode === 'disabled'}
                latestBroadcast={bootstrap.broadcasts[0]}
                onOrderService={(service) => {
                  setPendingOrder(null);
                  setCheckoutService(service);
                }}
                onOpenIdeas={() => setActiveTab('ideas')}
                onOpenOrders={() => setActiveTab('orders')}
              />
            )}

            {activeTab === 'orders' && (
              <OrdersView
                orders={bootstrap.orders}
                broadcasts={bootstrap.broadcasts}
                onResumePayment={(order) => {
                  setCheckoutService(null);
                  setPendingOrder(order);
                }}
                onGoToCatalog={() => setActiveTab('catalog')}
              />
            )}

            {activeTab === 'ideas' && (
              <IdeasView
                ideas={bootstrap.ideas}
                paymentsDeferred={bootstrap.paymentConfig.mode === 'disabled'}
                onSubmitIdea={async (payload) => {
                  const res = await api.submitIdea(payload);
                  setBootstrap((prev) => {
                    if (!prev || prev.ideas.some((i) => i.id === res.idea.id)) return prev;
                    return { ...prev, ideas: [res.idea, ...prev.ideas] };
                  });
                }}
                onRespondToIdea={async (ideaId, action, paymentMethod) => {
                  const res = await api.respondToIdea(ideaId, { action, paymentMethod });
                  setBootstrap((prev) => {
                    if (!prev) return prev;
                    const updatedIdeas = prev.ideas.map((i) =>
                      i.id === res.idea.id ? res.idea : i
                    );
                    const updatedOrders =
                      res.order && !prev.orders.some((o) => o.id === res.order!.id)
                        ? [res.order, ...prev.orders]
                        : prev.orders;
                    return { ...prev, ideas: updatedIdeas, orders: updatedOrders };
                  });
                  if (res.order && res.order.status === 'awaiting_payment') {
                    setCheckoutService(null);
                    setPendingOrder(res.order);
                  } else if (res.order) {
                    setCheckoutService(null);
                    setPendingOrder(null);
                    setActiveTab('orders');
                  }
                }}
              />
            )}

            {activeTab === 'support' && (
              <SupportChatView
                messages={bootstrap.messages}
                wsConnected={wsConnected}
                onSendMessage={async (text) => {
                  const res = await api.sendSupportMessage(text);
                  setBootstrap((prev) => {
                    if (!prev || prev.messages.some((m) => m.id === res.message.id)) return prev;
                    return { ...prev, messages: [...prev.messages, res.message] };
                  });
                }}
              />
            )}
          </>
        )}
      </main>

      <CheckoutModal
        service={checkoutService}
        pendingOrder={pendingOrder}
        paymentMode={bootstrap.paymentConfig.mode}
        onClose={() => {
          setCheckoutService(null);
          setPendingOrder(null);
        }}
        onCreateOrder={async (
          serviceId: string,
          customInstructions: string,
          paymentMethod: PaymentMethodType
        ) => {
          const res = await api.createOrder({
            serviceId,
            customInstructions,
            paymentMethod,
          });
          setBootstrap((prev) => {
            if (!prev || prev.orders.some((o) => o.id === res.order.id)) return prev;
            return { ...prev, orders: [res.order, ...prev.orders] };
          });
          if (res.order.status === 'in_progress') {
            setCheckoutService(null);
            setPendingOrder(null);
            setActiveTab('orders');
            return;
          }
          setCheckoutService(null);
          setPendingOrder(res.order);
        }}
        onConfirmSandboxPayment={async (orderId: string) => {
          const res = await api.confirmSandboxPayment(orderId);
          setBootstrap((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              orders: prev.orders.map((o) => (o.id === res.order.id ? res.order : o)),
            };
          });
          setCheckoutService(null);
          setPendingOrder(null);
          setActiveTab('orders');
        }}
      />
    </div>
  );
}
