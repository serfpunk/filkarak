export type DeliveryKind = 'photo' | 'video' | 'video_note';

/** Check locally before creating a delivery attempt. The server validates again. */
export function validateDeliverySize(kind: DeliveryKind, bytes: number): string | null {
  const maxBytes = (kind === 'photo' ? 10 : 20) * 1024 * 1024;
  if (!Number.isSafeInteger(bytes) || bytes <= 0) return 'Выберите непустой файл.';
  if (bytes > maxBytes) return kind === 'photo' ? 'Фото должно быть не больше 10 МБ.' : 'Видео должно быть не больше 20 МБ.';
  return null;
}