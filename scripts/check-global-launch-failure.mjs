import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const js = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
const start = js.indexOf("playBtn.addEventListener('click', async () => {");
const end = js.indexOf('const modParams =', start);
assert.ok(start >= 0 && end > start);

function mockJava({ launchError, refreshError }) {
  const calls = [];
  const playBtn = { disabled: false, addEventListener(_type, fn) { this.click = fn; } };
  const ctx = vm.createContext({
    editionSel: { value: 'java' }, activeSelectionBusy: false, analyzeBtn: { style: {} },
    playBtn, playStatus: { textContent: '' }, gameRunning: false, runningInstanceId: null,
    currentInstance: () => ({ id: 'target' }), startPrismPlaySession() {},
    updatePlayBtn: () => { playBtn.disabled = ctx.gameRunning; playBtn.textContent = ctx.gameRunning ? 'ИГРА ЗАПУЩЕНА' : 'ИГРАТЬ'; },
    refreshPlay: async () => {
      if (refreshError) throw refreshError;
      ctx.updatePlayBtn();
      ctx.playStatus.textContent = 'Готово';
    },
    invoke: async (method, args) => {
      calls.push([method, args?.id]);
      if (launchError) throw launchError;
    },
  });
  vm.runInContext(js.slice(start, end), ctx);
  return { ctx, playBtn, calls };
}

test('launch refusal with failed refresh restores Play and keeps the original error', async () => {
  const { ctx, playBtn, calls } = mockJava({ launchError: 'Minecraft runtime unavailable', refreshError: 'Refresh unavailable' });
  await playBtn.click();
  assert.deepEqual(calls, [['launch_instance', 'target']]);
  assert.equal(playBtn.disabled, false);
  assert.equal(playBtn.textContent, 'ИГРАТЬ');
  assert.equal(ctx.playStatus.textContent, 'Minecraft runtime unavailable');
  assert.equal(ctx.gameRunning, false);
});

test('normal refresh after Java refusal cannot replace the launch error', async () => {
  const { ctx, playBtn } = mockJava({ launchError: 'Minecraft runtime unavailable' });
  await playBtn.click();
  assert.equal(playBtn.disabled, false);
  assert.equal(ctx.playStatus.textContent, 'Minecraft runtime unavailable');
});

test('failure refreshing a successful Java launch does not re-enable a second launch', async () => {
  const { ctx, playBtn } = mockJava({ refreshError: 'Refresh unavailable' });
  await playBtn.click();
  assert.equal(ctx.gameRunning, true);
  assert.equal(ctx.runningInstanceId, 'target');
  assert.equal(playBtn.disabled, true);
  assert.equal(ctx.playStatus.textContent, 'Игра запущена…');
});
