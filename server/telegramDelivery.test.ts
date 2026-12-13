import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDeliveryFile, sendTelegramDelivery } from './telegramDelivery';

const jpeg = Buffer.from([0xff,0xd8,0xff,0x00]);
const mp4 = Buffer.from([0,0,0,24,0x66,0x74,0x79,0x70,0x69,0x73,0x6f,0x6d]);
test('validates size and media magic bytes', () => {
 assert.equal(validateDeliveryFile('photo',jpeg),null);
 assert.ok(validateDeliveryFile('video',jpeg));
 assert.equal(validateDeliveryFile('video_note',mp4),null);
 assert.ok(validateDeliveryFile('video_note',Buffer.alloc(0)));
 assert.ok(validateDeliveryFile('invalid',mp4));
 assert.ok(validateDeliveryFile('photo',Buffer.alloc(10*1024*1024+1)));
});
test('distinguishes confirmed send, explicit rejection and uncertain network failure', async () => {
 const ok = (async () => new Response(JSON.stringify({ok:true}),{status:200})) as typeof fetch;
 const bad = (async () => new Response(JSON.stringify({ok:false}),{status:400})) as typeof fetch;
 const down = (async () => { throw new Error('network'); }) as typeof fetch;
 assert.equal(await sendTelegramDelivery('token','123','photo',jpeg,'o1',ok),'sent');
 assert.equal(await sendTelegramDelivery('token','123','video_note',mp4,'o1',bad),'rejected');
 assert.equal(await sendTelegramDelivery('token','123','video',mp4,'o1',down),'unknown');
});
