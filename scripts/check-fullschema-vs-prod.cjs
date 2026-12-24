// Cross-check full-schema.sql declared structures against the captured production catalog.
const cat=require('/workspace/vbe44tzkgsjg/.planning/database-migration-audit/production-catalog-before.json');
const fs=require('fs');
const sql=fs.readFileSync('/workspace/vbe44tzkgsjg/supabase/full-schema.sql','utf8');
const blocks=[...sql.matchAll(/CREATE TABLE IF NOT EXISTS (vbe44tzkgsjg_\w+) \(([\s\S]*?)\n\);/g)];
let missingCols=[];
for(const [,table,body] of blocks){
  for(const line of body.split('\n')){
    const m=line.trim().match(/^([a-z_][a-z_0-9]*)\s+/);
    if(m){
      const col=m[1];
      const upper=col.toUpperCase();
      if(['UNIQUE','PRIMARY','CHECK','FOREIGN','CONSTRAINT','EXCLUDE'].includes(upper))continue;
      const inProd=cat.columns.find(c=>c.table_name===table&&c.column_name===col);
      const addedLater=sql.includes('ADD COLUMN IF NOT EXISTS '+col);
      if(!inProd && !addedLater)missingCols.push(table+'.'+col);
    }
  }
}
console.log('CREATE TABLE columns missing in prod:',missingCols.length?missingCols:'NONE');
const adds=[...sql.matchAll(/ADD COLUMN IF NOT EXISTS ([a-z_][a-z_0-9]*)/g)].map(m=>m[1]);
console.log('ADD COLUMN count:',adds.length);
const tablesInAlter=[...new Set([...sql.matchAll(/ALTER TABLE (vbe44tzkgsjg_\w+)/g)].map(m=>m[1]))];
console.log('ALTER targets:',tablesInAlter.join(','));
// any ALTER target table missing entirely?
for(const t of tablesInAlter){ if(!cat.tables.includes(t)) console.log('ALTER TARGET MISSING IN PROD:',t); }
