const WebSocket = require('ws');
const port = process.env.TEST_PORT;
const good = new WebSocket(`ws://127.0.0.1:${port}/ws`);
const forged = new WebSocket(`ws://127.0.0.1:${port}/ws?userId=tg_101`);
let receivedGood = false, receivedForged = false;
good.on('message', m => { if (JSON.parse(m).event === 'order:updated') receivedGood = true; });
forged.on('message', m => { if (JSON.parse(m).event === 'order:updated') receivedForged = true; });
const open = ws => new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); });
(async () => {
  await Promise.all([open(good), open(forged)]);
  good.send(JSON.stringify({ type: 'auth:customer', initData: process.env.TEST_INIT_A }));
  forged.send(JSON.stringify({ type: 'auth:customer', initData: process.env.TEST_INIT_B }));
  await new Promise(r => setTimeout(r, 200));
  const res = await fetch(`http://127.0.0.1:${port}/api/admin/orders/${process.env.TEST_ORDER}`, {
    method:'PATCH', headers: { 'Content-Type':'application/json', Authorization:`Bearer ${process.env.TEST_ADMIN}` }, body:JSON.stringify({ deliveryNote:'test' })
  });
  if (!res.ok) throw new Error('Order update failed');
  await new Promise(r => setTimeout(r, 200));
  if (!receivedGood || receivedForged) throw new Error(`WebSocket isolation failure: good=${receivedGood} forged=${receivedForged}`);
  good.close(); forged.close(); console.log('PASS: WebSocket identity isolation');
  process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
