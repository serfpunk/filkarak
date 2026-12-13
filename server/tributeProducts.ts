/** Find the configured Telegram deep link without exposing the API key. */
function sameProductLink(value: unknown, expected: string): boolean {
  if (typeof value !== 'string') return false;
  try {
    const a = new URL(value), b = new URL(expected);
    const valid = (u: URL) => u.protocol === 'https:' && u.hostname === 't.me' && ['/tribute/app','/tribute_bot/app'].includes(u.pathname);
    return valid(a) && valid(b) && Boolean(a.searchParams.get('startapp')) && a.searchParams.get('startapp') === b.searchParams.get('startapp');
  } catch { return false; }
}
export type TributeLookup =
  | { kind: 'found'; id: string; name: string; acceptsCards: boolean | null; configured: boolean }
  | { kind: 'not_found'; checkedPages: number; truncated: boolean }
  | { kind: 'unavailable' | 'not_configured' };
export async function lookupTributeProduct(key: string, configuredId: string, targetUrl: string, send: typeof fetch = fetch): Promise<TributeLookup> {
  if (!key) return { kind: 'not_configured' };
  const size = 100, maxPages = 3;
  try {
    for (let page = 1; page <= maxPages; page++) {
      const response = await send(`https://tribute.tg/api/v1/products?type=custom&size=${size}&page=${page}`, {
        headers: { 'Api-Key': key, 'Accept': 'application/json' }, signal: AbortSignal.timeout(8000), redirect: 'error',
      });
      if (!response.ok) return { kind: 'unavailable' };
      const data = await response.json() as { rows?: unknown };
      if (!Array.isArray(data?.rows)) return { kind: 'unavailable' };
      const item = data.rows.find((row: any) => row && sameProductLink(row.link, targetUrl));
      if (item) {
        const id = typeof item.id === 'number' && Number.isSafeInteger(item.id) && item.id > 0 ? String(item.id) :
          typeof item.id === 'string' && /^[1-9]\d{0,19}$/.test(item.id) ? item.id : '';
        if (!id || typeof item.name !== 'string') return { kind: 'unavailable' };
        return { kind: 'found', id, name: item.name.slice(0, 200), acceptsCards: typeof item.acceptCards === 'boolean' ? item.acceptCards : null, configured: id === configuredId };
      }
      if (data.rows.length < size) return { kind: 'not_found', checkedPages: page, truncated: false };
    }
    return { kind: 'not_found', checkedPages: maxPages, truncated: true };
  } catch { return { kind: 'unavailable' }; }
}
