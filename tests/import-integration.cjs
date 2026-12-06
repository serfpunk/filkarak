const {Client} = require('pg'); const {DatabaseSync} = require('node:sqlite');
const {mkdtempSync, rmSync} = require('node:fs'); const path = require('node:path'); const os = require('node:os'); const crypto = require('node:crypto'); const {spawnSync} = require('node:child_process');
(async () => {
 if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL for a separate test database');
 const schema = 'creatorhub_test_' + crypto.randomBytes(8).toString('hex');
 const c = new Client({connectionString: process.env.TEST_DATABASE_URL}); await c.connect();
 const dir = mkdtempSync(path.join(os.tmpdir(), 'creatorhub-import-test-'));
 try {
  await c.query(`CREATE SCHEMA "${schema}"`);
  const file = path.join(dir, 'legacy.sqlite'); const sqlite = new DatabaseSync(file);
  sqlite.exec('CREATE TABLE app_state (id INTEGER PRIMARY KEY, json TEXT NOT NULL)');
  const state = { creatorProfile:{name:'Test creator',handle:'@test',tagline:'Test',bio:'Test bio',avatarUrl:'',responseTimeLabel:'test'}, services:[{id:'service-1',title:'Sign',category:'sign',description:'test description',priceRub:1234,executionDays:4,imageUrl:'',active:true,instructionsHint:'test',createdAt:'2026-12-01T10:00:00.000Z'}], orders:[],ideas:[],messages:[],broadcasts:[],crmLogs:[],telegramUsers:[],crmWebhookUrl:'' };
  sqlite.prepare('INSERT INTO app_state (id, json) VALUES (1, ?)').run(JSON.stringify(state)); sqlite.close();
  const env = {...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL,PGOPTIONS:`-c search_path=${schema}`};
  const run = () => spawnSync('./node_modules/.bin/tsx',['scripts/import-sqlite.ts',file,'--confirm'],{env,encoding:'utf8'});
  let r=run(); if (r.status !== 0) throw new Error(r.stderr || r.stdout);
  const row=(await c.query(`SELECT price_rub, execution_days FROM "${schema}".ch_services WHERE id='service-1'`)).rows[0];
  if (!row || row.price_rub!==1234 || row.execution_days!==4) throw new Error('Imported service mismatch');
  r=run(); if (r.status===0) throw new Error('Repeat import should be refused');
  console.log('PASS: legacy import into empty PostgreSQL and repeat-import protection');
 } finally { await c.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await c.end(); rmSync(dir,{recursive:true,force:true}); }
})().catch(e=>{console.error(e);process.exit(1)});
