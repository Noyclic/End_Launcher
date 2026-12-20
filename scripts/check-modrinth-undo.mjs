import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const js = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const range = (start, end) => js.slice(js.indexOf(start), js.indexOf(end));

function fixture() {
  const values = new Map(), writes = [], toasts = [], statuses = [];
  let failed;
  const ctx = vm.createContext({
    modrinthSelectedIds: new Set(['a', 'b']), favoriteInstanceIds: new Set(['b', 'c']),
    prismInstanceGroups: { a: 'Old', c: 'Other' }, modrinthSelectionUndo: null,
    MODRINTH_SELECTION_STORE: 'selection', FAVORITES_STORE: 'favorites', PRISM_INSTANCE_GROUPS_STORE: 'groups',
    localStorage: { setItem(key, value) {
      writes.push(key);
      if (key === failed) throw new Error('test quota');
      values.set(key, JSON.parse(value));
    } },
    captureModrinthBulkFocus: () => null, restoreModrinthBulkFocus() {}, renderLibrary() {},
    setModrinthBulkStatus: (message, tone) => statuses.push([message, tone]),
    showToast: (message, success = true) => toasts.push([message, success]),
  });
  vm.runInContext(range('function persistModrinthSelection()', 'function visibleModrinthSelectionIds()'), ctx);
  vm.runInContext(range('function toggleSelectedModrinthFavorites()', 'function openModrinthBulkGroupEditor'), ctx);
  return { ctx, values, writes, toasts, statuses, fail: (key) => { failed = key; } };
}

test('favoriting and undo each write once, preserve unrelated edits, and restore selection', () => {
  const { ctx, values, writes } = fixture();
  ctx.toggleSelectedModrinthFavorites();
  assert.deepEqual(values.get('favorites'), ['b', 'c', 'a']);
  ctx.favoriteInstanceIds.add('d');
  ctx.modrinthSelectedIds = new Set(['d']);
  ctx.undoModrinthBulkAction();
  assert.deepEqual(values.get('favorites'), ['b', 'c', 'd']);
  assert.deepEqual([...ctx.modrinthSelectedIds], ['a', 'b']);
  assert.deepEqual(values.get('selection'), ['a', 'b']);
  assert.deepEqual(writes, ['favorites', 'favorites', 'selection']);
  assert.equal(ctx.modrinthSelectionUndo, null);
});

test('group undo preserves newer group edits and restores only affected entries', () => {
  const { ctx, values } = fixture();
  ctx.applySelectedModrinthGroup('New');
  assert.deepEqual(values.get('groups'), { a: 'New', b: 'New', c: 'Other' });
  ctx.prismInstanceGroups.a = 'Later';
  ctx.prismInstanceGroups.d = 'New profile';
  ctx.undoModrinthBulkAction();
  assert.deepEqual(values.get('groups'), { a: 'Later', c: 'Other', d: 'New profile' });
});

test('clearing a group by its label reports removal and can undo it', () => {
  const { ctx, values, statuses } = fixture();
  ctx.applySelectedModrinthGroup('Без группы');
  assert.deepEqual(values.get('groups'), { c: 'Other' });
  assert.match(statuses.at(-1)[0], /снята/);
  ctx.undoModrinthBulkAction();
  assert.deepEqual(values.get('groups'), { a: 'Old', c: 'Other' });
});

for (const [action, key] of [['toggleSelectedModrinthFavorites', 'favorites'], ['applySelectedModrinthGroup', 'groups']]) {
  test(action + ': failed save keeps data and previous Undo; failed Undo remains retryable', () => {
    const { ctx, fail, toasts } = fixture();
    ctx[action]('New');
    const snapshot = ctx.modrinthSelectionUndo;
    const saved = JSON.stringify([Array.from(ctx.favoriteInstanceIds), ctx.prismInstanceGroups]);
    fail(key);
    ctx[action]('Another');
    assert.equal(ctx.modrinthSelectionUndo, snapshot);
    assert.equal(toasts.at(-1)[1], false);
    assert.equal(JSON.stringify([Array.from(ctx.favoriteInstanceIds), ctx.prismInstanceGroups]), saved);
    ctx.undoModrinthBulkAction();
    assert.equal(ctx.modrinthSelectionUndo, snapshot);
    assert.equal(toasts.at(-1)[1], false);
    fail(undefined);
    ctx.undoModrinthBulkAction();
    assert.equal(ctx.modrinthSelectionUndo, null);
    assert.equal(toasts.at(-1)[1], true);
  });
}
