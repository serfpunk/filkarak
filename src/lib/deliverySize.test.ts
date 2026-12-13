import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDeliverySize } from './deliverySize';

test('checks file size before creating a delivery attempt', () => {
  const mb = 1024 * 1024;
  assert.equal(validateDeliverySize('photo', 10 * mb), null);
  assert.match(validateDeliverySize('photo', 10 * mb + 1)!, /10 МБ/);
  assert.equal(validateDeliverySize('video', 20 * mb), null);
  assert.match(validateDeliverySize('video_note', 20 * mb + 1)!, /20 МБ/);
  assert.ok(validateDeliverySize('video', 0));
  assert.ok(validateDeliverySize('photo', NaN));
});