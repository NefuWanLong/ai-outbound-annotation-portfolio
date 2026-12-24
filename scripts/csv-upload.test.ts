import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCsvUpload, CsvUploadError, MAX_CSV_BYTES } from '../lib/csv-upload';
import { POST } from '../app/api/import/csv/route';

test('raw CSV above 10 MiB remains byte-exact (including multiline Chinese)', async () => {
  const text = '用户ID,userprompt\nu,"多行\n' + 'x'.repeat(11 * 1024 * 1024) + '"';
  const bytes = await readCsvUpload(new Request('http://local', { method: 'POST', body: text }), MAX_CSV_BYTES);
  assert.equal(new TextDecoder().decode(bytes), text);
});
test('multipart above 10 MiB retains closing boundary and CSV bytes', async () => {
  const text = 'userprompt\n"' + 'x'.repeat(11 * 1024 * 1024) + '\n中文"';
  const form = new FormData();
  form.append('file', new File([text], 'large.csv', { type: 'text/csv' }));
  const request = new Request('http://local', { method: 'POST', body: form });
  const bytes = await readCsvUpload(request, MAX_CSV_BYTES);
  const decoded = await new Response(bytes as BodyInit, {
    headers: { 'Content-Type': request.headers.get('content-type')! },
  }).formData();
  assert.equal(await (decoded.get('file') as File).text(), text);
});
test('bounded reader rejects declared/actual oversize and truncated body', async () => {
  for (const [body, headers, limit, status] of [
    ['abc', { 'content-length': '100' }, 10, 413],
    ['abcdefghijk', {}, 10, 413],
    ['abc', { 'content-length': '5' }, 10, 400],
  ] as const) {
    await assert.rejects(readCsvUpload(new Request('http://local', { method: 'POST', body, headers }), limit),
      (error: unknown) => error instanceof CsvUploadError && error.status === status);
  }
  assert.equal((await readCsvUpload(new Request('http://local', { method: 'POST', body: '123' }), 3)).length, 3);
});
test('route rejects malformed multipart and raw mode errors before database access', async () => {
  for (const contentType of ['multipart/form-data', 'multipart/form-data; boundary=missing']) {
    const response = await POST(new Request('http://local/api/import/csv', {
      method: 'POST', headers: { 'Content-Type': contentType }, body: 'broken',
    }));
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /boundary|不完整/);
  }
  const response = await POST(new Request('http://local/api/import/csv', {
    method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: 'x',
  }));
  assert.equal(response.status, 415);
});
test('route rejects oversized raw and multipart uploads before parsing/database', async () => {
  for (const contentType of ['text/csv', 'multipart/form-data; boundary=x']) {
    const response = await POST(new Request('http://local/api/import/csv?mode=prompt-only', {
      method: 'POST', headers: { 'Content-Type': contentType, 'Content-Length': String(35 * 1024 * 1024) }, body: 'x',
    }));
    assert.equal(response.status, 413);
  }
});
