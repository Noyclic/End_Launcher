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

function fixture() {
  let accept;
  let reject;
  const selection = new Promise((resolve, fail) => { accept = resolve; reject = fail; });
  const called = [];
  const controls = { addEventListener(_name, run) { this.run = run; },
    click() { return this.run(); }, disabled: false };
  const ctx = vm.createContext({
    activeId: 'old', activeSelectionBusy: false, editionSel: { value: 'java' },
    analyzeBtn: { style: {} }, playBtn: controls, playStatus: {},
    currentInstance: () => ({ id: ctx.activeId }),
    refreshPlay: async () => {}, showToast: () => {},
    invoke: async (method, args) => {
      called.push([method, args?.id]);
      if (method === 'set_active_instance') return selection;
    },
    gameRunning: false, runningInstanceId: null, startPrismPlaySession: () => {},
    syncActiveSelectionState: () => {}, renderInstanceSelect: () => {}, renderLibrary: () => {},
    applyInstanceToMods: () => {}, updatePlayBtn: () => {}, showJavaStatus: () => {},
    renderHomeStats: () => {}, ensureHomeModsLoaded: () => {}, currentUi: 'prism',
    activeSelectionRequestId: 0,
  });
  vm.runInContext(section('async function setActive(id)', "$('instance-select').addEventListener('change'"), ctx);
  vm.runInContext(section("playBtn.addEventListener('click', async () => {", 'const modParams ='), ctx);
  return { ctx, controls, called, accept, reject };
}

test('clicking the optimistic selection again cannot confirm a pending instance', async () => {
  const { ctx, called, accept } = fixture();
  const first = ctx.setActive('new');
  assert.equal(await ctx.ensureActiveInstance('new'), false);
  assert.equal(await ctx.ensureActiveInstance('old'), false);
  assert.deepEqual(called, [['set_active_instance', 'new']]);
  accept();
  assert.equal(await first, true);
  assert.equal(await ctx.ensureActiveInstance('new'), true);
});

test('direct play never launches while switching, or after a failed target selection', async () => {
  const { ctx, controls, called, reject } = fixture();
  const switching = ctx.setActive('new');
  await controls.click();
  reject('backend rejected selection');
  assert.equal(await switching, false);
  assert.equal(ctx.activeId, 'old');
  assert.deepEqual(called, [['set_active_instance', 'new']]);
});

test('direct play launches the confirmed target after selection completes', async () => {
  const { ctx, controls, called, accept } = fixture();
  const switching = ctx.setActive('new');
  accept();
  assert.equal(await switching, true);
  await controls.click();
  assert.deepEqual(called, [['set_active_instance', 'new'], ['launch_instance', 'new']]);
});

test('all target-specific launch routes use the explicit target, rather than a global Play click', () => {
  assert.match(section("item('▶ Запустить'", "item('▤ Изменить"), /requestInstancePlay\(inst.id\)/);
  assert.match(section("const play = mk('button', 'inst-play'", "const more = mk('button', 'inst-more'"), /requestInstancePlay\(inst.id\)/);
  assert.match(section("card.addEventListener('dblclick'", "card.addEventListener('contextmenu'"), /requestInstancePlay\(inst.id\)/);
  assert.match(section("const play = mk('button', 'modrinth-jump-play'", "const more = mk('button', 'modrinth-jump-more'"), /requestInstancePlay\(inst.id\)/);
  assert.match(section("const shortcutInstanceId = await invoke('get_startup_instance')", 'ensureNewsLoaded();'), /requestInstancePlay\(String\(shortcutInstanceId\)\)/);
});

test('Modrinth inspector requires the confirmed target for both launch and Mods', () => {
  const launch = section("play.onclick = () => runModrinthInspectorAction", '  folder.onclick');
  assert.equal([...launch.matchAll(/ensureActiveInstance\(inst.id\)/g)].length, 2);
  assert.doesNotMatch(launch, /await setActive\(/);
});

test('targeted Play aborts a failed selection instead of starting the previous instance', async () => {
  const { ctx, called, reject } = fixture();
  const launch = ctx.requestInstancePlay('new');
  reject('backend rejected selection');
  assert.equal(await launch, false);
  assert.equal(ctx.activeId, 'old');
  assert.deepEqual(called, [['set_active_instance', 'new']]);
});

test('targeted Play sends the confirmed ID, but never starts Bedrock from a Java card', async () => {
  const java = fixture();
  const launch = java.ctx.requestInstancePlay('new');
  java.accept();
  assert.equal(await launch, true);
  assert.deepEqual(java.called, [['set_active_instance', 'new'], ['launch_instance', 'new']]);
  const bedrock = fixture();
  bedrock.ctx.editionSel.value = 'bedrock';
  assert.equal(await bedrock.ctx.requestInstancePlay('new'), false);
  assert.deepEqual(bedrock.called, []);
});
