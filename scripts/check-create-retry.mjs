import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const js = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
function section(start, end) {
  const offset = js.indexOf(start);
  const limit = js.indexOf(end, offset + start.length);
  assert.ok(offset !== -1 && limit > offset, start);
  return js.slice(offset, limit);
}

function fixture(loader, selectedVersion = 'loader-1') {
  const elements = new Map(), progress = [], calls = [];
  let rejectNextCreate = true;
  const $ = (id) => {
    if (!elements.has(id)) elements.set(id, {
      value: '', hidden: false, disabled: false,
      addEventListener(_name, run) { this.run = run; },
      click() { if (!this.disabled) return (this.lastRun = this.run()); },
      focus() {}, removeAttribute() {}, getAttribute: () => 'false',
    });
    return elements.get(id);
  };
  $('ni-name').value = 'Test profile';
  $('ni-version').value = '1.21';
  $('ni-loader').value = loader;
  const ctx = vm.createContext({
    $, createInstanceOpenRequest: 1, selectedLoaderVersion: selectedVersion,
    updateCreateProgress(message) { progress.push(message); },
    resetCreateProgress() {}, closeNewInstance() {}, showToast() {}, loadInstances: async () => {},
    prismLoaderDescriptions: {}, currentUi: 'end',
    invoke: async (method, args) => {
      calls.push({ method, args });
      if (method === 'create_instance' && rejectNextCreate) {
        rejectNextCreate = false;
        throw new Error('test write failure');
      }
      return { id: 'temporary-profile' };
    },
  });
  vm.runInContext([
    section('let createInstanceOperation = null;', 'function resetCreateProgress()'),
    section("$('ni-retry')?.addEventListener", "$('ni-window-close')"),
    section("$('ni-create').addEventListener('click', async", "$('mods-back')"),
  ].join('\n'), ctx);
  return { $, ctx, progress, calls };
}

for (const [loader, installer] of [
  ['fabric', 'install_fabric'], ['quilt', 'install_quilt'], ['forge', 'install_forge'],
]) {
  test(loader + ': retry reuses prepared loader after failed save and clears on success', async () => {
    const { $, progress, calls } = fixture(loader);
    await $('ni-create').click();
    assert.equal($('ni-retry').hidden, false);
    assert.match($('ni-msg').textContent, /Загрузчик подготовлен, но экземпляр не создан/);
    const checkpoint = progress.length;
    $('ni-retry').click();
    await $('ni-create').lastRun;
    assert.deepEqual(calls.map(x => x.method), [installer, 'create_instance', 'create_instance']);
    assert.match(progress[checkpoint], /уже подготовлен/);
    assert.equal($('ni-retry').hidden, true);
    assert.equal($('ni-name').value, '');
    $('ni-retry').click();
    assert.equal(calls.length, 3);
  });
}

test('changing the pinned loader version prepares the changed version again', async () => {
  const { $, ctx, calls } = fixture('fabric');
  await $('ni-create').click();
  ctx.selectedLoaderVersion = 'loader-2';
  await $('ni-create').click();
  assert.deepEqual(calls.filter(x => x.method === 'install_fabric').map(x => x.args.loaderVersion), ['loader-1', 'loader-2']);
  assert.equal($('ni-retry').hidden, true);
});
