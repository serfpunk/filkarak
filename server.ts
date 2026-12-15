import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  calculateDeadlineIso,
  canTransitionIdeaStatus,
  canTransitionOrderStatus,
  CustomIdea,
  Order,
  ORDER_EXECUTION_DAYS,
  PaymentMethodType,
  ServiceItem,
  validateCounterOfferInput,
  validateIdeaInput,
  validateOrderInput,
  validateServiceInput,
} from './src/shared/domain';
import {
  claimFirstRunAdminPasscode,
  getAdminAuthStatus,
  issueAdminToken,
  requireAdminAuth,
  resolveCustomerFromRequest,
  verifyAdminPasscode,
  verifyAdminToken,
} from './server/auth';
import {
  attachWebSocketClients,
  broadcastToAdmins,
  broadcastToAll,
  broadcastToUserAndAdmins,
  dispatchCrmEvent,
  validateExternalWebhookUrl,
} from './server/crmDispatcher';
import { afterCommit, databaseRequest, initializeDatabase, getStore, saveStore, enqueueTelegramNotice, enqueueAdminTestNotices, getTelegramNoticeCounts, retryFailedTelegramNotice, cancelPendingPaymentNotice, getDatabasePool } from './server/store';
import { startTelegramOutbox } from './server/telegramOutbox';
import { adminNoticeChatIds } from './server/adminTestNotice';
import { formatTributeReportedAmount, parseTributeWebhook } from './server/tributeWebhook';
import { lookupTributeProduct } from './server/tributeProducts';
import { validateTributeManualMatch, validateTributePaidAt } from './server/tributeMatch';
import { sendTelegramDelivery, validateDeliveryFile, type DeliveryKind } from './server/telegramDelivery';
import { canUseDeliveryAttempt, eligibleForDelivery, unresolvedDelivery } from './server/deliverySafety';
import { isTributeTestService, TRIBUTE_TEST_URL } from './src/lib/tributeTest';
import {
  getTelegramBotConfig,
  handleTelegramWebhookUpdate,
  escapeTelegramHtml,
  sendTelegramMessage,
  setupTelegramBot,
} from './server/telegramBot';
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const paymentConfig = { mode: 'disabled' as const };
// Volatile single-use permits are created only after the reservation is committed.
const deliveryPermits = new Map<string, number>();

