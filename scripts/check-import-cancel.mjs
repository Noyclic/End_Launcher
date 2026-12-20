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
const original = { id: 'existing-fixture', name: 'Existing fixture' };
const imported = { id: 'import-fixture', name: 'Imported fixture', loader: 'vanilla' };
const result = { instance: imported, format: 'folder' };
function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

function fixture() {
  const elements = new Map(), toasts = [], renders = [], calls = [], progress = {};
  const nativeImport = deferred(), delayedList = deferred(), listingStarted = deferred();
  let backendInstances = [original, imported], backendActive = imported.id, listReads = 0;
  let delayFirstList = true;
  const $ = id => {
    if (!elements.has(id)) elements.set(id, {
      classList: { toggle() {}, remove() {} },
      setAttribute() {}, removeAttribute() {}, style: {},
      addEventListener(_type, callback) { this.click = callback; },
    });
    return elements.get(id);
  };
  const ctx = vm.createContext({
    $, instances: [original], activeId: original.id, currentUi: 'end',
    instancesLoaded: true, instancesLoadRefreshing: false, instancesLoadRetrying: false,
    instancesLoadRequestId: 0, instancesLoadStale: false, instancesLoadError: null,
    renderLibrary() { renders.push([...ctx.instances].map(item => item.id)); },
    renderInstanceSelect() {}, applyInstanceToMods() {}, updatePlayBtn() {},
    renderHomeStats() {}, showJavaStatus() {}, ensureHomeModsLoaded() {},
    console: { error() {} },
    showToast(message) { toasts.push(message); },
    window: { __TAURI__: { event: { listen(event, callback) { progress[event] = callback; } } } },
    invoke: async (method, args) => {
      calls.push({ method, args });
      if (method === 'import_instance') return nativeImport.promise;
      if (method === 'delete_instance') {
        backendInstances = backendInstances.filter(item => item.id !== args.id);
        if (backendActive === args.id) backendActive = null;
        return;
      }
      if (method === 'list_instances') {
        if (++listReads === 1 && delayFirstList) {
          listingStarted.resolve();
          return delayedList.promise;
        }
        return backendInstances;
      }
      if (method === 'get_active_instance') return backendActive;
      if (method === 'set_active_instance') { backendActive = args.id; return; }
      throw new Error('Unexpected mocked call: ' + method);
    },
  });
  vm.runInContext([
    section('async function loadInstances(', 'let activeSelectionRequestId'),
    section("const dropOverlay = $('instance-drop-overlay');", 'function onNativeDragDrop('),
  ].join('\n'), ctx);
  return {
    ctx, $, calls, toasts, renders, nativeImport, delayedList, listingStarted,
    allowList() { delayFirstList = false; },
    backendActive: () => backendActive,
    emit(stage) { progress['instance-import-progress']({ payload: { stage } }); },
  };
}

test('back-end completion is not displayed while the UI still allows undoing the import', async () => {
  const f = fixture();
  const work = f.ctx.processDroppedPaths(['/tmp/normal-profile']);
  f.emit('completed');
  assert.doesNotMatch(f.$('instance-drop-title').textContent, /завершён/);
  f.$('instance-drop-cancel').click();
  f.allowList();
  f.nativeImport.resolve(result);
  await work;
  assert.equal(f.backendActive(), original.id);
  assert.deepEqual(f.calls.filter(call => call.method === 'delete_instance').map(call => call.args.id), [imported.id]);
});

test('cancelling during the library reload never renders the new profile and retains the old selection', async () => {
  const f = fixture();
  const work = f.ctx.processDroppedPaths(['/tmp/normal-profile', '/tmp/second-profile']);
  f.nativeImport.resolve(result);
  await f.listingStarted.promise;
  f.$('instance-drop-cancel').click();
  f.delayedList.resolve([original, imported]);
  await work;
  assert.ok(f.renders.every(ids => !ids.includes(imported.id)));
  assert.equal(f.backendActive(), original.id);
  assert.equal(f.ctx.activeId, original.id);
  assert.equal(f.calls.filter(call => call.method === 'import_instance').length, 1);
  assert.ok(f.toasts.every(message => !/импортирована/i.test(message)));
});

test('a late native rejection after cancellation produces no success, delete or retry', async () => {
  const f = fixture();
  const work = f.ctx.processDroppedPaths(['/tmp/normal-profile']);
  f.$('instance-drop-cancel').click();
  f.nativeImport.reject(new Error('synthetic import failure'));
  await work;
  assert.deepEqual(f.calls.map(call => call.method), ['import_instance']);
  assert.equal(f.$('instance-drop-retry').hidden, true);
  assert.ok(f.toasts.every(message => !/импортирована|не удалось/i.test(message)));
});

test('normal import with no cancellation is displayed after a confirmed library read', async () => {
  const f = fixture();
  f.allowList();
  const work = f.ctx.processDroppedPaths(['/tmp/normal-profile']);
  f.nativeImport.resolve(result);
  await work;
  assert.ok(f.renders.some(ids => ids.includes(imported.id)));
  assert.ok(f.toasts.some(message => /импортирована/i.test(message)));
});
