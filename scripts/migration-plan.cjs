// Shared by next.config.js, the release CLI and the packaging step. Never connect here.
const { readdirSync, readFileSync, writeFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const root = path.resolve(__dirname, '../supabase');
const baseline = '20261219000000_annotation_execution_lifecycle.sql';
const sha = s => createHash('sha256').update(s).digest('hex');

function discover(dir = path.join(root, 'migrations')) {
  const names = readdirSync(dir, { withFileTypes: true });
  const versions = new Set();
  return names.map(entry => {
    const file = entry.name;
    if (!entry.isFile() || !/^\d{14}_[a-z0-9_]+\.sql$/.test(file) || versions.has(file.slice(0,14)))
      throw new Error('Invalid or duplicate migration version: ' + file);
    versions.add(file.slice(0,14));
    const sql = readFileSync(path.join(dir,file),'utf8').replace(/\r\n/g,'\n');
    if (!sql.trim()) throw new Error('Empty migration: ' + file);
    return {file, sha256:sha(sql), sql};
  }).sort((a,b) => a.file < b.file ? -1 : 1);
}

// Never infer safety from a blacklist. Only one fully parsed, nullable column
// with no default, expression, comments, user-defined type or second statement.
function addition(sql) {
  const match = /^ALTER\s+TABLE\s+(?:public\.)?(vbe44tzkgsjg_[a-z0-9_]+)\s+ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+([a-z_][a-z0-9_]*)\s+(text|integer|bigint|boolean|timestamptz|jsonb|uuid)\s*;$/i.exec(sql.trim());
  if (!match || match[1].length > 63 || match[2].length > 63) return null;
  const [,table,column,type] = match.map(s=>s.toLowerCase());
  if (table === 'vbe44tzkgsjg_schema_migrations') return null;
  return {table,column,type};
}

function plan(files) {
  const i = files.findIndex(f=>f.file===baseline);
  if (i < 0) throw new Error('Missing migration baseline: ' + baseline);
  // Old scripts include data resets. Fingerprint the complete history, never replay it.
  const history = files.slice(0,i+1).map(({file,sha256})=>[file,sha256]);
  return [{file:baseline, sha256:sha(JSON.stringify(history))},
    ...files.slice(i+1).map(({file,sha256,sql})=>({file,sha256,addition:addition(sql)}))];
}

function checkPlan(extend = false) {
  const files = discover();
  const actual = plan(files);
  const target = path.join(root,'migration-lock.json');
  const locked = JSON.parse(readFileSync(target,'utf8'));
  if (!locked.length || JSON.stringify(locked)!==JSON.stringify(actual.slice(0,locked.length)))
    throw new Error('Migration history modified, removed or inserted out of order. Restore history and append a new version.');
  if (actual.length > locked.length) {
    if (!extend) throw new Error('Unregistered migration: '+actual[locked.length].file+'; run pnpm db:register and commit migration-lock.json');
    writeFileSync(target,JSON.stringify(actual,null,2)+'\n');
  }
  return files;
}
module.exports = {discover,plan,checkPlan,addition};
if (require.main===module) {
  const files=checkPlan(process.argv.includes('--register'));
  console.log('Migration history verified:',files.length,'files. Latest:',files.at(-1).file);
}
