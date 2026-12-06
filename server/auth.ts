import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getStore, saveStore, upsertTelegramUser } from './store';

const EPHEMERAL_SESSION_KEY = crypto.randomBytes(32);

function getSigningKey(): Buffer {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  return EPHEMERAL_SESSION_KEY;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function getAdminAuthStatus(): {
  hasEnvPassword: boolean;
  isClaimed: boolean;
  requiresSetup: boolean;
} {
  const hasEnvPassword = (process.env.ADMIN_PASSWORD?.trim().length || 0) >= 16;
  const store = getStore();
  const isClaimed = Boolean(store.adminCredentialHash);
  return {
    hasEnvPassword,
    isClaimed,
    requiresSetup: !hasEnvPassword,
  };
}

export function verifyAdminPasscode(passcode: string): boolean {
  const envPass = process.env.ADMIN_PASSWORD?.trim();
  if (envPass && envPass.length >= 16) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(envPass);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
  return false;
}

export function claimFirstRunAdminPasscode(passcode: string): {
  ok: boolean;
  error?: string;
} {
  const status = getAdminAuthStatus();
  if (!status.requiresSetup) {
    return { ok: false, error: 'Пароль администратора уже настроен' };
  }
  if (passcode.trim().length < 4 || passcode.trim().length > 100) {
    return { ok: false, error: 'Пароль должен содержать от 4 до 100 символов' };
  }
  const store = getStore();
  store.adminCredentialHash = hashPassword(passcode);
  saveStore(store);
  return { ok: true };
}

export function issueAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      iat: Date.now(),
      exp: Date.now() + 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningKey())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !verifyAdminToken(token)) {
    res.status(401).json({ error: 'Требуется авторизация администратора' });
    return;
  }
  next();
}

export interface ResolvedCustomerIdentity {
  userId: string;
  userName: string;
  telegramUsername: string;
  telegramChatId?: string;
  verifiedByTelegram: boolean;
}

export function verifyTelegramInitData(
  initDataRaw: string,
  botToken: string
): ResolvedCustomerIdentity | null {
  try {
    const params = new URLSearchParams(initDataRaw);
    const hash = params.get('hash');
    if (!hash) return null;

    const entries: string[] = [];
    for (const [k, v] of params.entries()) {
      if (k !== 'hash') entries.push(`${k}=${v}`);
    }
    entries.sort();
    const dataCheckString = entries.join('\n');

    const secretKey = crypto
      .createHmac('sha256', 'WebAppData')
      .update(botToken)
      .digest();
    const computedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    const a = Buffer.from(hash, 'hex');
    const b = Buffer.from(computedHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const authDate = Number(params.get('auth_date'));
    const age = Math.floor(Date.now() / 1000) - authDate;
    if (!Number.isFinite(authDate) || age < -60 || age > 86400) return null;
    const userJson = params.get('user');
    if (!userJson) return null;
    const tgUser = JSON.parse(userJson) as {
      id: number;
      first_name?: string;
      last_name?: string;
      username?: string;
    };
    const userId = `tg_${tgUser.id}`;
    const userName =
      [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || 'Пользователь Telegram';
    const telegramUsername = tgUser.username ? `@${tgUser.username}` : `id:${tgUser.id}`;

    return {
      userId,
      userName,
      telegramUsername,
      telegramChatId: String(tgUser.id),
      verifiedByTelegram: true,
    };
  } catch {
    return null;
  }
}

export function previewAllowed(remoteAddress?: string): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.DEV_PREVIEW === 'true' &&
    (remoteAddress === '127.0.0.1' || remoteAddress === '::1' || remoteAddress === '::ffff:127.0.0.1');
}
export function resolveCustomerFromRequest(req: Request): ResolvedCustomerIdentity {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const header = req.headers['x-telegram-init-data'];
  if (botToken && typeof header === 'string') {
    const verified = verifyTelegramInitData(header, botToken);
    if (verified) { upsertTelegramUser({ ...verified, chatId: verified.telegramChatId }); return verified; }
  }
  if (previewAllowed(req.socket.remoteAddress)) {
    const demo = { userId: 'local_preview', userName: 'Локальный просмотр', telegramUsername: '@local_preview', verifiedByTelegram: false };
    upsertTelegramUser(demo); return demo;
  }
  throw new Error('Откройте приложение через Telegram. Данные входа недействительны или устарели.');
}
