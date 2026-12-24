const { Pool } = require('pg');
require('dotenv').config({ path: '.env.local' });
const pool = new Pool({ connectionString: process.env.USER_POSTGRESQL_URL });
(async () => {
  const cols = await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name='vbe44tzkgsjg_labels' ORDER BY ordinal_position");
  console.log('label columns:', cols.rows.map(r => r.column_name).join(', '));
  const labels = await pool.query("SELECT * FROM vbe44tzkgsjg_labels ORDER BY id");
  console.log('=== labels (all) ===');
  console.log(JSON.stringify(labels.rows, null, 1));
  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
