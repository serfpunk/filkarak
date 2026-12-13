export type DeliveryKind = 'photo' | 'video' | 'video_note';
export const DELIVERY_MAX_BYTES = 20 * 1024 * 1024;

/** Accept a conservative set of file formats. Never trust the uploaded file name. */
export function validateDeliveryFile(kind: string, bytes: Buffer): string | null {
  if (!Buffer.isBuffer(bytes) || !bytes.length) return 'Выберите файл.';
  if (bytes.length > DELIVERY_MAX_BYTES || (kind === 'photo' && bytes.length > 10 * 1024 * 1024)) return 'Файл слишком большой.';
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const mp4 = bytes.length >= 12 && bytes.subarray(4, 8).toString('ascii') === 'ftyp';
  if (kind === 'photo') return jpeg || png ? null : 'Фото должно быть в формате JPEG или PNG.';
  if (kind === 'video' || kind === 'video_note') return mp4 ? null : 'Видео должно быть в формате MP4.';
  return 'Неизвестный тип результата.';
}

export type DeliverySendResult = 'sent' | 'rejected' | 'unknown';
export async function sendTelegramDelivery(token: string, chatId: string, kind: DeliveryKind,
  bytes: Buffer, orderId: string, send: typeof fetch = fetch): Promise<DeliverySendResult> {
  if (!token || !/^\d+$/.test(chatId)) return 'rejected';
  const method = kind === 'photo' ? 'sendPhoto' : kind === 'video' ? 'sendVideo' : 'sendVideoNote';
  const field = kind === 'photo' ? 'photo' : kind === 'video' ? 'video' : 'video_note';
  const jpeg = kind === 'photo' && bytes[0] === 0xff;
  const mime = kind === 'photo' ? (jpeg ? 'image/jpeg' : 'image/png') : 'video/mp4';
  const extension = kind === 'photo' ? (jpeg ? 'jpg' : 'png') : 'mp4';
  const form = new FormData();
  form.append('chat_id', chatId);
  form.append(field, new Blob([Uint8Array.from(bytes).buffer], { type: mime }), `result.${extension}`);
  if (kind !== 'video_note') form.append('caption', `Готовый результат по заказу ${orderId}`);
  try {
    const response = await send(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', body: form, signal: AbortSignal.timeout(60000) });
    const data = await response.json().catch(() => null) as { ok?: boolean } | null;
    if (response.ok && data?.ok === true) return 'sent';
    return data?.ok === false && response.status >= 400 && response.status < 500 ? 'rejected' : 'unknown';
  } catch { return 'unknown'; }
}
