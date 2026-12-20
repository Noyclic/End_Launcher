import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const js = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const start = js.indexOf('async function exportInstanceWithDialog(');
const end = js.indexOf('async function pickAndImportLocalPath(', start);
assert.ok(start >= 0 && end > start);

function fixture(selected) {
  const calls = [], toasts = [];
  const ctx = vm.createContext({
    showToast(message) { toasts.push(message); },
    invoke: async (method, args) => {
      calls.push({ method, args });
      return method === 'pick_local_path' ? selected : args.path;
    },
  });
  vm.runInContext(js.slice(start, end), ctx);
  return { run: () => ctx.exportInstanceWithDialog({ id: 'temporary-profile' }), calls, toasts };
}

test('cancelled Save As never calls the ZIP writer', async () => {
  const { run, calls, toasts } = fixture(null);
  assert.equal(await run(), false);
  assert.deepEqual(calls.map(x => x.method), ['pick_local_path']);
  assert.match(toasts[0], /Экспорт отменён/);
});

test('confirmed Save As sends the chosen ZIP path unchanged to the writer', async () => {
  const path = '/temporary/Моя сборка.zip';
  const { run, calls, toasts } = fixture(path);
  assert.equal(await run(), true);
  assert.deepEqual(calls.map(x => x.method), ['pick_local_path', 'export_instance_to_path']);
  assert.equal(calls[0].args.kind, 'export');
  assert.equal(calls[1].args.id, 'temporary-profile');
  assert.equal(calls[1].args.path, path);
  assert.ok(toasts[0].endsWith(path));
});
