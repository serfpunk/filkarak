import { getStore, upsertTelegramUser } from './store';

export function getTelegramBotConfig(): {
  botTokenConfigured: boolean;
  appUrl: string;
} {
  return {
    botTokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
    appUrl: process.env.APP_URL?.trim() || 'http://localhost:3000',
  };
}

export function escapeTelegramHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}


function isHttpsUrl(url: string): boolean {
  return url.startsWith('https://');
}

export async function sendTelegramMessage(
  chatId: string,
  text: string,
  button?: { text: string; webAppUrl?: string }
): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || !chatId) return false;

  try {
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    };

    if (button?.webAppUrl && isHttpsUrl(button.webAppUrl)) {
      payload.reply_markup = {
        inline_keyboard: [
          [
            {
              text: button.text,
              web_app: { url: button.webAppUrl },
            },
          ],
        ],
      };
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      const body = await res.text();
      console.error(`Telegram sendMessage failed (${res.status}): ${body.slice(0, 300)}`);
    }

    return res.ok;
  } catch (err) {
    console.error('Telegram sendMessage error:', err instanceof Error ? err.message : err);
    return false;
  }
}

function rememberTelegramUser(msg: {
  chat: { id: number };
  from?: { id?: number; first_name?: string; last_name?: string; username?: string };
}): void {
  const telegramId = msg.from?.id ?? msg.chat.id;
  const userName =
    [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ') || 'Пользователь Telegram';
  upsertTelegramUser({
    userId: `tg_${telegramId}`,
    userName,
    telegramUsername: msg.from?.username ? `@${msg.from.username}` : `id:${telegramId}`,
    chatId: String(msg.chat.id),
  });
}

export async function handleTelegramWebhookUpdate(update: {
  message?: {
    chat: { id: number };
    from?: { id?: number; first_name?: string; last_name?: string; username?: string };
    text?: string;
  };
}): Promise<void> {
  const msg = update.message;
  if (!msg || !msg.chat?.id) return;

  rememberTelegramUser(msg);

  const chatId = String(msg.chat.id);
  const text = (msg.text || '').trim();
  const store = getStore();
  const appUrl = process.env.APP_URL?.trim() || '';
  const creatorName = store.creatorProfile.name;
  const openUrl = isHttpsUrl(appUrl) ? appUrl : '';

  if (!openUrl) {
    await sendTelegramMessage(
      chatId,
      `Привет${msg.from?.first_name ? `, ${escapeTelegramHtml(msg.from.first_name)}` : ''}! Бот <b>${escapeTelegramHtml(creatorName)}</b> запущен, но Mini App ещё без публичного HTTPS-адреса.\n\nВпишите его в APP_URL и перезапустите сервер.`
    );
    return;
  }

  if (text.startsWith('/start')) {
    await sendTelegramMessage(
      chatId,
      `Привет${msg.from?.first_name ? `, ${escapeTelegramHtml(msg.from.first_name)}` : ''}! Добро пожаловать в студию <b>${escapeTelegramHtml(creatorName)}</b>.\n\nИнформация о доступных услугах — в Mini App. Тестовую сигну можно оплатить через Tribute. После оплаты дождитесь проверки заказа. Если подтверждение задерживается, не платите повторно — напишите в поддержку. Идею можно предложить в Mini App, но оформление заказа по идее пока недоступно.`,
      { text: 'Открыть Mini App', webAppUrl: openUrl }
    );
    return;
  }

  if (text.startsWith('/orders')) {
    await sendTelegramMessage(
      chatId,
      'Статус заказов и таймер выполнения — во вкладке «Мои заказы».',
      { text: 'Мои заказы', webAppUrl: `${openUrl}?tab=orders` }
    );
    return;
  }

  if (text.startsWith('/support')) {
    await sendTelegramMessage(
      chatId,
      'Напишите автору во вкладке «Поддержка». Ответ приходит в этот чат и в Mini App.',
      { text: 'Написать в поддержку', webAppUrl: `${openUrl}?tab=support` }
    );
    return;
  }

  await sendTelegramMessage(
    chatId,
    'Откройте каталог кнопкой ниже. Команды: /orders и /support.',
    { text: 'Открыть каталог', webAppUrl: openUrl }
  );
}

async function telegramApi(method: string, body: unknown): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return false;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      const text = await res.text();
      console.error(`Telegram ${method} failed (${res.status}): ${text.slice(0, 300)}`);
    }
    return res.ok;
  } catch (err) {
    console.error(`Telegram ${method} error:`, err instanceof Error ? err.message : err);
    return false;
  }
}

export async function setupTelegramBot(): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    console.log('Telegram bot token is not set. Mini App works in the browser only.');
    return;
  }

  await telegramApi('setMyCommands', {
    commands: [
      { command: 'start', description: 'Открыть Mini App и каталог' },
      { command: 'orders', description: 'Мои заказы и сроки' },
      { command: 'support', description: 'Чат поддержки' },
    ],
  });

  const appUrl = process.env.APP_URL?.trim() || '';
  if (!isHttpsUrl(appUrl)) {
    console.warn(
      'APP_URL is not an https address. Telegram webhook and the Mini App menu button were not set.'
    );
    return;
  }

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || '';
  if (!/^[A-Za-z0-9_-]{16,256}$/.test(secret)) { console.warn('Set TELEGRAM_WEBHOOK_SECRET (16–256 characters)'); return; }
  const webhookOk = await telegramApi('setWebhook', {
    url: `${appUrl}/api/telegram/webhook`,
    secret_token: secret,
    allowed_updates: ['message'],
  });
  const menuOk = await telegramApi('setChatMenuButton', {
    menu_button: {
      type: 'web_app',
      text: 'Открыть',
      web_app: { url: appUrl },
    },
  });

  console.log(
    `Telegram webhook ${webhookOk ? 'set' : 'not set'} and menu button ${menuOk ? 'set' : 'not set'} for ${appUrl}`
  );
}
