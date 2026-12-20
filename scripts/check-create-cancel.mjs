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

function fixture(delayed, version = '1.21') {
  const elements = new Map(), calls = [], writes = [], groups = [], toasts = [];
  let resolve, reject;
  const gate = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  const doc = { body: {}, activeElement: null };
  const $ = (id) => {
    if (!elements.has(id)) elements.set(id, {
      value: '', style: {}, attrs: new Map(),
      addEventListener(_name, run) { this.run = run; },
      focus() { writes.push(['focus', id]); },
      querySelector() { return null; },
      setAttribute(key, value) { this.attrs.set(key, value); },
      removeAttribute(key) { this.attrs.delete(key); },
      getAttribute(key) { return this.attrs.get(key); },
    });
    return elements.get(id);
  };
  $('new-instance').parentElement = doc.body;
  $('ni-name').value = 'Test profile';
  $('ni-version').value = version;
  $('ni-loader').value = 'fabric';
  $('ni-group').value = 'Temporary group';
  const ctx = vm.createContext({
    $, document: doc, createInstanceOpenRequest: 0, createInstanceReturnFocus: null,
    prismLoaderVersionRequest: 0, selectedLoaderVersion: 'loader-1', prismLoaderVersions: [],
    releaseIds: [], prismCreateVersionMetadata: {}, prismLoaderDescriptions: {}, currentUi: 'prism',
    restoreNewInstanceLocation() {}, setPrismCreateMode() {}, applyPrismCreateLoaderPreference() {},
    renderPrismCreateVersionBrowser() { writes.push(['releases']); },
    renderPrismLoaderVersionBrowser() { writes.push(['loaders']); },
    readPrismLoaderVersionPreferences: () => ({}), prismLoaderVersionStorageKey: () => 'test',
    fillSelect(element, _ids, value) { writes.push(['select', element === $('ni-version') ? 'create' : 'mods']); element.value = value; },
    savePrismInstanceGroup(instance, group) { groups.push([instance.id, group]); },
    showToast(message) { toasts.push(message); }, loadInstances: async () => {},
    invoke: async (method, args) => {
      calls.push({ method, args });
      if (method === delayed) return gate;
      if (method === 'list_java_versions') return ['1.21'];
      if (method === 'list_loader_versions') return [{ version: 'loader-1' }];
      return { id: 'temporary-profile' };
    },
  });
  const maybe$ = id => id === 'ni-group-options' ? null : $(id);
  ctx.$ = maybe$;
  vm.runInContext([
    section('async function loadReleases(', 'for (const id of [\'ni-version-search\''),
    section('async function loadPrismLoaderVersions()', "$('ni-loader')?.addEventListener"),
    section("$('ni-version-refresh')?.addEventListener", '// ── создание сборки'),
    section('let createInstanceOperation = null;', 'function setPrismCreateMode('),
    section('async function openNewInstance()', "$('ni-cancel').addEventListener"),
    section("$('ni-create').addEventListener('click', async", "$('mods-back')"),
  ].join('\n'), ctx);
  return { $, ctx, calls, writes, groups, toasts, resolve, reject };
}

test('closing during Java version lookup leaves the dialog untouched by a late result', async () => {
  const { ctx, resolve, calls, writes, $ } = fixture('list_java_versions', '');
  const open = ctx.openNewInstance();
  ctx.closeNewInstance();
  const start = writes.length;
  resolve(['1.21']);
  await open;
  assert.deepEqual(writes.slice(start).filter(x => x[1] !== 'mods'), []);
  assert.equal($('ni-version').value, '');
  assert.deepEqual(calls.map(x => x.method), ['list_java_versions']);
  await ctx.openNewInstance();
  assert.equal($('ni-version').value, '1.21');
});

for (const failure of [false, true]) {
  test('closing during loader lookup ignores its late ' + (failure ? 'error' : 'result'), async () => {
    const { ctx, resolve, reject, writes, $ } = fixture('list_loader_versions');
    const open = ctx.openNewInstance();
    for (let i = 0; i < 10 && !writes.some(x => x[0] === 'loaders'); i++) await Promise.resolve();
    assert.ok(writes.some(x => x[0] === 'loaders'), 'loader lookup did not start');
    ctx.closeNewInstance();
    const start = writes.length;
    if (failure) reject(new Error('late loader failure'));
    else resolve([{ version: 'late-loader' }]);
    await open;
    assert.deepEqual(writes.slice(start), []);
    assert.equal($('ni-msg').textContent, '');
    assert.equal(ctx.selectedLoaderVersion, '');
  });
}

test('closing during loader installation prevents any profile write', async () => {
  const { ctx, resolve, $, calls, toasts } = fixture('install_fabric');
  const pending = $('ni-create').run();
  assert.equal($('new-instance').getAttribute('aria-busy'), 'true');
  ctx.closeNewInstance();
  assert.notEqual($('new-instance').getAttribute('aria-busy'), 'true');
  resolve({});
  await pending;
  assert.deepEqual(calls.map(x => x.method), ['install_fabric']);
  assert.deepEqual(toasts, []);
});

test('closing during profile write rolls back only the returned temporary profile, without saving a group', async () => {
  const { ctx, resolve, $, calls, groups, toasts } = fixture('create_instance');
  $('ni-loader').value = 'vanilla';
  ctx.selectedLoaderVersion = '';
  const pending = $('ni-create').run();
  ctx.closeNewInstance();
  resolve({ id: 'temporary-profile' });
  await pending;
  assert.deepEqual(calls.map(x => [x.method, x.args.id]), [['create_instance', undefined], ['delete_instance', 'temporary-profile']]);
  assert.deepEqual(groups, []);
  assert.deepEqual(toasts, []);
});

test('closing a manual refresh does not show success in a closed dialog', async () => {
  const { ctx, resolve, $, writes } = fixture('list_java_versions');
  const pending = $('ni-version-refresh').run();
  assert.equal($('ni-version-refresh').disabled, true);
  ctx.closeNewInstance();
  assert.equal($('ni-version-refresh').disabled, false);
  const start = writes.length;
  resolve(['1.21']);
  await pending;
  assert.deepEqual(writes.slice(start).filter(x => x[1] !== 'mods'), []);
  assert.notEqual($('ni-msg').textContent, 'Список версий обновлён.');
});
