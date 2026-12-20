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
  const elements = new Map(), pending = [], rendered = [];
  const $ = id => {
    if (!elements.has(id)) elements.set(id, {
      dataset: {}, attrs: new Map(),
      classList: { add() {}, remove() {} },
      setAttribute(key, value) { this.attrs.set(key, value); },
      toggleAttribute() {}, focus() {},
    });
    return elements.get(id);
  };
  const ctx = vm.createContext({
    $, document: {
      querySelector: () => $('account-dialog'),
      activeElement: $('account-box'),
    },
    accounts: { active: 'offline' },
    showAccount() { rendered.push(ctx.accounts.active); },
    invoke(method) {
      assert.equal(method, 'get_accounts');
      return new Promise((resolve, reject) => pending.push({ resolve, reject }));
    },
  });
  vm.runInContext([
    section('let accountOperation = null;', 'async function runAccountMutation('),
    section('let accountReturnFocus = null;', "$('account-box').addEventListener"),
  ].join('\n'), ctx);
  return { ctx, $, pending, rendered };
}

test('there is exactly one refresh implementation including its options argument', () => {
  assert.equal((js.match(/\bfunction\s+refreshAccounts\s*\(/g) || []).length, 1);
});

for (const rejectOld of [true, false]) {
  test('closing and reopening ignores a late refresh ' + (rejectOld ? 'error' : 'success'), async () => {
    const { ctx, $, pending, rendered } = fixture();
    const old = ctx.refreshAccounts({ interactive: true }).catch(() => {});
    const first = pending.shift();
    assert.equal($('account-dialog').attrs.get('aria-busy'), 'true');
    ctx.closeAccountModal();
    assert.equal($('account-dialog').attrs.get('aria-busy'), 'false');
    assert.equal($('account-modal').attrs.get('aria-hidden'), 'true');
    ctx.openAccountModal();
    const second = pending.shift();
    assert.ok(second, 'reopen must start a fresh read without waiting for the old request');
    if (rejectOld) first.reject(new Error('late error'));
    else first.resolve({ active: 'old fixture' });
    await old;
    assert.deepEqual(rendered, []);
    assert.equal($('account-dialog').attrs.get('aria-busy'), 'true');
    assert.match($('acc-msg').textContent, /Обновляем/);
    second.resolve({ active: 'new fixture' });
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(rendered, ['new fixture']);
    assert.equal($('account-dialog').attrs.get('aria-busy'), 'false');
  });
}

test('initial background hydration cannot overwrite a newer dialog refresh', async () => {
  const { ctx, pending, rendered } = fixture();
  const background = ctx.refreshAccounts();
  const first = pending.shift();
  const interactive = ctx.refreshAccounts({ interactive: true });
  const second = pending.shift();
  second.resolve({ active: 'new fixture' });
  await interactive;
  first.resolve({ active: 'stale fixture' });
  await background;
  assert.deepEqual(rendered, ['new fixture']);
});

test('a current refresh failure leaves the retry button usable', async () => {
  const { ctx, $, pending } = fixture();
  const interactive = ctx.refreshAccounts({ interactive: true });
  pending.shift().reject(new Error('synthetic read failure'));
  await assert.rejects(interactive, /synthetic read failure/);
  assert.match($('acc-msg').textContent, /ещё раз/);
  assert.equal($('account-refresh-btn').disabled, false);
});
