import crypto from 'node:crypto';
import net from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import type { CrmLogEntry } from '../src/shared/domain';
import { afterCommit, getStore, saveStore } from './store';
import { retainCrmLogs } from './crmRetention';
import { verifyTelegramInitData, previewAllowed } from './auth';

interface SocketClientMeta {
  ws: WebSocket;
  userId: string;
  isAdmin: boolean;
}

const clients = new Set<SocketClientMeta>();

export function attachWebSocketClients(wss: WebSocketServer, verifyAdmin: (token: string) => boolean): void {
  wss.on('connection', (ws, req) => {
    const userId = '';
    const meta: SocketClientMeta = {
      ws,
      userId,
      isAdmin: false,
    };
    clients.add(meta);

    // Customer authentication must precede delivery of personal events.

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string; initData?: string };
        if (msg.type === 'auth:customer') {
          const token = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
          const verified = token && msg.initData ? verifyTelegramInitData(msg.initData, token) : null;
          meta.userId = verified ? verified.userId : previewAllowed(req.socket.remoteAddress) ? 'local_preview' : '';
          if (!meta.userId) ws.close(1008, 'Unauthorized');
        }
        if (msg.type === 'auth:admin' && typeof msg.token === 'string') {
          meta.isAdmin = verifyAdmin(msg.token);
          ws.send(JSON.stringify({ event: 'auth:admin_ack', payload: { isAdmin: meta.isAdmin } }));
        }
      } catch {
        // ignore malformed frames
      }
    });

    ws.on('close', () => {
      clients.delete(meta);
    });
  });
}

export function broadcastToAll(event: string, payload: unknown): void {
  const frame = JSON.stringify({ event, payload });
  afterCommit(() => {
    for (const c of clients) {
      if (c.ws.readyState === WebSocket.OPEN) c.ws.send(frame);
    }
  });
}

export function broadcastToAdmins(event: string, payload: unknown): void {
  const frame = JSON.stringify({ event, payload });
  afterCommit(() => {
    for (const c of clients) {
      if (c.isAdmin && c.ws.readyState === WebSocket.OPEN) c.ws.send(frame);
    }
  });
}

export function broadcastToUserAndAdmins(userId: string, event: string, payload: unknown): void {
  const frame = JSON.stringify({ event, payload });
  afterCommit(() => {
    for (const c of clients) {
      if ((c.isAdmin || c.userId === userId) && c.ws.readyState === WebSocket.OPEN) c.ws.send(frame);
    }
  });
}

function isPrivateOrLoopbackIp(host: string): boolean {
  const clean = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    clean === 'localhost' ||
    clean === '::1' ||
    clean === '0.0.0.0' ||
    clean.endsWith('.local') ||
    clean.endsWith('.internal')
  ) {
    return true;
  }

  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts[0] === 127) return true;
    if (parts[0] === 10) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 0) return true;
  }

  if (net.isIPv6(clean)) {
    if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe80')) {
      return true;
    }
  }

  return false;
}

export function validateExternalWebhookUrl(rawUrl: string): {
  ok: boolean;
  error?: string;
  normalized?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: true, normalized: '' };

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Некорректный формат URL вебхука CRM' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Разрешены только протоколы https:// или http://' };
  }

  if (isPrivateOrLoopbackIp(parsed.hostname)) {
    return { ok: false, error: 'Запрещены локальные и внутренние IP-адреса для CRM webhook' };
  }

  return { ok: true, normalized: parsed.toString() };
}

export async function dispatchCrmEvent(params: {
  event: string;
  orderId?: string;
  ideaId?: string;
  summary: string;
  data: unknown;
}): Promise<CrmLogEntry> {
  const store = getStore();
  let webhookStatus: CrmLogEntry['webhookStatus'] = 'not_configured';

  const webhookUrl = store.crmWebhookUrl?.trim();
  if (webhookUrl) {
    const check = validateExternalWebhookUrl(webhookUrl);
    if (check.ok && check.normalized) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const resp = await fetch(check.normalized, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: params.event,
            timestamp: new Date().toISOString(),
            data: params.data,
          }),
          signal: controller.signal,
        });
        clearTimeout(timeout);
        webhookStatus = resp.ok ? 'sent' : 'failed';
      } catch {
        webhookStatus = 'failed';
      }
    } else {
      webhookStatus = 'failed';
    }
  }

  const entry: CrmLogEntry = {
    id: `crm_${crypto.randomUUID().slice(0, 8)}`,
    event: params.event,
    orderId: params.orderId,
    ideaId: params.ideaId,
    summary: params.summary,
    webhookStatus,
    createdAt: new Date().toISOString(),
  };

  store.crmLogs.unshift(entry);
  store.crmLogs = retainCrmLogs(store.crmLogs);
  saveStore(store);

  broadcastToAdmins('crm:log', entry);
  return entry;
}
