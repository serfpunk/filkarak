import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifyTributeSignature } from './tributeSignature';

test('Tribute signature verifies only the exact raw request body and correct key', () => {
  const body = Buffer.from('{"name":"new_digital_product","payload":{"purchase_id":123}}');
  const key = 'test-webhook-key';
  const signature = createHmac('sha256', key).update(body).digest('hex');
  assert.equal(verifyTributeSignature(body, signature, key), true);
  assert.equal(verifyTributeSignature(Buffer.from(body.toString() + ' '), signature, key), false);
  assert.equal(verifyTributeSignature(body, signature, 'other'), false);
  assert.equal(verifyTributeSignature(body, undefined, key), false);
  assert.equal(verifyTributeSignature(body, 'bad', key), false);
  assert.equal(verifyTributeSignature(body, signature, ''), false);
});
