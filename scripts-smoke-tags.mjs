import fs from 'fs';
const d = JSON.parse(fs.readFileSync('/tmp/tags.json', 'utf8'));
if (d.success !== true) {
  console.log('FAIL:', d.error);
  process.exit(1);
}
console.log('规则数:', d.tags.length);
const groups = {};
for (const t of d.tags) {
  const k = (t.category || '(未归类)') + ' -> ' + (t.subCategory || '(无二级)');
  (groups[k] = groups[k] || []).push(t.name);
}
for (const [k, names] of Object.entries(groups)) console.log(k, '=>', names.length, '条');
console.log('字段:', JSON.stringify(Object.keys(d.tags[0])));
