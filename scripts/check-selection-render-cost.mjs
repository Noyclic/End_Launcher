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

function fixture(count) {
  const profiles = Array.from({ length: count }, (_, i) => ({
    id: 'p' + i, name: 'Pack ' + i, version: '1.21', loader: 'fabric',
  }));
  const mode = 'modrinth';
  const { document } = parseHTML(html);
  const $ = id => document.getElementById(id);
  const library = $('library');
  const pages = $('pages');
  const replace = library.replaceChildren.bind(library);
  const measurements = [];
  let focused = document.body, handlers = 0;
  Object.defineProperty(document, 'activeElement', { get: () => focused });
  library.replaceChildren = (...args) => {
    if (library.contains(focused)) focused = document.body;
    replace(...args);
  };
  const storage = new Map();
  let confirm, reject;
  const selection = new Promise((resolve, fail) => { confirm = resolve; reject = fail; });
  const noop = () => {};
  const mk = (tag, cls, label) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (label) node.textContent = label;
    const add = node.addEventListener.bind(node);
    node.addEventListener = (...args) => { handlers += 1; return add(...args); };
    node.focus = () => { focused = node; };
    return node;
  };
  const ctx = vm.createContext({
    $, document, mk, currentUi: mode, activeId: 'p0', libraryListMode: false,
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
    editionSel: { value: 'java' }, activeSelectionRequestId: 0, activeSelectionBusy: false,
    runningInstanceId: null, gameRunning: false, startPrismPlaySession: noop,
    showToast: noop,
    invoke: async method => {
      assert.equal(method, 'set_active_instance');
      await selection;
    },
  });
  vm.runInContext([
    section('const MODRINTH_SELECTION_STORE', 'function toggleSelectedModrinthFavorites'),
    section('function renderLibrary()', '// ── список версий игры'),
    section('async function setActive(id)', "$('instance-select').addEventListener('change'"),
  ].join('\n'), ctx);
  const render = ctx.renderLibrary;
  ctx.renderLibrary = () => {
    const before = handlers;
    const start = performance.now();
    render();
    measurements.push({ handlers: handlers - before, elapsedMs: +(performance.now() - start).toFixed(1) });
  };
  ctx.renderLibrary();
  measurements.length = 0;
  const card = id => document.querySelector(`.inst-card[data-instance-id="${id}"]`);
  return { ctx, document, pages, measurements, card, confirm, reject };
}


for (const count of [100, 500]) {
  for (const accept of [true, false]) {
    test(`${count} profiles, ${accept ? 'confirmed' : 'rollback'}: capture redraw and focus`, async t => {
      // LinkeDOM has no browser layout or scroll anchoring. Treat focus as a DOM-replacement proxy.
      const f = fixture(count);
      const target = 'p' + (count - 1);
      const button = () => f.card(target).querySelector('.inst-play');
      f.pages.scrollTop = 850;
      button().focus();
      const selecting = f.ctx.setActive(target);
      const focusAfterRequest = f.document.activeElement === button();
      assert.equal(f.measurements.length, 1, 'one optimistic repaint');
      assert.equal(f.ctx.activeId, target);
      assert.equal(f.ctx.activeSelectionBusy, true);
      // The focused node was lost. Refocus it once so the second repaint can be measured independently.
      if (!focusAfterRequest) button().focus();
      if (accept) f.confirm(); else f.reject('fake backend refusal');
      assert.equal(await selecting, accept);
      const focusAfterSettlement = f.document.activeElement === button();
      assert.equal(f.measurements.length, 2, 'one repaint on settlement');
      assert.equal(f.ctx.activeId, accept ? target : 'p0');
      assert.equal(f.ctx.activeSelectionBusy, false);
      assert.equal(f.pages.scrollTop, 850, 'no scripted scroll reset in DOM simulation');
      t.diagnostic(JSON.stringify({ count, accept, focusAfterRequest, focusAfterSettlement,
        rerenders: f.measurements, browserLayoutMeasured: false }));
    });
  }
}
