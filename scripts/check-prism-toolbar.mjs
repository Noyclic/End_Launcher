import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const [html, js] = await Promise.all(['index.html', 'main.js'].map(file =>
  readFile(new URL('../src/' + file, import.meta.url), 'utf8')));

function fixture() {
  const { document } = parseHTML(html);
  const $ = id => document.getElementById(id);
  const start = js.indexOf('const prismToolbarHome =');
  const end = js.indexOf('let prismLogoNavigationBound', start);
  const applyStart = js.indexOf('function applyUi(mode)');
  const applyEnd = js.indexOf("  const target =", applyStart);
  assert.ok(start >= 0 && end > start && applyStart >= 0 && applyEnd > applyStart);
  const ctx = vm.createContext({
    document, $, root: document.documentElement, currentUi: 'end',
    UI_STYLES: { end: {}, prism: {}, modrinth: {} },
    syncPrismSettingsPage() {}, syncPrismLogoNavigation() {}, syncPrismFoldersMenu() {},
    closePrismSettingsDialog() {}, closePrismFoldersMenu() {},
  });
  vm.runInContext(js.slice(start, end) + js.slice(applyStart, applyEnd) + '\n}', ctx);
  return { $, document, apply: ctx.applyUi };
}

test('Prism moves the original toolbar and search into the correct containers', () => {
  const { $, document, apply } = fixture();
  const toolbar = $('library-toolbar-actions');
  const search = $('library-search-control');
  const input = $('library-filter');
  input.value = 'fabric';
  apply('prism');
  const sidebar = document.querySelector('.sidebar');
  assert.equal(toolbar.parentNode, sidebar);
  assert.equal(toolbar.nextElementSibling, $('nav-settings-button'));
  assert.equal($('nav-settings-button').nextElementSibling, $('prism-help'));
  assert.deepEqual([...toolbar.children].slice(0, 2).map(node => node.id), ['library-add', 'prism-open-folder']);
  const toggle = $('prism-toolbar-overflow-toggle');
  const overflow = $('prism-toolbar-overflow');
  assert.equal(search.parentNode, overflow);
  assert.equal(toggle.getAttribute('aria-controls'), overflow.id);
  assert.equal(overflow.hidden, true);
  toggle.click();
  assert.equal(overflow.hidden, false);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal($('library-filter'), input);
  assert.equal(input.value, 'fabric');
});

test('exiting Prism restores exact toolbar and search order through repeated skin switches', () => {
  const { $, document, apply } = fixture();
  const toolbar = $('library-toolbar-actions'), search = $('library-search-control');
  const toolbarContainer = toolbar.parentNode, settingsParent = $('nav-settings-button').parentNode;
  const originalSiblings = [...toolbarContainer.children], originalControls = [...toolbar.children];
  for (const mode of ['end', 'modrinth', 'end']) {
    apply('prism');
    apply(mode);
    assert.deepEqual([...toolbarContainer.children].map(node => node.id), originalSiblings.map(node => node.id));
    assert.deepEqual([...toolbar.children].map(node => node.id), originalControls.map(node => node.id));
    assert.ok(originalControls.every((node, index) => toolbar.children[index] === node));
    assert.equal($('nav-settings-button').parentNode, settingsParent);
    assert.equal(search.parentNode, toolbar);
    assert.equal(document.querySelectorAll('#library-search-control').length, 1);
    assert.equal($('prism-toolbar-overflow'), null);
  }
});