async function startServer(): Promise<void> {
  await initializeDatabase();
  const app = express();
  app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { if (req.url === '/api/tribute/webhook') (req as any).tributeRawBody = Buffer.from(buf); } }));
  // Diagnose malformed Tribute JSON without logging the request, headers, or credentials.
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path === '/api/tribute/webhook' && typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed') {
      console.warn('TRIBUTE_DIAG invalid_json');
      res.status(400).json({ error: 'Webhook not accepted' });
      return;
    }
    next(err);
  });
  app.use('/api/admin/orders/:id/deliver-media', requireAdminAuth, express.raw({ type: 'application/octet-stream', limit: '20mb' }));
  // Network diagnostics run outside the database transaction, only on an admin's request.
  app.post('/api/admin/tribute/check-product', requireAdminAuth, async (_req, res) => {
    const result = await lookupTributeProduct(process.env.TRIBUTE_API_KEY?.trim() || '', process.env.TRIBUTE_PRODUCT_ID?.trim() || '', TRIBUTE_TEST_URL);
    res.set('Cache-Control', 'no-store');
    res.json(result);
  });
  app.use('/api', databaseRequest);
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  attachWebSocketClients(wss, verifyAdminToken);

  app.use(['/api/bootstrap', '/api/orders', '/api/ideas', '/api/chat/messages'], (req, res, next) => {
    try { (req as any).customer = resolveCustomerFromRequest(req); next(); }
    catch { res.status(401).json({ error: 'Откройте приложение через Telegram. Данные входа недействительны или устарели.' }); }
  });

  // Verified Tribute events are recorded for review, never treated as an order match here.
  app.post('/api/tribute/webhook', async (req, res) => {
    const result = parseTributeWebhook((req as any).tributeRawBody, req.get('trbt-signature'),
      process.env.TRIBUTE_API_KEY?.trim() || '', process.env.TRIBUTE_PRODUCT_ID?.trim() || '');
    if (result.kind === 'error') {
      // A 400 from the parser has already passed signature verification. Log only
      // fixed field names, never raw request data, signature, or customer values.
      if (result.status === 400) {
        const event = req.body;
        if (!event || typeof event !== 'object' || typeof event.name !== 'string') {
          console.warn('TRIBUTE_DIAG invalid_event_name');
          // Only fixed allowlisted field names and coarse types; never field values.
          const object = event && typeof event === 'object' ? event : {};
          const fields = ['name', 'event', 'event_type', 'type', 'payload', 'data', 'message', 'test', 'created_at', 'sent_at', 'status', 'event_name', 'eventName', 'action', 'code', 'timestamp', 'ping', 'webhook', 'result', 'success', 'text', 'description'];
          const rootKind = event === null ? 'null' : Array.isArray(event) ? 'array' : typeof event;
          const keyCount = Object.keys(object).length;
          console.warn(`TRIBUTE_ROOT kind:${rootKind} keys:${keyCount > 10 ? '11+' : keyCount}`);
          const typeOf = (key: string): string => {
            if (!Object.prototype.hasOwnProperty.call(object, key)) return 'absent';
            const value = object[key];
            if (value === null) return 'null';
            if (Array.isArray(value)) return 'array';
            const type = typeof value;
            return ['string', 'number', 'boolean', 'object'].includes(type) ? type : 'other';
          };
          const testWords = ['test', 'ping', 'webhook_test', 'test_webhook', 'webhook.test'];
          const testMarker = ['event', 'event_type', 'type', 'message'].some(key =>
            typeof object[key] === 'string' && testWords.includes(object[key].trim().toLowerCase()));
          console.warn(`TRIBUTE_SHAPE ${fields.map(key => `${key}:${typeOf(key)}`).join(' ')} test_marker:${testMarker}`);
        } else {
          const p = event.payload;
          const validId = (v: unknown): boolean =>
            typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ||
            typeof v === 'string' && /^[1-9]\d{0,19}$/.test(v);
          const invalid: string[] = [];
          if (!validId(p?.purchase_id)) invalid.push('purchase_id');
          if (!validId(p?.product_id)) invalid.push('product_id');
          if (!Number.isSafeInteger(p?.amount) || p.amount < 0) invalid.push('amount');
          if (typeof p?.currency !== 'string' || !/^[a-zA-Z]{3}$/.test(p.currency)) invalid.push('currency');
          console.warn(`TRIBUTE_DIAG invalid_fields=${invalid.length ? invalid.join(',') : 'unknown'}`);
        }
      }
      res.status(result.status).json({ error: 'Webhook not accepted' }); return;
    }
    if (result.kind === 'ignored') { res.json({ status: 'ignored' }); return; }
    const purchase = result.purchase;
    const store = getStore();
    const eventId = `tribute-${result.kind}-${purchase.purchaseId}`;
    if (store.crmLogs.some(log => log.id === eventId)) { res.json({ status: 'duplicate' }); return; }
    const isRefund = result.kind === 'refund';
    const summary = `Tribute: ${isRefund ? 'возврат' : 'покупка'} ${purchase.purchaseId}; товар ${purchase.productId}; Telegram ID: ${purchase.telegramUserId || 'не передан'}; amount по вебхуку: ${formatTributeReportedAmount(purchase.amount, purchase.currency)} (исходное значение: ${purchase.amount}); итоговую оплату сверьте в Tribute.`;
    const log = { id: eventId, event: isRefund ? 'tribute.refunded' : 'tribute.purchase_unmatched', summary,
      webhookStatus: 'not_configured' as const, createdAt: new Date().toISOString() };
    store.crmLogs.unshift(log);
    const matchedOrder = isRefund ? store.orders.find(o => o.paymentId === `tribute:${purchase.purchaseId}`) : undefined;
    if (matchedOrder) {
      matchedOrder.paymentStatus = 'refunded';
      broadcastToUserAndAdmins(matchedOrder.userId, 'order:updated', matchedOrder);
    }
    saveStore(store);
    broadcastToAdmins('crm:log', log);
    const chatIds = [...new Set((process.env.TRIBUTE_ADMIN_CHAT_IDS || '').split(',').map(v => v.trim()).filter(v => /^-?[1-9]\d*$/.test(v)))];
    try {
      if (matchedOrder) await cancelPendingPaymentNotice(purchase.purchaseId);
      const label = isRefund ? 'возврат' : 'покупка';
      for (const chatId of chatIds) {
        await enqueueTelegramNotice(`${eventId}:admin:${chatId}`, chatId, `Tribute: получено уведомление: ${label} <b>${purchase.purchaseId}</b>. Сверьте данные в админке.`);
      }
      if (matchedOrder?.telegramChatId) {
        await enqueueTelegramNotice(`${eventId}:customer`, matchedOrder.telegramChatId, `Получено уведомление о возврате по заказу <b>${escapeTelegramHtml(matchedOrder.id)}</b>. Свяжитесь с поддержкой.`);
      }
    } catch { res.status(503).json({ error: 'Не удалось сохранить уведомление' }); return; }
    res.json({ status: isRefund ? 'refund_recorded' : 'recorded_unmatched' });
  });

  // Public & Customer Mini App Bootstrap
  app.get('/api/bootstrap', (req, res) => {
    const customer = (req as any).customer as ReturnType<typeof resolveCustomerFromRequest>;
    const store = getStore();

    const userOrders = store.orders
      .filter((o) => o.userId === customer.userId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const userIdeas = store.ideas
      .filter((i) => i.userId === customer.userId)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

    const userMessages = store.messages
      .filter((m) => m.userId === customer.userId)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));

    res.json({
      customer,
      creatorProfile: store.creatorProfile,
      services: store.services.filter((s) => s.active),
      orders: userOrders,
      ideas: userIdeas,
      messages: userMessages,
      broadcasts: store.broadcasts.filter(b => b.recipientIds?.includes(customer.userId)).slice(0, 15).map(({ recipientIds, ...b }) => b),
      paymentConfig: paymentConfig,
      telegramConfig: getTelegramBotConfig(),
      adminAuthStatus: getAdminAuthStatus(),
    });
  });

  // Create order from catalog service
  app.post('/api/orders', async (req, res) => {
    try {
      const customer = (req as any).customer as ReturnType<typeof resolveCustomerFromRequest>;
      const { serviceId, customInstructions, paymentMethod } = req.body as {
        serviceId?: string;
        customInstructions?: unknown;
        paymentMethod?: unknown;
      };

      const validation = validateOrderInput({ customInstructions, paymentMethod });
      if (!validation.ok || !validation.data) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const store = getStore();
      const service = store.services.find((s) => s.id === serviceId && s.active);
      if (!service) {
        res.status(404).json({ error: 'Выбранная услуга не найдена или отключена' });
        return;
      }

      const isTribute = isTributeTestService(service);
      if (!isTribute) {
        res.status(409).json({ error: 'Оформление этой услуги временно недоступно: оплата пока не подключена.' });
        return;
      }
      if (store.orders.some(o => o.userId === customer.userId && o.serviceId === service.id && o.paymentStatus === 'awaiting_confirmation' && o.status === 'awaiting_payment')) {
        res.status(409).json({ error: 'У вас уже есть заказ, ожидающий проверки оплаты. Откройте «Мои заказы» или обратитесь в поддержку.' });
        return;
      }
      const orderId = `ORD-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      const newOrder: Order = {
        id: orderId,
        userId: customer.userId,
        userName: customer.userName,
        telegramUsername: customer.telegramUsername,
        telegramChatId: customer.telegramChatId,
        serviceId: service.id,
        title: service.title,
        customInstructions: validation.data.customInstructions,
        amountRub: service.priceRub,
        status: 'awaiting_payment',
        paymentStatus: 'awaiting_confirmation',
        executionDays: 2,
        paymentConfirmationUrl: TRIBUTE_TEST_URL,
        createdAt: now,
      };

      store.orders.unshift(newOrder);
      saveStore(store);
      const ids = [...new Set((process.env.TRIBUTE_ADMIN_CHAT_IDS || '').split(',').map(v => v.trim()).filter(v => /^-?[1-9]\d*$/.test(v)))];
      for (const chatId of ids) await enqueueTelegramNotice(`order-created:${orderId}:${chatId}`, chatId,
        `Новый заказ <b>${escapeTelegramHtml(orderId)}</b>. Оплата ещё не подтверждена. Проверьте заказ в админке.`);

      broadcastToUserAndAdmins(customer.userId, 'order:created', newOrder);
      await dispatchCrmEvent({
        event: 'order.created',
        orderId: newOrder.id,
        summary: `Создан заказ ${newOrder.id} (${newOrder.title}) на ${newOrder.amountRub} ₽`,
        data: newOrder,
      });

      res.status(201).json({
        order: newOrder,
        paymentMode: 'disabled',
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Ошибка создания заказа',
      });
    }
  });

  // Submit custom idea from user
  app.post('/api/ideas', async (req, res) => {
    const customer = (req as any).customer as ReturnType<typeof resolveCustomerFromRequest>;
    const validation = validateIdeaInput(req.body || {});
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const now = new Date().toISOString();
    const idea: CustomIdea = {
      id: `IDEA-${crypto.randomUUID()}`,
      userId: customer.userId,
      userName: customer.userName,
      telegramUsername: customer.telegramUsername,
      telegramChatId: customer.telegramChatId,
      title: validation.data.title,
      description: validation.data.description,
      proposedPriceRub: validation.data.proposedPriceRub,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };

    const store = getStore();
    store.ideas.unshift(idea);
    saveStore(store);

    broadcastToUserAndAdmins(customer.userId, 'idea:created', idea);
    await dispatchCrmEvent({
      event: 'idea.created',
      ideaId: idea.id,
      summary: `Новая идея ${idea.id} от ${idea.telegramUsername}: ${idea.title} (${idea.proposedPriceRub} ₽)`,
      data: idea,
    });

    res.status(201).json({ idea });
  });

  // Customer responds to counter-offer or proceeds to pay an approved/counter-accepted idea
  app.post('/api/ideas/:id/respond-counter', async (req, res) => {
    try {
      const customer = (req as any).customer as ReturnType<typeof resolveCustomerFromRequest>;
      const { action } = req.body as {
        action?: 'accept' | 'decline' | 'pay_approved';
      };

      const store = getStore();
      const idea = store.ideas.find((i) => i.id === req.params.id);
      if (!idea) {
        res.status(404).json({ error: 'Идея не найдена' });
        return;
      }
      if (idea.userId !== customer.userId) {
        res.status(403).json({ error: 'Нет доступа к этой идее' });
        return;
      }

      if (action === 'decline') {
        if (!canTransitionIdeaStatus(idea.status, 'counter_declined')) {
          res.status(400).json({ error: 'Нельзя отклонить цену в текущем статусе' });
          return;
        }
        idea.status = 'counter_declined';
        idea.updatedAt = new Date().toISOString();
        saveStore(store);

        broadcastToUserAndAdmins(customer.userId, 'idea:updated', idea);
        await dispatchCrmEvent({
          event: 'idea.counter_declined',
          ideaId: idea.id,
          summary: `Покупатель отклонил встречную цену по идее ${idea.id}`,
          data: idea,
        });

        res.json({ idea });
        return;
      }

      if (action === 'pay_approved') {
        res.status(409).json({ error: 'Оформление заказа по идее временно недоступно: оплата пока не подключена.' });
        return;
      }
      if (action === 'accept') {
        if (idea.status !== 'counter_offered' || !canTransitionIdeaStatus(idea.status, 'counter_accepted')) {
          res.status(400).json({ error: 'Сейчас нельзя принять эту цену.' });
          return;
        }
        idea.status = 'counter_accepted';
        idea.updatedAt = new Date().toISOString();
        saveStore(store);
        broadcastToUserAndAdmins(customer.userId, 'idea:updated', idea);
        await dispatchCrmEvent({
          event: 'idea.counter_accepted',
          ideaId: idea.id,
          summary: `Покупатель принял встречную цену по идее ${idea.id}. Оформление заказа пока недоступно.`,
          data: idea,
        });
        res.json({ idea });
        return;
      }

      res.status(400).json({ error: 'Некорректное действие' });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Ошибка оформления идеи',
      });
    }
  });

  // Real-time Customer Support Chat
  app.post('/api/chat/messages', (req, res) => {
    const customer = (req as any).customer as ReturnType<typeof resolveCustomerFromRequest>;
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (text.length < 1 || text.length > 1000) {
      res.status(400).json({ error: 'Сообщение должно быть от 1 до 1000 символов' });
      return;
    }

    const msg = {
      id: `msg_${crypto.randomUUID().slice(0, 10)}`,
      userId: customer.userId,
      userName: customer.userName,
      senderRole: 'user' as const,
      text,
      createdAt: new Date().toISOString(),
    };

    const store = getStore();
    store.messages.push(msg);
    saveStore(store);

    broadcastToUserAndAdmins(customer.userId, 'chat:message', msg);
    res.status(201).json({ message: msg });
  });

  // Telegram Bot Webhook
  app.post('/api/telegram/webhook', async (req, res) => {
    const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || '';
    const actual = req.get('X-Telegram-Bot-Api-Secret-Token') || '';
    const a = Buffer.from(actual), b = Buffer.from(expected);
    if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Unauthorized' }); return;
    }
    await handleTelegramWebhookUpdate(req.body || {});
    res.json({ ok: true });
  });

  // Admin Authentication Routes
  app.get('/api/admin/auth-status', (_req, res) => {
    res.json(getAdminAuthStatus());
  });

  // Password is set only through ADMIN_PASSWORD, never via a public endpoint.
  app.post('/api/admin/claim', (_req, res) => res.status(403).json({ error: 'Задайте ADMIN_PASSWORD в настройках сервера' }));
  const loginAttempts = new Map<string, { count: number; until: number }>();
  app.post('/api/admin/login', (req, res) => {
    const ip = req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const entry = loginAttempts.get(ip);
    if (entry && entry.until > now && entry.count >= 8) { res.status(429).json({ error: 'Слишком много попыток. Повторите через 15 минут.' }); return; }
    const passcode = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyAdminPasscode(passcode)) {
      const current = entry && entry.until > now ? entry : { count: 0, until: now + 15 * 60 * 1000 };
      current.count++; loginAttempts.set(ip, current);
      res.status(401).json({ error: 'Неверный пароль администратора' });
      return;
    }
    loginAttempts.delete(ip);
    const token = issueAdminToken();
    res.json({ token });
  });

  // Protected Admin CRM & CMS Routes
  app.get('/api/admin/dashboard', requireAdminAuth, async (_req, res) => {
    const store = getStore();
    let telegramNoticeCounts;
    try { telegramNoticeCounts = await getTelegramNoticeCounts(); } catch { res.status(503).json({ error: 'Не удалось загрузить очередь уведомлений' }); return; }
    res.json({
      creatorProfile: store.creatorProfile,
      services: store.services,
      orders: store.orders,
      ideas: store.ideas,
      messages: store.messages,
      broadcasts: store.broadcasts,
      crmLogs: store.crmLogs,
      crmWebhookUrl: store.crmWebhookUrl,
      telegramUsersCount: store.telegramUsers.length,
      telegramUsers: store.telegramUsers,
      paymentConfig: paymentConfig,
      telegramConfig: getTelegramBotConfig(),
      telegramNoticeCounts: { ...telegramNoticeCounts, adminsConfigured: Boolean((process.env.TRIBUTE_ADMIN_CHAT_IDS || '').split(',').some(v => /^-?[1-9]\d*$/.test(v.trim()))) },
    });
  });

  // A test is only queued for configured admins and never performs a payment.
  app.post('/api/admin/notifications/test', requireAdminAuth, async (_req, res) => {
    const chatIds = adminNoticeChatIds(process.env.TRIBUTE_ADMIN_CHAT_IDS || '');
    if (!chatIds.length) { res.status(400).json({ error: 'Не настроены Telegram ID администраторов.' }); return; }
    if (!process.env.TELEGRAM_BOT_TOKEN?.trim()) { res.status(400).json({ error: 'Не настроен токен Telegram-бота.' }); return; }
    try {
      if (!(await enqueueAdminTestNotices(chatIds, crypto.randomUUID()))) { res.status(429).json({ error: 'Проверку можно запускать не чаще одного раза в минуту.' }); return; }
      res.json({ queued: chatIds.length });
    } catch { res.status(503).json({ error: 'Не удалось добавить проверку в очередь.' }); }
  });

  app.post('/api/admin/notifications/:id/retry', requireAdminAuth, async (req, res) => {
    try {
      if (!(await retryFailedTelegramNotice(req.params.id))) { res.status(409).json({ error: 'Уведомление не найдено или уже обрабатывается.' }); return; }
      res.json({ ok: true });
    } catch { res.status(503).json({ error: 'Не удалось повторить отправку.' }); }
  });

  // An authenticated admin confirms the customer and payment in Tribute before matching.
  app.post('/api/admin/orders/:id/confirm-tribute', requireAdminAuth, async (req, res) => {
    const purchaseId = typeof req.body?.purchaseId === 'string' ? req.body.purchaseId.trim() : '';
    const store = getStore();
    const order = store.orders.find(o => o.id === req.params.id);
    if (!order) { res.status(404).json({ error: 'Заказ не найден' }); return; }
    const error = validateTributeManualMatch(order, store.orders, store.crmLogs, purchaseId);
    if (error) { res.status(409).json({ error }); return; }
    const now = new Date().toISOString();
    const paidAt: unknown = req.body?.paidAt;
    const paidAtError = validateTributePaidAt(paidAt, Date.parse(now));
    if (paidAtError || typeof paidAt !== 'string') { res.status(400).json({ error: paidAtError || 'Укажите время оплаты.' }); return; }
    order.paymentId = `tribute:${purchaseId}`;
    order.paymentStatus = 'paid';
    order.status = 'in_progress';
    order.paidAt = paidAt;
    order.acceptedAt = now;
    order.deadlineAt = calculateDeadlineIso(paidAt, order.executionDays || 2);
    const log = store.crmLogs.find(l => l.id === `tribute-purchase-${purchaseId}`)!;
    log.orderId = order.id;
    log.event = 'tribute.purchase_matched';
    log.summary += ` Привязана администратором к заказу ${order.id}.`;
    saveStore(store);
    broadcastToAdmins('crm:log', log);
    broadcastToUserAndAdmins(order.userId, 'order:updated', order);
    if (order.telegramChatId) {
      try { await enqueueTelegramNotice(`tribute-purchase-${purchaseId}:customer`, order.telegramChatId, `Оплата заказа <b>${escapeTelegramHtml(order.id)}</b> подтверждена. Срок выполнения — до ${order.executionDays || 2} дней с момента оплаты.`); }
      catch { res.status(503).json({ error: 'Не удалось сохранить уведомление' }); return; }
    }
    res.json({ order });
  });

  // Reserve a durable attempt before making any irreversible Telegram API call.
  app.post('/api/admin/orders/:id/prepare-delivery', requireAdminAuth, (req, res) => {
    const store = getStore();
    const order = store.orders.find(o => o.id === req.params.id);
    if (!order) { res.status(404).json({ error: 'Заказ не найден' }); return; }
    if (!eligibleForDelivery(order)) { res.status(409).json({ error: 'Заказ не готов к выдаче.' }); return; }
    if (!order.telegramChatId || !process.env.TELEGRAM_BOT_TOKEN?.trim()) { res.status(409).json({ error: 'Нет чата покупателя или не настроен бот.' }); return; }
    if (unresolvedDelivery(store.crmLogs, order.id)) { res.status(409).json({ error: 'Предыдущую отправку нужно проверить перед повторной попыткой.' }); return; }
    for (const [id, expiresAt] of deliveryPermits) if (expiresAt <= Date.now()) deliveryPermits.delete(id);
    const attemptId = `delivery-attempt-${crypto.randomUUID()}`;
    const log = { id: attemptId, event: 'delivery.reserved', orderId: order.id,
      summary: `Отправка результата по заказу ${order.id}: подготовлена попытка, ожидается проверка статуса.`,
      webhookStatus: 'not_configured' as const, createdAt: new Date().toISOString() };
    store.crmLogs.unshift(log); saveStore(store);
    afterCommit(() => { deliveryPermits.set(attemptId, Date.now() + 15 * 60 * 1000); });
    res.json({ attemptId });
  });

  app.post('/api/admin/orders/:id/deliver-media', requireAdminAuth, async (req, res) => {
    const attemptId = String(req.get('x-delivery-attempt') || '');
    const store = getStore();
    const order = store.orders.find(o => o.id === req.params.id);
    const log = store.crmLogs.find(l => l.id === attemptId);
    if (!order) { res.status(404).json({ error: 'Заказ не найден' }); return; }
    if (!canUseDeliveryAttempt(log, order.id, deliveryPermits.get(attemptId), Date.now())) {
      res.status(409).json({ error: 'Отправка заблокирована. Проверьте статус предыдущей попытки в чате покупателя.' }); return;
    }
    deliveryPermits.delete(attemptId);
    const stop = (message: string) => {
      log!.event = 'delivery.rejected'; log!.summary = `Выдача ${order.id} остановлена: ${message}`;
      saveStore(store); res.json({ ok: false, error: message });
    };
    if (!eligibleForDelivery(order) || !order.telegramChatId) { stop('Заказ не готов к выдаче или отсутствует чат клиента.'); return; }
    const kind = String(req.get('x-delivery-kind') || '');
    const error = validateDeliveryFile(kind, req.body);
    if (error) { stop(error); return; }
    const result = await sendTelegramDelivery(process.env.TELEGRAM_BOT_TOKEN?.trim() || '', order.telegramChatId,
      kind as DeliveryKind, req.body as Buffer, order.id);
    if (result !== 'sent') {
      log!.event = result === 'unknown' ? 'delivery.uncertain' : 'delivery.rejected';
      log!.summary = result === 'unknown' ? `Статус выдачи ${order.id} неизвестен. Нужна ручная проверка.` : `Telegram отклонил выдачу ${order.id}.`;
      saveStore(store);
      res.json({ ok: false, error: result === 'unknown'
        ? 'Статус отправки неизвестен. Сначала проверьте чат покупателя: автоматический повтор заблокирован.'
        : 'Telegram не принял файл. Проверьте формат и что покупатель запустил бота.' });
      return;
    }
    order.status = 'completed'; order.completedAt = new Date().toISOString();
    order.deliveryNote = 'Результат отправлен в чат Telegram.';
    log!.event = 'delivery.sent'; log!.summary = `Результат заказа ${order.id} отправлен в Telegram.`;
    saveStore(store); broadcastToUserAndAdmins(order.userId, 'order:updated', order);
    res.json({ ok: true, order });
  });

  app.post('/api/admin/orders/:id/review-delivery', requireAdminAuth, (req, res) => {
    const store = getStore(); const order = store.orders.find(o => o.id === req.params.id);
    if (!order) { res.status(404).json({ error: 'Заказ не найден' }); return; }
    const log = unresolvedDelivery(store.crmLogs, order.id);
    const decision = req.body?.decision;
    if (!log || (decision !== 'received' && decision !== 'not_received')) { res.status(409).json({ error: 'Нет ожидающей проверки отправки.' }); return; }
    if (decision === 'received' && !eligibleForDelivery(order)) { res.status(409).json({ error: 'Заказ нельзя завершить: проверьте его статус и оплату.' }); return; }
    deliveryPermits.delete(log.id);
    log.event = decision === 'received' ? 'delivery.manually_confirmed' : 'delivery.cleared';
    log.summary = decision === 'received' ? `Администратор подтвердил получение результата по заказу ${order.id}.` : `Администратор проверил заказ ${order.id} и разрешил новую попытку отправки.`;
    if (decision === 'received') {
      order.status = 'completed'; order.completedAt = new Date().toISOString();
      order.deliveryNote = 'Получение результата в Telegram подтверждено администратором.';
      broadcastToUserAndAdmins(order.userId, 'order:updated', order);
    }
    saveStore(store); res.json({ order });
  });

  app.patch('/api/admin/orders/:id', requireAdminAuth, async (req, res) => {
    const { status, deliveryNote, deliveryUrl } = req.body as {
      status?: Order['status'];
      deliveryNote?: string;
      deliveryUrl?: string;
    };

    const store = getStore();
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Заказ не найден' });
      return;
    }

    if (status && status !== order.status) {
      if (status === 'completed' && order.paymentId?.startsWith('tribute:')) {
        res.status(409).json({ error: 'Для заказа Tribute отправьте готовый файл через форму выдачи.' }); return;
      }
      if (order.paymentStatus === 'refunded' && status === 'completed') {
        res.status(409).json({ error: 'Получено уведомление о возврате. Проверьте оплату перед выдачей заказа.' });
        return;
      }
      if (order.paymentStatus === 'awaiting_confirmation' && status === 'in_progress') {
        res.status(409).json({ error: 'Оплата Tribute ещё не подтверждена. Проверьте платёж перед обработкой.' });
        return;
      }
      if (!canTransitionOrderStatus(order.status, status)) {
        res.status(400).json({ error: 'Недопустимый переход статуса заказа' });
        return;
      }
      order.status = status;
      if (status === 'in_progress' && !order.acceptedAt) {
        const now = new Date().toISOString();
        order.acceptedAt = now;
        order.deadlineAt = calculateDeadlineIso(now, order.executionDays || ORDER_EXECUTION_DAYS);
        order.paymentStatus = 'not_requested';
      }
      if (status === 'completed') {
        order.completedAt = new Date().toISOString();
      }
    }

    if (typeof deliveryNote === 'string') {
      order.deliveryNote = deliveryNote.trim().slice(0, 600);
    }
    if (typeof deliveryUrl === 'string') {
      const cleanUrl = deliveryUrl.trim();
      if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
        res.status(400).json({ error: 'Ссылка на результат должна начинаться с http:// или https://' });
        return;
      }
      order.deliveryUrl = cleanUrl.slice(0, 300);
    }

    saveStore(store);
    broadcastToUserAndAdmins(order.userId, 'order:updated', order);

    await dispatchCrmEvent({
      event: `order.${order.status}`,
      orderId: order.id,
      summary: `Админ обновил заказ ${order.id} -> ${order.status}`,
      data: order,
    });

    if (order.telegramChatId && order.status === 'completed') {
      await sendTelegramMessage(
        order.telegramChatId,
        `Ваш заказ <b>${escapeTelegramHtml(order.id)}</b> («${escapeTelegramHtml(order.title)}») выполнен!${order.deliveryNote ? `\n\nКомментарий автора: ${escapeTelegramHtml(order.deliveryNote)}` : ''}`
      );
    }

    res.json({ order });
  });

  app.post('/api/admin/ideas/:id/moderate', requireAdminAuth, async (req, res) => {
    const { decision, counterPriceRub, authorComment } = req.body as {
      decision?: 'approve' | 'reject' | 'counter';
      counterPriceRub?: unknown;
      authorComment?: unknown;
    };

    const store = getStore();
    const idea = store.ideas.find((i) => i.id === req.params.id);
    if (!idea) {
      res.status(404).json({ error: 'Идея не найдена' });
      return;
    }

    const now = new Date().toISOString();

    if (decision === 'approve') {
      if (!canTransitionIdeaStatus(idea.status, 'approved')) {
        res.status(400).json({ error: 'Идея уже обработана' });
        return;
      }
      idea.status = 'approved';
      idea.authorComment =
        typeof authorComment === 'string' ? authorComment.trim().slice(0, 400) : '';
      idea.updatedAt = now;
    } else if (decision === 'reject') {
      if (!canTransitionIdeaStatus(idea.status, 'rejected')) {
        res.status(400).json({ error: 'Нельзя отклонить в текущем статусе' });
        return;
      }
      idea.status = 'rejected';
      idea.authorComment =
        typeof authorComment === 'string' ? authorComment.trim().slice(0, 400) : '';
      idea.updatedAt = now;
    } else if (decision === 'counter') {
      if (!canTransitionIdeaStatus(idea.status, 'counter_offered')) {
        res.status(400).json({ error: 'Нельзя выставить встречную цену в текущем статусе' });
        return;
      }
      const check = validateCounterOfferInput({ counterPriceRub, authorComment });
      if (!check.ok || !check.data) {
        res.status(400).json({ error: check.error });
        return;
      }
      idea.status = 'counter_offered';
      idea.counterPriceRub = check.data.counterPriceRub;
      idea.authorComment = check.data.authorComment;
      idea.updatedAt = now;
    } else {
      res.status(400).json({ error: 'Выберите approve, reject или counter' });
      return;
    }

    saveStore(store);
    broadcastToUserAndAdmins(idea.userId, 'idea:updated', idea);

    await dispatchCrmEvent({
      event: `idea.${idea.status}`,
      ideaId: idea.id,
      summary: `Модерация идеи ${idea.id}: ${idea.status}${idea.counterPriceRub ? ` (${idea.counterPriceRub} ₽)` : ''}`,
      data: idea,
    });

    if (idea.telegramChatId) {
      const ideaTitle = escapeTelegramHtml(idea.title);
      const paymentsDeferred = true;
      const msgText =
        idea.status === 'counter_offered'
          ? `Автор предложил свою цену по вашей идее «${ideaTitle}»: <b>${idea.counterPriceRub} ₽</b>. Откройте Mini App, чтобы согласиться или отказаться.`
          : idea.status === 'approved'
          ? `Ваша идея «${ideaTitle}» одобрена за <b>${idea.proposedPriceRub} ₽</b>! ${paymentsDeferred ? 'Можно оформлять заказ в Mini App.' : 'Можно оплачивать в Mini App.'}`
          : `По вашей идее «${ideaTitle}» пришёл ответ от автора. Откройте Mini App для подробностей.`;
      await sendTelegramMessage(idea.telegramChatId, msgText);
    }

    res.json({ idea });
  });

  app.post('/api/admin/services', requireAdminAuth, (req, res) => {
    const check = validateServiceInput(req.body || {});
    if (!check.ok || !check.data) {
      res.status(400).json({ error: check.error });
      return;
    }

    const imageUrl =
      typeof req.body?.imageUrl === 'string' && req.body.imageUrl.trim()
        ? req.body.imageUrl.trim()
        : '/src/assets/images/service_sign_polaroid_1796570317047.jpg';

    const newService: ServiceItem = {
      id: `srv_${crypto.randomUUID().slice(0, 8)}`,
      ...check.data,
      imageUrl,
      active: true,
      createdAt: new Date().toISOString(),
    };

    const store = getStore();
    store.services.unshift(newService);
    saveStore(store);

    broadcastToAll('catalog:updated', store.services.filter((s) => s.active));
    res.status(201).json({ service: newService });
  });

  app.patch('/api/admin/services/:id', requireAdminAuth, (req, res) => {
    const store = getStore();
    const service = store.services.find((s) => s.id === req.params.id);
    if (!service) {
      res.status(404).json({ error: 'Услуга не найдена' });
      return;
    }

    if (typeof req.body?.active === 'boolean' && Object.keys(req.body).length === 1) {
      service.active = req.body.active;
      saveStore(store);
      broadcastToAll('catalog:updated', store.services.filter((s) => s.active));
      res.json({ service });
      return;
    }

    const check = validateServiceInput({
      title: req.body?.title ?? service.title,
      category: req.body?.category ?? service.category,
      description: req.body?.description ?? service.description,
      priceRub: req.body?.priceRub ?? service.priceRub,
      executionDays: req.body?.executionDays ?? service.executionDays,
      instructionsHint: req.body?.instructionsHint ?? service.instructionsHint,
    });
    if (!check.ok || !check.data) {
      res.status(400).json({ error: check.error });
      return;
    }

    Object.assign(service, check.data);
    if (typeof req.body?.active === 'boolean') service.active = req.body.active;
    if (typeof req.body?.imageUrl === 'string' && req.body.imageUrl.trim()) {
      service.imageUrl = req.body.imageUrl.trim();
    }

    saveStore(store);
    broadcastToAll('catalog:updated', store.services.filter((s) => s.active));
    res.json({ service });
  });

  app.delete('/api/admin/services/:id', requireAdminAuth, (req, res) => {
    const store = getStore();
    const idx = store.services.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Услуга не найдена' });
      return;
    }
    store.services.splice(idx, 1);
    saveStore(store);
    broadcastToAll('catalog:updated', store.services.filter((s) => s.active));
    res.json({ ok: true });
  });

  app.patch('/api/admin/profile', requireAdminAuth, (req, res) => {
    const store = getStore();
    const { name, handle, tagline, bio } = req.body as {
      name?: string;
      handle?: string;
      tagline?: string;
      bio?: string;
    };
    if (typeof name === 'string' && name.trim().length >= 2) {
      store.creatorProfile.name = name.trim().slice(0, 60);
    }
    if (typeof handle === 'string' && handle.trim().length >= 2) {
      store.creatorProfile.handle = handle.trim().slice(0, 40);
    }
    if (typeof tagline === 'string' && tagline.trim().length >= 5) {
      store.creatorProfile.tagline = tagline.trim().slice(0, 120);
    }
    if (typeof bio === 'string' && bio.trim().length >= 10) {
      store.creatorProfile.bio = bio.trim().slice(0, 500);
    }
    saveStore(store);
    broadcastToAll('profile:updated', store.creatorProfile);
    res.json({ creatorProfile: store.creatorProfile });
  });

  app.post('/api/admin/chat/reply', requireAdminAuth, async (req, res) => {
    const { userId, text } = req.body as { userId?: string; text?: string };
    const cleanText = typeof text === 'string' ? text.trim() : '';
    if (!userId || cleanText.length < 1 || cleanText.length > 1000) {
      res.status(400).json({ error: 'Укажите получателя и текст ответа' });
      return;
    }

    const store = getStore();
    const userRecord = store.telegramUsers.find((u) => u.userId === userId);
    const msg = {
      id: `msg_${crypto.randomUUID().slice(0, 10)}`,
      userId,
      userName: userRecord?.userName || 'Пользователь',
      senderRole: 'admin' as const,
      text: cleanText,
      createdAt: new Date().toISOString(),
    };

    store.messages.push(msg);
    saveStore(store);

    broadcastToUserAndAdmins(userId, 'chat:message', msg);

    if (userRecord?.chatId) {
      await sendTelegramMessage(
        userRecord.chatId,
        `Ответ от поддержки:\n\n${escapeTelegramHtml(cleanText)}`
      );
    }

    res.status(201).json({ message: msg });
  });

  app.post('/api/admin/broadcasts', requireAdminAuth, async (req, res) => {
    const { title, message, targetSegment, buttonText } = req.body as {
      title?: string;
      message?: string;
      targetSegment?: 'all' | 'buyers' | 'active_chat';
      buttonText?: string;
    };

    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const cleanMsg = typeof message === 'string' ? message.trim() : '';
    if (cleanTitle.length < 3 || cleanMsg.length < 5) {
      res.status(400).json({ error: 'Заголовок и текст рассылки обязательны' });
      return;
    }

    const segment: 'all' | 'buyers' | 'active_chat' =
      targetSegment === 'buyers' || targetSegment === 'active_chat' ? targetSegment : 'all';

    const store = getStore();
    const buyerIds = new Set(store.orders.map((o) => o.userId));
    const chatIds = new Set(store.messages.map((m) => m.userId));

    const targetUsers = store.telegramUsers.filter((u) => {
      if (segment === 'buyers') return buyerIds.has(u.userId);
      if (segment === 'active_chat') return chatIds.has(u.userId);
      return true;
    });

    let deliveredTelegramCount = 0;
    const appUrl = process.env.APP_URL?.trim();
    for (const u of targetUsers) {
      if (u.chatId) {
        const sent = await sendTelegramMessage(
          u.chatId,
          `<b>${escapeTelegramHtml(cleanTitle)}</b>\n\n${escapeTelegramHtml(cleanMsg)}`,
          buttonText && appUrl ? { text: buttonText, webAppUrl: appUrl } : undefined
        );
        if (sent) deliveredTelegramCount++;
      }
    }

    const broadcast = {
      id: `brd_${crypto.randomUUID().slice(0, 8)}`,
      title: cleanTitle,
      message: cleanMsg,
      targetSegment: segment,
      buttonText: typeof buttonText === 'string' ? buttonText.trim().slice(0, 40) : undefined,
      deliveredInAppCount: targetUsers.length,
      deliveredTelegramCount,
      recipientIds: targetUsers.map(u => u.userId),
      createdAt: new Date().toISOString(),
    };

    store.broadcasts.unshift(broadcast);
    saveStore(store);

    const { recipientIds, ...publicBroadcast } = broadcast;
    for (const userId of recipientIds) broadcastToUserAndAdmins(userId, 'broadcast:new', publicBroadcast);

    await dispatchCrmEvent({
      event: 'broadcast.sent',
      summary: `Рассылка «${broadcast.title}» (${targetUsers.length} в Mini App, ${deliveredTelegramCount} в Telegram)`,
      data: broadcast,
    });

    res.status(201).json({ broadcast });
  });

  app.patch('/api/admin/crm-settings', requireAdminAuth, (req, res) => {
    const rawUrl = typeof req.body?.crmWebhookUrl === 'string' ? req.body.crmWebhookUrl : '';
    const check = validateExternalWebhookUrl(rawUrl);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const store = getStore();
    store.crmWebhookUrl = check.normalized || '';
    saveStore(store);
    res.json({ crmWebhookUrl: store.crmWebhookUrl });
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, HOST, () => {
    console.log(`CreatorHub server listening on http://${HOST}:${PORT}`);
    startTelegramOutbox(getDatabasePool());
    if (process.env.TELEGRAM_SETUP !== 'false') void setupTelegramBot();
  });
}

void startServer().catch(error => { console.error('Не удалось запустить CreatorHub:', error); process.exitCode = 1; });
