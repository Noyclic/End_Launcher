import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const [html, js] = await Promise.all(['index.html', 'main.js'].map(file =>
  readFile(new URL('../src/' + file, import.meta.url), 'utf8')));
function section(start, end) {
  const offset = js.indexOf(start);
  const limit = js.indexOf(end, offset + start.length);
  assert.ok(offset !== -1 && limit > offset, start);
  return js.slice(offset, limit);
}

const profiles = ['old', 'target'].map(id => ({
  id, name: 'Pack ' + id, version: '1.21', loader: 'fabric',
}));
const startup = section("loadInstances().then(async () => {\n  const shortcutInstanceId", 'ensureNewsLoaded();');
const nextTurn = () => new Promise(resolve => setImmediate(resolve));

function fixture({ mode = 'modrinth', edition = 'java', shortcut, pending = false } = {}) {
  const { document, Event } = parseHTML(html);
  const $ = id => document.getElementById(id);
  const storage = new Map(), calls = [], toasts = [], launches = [];
  let confirm, reject, confirmedId = 'old';
  const selection = pending && new Promise((resolve, fail) => { confirm = resolve; reject = fail; });
  const noop = () => {};
  const mk = (tag, cls, label) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (label) node.textContent = label;
    return node;
  };
  const ctx = vm.createContext({
    $, document, mk, currentUi: mode, activeId: 'old', libraryListMode: false,
    libraryQuery: '', modrinthGroupFilter: 'all', modrinthLoaderFilter: 'all',
    modrinthLibrarySort: 'name-asc', prismLibraryGroup: 'none', prismLibrarySort: 'name-asc',
    prismInstanceGroups: {}, prismPlayStats: {}, prismCollapsedGroups: new Set(),
    LOADER_NAME: {}, favoriteInstanceIds: new Set(), instances: profiles, instancesLoaded: true,
    instancesLoadRefreshing: false, instancesLoadError: null,
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    naturalCompare: (a, b) => a.localeCompare(b),
    modrinthGroupFor: () => '', matchesModrinthGroupFilter: () => true,
    syncModrinthAccountPanel: noop, syncModrinthGroupFilterOptions: noop, renderModrinthJumpIn: noop,
    syncModrinthFilterChrome: noop, renderModrinthInspector: noop, renderModrinthLibraryState: noop,
    openNewInstance: noop, syncLibraryChrome: noop, syncLauncherBanner: noop, syncPrismSelectedInstance: noop,
    clearModrinthLibraryFilters: noop, applyPrismInstanceIcon: noop, togglePrismLibraryGroup: noop,
    syncActiveSelectionState: noop, renderInstanceSelect: noop, applyInstanceToMods: noop,
    updatePlayBtn: noop, showJavaStatus: noop, renderHomeStats: noop, ensureHomeModsLoaded: noop,
    currentInstance: () => profiles.find(p => p.id === ctx.activeId),
    loadHomeModpacks: async () => {}, refreshPlay: async () => {}, loadInstances: async () => {},
    playBtn: $('play-btn'), analyzeBtn: { style: {} }, playStatus: $('play-status'),
    editionSel: { value: edition }, activeSelectionRequestId: 0, activeSelectionBusy: false,
    runningInstanceId: null, gameRunning: false, startPrismPlaySession: noop,
    showToast: (message, success) => toasts.push([message, success]),
    invoke: async (method, opts) => {
      calls.push([method, opts?.id]);
      if (method === 'get_startup_instance') return shortcut;
      if (method === 'set_active_instance') {
        if (selection) await selection;
        confirmedId = opts.id;
      }
      if (method === 'launch_instance') launches.push([opts.id, confirmedId]);
    },
  });
  vm.runInContext([
    section('const MODRINTH_SELECTION_STORE', 'function toggleSelectedModrinthFavorites'),
    section('function renderLibrary()', '// ── список версий игры'),
    section('async function setActive(id)', "$('instance-select').addEventListener('change'"),
    section("playBtn.addEventListener('click', async () => {", 'const modParams ='),
  ].join('\n'), ctx);
  ctx.renderLibrary();
  const card = id => document.querySelector(`.inst-card[data-instance-id="${id}"]`);
  const dispatch = (node, type) => node.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
  return { ctx, calls, launches, toasts, card, dispatch, confirm, reject, startup: () => vm.runInContext(startup, ctx) };
}

test('Modrinth Play button waits for selection and launches the exact profile once', async () => {
  const f = fixture({ pending: true });
  f.dispatch(f.card('target').querySelector('.inst-play'), 'click');
  f.dispatch(f.card('target').querySelector('.inst-play'), 'click');
  assert.deepEqual(f.calls, [['set_active_instance', 'target']]);
  f.confirm();
  await nextTurn();
  assert.deepEqual(f.calls, [['set_active_instance', 'target'], ['launch_instance', 'target']]);
  assert.deepEqual(f.launches, [['target', 'target']]);
});

test('Prism card double-click cannot launch the old profile on selection refusal', async () => {
  const f = fixture({ mode: 'prism', pending: true });
  f.dispatch(f.card('target'), 'dblclick');
  assert.deepEqual(f.calls, [['set_active_instance', 'target']]);
  f.reject('rejected');
  await nextTurn();
  assert.deepEqual(f.calls, [['set_active_instance', 'target']]);
  assert.equal(f.ctx.activeId, 'old');
});

test('shortcut switches from Bedrock to Java and launches only the confirmed target', async () => {
  const f = fixture({ shortcut: 'target', edition: 'bedrock', pending: true });
  const start = f.startup();
  await nextTurn();
  assert.deepEqual(f.calls, [['get_startup_instance', undefined], ['set_active_instance', 'target']]);
  f.confirm();
  await start;
  await nextTurn();
  assert.deepEqual(f.calls, [['get_startup_instance', undefined], ['set_active_instance', 'target'], ['launch_instance', 'target']]);
  assert.deepEqual(f.launches, [['target', 'target']]);
  assert.equal(f.ctx.editionSel.value, 'java');
});

test('missing and refused shortcuts launch neither Java nor Bedrock', async () => {
  const missing = fixture({ shortcut: 'missing' });
  await missing.startup();
  assert.deepEqual(missing.calls, [['get_startup_instance', undefined]]);
  assert.match(missing.toasts.at(-1)[0], /отсутствующую сборку/);
  const denied = fixture({ shortcut: 'target', pending: true });
  const start = denied.startup();
  await nextTurn();
  denied.reject('rejected');
  await start;
  assert.deepEqual(denied.calls, [['get_startup_instance', undefined], ['set_active_instance', 'target']]);
  assert.equal(denied.ctx.activeId, 'old');
});
