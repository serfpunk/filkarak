const {Client} = require('pg');
const schema = process.env.TEST_SCHEMA;
if (!process.env.TEST_DATABASE_URL || !/^creatorhub_test_[a-f0-9]+$/.test(schema || '')) throw new Error('Explicit TEST_DATABASE_URL and safe temporary schema required');
(async () => {
 const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
 await client.connect();
 if (process.argv[2] === 'create') await client.query(`CREATE SCHEMA "${schema}"`);
 else if (process.argv[2] === 'update-service') await client.query(`UPDATE "${schema}".ch_services SET price_rub=1500`);
 else if (process.argv[2] === 'drop') await client.query(`DROP SCHEMA "${schema}" CASCADE`);
 else throw new Error('Use create or drop');
 await client.end();
})().catch(e => { console.error(e); process.exit(1); });
