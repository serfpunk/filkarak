import type { ServiceItem } from '../shared/domain';

// Temporary mapping for the single test product. Keep the price in sync with Tribute.
export const TRIBUTE_TEST_URL = 'https://t.me/dwcwwdcwdc/2';

export function isTributeTestService(service: ServiceItem): boolean {
  return service.title.trim() === 'Персональная сигна от Фила Каракурта' && service.priceRub === 100;
}
