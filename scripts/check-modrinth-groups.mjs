import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const js = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
function slice(start, end) {
  const offset = js.indexOf(start);
  const limit = js.indexOf(end, offset + start.length);
  assert.ok(offset >= 0 && limit > offset, start);
  return js.slice(offset, limit);
}

const profiles = [
  { id: 'a', name: 'Stone', group: 'Build', loader: 'vanilla' },
  { id: 'b', name: 'Dirt', group: 'Build Plus', loader: 'fabric' },
  { id: 'c', name: 'Wood', group: 'build', loader: 'fabric' },
  { id: 'd', name: 'Sand', group: '', loader: 'vanilla' },
];

function fixture() {
  const pending = [], writes = [], errors = [];
  function element() {
    return {
      children: [], replaceChildren() { this.children = []; },
      appendChild(child) { this.children.push(child); },
      set value(value) { this.selected = this.options().some(o => o.value === value) ? value : ''; },
      get value() { return this.selected; },
      options() { return this.children.flatMap(child => child.children || [child]); },
    };
  }
  const select = element();
  const ctx = vm.createContext({
    $: id => id === 'modrinth-group-filter' ? select : null,
    document: { createElement: tag => tag === 'option' ? {} : element() },
    naturalCompare: (a, b) => a.localeCompare(b),
    modrinthGroupFor: inst => inst.group,
    localStorage: { setItem(_key, value) { writes.push(value); } },
    renderLibrary() { ctx.syncModrinthGroupFilterOptions(); },
    renderInstanceSelect() {}, applyInstanceToMods() {}, updatePlayBtn() {},
    renderHomeStats() {}, showJavaStatus() {}, ensureHomeModsLoaded() {}, loadHomeModpacks() {},
    console: { error() {} }, showToast() { errors.push(true); },
    invoke: method => method === 'list_instances'
      ? new Promise((resolve, reject) => pending.push({ resolve, reject }))
      : Promise.resolve(null),
    instances: [], activeId: null, instancesLoadRequestId: 0, instancesLoaded: false,
    instancesLoadError: null, instancesLoadStale: false, instancesLoadRefreshing: false,
    instancesLoadRetrying: false, currentUi: 'modrinth',
    modrinthGroupFilter: 'group:Build', modrinthLoaderFilter: 'all', LOADER_NAME: {},
  });
  vm.runInContext([
    slice('async function loadInstances()', 'let activeSelectionRequestId'),
    slice('function matchesModrinthGroupFilter(', 'function renderModrinthLibraryState('),
    'function getVisible(query) { const isOfficialCategoryVisible = () => true;',
    slice('  const visibleInstances = instances.filter', '  const nameCompare'),
    'return visibleInstances.map(i => i.id); }',
  ].join('\n'), ctx);
  return { ctx, select, pending, writes, errors };
}

test('Modrinth uses exact case-sensitive groups but case-insensitive group-name search', async () => {
  const { ctx, pending } = fixture();
  const load = ctx.loadInstances();
  pending.shift().resolve(profiles);
  await load;
  assert.deepEqual([...ctx.getVisible('')], ['a']);
  ctx.modrinthGroupFilter = 'all';
  assert.deepEqual([...ctx.getVisible('build')], ['a', 'b', 'c']);
  ctx.currentUi = 'end';
  assert.deepEqual([...ctx.getVisible('build')], []);
});

test('slow first load represents the saved filter before the list arrives', async () => {
  const { ctx, select, pending, writes } = fixture();
  const load = ctx.loadInstances();
  assert.equal(select.value, 'group:Build');
  assert.deepEqual(writes, []);
  pending.shift().resolve(profiles);
  await load;
  assert.equal(select.value, 'group:Build');
});

test('a failed or malformed response never erases a saved group', async () => {
  const { ctx, select, pending, writes, errors } = fixture();
  const failed = ctx.loadInstances();
  pending.shift().reject(new Error('temporary error'));
  await failed;
  assert.equal(ctx.modrinthGroupFilter, 'group:Build');
  assert.equal(select.value, 'group:Build');
  const malformed = ctx.loadInstances();
  pending.shift().resolve({ error: 'not an array' });
  await malformed;
  assert.equal(ctx.modrinthGroupFilter, 'group:Build');
  assert.equal(select.value, 'group:Build');
  assert.equal(errors.length, 2);
  assert.deepEqual(writes, []);
});

test('only the latest successful empty library clears the missing group', async () => {
  const { ctx, pending, writes } = fixture();
  const first = ctx.loadInstances();
  const old = pending.shift();
  const latest = ctx.loadInstances();
  const active = pending.shift();
  old.resolve([]);
  await first;
  assert.equal(ctx.modrinthGroupFilter, 'group:Build');
  active.resolve([]);
  await latest;
  assert.equal(ctx.modrinthGroupFilter, 'all');
  assert.deepEqual(writes, ['all']);
});
