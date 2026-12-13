import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupTributeProduct } from './tributeProducts';
const target='https://t.me/tribute/app?startapp=pNPF';
test('lookup uses the official API, matching Telegram link and never returns the key', async () => {
 let gotHeader=''; let gotUrl='';
 const fetcher = (async (url: unknown, opts: any) => { gotUrl=String(url); gotHeader=opts.headers['Api-Key']; return new Response(JSON.stringify({rows:[{id:456,name:'Сигна',link:'https://t.me/tribute_bot/app?startapp=pNPF',acceptCards:true}]}),{status:200}); }) as typeof fetch;
 const r=await lookupTributeProduct('secret-example','456',target,fetcher);
 assert.deepEqual(r,{kind:'found',id:'456',name:'Сигна',acceptsCards:true,configured:true});
 assert.equal(gotHeader,'secret-example'); assert.equal(new URL(gotUrl).host,'tribute.tg'); assert.ok(!JSON.stringify(r).includes('secret-example'));
 assert.deepEqual(await lookupTributeProduct('','',target,fetcher),{kind:'not_configured'});
});
test('lookup handles missing product, authorization failures, pagination and malformed responses', async () => {
 const noMatch=(async () => new Response(JSON.stringify({rows:[]}),{status:200})) as typeof fetch;
 assert.deepEqual(await lookupTributeProduct('x','',target,noMatch),{kind:'not_found',checkedPages:1,truncated:false});
 const bad=(async () => new Response('',{status:401})) as typeof fetch;
 assert.deepEqual(await lookupTributeProduct('x','',target,bad),{kind:'unavailable'});
 const malformed=(async () => new Response('{}',{status:200})) as typeof fetch;
 assert.deepEqual(await lookupTributeProduct('x','',target,malformed),{kind:'unavailable'});
 let pages=0; const many=(async () => {pages++;return new Response(JSON.stringify({rows:Array(100).fill({link:'other'})}),{status:200});}) as typeof fetch;
 assert.deepEqual(await lookupTributeProduct('x','',target,many),{kind:'not_found',checkedPages:3,truncated:true});assert.equal(pages,3);
});
