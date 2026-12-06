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
import { databaseRequest, initializeDatabase, getStore, saveStore } from './server/store';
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

async function startServer(): Promise<void> {
  await initializeDatabase();
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', databaseRequest);
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  attachWebSocketClients(wss, verifyAdminToken);

  app.use(['/api/bootstrap', '/api/orders', '/api/ideas', '/api/chat/messages'], (req, res, next) => {
    try { (req as any).customer = resolveCustomerFromRequest(req); next(); }
    catch { res.status(401).json({ error: 'Откройте приложение через Telegram. Данные входа недействительны или устарели.' }); }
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
        status: 'in_progress',
        paymentStatus: 'not_requested',
        executionDays: service.executionDays,
        acceptedAt: now,
        deadlineAt: calculateDeadlineIso(now, service.executionDays),
        createdAt: now,
      };

      store.orders.unshift(newOrder);
      saveStore(store);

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
      const { action, paymentMethod } = req.body as {
        action?: 'accept' | 'decline' | 'pay_approved';
        paymentMethod?: PaymentMethodType;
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

      if (action === 'accept' || action === 'pay_approved') {
        if (idea.status === 'counter_offered') {
          if (!canTransitionIdeaStatus(idea.status, 'counter_accepted')) {
            res.status(400).json({ error: 'Недопустимый переход статуса' });
            return;
          }
          idea.status = 'counter_accepted';
          idea.updatedAt = new Date().toISOString();
        } else if (idea.status !== 'approved' && idea.status !== 'counter_accepted') {
          res.status(400).json({ error: 'Идея ещё не одобрена для оплаты' });
          return;
        }

        if (idea.linkedOrderId) {
          res.status(409).json({ error: 'По этой идее заказ уже создан' }); return;
        }
        const finalPriceRub = idea.counterPriceRub && idea.status === 'counter_accepted'
          ? idea.counterPriceRub : idea.proposedPriceRub;
        const orderId = `ORD-${crypto.randomUUID()}`;
        const now = new Date().toISOString();
        const newOrder: Order = {
          id: orderId,
          userId: customer.userId,
          userName: customer.userName,
          telegramUsername: customer.telegramUsername,
          telegramChatId: customer.telegramChatId,
          ideaId: idea.id,
          title: `Идея: ${idea.title}`,
          customInstructions: idea.description,
          amountRub: finalPriceRub,
          status: 'in_progress',
          paymentStatus: 'not_requested',
          executionDays: ORDER_EXECUTION_DAYS,
          acceptedAt: now,
          deadlineAt: calculateDeadlineIso(now, ORDER_EXECUTION_DAYS),
          createdAt: now,
        };

        idea.linkedOrderId = newOrder.id;
        idea.status = 'ordered';
        store.orders.unshift(newOrder);
        saveStore(store);

        broadcastToUserAndAdmins(customer.userId, 'idea:updated', idea);
        broadcastToUserAndAdmins(customer.userId, 'order:created', newOrder);

        await dispatchCrmEvent({
          event: 'idea.checkout_started',
          ideaId: idea.id,
          orderId: newOrder.id,
          summary: `Покупатель принял цену ${finalPriceRub} ₽ по идее ${idea.id}, создан заказ ${newOrder.id}`,
          data: { idea, order: newOrder },
        });

        res.json({ idea, order: newOrder, paymentMode: 'disabled' });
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
  app.get('/api/admin/dashboard', requireAdminAuth, (_req, res) => {
    const store = getStore();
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
    });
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
    if (process.env.TELEGRAM_SETUP !== 'false') void setupTelegramBot();
  });
}

void startServer().catch(error => { console.error('Не удалось запустить CreatorHub:', error); process.exitCode = 1; });
