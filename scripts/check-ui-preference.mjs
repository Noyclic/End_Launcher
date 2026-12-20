import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const js = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
function section(start, end) {
  const offset = js.indexOf(start), limit = js.indexOf(end, offset + start.length);
  assert.ok(offset >= 0 && limit > offset, start);
  return js.slice(offset, limit);
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const source = [
  section('const UI_STYLES =', 'function renderUiCards'),
  section('function applyUi(mode)', '// Test-only bridge'),
  section('async function loadInstances()', 'function syncActiveSelectionState'),
].join('\n');
const startup = section('const uiStartupRevision', '// ─────────────── ВНЕШНИЙ ВИД');
const profiles = [{ id: 'old' }, { id: 'active' }];

function fixture({ stored, legacy, slowWrites = false } = {}) {
  const nodes = new Map(), pendingWrites = [], calls = [], renders = [];
  let resolveStartup, resolveProfiles;
  const startupResult = new Promise(resolve => { resolveStartup = () => resolve(stored); });
  const listResult = new Promise(resolve => { resolveProfiles = () => resolve(profiles); });
  const noop = () => {};
  const root = { dataset: {}, classList: { contains: () => false } };
  const ctx = vm.createContext({
    root, document: { querySelector: () => null },
    $: id => {
      if (!nodes.has(id)) nodes.set(id, { style: { display: 'none' }, dataset: {},
        querySelector: () => null, appendChild(child) { child.parentElement = this; } });
      return nodes.get(id);
    },
    instances: [], activeId: null, instancesLoadRequestId: 0, instancesLoaded: false,
    instancesLoadError: null, instancesLoadRetrying: false, instancesLoadStale: false, instancesLoadRefreshing: false,
    renderUiCards: noop, syncTlNick: noop, syncPrismSettingsPage: noop, syncPrismLogoNavigation: noop,
    syncPrismOverflow: noop, syncModrinthP2pDock: noop, syncPrismToolbar: noop, syncPrismFoldersMenu: noop,
    closePrismSettingsDialog: noop, closePrismFoldersMenu: noop, closePrismHelpMenu: noop,
    closePrismOverflow: noop, goPage: noop, closeNewInstance: noop,
    renderLibrary: () => renders.push([root.dataset.ui, ctx.activeId]),
    renderInstanceSelect: noop, applyInstanceToMods: noop, updatePlayBtn: noop,
    showJavaStatus: noop, renderHomeStats: noop, ensureHomeModsLoaded: noop,
    setModrinthNavActive: noop, loadHomeModpacks: async () => {},
    localStorage: { getItem: () => legacy ?? null, setItem: (_key, value) => { legacy = value; } },
    showToast: noop, console,
    invoke: async (method, args) => {
      calls.push([method, args?.style]);
      if (method === 'get_ui_style') return startupResult;
      if (method === 'list_instances') return listResult;
      if (method === 'get_active_instance') return 'active';
      if (method === 'set_ui_style') {
        if (slowWrites) await new Promise(resolve => pendingWrites.push({ mode: args.style, resolve }));
        stored = args.style;
      }
    },
  });
  vm.runInContext(source, ctx);
  return { ctx, root, calls, renders, pendingWrites, resolveStartup, resolveProfiles,
    start: () => vm.runInContext(startup, ctx), stored: () => stored, legacy: () => legacy };
}

test('explicitly saved End wins over stale legacy Prism after restart', async () => {
  const f = fixture({ stored: 'end', legacy: 'prism' });
  const start = f.start();
  f.resolveStartup();
  await start;
  await tick();
  assert.equal(f.root.dataset.ui, 'end');
  assert.deepEqual(f.calls, [['get_ui_style', undefined]]);
});

test('legacy choice is recovered when no layout is saved', async () => {
  const f = fixture({ stored: null, legacy: 'modrinth' });
  const start = f.start();
  f.resolveStartup();
  await start;
  await tick();
  assert.equal(f.root.dataset.ui, 'modrinth');
  assert.equal(f.stored(), 'modrinth');
});

test('latest user choice survives a stale startup response and serialized saves', async () => {
  const f = fixture({ stored: null, legacy: 'prism', slowWrites: true });
  const start = f.start();
  const first = f.ctx.chooseUi('prism');
  await tick();
  const second = f.ctx.chooseUi('modrinth');
  f.resolveStartup();
  await start;
  await tick();
  assert.equal(f.root.dataset.ui, 'modrinth');
  assert.deepEqual(f.pendingWrites.map(w => w.mode), ['prism']);
  f.pendingWrites[0].resolve();
  await tick();
  assert.deepEqual(f.pendingWrites.map(w => w.mode), ['prism', 'modrinth']);
  f.pendingWrites[1].resolve();
  assert.equal(await first, true);
  assert.equal(await second, true);
  assert.equal(f.stored(), 'modrinth');
  assert.equal(f.legacy(), 'modrinth');
});

test('a late library result uses the current layout and all three keep the backend active profile', async () => {
  const f = fixture({ stored: 'end' });
  const loading = f.ctx.loadInstances();
  await f.ctx.chooseUi('prism');
  await f.ctx.chooseUi('modrinth');
  f.resolveProfiles();
  await loading;
  assert.deepEqual(f.renders.at(-1), ['modrinth', 'active']);
  for (const mode of ['end', 'prism', 'modrinth']) {
    await f.ctx.chooseUi(mode);
    assert.deepEqual(f.renders.at(-1), [mode, 'active']);
  }
  assert.equal(f.calls.some(([method]) => method === 'set_active_instance'), false);
  const reopened = fixture({ stored: f.stored(), legacy: 'prism' });
  const start = reopened.start();
  reopened.resolveStartup();
  await start;
  assert.equal(reopened.root.dataset.ui, 'modrinth');
});
