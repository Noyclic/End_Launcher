import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const js = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const start = js.indexOf('let modrinthInspectorOperation');
const end = js.indexOf('function renderLibrary()', start);
assert.ok(start >= 0 && end > start);

function fixture({ edition = 'java', launch = async () => {}, refresh = async () => {} } = {}) {
  const ui = new Map(), toasts = [], calls = [];
  function node(id) {
    if (!ui.has(id)) {
      ui.set(id, { dataset: {}, attributes: {}, disabled: false, textContent: '', style: {},
        setAttribute(k, v) { this.attributes[k] = v; },
        removeAttribute(k) { delete this.attributes[k]; }, replaceChildren() {} });
    }
    return ui.get(id);
  }
  const ctx = vm.createContext({
    $: node, currentUi: 'modrinth', activeId: 'target', activeSelectionBusy: false,
    currentInstance: () => ({ id: ctx.activeId, name: 'Test', loader: 'vanilla' }),
    editionSel: { value: edition }, LOADER_NAME: {}, favoriteInstanceIds: new Set(),
    modrinthGroupFor: () => '', mk: () => null, startPrismPlaySession() {},
    playBtn: node('global-play'), playStatus: node('global-status'), analyzeBtn: node('analysis'),
    gameRunning: false, runningInstanceId: null, ensureActiveInstance: async () => true,
    refreshPlay: async () => { await refresh(); ctx.playStatus.textContent = 'Готово'; ctx.playBtn.disabled = ctx.gameRunning; },
    invoke: async (method, args) => { calls.push([method, args?.id]); if (method === 'launch_instance') return launch(); },
    showToast: (message, success = true) => toasts.push([message, success]),
  });
  vm.runInContext(js.slice(start, end), ctx);
  ctx.renderModrinthInspector();
  return { ctx, node, toasts, calls, play: node('modrinth-inspector-play'), panel: node('modrinth-instance-inspector') };
}

test('rejected Java launch keeps its error after render and releases both sets of controls', async () => {
  const { ctx, node, panel, play, toasts, calls } = fixture({ launch: async () => { throw 'No runtime'; } });
  assert.equal(await play.onclick(), false);
  assert.deepEqual(calls, [['launch_instance', 'target']]);
  assert.equal(node('modrinth-inspector-help').textContent, 'No runtime');
  assert.equal(ctx.playStatus.textContent, 'No runtime');
  assert.deepEqual(toasts.at(-1), ['No runtime', false]);
  assert.equal(play.disabled, false);
  assert.equal(ctx.playBtn.disabled, false);
  assert.notEqual(panel.attributes['aria-busy'], 'true');
  ctx.renderModrinthInspector();
  assert.equal(node('modrinth-inspector-help').textContent, 'No runtime');
  ctx.activeId = 'different';
  ctx.renderModrinthInspector();
  assert.notEqual(node('modrinth-inspector-help').textContent, 'No runtime');
});

test('Bedrock mode produces a visible Java-only error without invoking either launcher', async () => {
  const { play, calls, node } = fixture({ edition: 'bedrock' });
  assert.equal(await play.onclick(), false);
  assert.deepEqual(calls, []);
  assert.match(node('modrinth-inspector-help').textContent, /Java Edition/);
  assert.equal(play.disabled, false);
});

test('while status refresh is pending the inspector remains disabled and rejects a duplicate', async () => {
  let release, started;
  const refresh = new Promise((resolve) => { release = resolve; });
  const began = new Promise((resolve) => { started = resolve; });
  const { play, calls, panel, ctx } = fixture({ refresh: () => { started(); return refresh; } });
  const first = play.onclick();
  await began;
  assert.equal(panel.attributes['aria-busy'], 'true');
  assert.equal(play.disabled, true);
  assert.equal(await play.onclick(), false);
  release();
  assert.equal(await first, true);
  assert.equal(ctx.gameRunning, true);
  assert.deepEqual(calls, [['launch_instance', 'target']]);
});

test('status-refresh rejection after successful launch does not forget the running Java process', async () => {
  const { play, ctx, node } = fixture({ refresh: async () => { throw new Error('Refresh failed'); } });
  assert.equal(await play.onclick(), true);
  assert.equal(ctx.gameRunning, true);
  assert.equal(ctx.runningInstanceId, 'target');
  assert.equal(ctx.playBtn.disabled, true);
  assert.match(node('modrinth-inspector-help').textContent, /Refresh failed/);
});

test('if both launch and refresh reject, the original launch error wins', async () => {
  const { play, ctx, node } = fixture({
    launch: async () => { throw new Error('Launch failed'); },
    refresh: async () => { throw new Error('Refresh failed'); },
  });
  assert.equal(await play.onclick(), false);
  assert.equal(ctx.gameRunning, false);
  assert.equal(ctx.playBtn.disabled, false);
  assert.equal(node('modrinth-inspector-help').textContent, 'Launch failed');
});
