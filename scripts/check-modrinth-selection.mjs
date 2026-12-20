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

const profiles = ['A', 'B', 'C', 'D'].map(id => ({
  id, name: 'Pack ' + id, version: '1.21', loader: id === 'B' ? 'vanilla' : 'fabric',
}));
function fixture({ loaded = true, saved = [] } = {}) {
  const { document, Event } = parseHTML(html);
  const $ = id => document.getElementById(id);
  const storage = new Map([['el-modrinth-selection-v1', JSON.stringify(saved)]]);
  const activeChanges = [];
  const noop = () => {};
  const mk = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const ctx = vm.createContext({
    $, document, mk, currentUi: 'modrinth', activeId: 'A', libraryListMode: false,
    libraryQuery: '', modrinthGroupFilter: 'all', modrinthLoaderFilter: 'all',
    modrinthLibrarySort: 'name-asc', LOADER_NAME: {}, favoriteInstanceIds: new Set(),
    instances: loaded ? profiles : [], instancesLoaded: loaded,
    instancesLoadRefreshing: !loaded, instancesLoadError: null,
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    naturalCompare: (a, b) => a.localeCompare(b),
    modrinthGroupFor: () => '', matchesModrinthGroupFilter: () => true,
    syncModrinthAccountPanel: noop, syncModrinthGroupFilterOptions: noop, renderModrinthJumpIn: noop,
    syncModrinthFilterChrome: noop, renderModrinthInspector: noop, renderModrinthLibraryState: noop,
    openNewInstance: noop, syncLibraryChrome: noop, syncLauncherBanner: noop, syncPrismSelectedInstance: noop,
    clearModrinthLibraryFilters: noop, setActive(id) { activeChanges.push(id); },
  });
  vm.runInContext([
    section('const MODRINTH_SELECTION_STORE', 'function toggleSelectedModrinthFavorites'),
    section('function renderLibrary()', '// ── список версий игры'),
  ].join('\n'), ctx);
  const node = id => document.querySelector(`.inst-card[data-instance-id="${id}"]`);
  const checkbox = id => node(id).querySelector('input');
  const emit = (target, type, options = {}) => {
    const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), options);
    target.dispatchEvent(event);
  };
  const check = (id, checked, clickOptions = {}) => {
    const input = checkbox(id);
    input.checked = checked;
    emit(input, 'click', clickOptions);
    emit(input, 'change');
  };
  return { ctx, $, node, check, emit, checkbox, activeChanges,
    selection: () => JSON.parse(storage.get('el-modrinth-selection-v1')).sort() };
}

test('select-all reads current rendered cards and acts only within the filter', () => {
  const f = fixture({ saved: ['B'] });
  f.ctx.modrinthLoaderFilter = 'fabric';
  f.ctx.renderLibrary();
  assert.equal(f.$('modrinth-selection-all').hidden, false);
  f.ctx.selectAllVisibleModrinth();
  assert.deepEqual(f.selection(), ['A', 'B', 'C', 'D']);
  assert.equal(f.$('modrinth-selection-all').getAttribute('aria-pressed'), 'true');
  f.ctx.selectAllVisibleModrinth();
  assert.deepEqual(f.selection(), ['B']);
});

test('saved selection survives loading and reappears after the cards are rendered', () => {
  const f = fixture({ loaded: false, saved: ['C'] });
  f.ctx.renderLibrary();
  assert.deepEqual(f.selection(), ['C']);
  Object.assign(f.ctx, { instances: profiles, instancesLoaded: true, instancesLoadRefreshing: false });
  f.ctx.renderLibrary();
  assert.equal(f.checkbox('C').checked, true);
  assert.equal(f.node('C').getAttribute('aria-selected'), 'true');
});

test('checkbox click preserves Shift for range selection, and plain click updates accessibility state', () => {
  const f = fixture();
  f.ctx.renderLibrary();
  f.check('A', true);
  assert.equal(f.node('A').getAttribute('aria-selected'), 'true');
  f.check('C', true, { shiftKey: true });
  assert.deepEqual(f.selection(), ['A', 'B', 'C']);
  assert.equal(f.checkbox('B').checked, true);
  assert.deepEqual(f.activeChanges, []);
});

test('Ctrl/Meta click toggles bulk selection without changing the active instance', () => {
  const f = fixture();
  f.ctx.renderLibrary();
  f.emit(f.node('B'), 'click', { ctrlKey: true });
  f.emit(f.node('D'), 'click', { metaKey: true });
  assert.deepEqual(f.selection(), ['B', 'D']);
  assert.deepEqual(f.activeChanges, []);
  f.emit(f.node('A'), 'click');
  assert.deepEqual(f.activeChanges, ['A']);
});

test('Space and Shift+Space toggle selection via keyboard and keep the result after rerender', () => {
  const f = fixture();
  f.ctx.renderLibrary();
  f.emit(f.node('A'), 'keydown', { key: ' ' });
  f.emit(f.node('C'), 'keydown', { key: ' ', shiftKey: true });
  assert.deepEqual(f.selection(), ['A', 'B', 'C']);
  f.ctx.renderLibrary();
  assert.equal(f.checkbox('B').checked, true);
});
