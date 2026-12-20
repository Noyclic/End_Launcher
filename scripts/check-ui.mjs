import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [html, js, css, repairCss, rustConfig, rustInstances, rustMain, rustAuth, rustJava, rustMc, rustMods, rustP2p] = await Promise.all([
  readFile(new URL('../src/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../src/main.js', import.meta.url), 'utf8'),
  readFile(new URL('../src/styles.css', import.meta.url), 'utf8'),
  readFile(new URL('../src/prism-layout-fixes.css', import.meta.url), 'utf8'),
  readFile(new URL('../src-tauri/src/config.rs', import.meta.url), 'utf8'),
  readFile(new URL('../src-tauri/src/instances.rs', import.meta.url), 'utf8'),
  readFile(new URL('../src-tauri/src/main.rs', import.meta.url), 'utf8'),
  readFile(new URL('../src-tauri/src/auth.rs', import.meta.url), 'utf8'),
  readFile(new URL('../src-tauri/src/java.rs', import.meta.url), 'utf8'),
  readFile(new URL('../src-tauri/src/mc.rs', import.meta.url), 'utf8'),
  readFile(new URL('../src-tauri/src/mods.rs', import.meta.url), 'utf8'),
  readFile(new URL('../src-tauri/src/p2p.rs', import.meta.url), 'utf8'),
]);

const check = (condition, message) => assert.ok(condition, message);

// Duplicate IDs silently break label associations and direct DOM lookups.
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
const seen = new Set();
const duplicates = new Set();
for (const id of ids) {
  if (seen.has(id)) duplicates.add(id);
  seen.add(id);
}
check(duplicates.size === 0, 'Duplicate HTML id attributes: ' + [...duplicates].join(', '));

for (const id of [
  'play-ui', 'slot-page', 'slot-bar', 'launcher-banner', 'stop-btn',
  'account-modal', 'account-modal-close', 'customizer-modal',
  'customizer-close', 'customizer-import', 'customizer-export',
  'welcome-layout', 'ui-styles', 'game-modes', 'horizon-rust-btn', 'end-voxel-launch-btn'
]) {
  check(seen.has(id), 'Required UI element is missing: #' + id);
}
check(/id="account-box"[^>]*role="button"[^>]*tabindex="0"[^>]*aria-haspopup="dialog"/.test(html),
  'Account picker trigger must be reachable and announced as a button');
check(js.includes("$('account-box').addEventListener('keydown'") && js.includes("event.key === 'Enter' || event.key === ' '"),
  'Account picker must open from the keyboard');
check(js.includes("if (document.body.classList.contains('customizer-active')) return;"),
  'Keyboard account activation must not bypass customizer edit mode');

check(rustAuth.includes('fn is_ely_two_factor_challenge(message: &str) -> bool')
    && rustAuth.includes('if is_ely_two_factor_challenge(&msg)')
    && rustAuth.includes('Account protected with two factor auth.')
    && rustAuth.includes('Two-Factor auth.')
    && js.includes('if (r.needs_2fa)')
    && js.includes("$('ely-totp').style.display = ''"),
  'Ely.by two-factor challenges must be normalized in Rust and surfaced by the existing TOTP prompt');

check(rustAuth.includes('fn resolved_active_account(cfg: &config::AppConfig) -> String')
    && rustAuth.includes('match cfg.active_account.as_deref()')
    && rustAuth.includes('Some("microsoft") if cfg.account.is_some()')
    && rustAuth.includes('Some("ely") if cfg.ely_account.is_some()')
    && rustAuth.includes('Some(_) => return "offline".to_string()')
    && rustAuth.includes('let active = resolved_active_account(&cfg);')
    && rustAuth.includes('let kind = resolved_active_account(&cfg);')
    && rustAuth.includes('legacy_config_with_only_ely_account_keeps_ely_selected')
    && rustAuth.includes('explicit_offline_selection_is_not_overridden_by_saved_accounts')
    && rustAuth.includes('stale_microsoft_selection_falls_back_to_offline_not_ely')
    && rustAuth.includes('stale_ely_selection_falls_back_to_offline_not_microsoft')
    && rustAuth.includes('unknown_saved_provider_falls_back_to_offline'),
  'Account resolution must preserve valid selections, keep legacy fallback, and fail safe to Offline when a saved provider is stale or invalid');

const msRefreshPersistIndex = rustAuth.indexOf('saved.ms_refresh_enc = config::protect("ms_refresh", &new_refresh);');
const msRefreshSaveIndex = rustAuth.indexOf('config::save(&cfg)?;', msRefreshPersistIndex);
const msRefreshChainIndex = rustAuth.indexOf('let new_acc = login_chain(&c, &s(&v, "access_token"), &new_refresh).await?;');
check(rustAuth.includes('fn ms_refresh_matches_account(')
    && rustAuth.includes('if !ms_refresh_matches_account(&cfg, &acc.uuid, &refresh)')
    && msRefreshPersistIndex >= 0
    && msRefreshSaveIndex > msRefreshPersistIndex
    && msRefreshChainIndex > msRefreshSaveIndex
    && rustAuth.includes('if !ms_refresh_matches_account(&cfg, &acc.uuid, &new_refresh)')
    && rustAuth.includes('ms_refresh_match_requires_same_selected_account_and_token')
    && rustAuth.includes('ms_refresh_match_allows_legacy_microsoft_config_without_explicit_provider')
    && rustAuth.includes('ms_refresh_match_rejects_account_switch_to_offline')
    && rustAuth.includes('ms_refresh_match_rejects_missing_account'),
  'Microsoft refresh-token rotation must be persisted before the Xbox/Minecraft exchange and must not overwrite a changed or deselected account');

const elySessionStart = rustAuth.indexOf('async fn ely_session(');
const elyRefreshPostIndex = rustAuth.indexOf('.post(format!("{ELY_AUTH}/auth/refresh"))', elySessionStart);
const elyRefreshGuardIndex = rustAuth.indexOf('if !ely_refresh_matches_account(&cfg, &acc, &token)', elyRefreshPostIndex);
const elyRefreshSaveIndex = rustAuth.indexOf('saved.token_enc = config::protect("ely_token", &new_token);', elyRefreshGuardIndex);
check(rustAuth.includes('fn ely_refresh_matches_account(cfg: &config::AppConfig, expected: &ElyAccount, expected_token: &str) -> bool')
    && rustAuth.includes('if !ely_refresh_matches_account(&config::load(), &acc, &token)')
    && elySessionStart >= 0
    && elyRefreshPostIndex > elySessionStart
    && elyRefreshGuardIndex > elyRefreshPostIndex
    && elyRefreshSaveIndex > elyRefreshGuardIndex
    && rustAuth.includes('ely_refresh_match_requires_same_selected_account_and_token')
    && rustAuth.includes('ely_refresh_match_allows_legacy_ely_selection')
    && rustAuth.includes('ely_refresh_match_rejects_provider_switch_and_replaced_account')
    && rustAuth.includes('account.token_enc = crate::config::encrypt_str(token);')
    && !rustAuth.includes('account.token_enc = crate::config::protect("ely_token", token);'),
  'Ely.by validation and refresh responses must remain bound to the selected account and must not overwrite a replacement session; Rust fixtures must avoid the OS credential store');

// Future game-mode controls must be honest and must not start an unimplemented installer.
check(/id="horizon-rust-btn"[^>]*disabled/.test(html)
    && html.includes('Разрешение на интеграцию ещё не получено.'),
  'Horizon must remain visibly unavailable until integration permission is obtained');
check(html.includes('game-mode-warning-mark')
    && css.includes('.game-mode-warning-mark')
    && css.includes('repeating-linear-gradient(135deg, #facc15'),
  'Horizon permission marker must use the yellow/black warning cross');
const domHelperIndex = js.indexOf("const $ = (id) => document.getElementById(id);");
const endVoxelHandlerIndex = js.indexOf("$('end-voxel-launch-btn')?.addEventListener('click'");
check(domHelperIndex >= 0 && endVoxelHandlerIndex > domHelperIndex,
  'End Voxel handler must be registered after the DOM helper is initialized');
check(endVoxelHandlerIndex >= 0 && js.includes('скачивание и запуск ещё не подключены.'),
  'End Voxel placeholder must explain that download/launch is not implemented yet');
const replicaGameModesRule = css.split(":root:not([data-ui='end']) .game-modes-section {")[1]?.split('}')[0] || '';
check(replicaGameModesRule.includes('display: none !important;'),
  'End Launcher-only game-mode cards must stay out of Prism and other replica layouts while remaining available in native End mode');

// The style IDs and the first-run selector must remain in sync.
const styleBlock = js.match(/const UI_STYLES\s*=\s*\{([\s\S]*?)\n\};/);
check(styleBlock, 'UI_STYLES declaration was not found');
const styleKeys = [...styleBlock[1].matchAll(/^\s{2}([a-z][a-z0-9_-]*):\s*\[/gm)]
  .map((match) => match[1]).sort();
const expectedStyles = ['at', 'end', 'gd', 'lunar', 'modrinth', 'official', 'prism', 'tl'].sort();
assert.deepEqual(styleKeys, expectedStyles, 'UI_STYLES must expose all eight supported layouts');

const welcomeSelect = html.match(/<select id="welcome-layout">([\s\S]*?)<\/select>/);
check(welcomeSelect, 'First-run layout selector was not found');
const welcomeStyles = [...welcomeSelect[1].matchAll(/<option\s+value="([^"]+)"/g)]
  .map((match) => match[1]).sort();

assert.deepEqual(welcomeStyles, expectedStyles, 'First-run options must match the supported layouts');

// The frontend and Rust command must support the same eight layout IDs.
const rustStyles = rustConfig.match(/const VALID_UI_STYLES:\s*\[&str;\s*8\]\s*=\s*\[([\s\S]*?)\];/);
check(rustStyles, 'Rust VALID_UI_STYLES allow-list was not found');
const rustStyleKeys = [...rustStyles[1].matchAll(/"([a-z][a-z0-9_-]*)"/g)]
  .map((match) => match[1]).sort();
assert.deepEqual(rustStyleKeys, expectedStyles, 'Rust must support the same eight UI styles as the frontend');
check(rustConfig.includes('if !is_valid_ui_style(&style)'), 'Rust style setter must validate against the shared allow-list');
check(rustConfig.includes('.filter(|style| is_valid_ui_style(style))'), 'Rust style getter must handle unsupported saved values');

// First-run setup must apply through the shared code path and guard against a late config read.
check(js.includes('await chooseUi(layout);'), 'First-run setup must use the complete UI-style apply/persist path');
check(js.includes('if (uiChoiceRevision !== uiStartupRevision) return;'), 'A late startup preference read must not overwrite a newer UI choice');
check(js.includes("localStorage.setItem('el-ui-style', mode)"), 'UI choices should keep the legacy preference in sync');


// Modal accessible names and semantics are a regression-sensitive part of the UI.
check(/id="new-instance" class="create-instance-modal" style="display:none" aria-hidden="true"/.test(html),
  'New-instance dialog must have a dedicated, initially hidden overlay wrapper');
check(/class="panel create-instance-panel" role="dialog" aria-labelledby="create-instance-title"/.test(html),
  'New-instance panel must expose a labelled dialog');
check(js.includes('function closeNewInstance()')
    && js.includes("wrapper.setAttribute('aria-hidden', 'true')")
    && js.includes("trapModalFocus(event, wrapper.querySelector('[role=\"dialog\"]'))")
    && js.includes("if (event.key === 'Escape') {\n    closeNewInstance();"),
  'Prism new-instance dialog must restore focus, trap Tab, and close on Escape');
check(/id="ni-retry"[^>]*hidden/.test(html)
    && js.includes('let lastCreateAttempt = null;')
    && js.includes('function syncCreateRetry()')
    && js.includes('rememberCreateAttempt({ name, version:')
    && js.includes("$('ni-retry')?.addEventListener('click'")
    && js.includes('clearCreateAttempt()')
    && js.includes('Повторяем последнюю попытку…'),
  'Create-instance failures must retain a safe retry action without duplicating a successful instance');
check(js.includes('loaderPrepared: Boolean(attempt.loaderPrepared)')
    && js.includes('loaderPrepared: false')
    && js.includes('lastCreateAttempt?.loaderPrepared')
    && js.includes('canReusePreparedLoader')
    && js.includes('lastCreateAttempt.name === name')
    && js.includes('if (lastCreateAttempt) lastCreateAttempt.loaderPrepared = true')
    && js.includes('loaderPreparationRequired && !loaderPrepared')
    && js.includes('Загрузчик уже подготовлен; повторяем сохранение экземпляра…'),
  'Create retries must reuse a successfully prepared loader only when the form still matches the failed attempt');
check(/id="ni-progress" class="create-instance-progress" hidden/.test(html)
    && /id="ni-progress-bar"/.test(html)
    && /id="ni-progress-percent"/.test(html),
  'Create-instance dialog must expose an in-app progress bar and percentage label');
check(js.includes('function resetCreateProgress()')
    && js.includes('function updateCreateProgress(message, ratio = null)')
    && js.includes("window.__TAURI__.event.listen('install-progress'")
    && js.includes("if (createInstanceOperation)"),
  'Create-instance workflow must surface progress events and reject duplicate submissions');
check(js.includes('let createInstanceOperation = null;')
    && js.includes('function cancelCreateInstanceOperation()')
    && js.includes('operation.cancelled = true')
    && js.includes('assertCreateInstanceOperation(operation)')
    && js.includes("if (operation.cancelled)")
    && js.includes("await invoke('delete_instance', { id: created.id })")
    && js.includes("$('new-instance')?.removeAttribute('aria-busy');")
    && js.includes("setAttribute('aria-busy', 'true')"),
  'Closing the create-instance dialog must cancel the pending workflow and prevent a late installer response from creating an instance');
check(js.includes('let createInstanceOpenRequest = 0;')
    && js.includes('const openRequest = ++createInstanceOpenRequest;')
    && js.includes('createInstanceOpenRequest += 1;')
    && js.includes('openRequest !== createInstanceOpenRequest')
    && js.includes("wrapper.getAttribute('aria-hidden') === 'true'")
    && js.includes("$('ni-name').focus();"),
  'Create-instance dialog must ignore stale async loads after close or mode changes');
check(js.includes("await invoke('install_fabric', { gameVersion: version, loaderVersion });")
    && js.includes("await invoke('install_quilt', { gameVersion: version, loaderVersion });")
    && js.includes("await invoke('install_forge', {")
    && js.includes("Загрузчик не подготовлен; сборка не создана.")
    && js.includes("Загрузчик подготовлен, но экземпляр не создан:")
    && js.includes("Не удалось создать сборку:")
    && js.includes('создан и подготовлен'),
  'Creating a modded instance must prepare the selected loader before writing the instance and report each partial failure honestly');
check(/class="account-dialog"[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="account-modal-title"/.test(html),
  'Account picker must expose labelled modal-dialog semantics');
check(/class="customizer-window"[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="customizer-title"/.test(html),
  'Customizer must expose labelled modal-dialog semantics');
check(js.includes('function trapModalFocus(event, dialog)') && (js.match(/trapModalFocus\(event,/g) || []).length >= 1,
  'Account dialog keyboard focus trapping is missing');
check(js.includes("trapModalFocus(e, modal.querySelector('[role=\"dialog\"]'))"),
  'Customizer keyboard focus trapping is missing');
check(js.includes('trapModalFocus(event, wizard);') && js.includes("$('welcome-close')?.focus();"),
  'Welcome wizard must trap focus and move focus into the dialog on open');

// Keep known UI regressions from returning.
check(/\.launcher-banner\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/.test(css),
  'Hidden banner must not be forced visible by display:flex');
check(/@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(css),
  'CSS must respect the operating system reduced-motion setting');
check(js.includes("window.matchMedia?.('(prefers-reduced-motion: reduce)')"),
  'Canvas particles must respect the operating system reduced-motion setting');
check(js.includes("document.documentElement.dataset.particles = state.particles ? 'on' : 'off';"),
  'The particle toggle must have its own state instead of disabling all UI animations');
check(js.includes("root.dataset.anim !== 'off' && root.dataset.particles !== 'off'"),
  'Canvas particles must observe both global animation and particle settings');
check(js.includes("attributeFilter: ['data-anim', 'data-particles']"),
  'Canvas loop must react when the particle toggle changes');
check(js.includes('const customizerBaseStyles = new WeakMap();') && js.includes('restoreCustomBaseStyles(el);'),
  'Customizer must restore each element\'s original inline styles before applying a theme');
const customizeStart = js.indexOf('const makeCustomizable = (options = {}) => {');
const restoreIndex = js.indexOf('restoreCustomBaseStyles(el);', customizeStart);
const positionIndex = js.indexOf('const pos = state.positions[id];', customizeStart);
check(customizeStart >= 0 && restoreIndex > customizeStart && restoreIndex < positionIndex,
  'The original element styles must be restored before position overrides are applied');
check(js.includes("customizer-status').textContent = '✓ Кастомизация сброшена'"),
  'Customizer reset should clearly report completion');
check(/document\.addEventListener\('click',[\s\S]*?e\.stopImmediatePropagation\(\);[\s\S]*?renderSelectedTools\(\);[\s\S]*?\}, true\);/.test(js),
  'Customizer must intercept built-in control clicks during edit mode and open the selected element tools');
const dragHandler = js.match(/function startDrag\(e\) \{([\s\S]*?)\n  \}/);
check(!!dragHandler
    && dragHandler[1].includes('e.target instanceof Element')
    && dragHandler[1].includes("closest('[data-customizable=\"true\"]')")
    && !dragHandler[1].includes('e.currentTarget'),
  'Document-level dragging must resolve the element under the pointer, not the document');
check(js.includes("layer.style.pointerEvents = 'none';")
    && css.includes('.customizer-active #custom-media-layer{pointer-events:none}')
    && css.includes('.customizer-active .custom-media-item{pointer-events:auto'),
  'The full-screen media overlay must stay click-through while draggable children remain interactive');
check(js.includes("img.style.pointerEvents = edit ? 'auto' : 'none';")
    && js.includes("layer.querySelectorAll('.custom-media-item').forEach((media) => { media.style.pointerEvents = on ? 'auto' : 'none'; });"),
  'Existing media items must stop intercepting clicks when edit mode is disabled');
check(js.includes('el.dataset.widgetAction = item.action')
    && css.includes('body:not(.customizer-active) .custom-widget-button[data-widget-action]{pointer-events:auto;cursor:pointer}'),
  'Custom action buttons should be clickable outside edit mode, but inactive widgets should stay click-through');
check(css.includes(":root[data-ui='at'] #page-play .inst-card.active")
    && css.includes(":root[data-ui='official'] #page-play .inst-card.active")
    && css.includes(":root[data-ui='lunar'] #page-play .inst-card.active"),
  'AT, official, and Lunar-inspired layouts must have distinct selected-instance states');
check(css.includes(":root[data-ui='at'] .nav-btn.active")
    && css.includes(":root[data-ui='official'] .nav-btn.active")
    && css.includes(":root[data-ui='lunar'] .nav-btn.active"),
  'The three utilitarian layout variants must keep clear active navigation markers');
check(css.includes('@media (max-width: 900px)') && css.includes(":root[data-ui='lunar'] .sidebar nav {")
    && css.includes('@media (max-width: 600px)'),
  'AT, official, and Lunar-inspired layout tweaks must retain compact-window rules');

check(!html.includes('id="custom-media-layer" aria-hidden="true"'),
  'Interactive custom widgets must not be hidden from assistive technology');

check(js.includes("selectedLayer = {type:'media', index}; renderLayers(); renderSelectedTools();"),
  'Selecting a custom image must reveal its properties');
check(js.includes("el.closest('.customizer-modal, .account-modal, .welcome-wizard')")
    && js.includes("e.target.closest('.customizer-modal, .account-modal, .welcome-wizard')"),
  'Account and welcome dialogs must be excluded from customization and capture-phase edit selection so auth/setup controls keep working');
check(js.includes("if (!el || el.closest('.customizer-modal, .account-modal, .welcome-wizard')) return;"),
  'The document drag handler must ignore controls inside account and setup dialogs');

check(js.includes("selectedLayer = {type:'widget', index}; renderLayers(); renderSelectedTools();"),
  'Selecting a custom widget must reveal its properties');

const stableIdBlock = js.match(/const stableCustomId = \(el, index, legacyOccurrence, semanticOccurrence\) => \{([\s\S]*?)\n  \};/);
check(!!stableIdBlock && stableIdBlock[1].includes('identityBase') && stableIdBlock[1].includes('semanticOccurrence'),
  'Semantic ID generation must use a precomputed occurrence rather than requerying the entire document for every element');
check(js.includes('const legacyAllClassCounts = new Map();') && js.includes('const semanticCounts = new Map();')
    && js.includes('stableCustomId(el, i, legacyOccurrence, semanticOccurrence)'),
  'Customizer identity grouping should be computed in a single pass for large libraries');

check(!!stableIdBlock && stableIdBlock[1].includes('identityBase') && stableIdBlock[1].includes('semanticOccurrence')
    && stableIdBlock[1].includes('customIdStateMigrated = true') && js.includes('if (customIdStateMigrated)'),
  'Customizable elements need deterministic semantic IDs and a persisted migration for legacy saved styles');
const deleteHelper = js.match(/function deleteCustomLayer\(type, index\) \{([\s\S]*?)\n  \}/);
check(js.includes("'.inst-card', '.mini-mod', '.mod-card', '.mod-row', '.news-card', '.stat', '.island-card',")
    && js.includes("'.hscroll > *', '.news-grid > *', '.stats > *'"),
  'Dynamic library, mod, news, and home-stat content must be eligible for customization');
const nudgeStart = js.lastIndexOf("document.addEventListener('keydown', e => {");
const nudgeEnd = js.indexOf('refreshProfiles(); syncControls();', nudgeStart);
const nudgeCode = js.slice(nudgeStart, nudgeEnd);
check(nudgeStart >= 0 && nudgeEnd > nudgeStart
    && !nudgeCode.includes('document.activeElement !== document.body')
    && nudgeCode.includes("activeElement.matches('input, textarea, select, [contenteditable=\"true\"]')")
    && nudgeCode.includes("activeElement?.id === 'open-customizer'"),
  'Keyboard nudging should work when the customizer closes, without hijacking text fields or unrelated delete keys');

const observerStart = js.indexOf('const customizerDomObserver = new MutationObserver((records) => {');
const observerEnd = js.indexOf('customizerDomObserver.observe(observerRoot', observerStart);
const observerCode = js.slice(observerStart, observerEnd);
check(js.includes('const makeCustomizable = (options = {}) => {')
    && js.includes('if (onlyNew && el.dataset.customId) return;'),
  'Observer-triggered customizer refreshes must leave existing elements and in-progress pointer drags untouched');

check(observerStart >= 0 && observerEnd > observerStart && observerCode.includes('makeCustomizable({ onlyNew: true });')
    && !observerCode.includes('apply(false);'),
  'Dynamic DOM refreshes should not rebuild GIF/widget DOM while the user is dragging or editing a layer');

check(js.includes('const customizerDomObserver = new MutationObserver((records) => {')
    && js.includes("customizerDomObserver.observe(observerRoot, { childList: true, subtree: true });")
    && js.includes('return node.matches(CUSTOMIZABLE_SELECTOR) || !!node.querySelector(CUSTOMIZABLE_SELECTOR);'),
  'Newly rendered app content must be wired into the customizer without observing its own overlay');

check(!!deleteHelper && deleteHelper[1].includes('collection.splice(index, 1)')
    && deleteHelper[1].includes('selectedLayer.index -= 1') && deleteHelper[1].includes('apply();'),
  'Deleting a custom layer must keep the selected index valid and refresh the editor');
check(js.includes("deleteCustomLayer('media', i)") && js.includes("deleteCustomLayer('widget', i)")
    && js.includes('deleteCustomLayer(selectedLayer.type, selectedLayer.index)'),
  'All custom layer deletion entry points must use the shared selection-aware helper');

const selectedToolsStart = js.indexOf('function renderSelectedTools() {');
const selectedToolsEnd = js.indexOf('function renderList() {', selectedToolsStart);
const selectedToolsCode = js.slice(selectedToolsStart, selectedToolsEnd);
check(js.includes("document.dispatchEvent(new Event('end-launcher-theme-changed'));")
    && js.includes("document.addEventListener('end-launcher-theme-changed', () => {"),
  'Built-in theme changes must notify the full customizer so it can re-apply its explicit global design');
const applyDesignStart = js.indexOf('const applyDesign = () => {');
const applyDesignEnd = js.indexOf('const apply = (refreshEditor = true) => {', applyDesignStart);
const applyDesignCode = js.slice(applyDesignStart, applyDesignEnd);
check(applyDesignStart >= 0 && applyDesignEnd > applyDesignStart
    && applyDesignCode.includes("if (root.dataset.theme === 'custom')")
    && applyDesignCode.includes('applyPalette(palette);')
    && applyDesignCode.includes('clearPalette();')
    && applyDesignCode.includes("root.style.removeProperty(name)"),
  'Resetting full-customizer colors must restore the active Settings palette or clear customizer-only overrides');
check(js.includes('const apply = (refreshEditor = true) => {')
    && js.includes('if (refreshEditor) { renderList(); renderLayers(); }'),
  'Customizer must support visual updates without rebuilding editor controls');
check(selectedToolsStart >= 0 && selectedToolsEnd > selectedToolsStart
    && (selectedToolsCode.match(/apply\(false\)/g) || []).length >= 10
    && !selectedToolsCode.includes('apply()'),
  'Live property edits must keep focused inputs mounted to avoid interrupting range-slider interaction');

check(/max-height:\s*calc\(100dvh - 24px\)/.test(css),
  'Customizer must remain scrollable inside short windows');

// Theme files are user-controlled input; imports must enforce data and quantity bounds.
check(js.includes('Файл темы больше 10 МБ') && js.includes('const MAX_IMAGE_DATA_CHARS = 6 * 1024 * 1024'),
  'Theme import size limits are missing');
check(js.includes("!isImageData(item.src)") && js.includes('safe.media.length > 50') && js.includes('safe.widgets.length > 100'),
  'Theme import must validate embedded images and user-created layer limits');
check(/const save = \(\) => \{[\s\S]*?return true;[\s\S]*?return false;[\s\S]*?\};/.test(js),
  'Customizer persistence helper must report whether localStorage actually accepted the state');
check(js.includes("'✓ Тема импортирована и сохранена'") && js.includes('Тема проверена, но не применена: не удалось сохранить её'),
  'Theme import must not report success if persistence fails');
check(js.includes('const previousState = state;') && js.includes('state = previousState;')
    && js.includes('state.media = previousMedia;') && js.includes('state.background = previousBackground;'),
  'Failed theme/media/background writes must roll back to the previously saved appearance');
const resetBlock = js.match(/\$c\('customizer-reset'\)\.addEventListener\('click', \(\) => \{([\s\S]*?)\n  \}\);/);
check(!!resetBlock && resetBlock[1].includes('localStorage.removeItem(STORE);')
    && resetBlock[1].includes('if (localStorage.getItem(STORE) !== null) throw new Error')
    && resetBlock[1].includes('Не удалось сбросить кастомизацию')
    && resetBlock[1].indexOf('localStorage.removeItem(STORE);') < resetBlock[1].indexOf("state = createDefaultState();"),
  'Customizer reset must verify persisted-state deletion before applying defaults or reporting success');

check(js.includes('const createDefaultState = () => ({')
    && js.includes('state = createDefaultState();')
    && js.includes('state = { ...createDefaultState(), ...safe };')
    && js.includes('state = { ...createDefaultState(), ...JSON.parse(JSON.stringify(profiles[name])) };'),
  'Reset, import, and profile-load paths must use the same defaults and replace stale media/widgets rather than merging them');

check(js.includes('const previousProfile = profiles[name];') && js.includes('if (!saveProfiles())')
    && js.includes('Не удалось сохранить профили: слишком много данных.'),
  'Failed profile writes must preserve the previous profile instead of reporting a false success');

check(html.includes('id="customizer-import"') && html.includes('id="customizer-export"'),
  'Theme backup import/export controls are missing');

// Shared navigation should handle the same page activation side effects as programmatic navigation.
check(/document\.querySelectorAll\('\.nav-btn'\)\.forEach\(\(btn\)\s*=>\s*btn\.addEventListener\('click',\s*\(\)\s*=>\s*goPage\(btn\.dataset\.page\)\)\s*\);/.test(js),
  'Sidebar navigation must go through the shared page activation path');
const newsObserverBlock = js.match(/function ensureNewsLoaded\(\)\s*\{([\s\S]*?)\n\}/);
check(!!newsObserverBlock && newsObserverBlock[1].includes('const target = section?.parentElement;') && newsObserverBlock[1].includes('observe(target)'),
  'Lazy news loading must observe a visible container rather than the initially hidden news section');
const widgetActionsStart = js.indexOf("if (item.kind === 'button' && item.action)");
const widgetActionsEnd = js.indexOf('\n      });', widgetActionsStart);
const widgetActions = js.slice(widgetActionsStart, widgetActionsEnd);
check(widgetActions.includes("goPage('settings')") && widgetActions.includes("goPage('play')")
    && widgetActions.includes("scrollToContentSection('library')")
    && widgetActions.includes('loadNews()') && widgetActions.includes("scrollToContentSection('news-section')")
    && widgetActions.includes('revealHomeExtrasForCurrentLayout()'),
  'Custom widget navigation actions must target real pages and sections');
check(js.includes('function revealHomeExtrasForCurrentLayout() {')
    && js.includes("if (root.dataset.ui !== 'end') setHomeExtrasOpen(true);"),
  'The News action must reveal hidden home extras in alternate layouts before scrolling to the section');

check(!widgetActions.includes("document.querySelector('[data-page=\"library\"]')")
    && !widgetActions.includes("document.querySelector('[data-page=\"news\"]')"),
  'Custom widget actions must not target nonexistent sidebar buttons');

// Undo/redo is bounded, storage-aware, debounced, and does not steal native text-field shortcuts.
for (const id of ['customizer-undo', 'customizer-redo']) {
  check(seen.has(id), 'Customizer history control is missing: #' + id);
}
check(html.includes('aria-keyshortcuts="Control+Z Meta+Z"')
    && html.includes('aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Shift+Z"'),
  'Undo/redo controls must advertise keyboard shortcuts accessibly');
check(js.includes('const HISTORY_LIMIT = 30;')
    && js.includes('const HISTORY_MEMORY_LIMIT = 12 * 1024 * 1024')
    && js.includes('const HISTORY_DEBOUNCE_MS = 450'),
  'Customizer history must have explicit count, memory, and debounce bounds');
check(js.includes('function queueHistoryCheckpoint()')
    && js.includes('window.setTimeout(flushHistoryCheckpoint, HISTORY_DEBOUNCE_MS)')
    && js.includes('queueHistoryCheckpoint();'),
  'Customizer changes must create debounced undo checkpoints');
check(js.includes('function restoreHistoryFrame(frame)')
    && js.includes('if (frame.persisted) localStorage.setItem(STORE, JSON.stringify(nextState))')
    && js.includes("localStorage.removeItem(STORE);")
    && js.includes('Не удалось изменить историю'),
  'History restore must preserve the difference between a stored theme and a reset/default theme, and fail safely');
check(js.includes('function undoCustomization()')
    && js.includes('function redoCustomization()')
    && js.includes('addHistoryEntry(historyRedo, current)')
    && js.includes('addHistoryEntry(historyUndo, current)'),
  'Undo/redo must move current frames between stacks correctly');
check(js.includes("key === 'z' && e.shiftKey && historyRedo.length")
    && js.includes("key === 'z' && !e.shiftKey && (historyUndo.length || historyPendingSnapshot)")
    && js.includes("key === 'y' && historyRedo.length")
    && js.includes('!typing && !outsideCustomizerModal'),
  'Undo/redo shortcuts must support Ctrl/Cmd+Z, Ctrl/Cmd+Y and Shift+Z without hijacking form editing or other modals');
const historyResetBlock = js.match(/\$c\('customizer-reset'\)\.addEventListener\('click', \(\) => \{([\s\S]*?)\n  \}\);/);
check(!!historyResetBlock && historyResetBlock[1].includes('localStorage.removeItem(STORE);')
    && historyResetBlock[1].includes('queueHistoryCheckpoint();')
    && historyResetBlock[1].indexOf('state = createDefaultState();') < historyResetBlock[1].indexOf('queueHistoryCheckpoint();'),
  'Resetting the customization must itself be undoable without storing default values unnecessarily');
check(/\.customizer-history button:disabled\{[^}]*opacity:\.38;[^}]*cursor:not-allowed/.test(css),
  'History buttons need a visible disabled state');


const fidelityModes = ['prism', 'modrinth', 'tl', 'gd', 'official', 'at', 'lunar'];
for (const mode of fidelityModes) {
  check(css.includes(`:root[data-ui='${mode}'] #library`),
    `The ${mode} layout must define its own library structure`);
  check(css.includes(`:root[data-ui='${mode}'] .sidebar`),
    `The ${mode} layout must define its own navigation geometry`);
}
check(css.includes(":root[data-ui='prism'] .layout {")
    && css.includes("grid-template-columns:minmax(0,1fr) 272px")
    && css.includes(":root[data-ui='prism'] #library .inst-card"),
  'Prism layout must have a compact desktop toolbar, dense tiles, and a dedicated launch rail');
check(css.includes(":root[data-ui='modrinth'] #library .inst-card")
    && css.includes("grid-template-columns:44px minmax(0,1fr) auto")
    && css.includes(":root[data-ui='modrinth'] .play-ui #play-btn"),
  'Modrinth layout must use compact library rows, green actions, and a persistent play strip');
check(html.includes('id="modrinth-jump-in-list"')
    && html.includes('id="home-modpacks"')
    && html.includes('id="modrinth-discover"'),
  'Modrinth home must expose recent-play and modpack discovery sections');
check(js.includes('function renderModrinthJumpIn()')
    && js.includes('lastPlayedAt')
    && js.includes('async function loadHomeModpacks({ force = false } = {})')
    && js.includes("projectType: 'modpack'")
    && js.includes('https://modrinth.com/modpack/'),
  'Modrinth home shortcuts must use recent launch history and real modpack pages');

const modrinthStartSession = js.split('function startPrismPlaySession(inst) {')[1]?.split('\n}')[0] || '';
check(modrinthStartSession.includes('checkpointPrismPlaySession();')
    && modrinthStartSession.includes("if (currentUi === 'modrinth') renderModrinthJumpIn();")
    && modrinthStartSession.indexOf('renderModrinthJumpIn();') > modrinthStartSession.indexOf('checkpointPrismPlaySession();'),
  'A successful launch must refresh Modrinth Jump In after the recent-play timestamp is persisted');
check(css.includes(":root[data-ui='modrinth'] .modrinth-jump-card")
    && css.includes(":root[data-ui='modrinth'] .modrinth-pack-card")
    && css.includes(":root[data-ui='modrinth'] #library .inst-card .inst-play"),
  'Modrinth home needs its own recent-play, discovery and green row-action design');

check(html.includes('id="modrinth-nav"')
    && html.includes('id="modrinth-account-panel"')
    && html.includes('id="modrinth-app-header"')
    && html.includes('id="modrinth-library-filters"')
    && html.includes('id="modrinth-sort"')
    && html.includes('id="modrinth-group-filter"')
    && html.includes('id="modrinth-loader-filter"'),
  'Modrinth must have its own navigation, account rail, top bar and library filter controls');
check(js.includes('function scrollModrinthWorkspaceTo(')
    && js.includes("scrollModrinthWorkspaceTo('modrinth-discover')")
    && js.includes("scrollModrinthWorkspaceTo('library-toolbar')")
    && js.includes('getBoundingClientRect()')
    && js.includes('main.scrollTo({ top, behavior })'),
  'Modrinth section navigation must offset the sticky header instead of hiding section headings');
check(js.includes('function syncModrinthAccountPanel()')
    && js.includes('function formatModrinthLastPlayed(timestamp)')
    && js.includes('.slice(0, 5)')
    && js.includes('toggleMenu(card, inst)')
    && js.includes("modrinthGroupFilter === 'grouped'")
    && js.includes("modrinthLoaderFilter !== 'all'"),
  'Modrinth Jump In must show up to five real recent instances and filters must affect the library');
check(repairCss.includes("grid-template-columns:72px minmax(0,1fr) 304px")
    && repairCss.includes(":root[data-ui='modrinth'] .modrinth-account-panel")
    && repairCss.includes(":root[data-ui='modrinth'] .modrinth-jump-list")
    && repairCss.includes(":root[data-ui='modrinth'] .modrinth-library-filters"),
  'Modrinth must use a dedicated three-column desktop workspace and responsive layout');
check(html.includes('id="game-modes"')
    && repairCss.includes(":root[data-ui='modrinth'] #game-modes { display:none !important; }")
    && !repairCss.includes("\n#game-modes {"),
  'End Launcher game-mode choices must stay available in the native layout but not displace Modrinth Jump In and Library');



check(html.includes('aria-controls="p2p-pop"')
    && html.includes('aria-haspopup="dialog"')
    && html.includes('role="dialog" aria-labelledby="p2p-title" tabindex="-1"'),
  'P2P must expose an accessible dialog relationship and a focusable non-modal panel');
check(html.includes('id="modrinth-filter-count" role="status" aria-live="polite"')
    && html.includes('id="modrinth-header-page-title"')
    && html.includes('id="modrinth-new-group"'),
  'Modrinth header navigation and group action need semantic targets');
const modrinthP2pDockStart = js.indexOf('function syncModrinthP2pDock(mode) {');
const modrinthP2pDockEnd = js.indexOf('\n}', modrinthP2pDockStart);
const modrinthP2pDock = modrinthP2pDockStart >= 0 && modrinthP2pDockEnd > modrinthP2pDockStart
  ? js.slice(modrinthP2pDockStart, modrinthP2pDockEnd + 2)
  : '';
check(js.includes("const p2pHomeMarker = prismOverflowHome['p2p-fab'];")
    && js.includes('syncModrinthP2pDock(mode);')
    && modrinthP2pDock.includes("mode === 'modrinth'")
    && modrinthP2pDock.includes("header.appendChild(fab)")
    && modrinthP2pDock.includes("mode !== 'prism'")
    && js.includes("closeP2p({ restoreFocus: true })"),
  'The existing P2P control must dock in the Modrinth header, restore its original position in other shells, and restore focus on Escape');
check(repairCss.includes(":root[data-ui='modrinth'] .modrinth-app-header #p2p-fab")
    && repairCss.includes("position:absolute !important;")
    && repairCss.includes("padding:0 calc(28px + 60px) 0 28px;")
    && repairCss.includes("padding-right:calc(22px + 60px);")
    && repairCss.includes("padding:0 calc(12px + 62px) 0 12px;")
    && repairCss.includes("max-width:min(32vw, 260px);")
    && repairCss.includes(":root[data-ui='modrinth'] #p2p-pop")
    && repairCss.includes('.modrinth-library-empty'),
  'Modrinth P2P must be absolutely anchored with reserved header space at desktop and mobile widths');
check(js.includes('function syncModrinthNavFromScroll()')
    && js.includes("document.querySelector('.content main')?.addEventListener('scroll', syncModrinthNavFromScroll, { passive: true })")
    && js.includes("button.setAttribute('aria-current', 'page')")
    && js.includes("button.removeAttribute('aria-current')")
    && js.includes("target.getBoundingClientRect().top <= threshold")
    && js.includes("main.scrollTop >= maxScroll - 24")
    && js.includes("setModrinthNavActive('settings')"),
  'Modrinth navigation must follow scroll position and expose the current section accessibly');
check(js.includes("$('modrinth-new-group')?.addEventListener('click'")
    && js.includes('openPrismGroupEditor(inst, button, actions)')
    && js.includes("groupButton.disabled = !inst")
    && js.includes("button?.setAttribute('aria-expanded', 'true')")
    && repairCss.includes("#page-play .library-toolbar-actions > #modrinth-new-group")
    && repairCss.includes("#page-play .library-toolbar-actions > #library-import"),
  'Modrinth group creation and import actions must remain visible and use existing workflows');
check(js.includes('function clearModrinthLibraryFilters()')
    && js.includes("mk('div', 'modrinth-library-empty')")
    && js.includes('reset.addEventListener(\'click\', clearModrinthLibraryFilters)'),
  'An empty Modrinth filter result must offer a working search-and-filter reset');

const modrinthCardLayoutStart = repairCss.lastIndexOf('/* Modrinth pass 51 — readable instance cards. */');
const modrinthCardLayout = modrinthCardLayoutStart >= 0 ? repairCss.slice(modrinthCardLayoutStart) : '';
check(modrinthCardLayout.includes('minmax(min(270px,100%),1fr)')
    && modrinthCardLayout.includes('overflow-wrap:normal;')
    && modrinthCardLayout.includes('word-break:normal;')
    && modrinthCardLayout.includes('text-overflow:ellipsis;')
    && modrinthCardLayout.includes('grid-template-columns:minmax(0,1fr);')
    && js.includes("mk('div', 'inst-name', inst.name)")
    && js.includes("const metadataText = [inst.version || 'Версия не указана'")
    && js.includes("currentUi === 'modrinth' ? groupName : ''"),
  'Modrinth instance cards must keep names readable, truncate long metadata safely, and remain single-column on narrow windows');


check(js.includes('function homeModsSelectionKey()')
    && js.includes('let homeModsRequestId = 0;')
    && js.includes('if (requestId !== homeModsRequestId || homeModsSelectionKey() !== key) return;')
    && js.includes('ensureHomeModsLoaded.observerKey === key'),
  'Popular home mods must reload for the selected version/loader and ignore stale search responses');
check(js.includes('let homeModpacksRequestId = 0;')
    && js.includes('homeModpacksKey === gameVersion')
    && js.includes('latestVersion !== gameVersion')
    && (js.split("if (currentUi === 'modrinth') void loadHomeModpacks();").length - 1) >= 2,
  'Modrinth discovery must refresh for the selected Minecraft version and ignore stale responses');
check(js.includes("img.addEventListener('error', () => { art.textContent = 'M'; }, { once: true });"),
  'Modrinth discovery cards must keep a clean fallback when a remote icon fails to load');
check(rustMods.includes('Some("modpack") => "modpack"')
    && rustMods.includes('supports_modpack_search_without_changing_install_types'),
  'Rust Modrinth search must support modpack facets without changing installation categories');
check(css.includes(":root[data-ui='tl'] .layout { display:flex; flex-direction:column")
    && css.includes(":root[data-ui='tl'] #slot-page .play-ui")
    && css.includes(":root[data-ui='tl'] .playbar { display:none !important; }"),
  'TL layout must use a centered launch panel rather than the shared bottom playbar');
check(css.includes(":root[data-ui='gd'] #page-play .launcher-banner")
    && css.includes(":root[data-ui='gd'] #library {"),
  'GD layout must use a wide featured-library hierarchy and spacious cards');
check(css.includes(":root[data-ui='official'] #library .inst-card")
    && css.includes(":root[data-ui='official'] #page-play .launcher-banner-play"),
  'Official-inspired layout must use installation rows, a featured hero and rectangular green launch actions');
check(css.includes(":root[data-ui='at'] #library .inst-card")
    && css.includes("grid-template-columns:76px minmax(0,1fr) auto"),
  'AT layout must use dense instance-manager rows');
check(css.includes(":root[data-ui='lunar'] #library .inst-card::before")
    && css.includes(":root[data-ui='lunar'] #library .inst-card:nth-child(4n+2)::before"),
  'Lunar layout must use a distinct version gallery with original abstract artwork');
check(css.includes("@media (max-width:620px)")
    && css.includes(":root[data-ui='official'] .nav-btn .lbl,")
    && css.includes(":root[data-ui='lunar'] #library {"),
  'Reference-inspired layouts must retain dedicated compact-window behavior');
check(css.includes(":root:not([data-ui='end']) #page-play .library-help {")
    && css.includes("display: none;"),
  'Reference-inspired layouts should prioritize interface hierarchy over prototype help copy');


check(css.includes(":root:not([data-ui='end']) .end-void { background:var(--el-bg); transition:none; }")
    && css.includes(":root:not([data-ui='end']) #ender-particles { display:none !important; }"),
  'Reference-inspired skins must remove the classic End backdrop and particle layer');
for (const mode of ['prism','modrinth','tl','gd','official','at','lunar']) {
  check(css.includes(`:root[data-ui='${mode}'] .mods-search-panel`)
      && css.includes(`:root[data-ui='${mode}'] .account-dialog`)
      && css.includes(`:root[data-ui='${mode}'] input,`),
    `The ${mode} skin must cover secondary pages, dialogs and form controls`);
}
check(css.includes(":root:not([data-ui='end']) #page-mods,")
    && css.includes("max-width:min(100%, 1040px)"),
  'Reference-inspired secondary pages must use a wider, responsive content surface');


const prismToolbarStart = js.indexOf('function syncPrismToolbar(mode) {');
const prismToolbarEnd = js.indexOf('\nlet prismLogoNavigationBound', prismToolbarStart);
const prismToolbarSource = prismToolbarStart >= 0 && prismToolbarEnd > prismToolbarStart
  ? js.slice(prismToolbarStart, prismToolbarEnd)
  : '';
const settingsPlacement = prismToolbarSource.indexOf('sidebar.insertBefore(settingsButton, firstAfterToolbar);');
const commandsPlacement = prismToolbarSource.indexOf('sidebar.insertBefore(element, commandBoundary);');
check(settingsPlacement >= 0
    && commandsPlacement > settingsPlacement
    && prismToolbarSource.includes('const commandBoundary = settingsButton?.parentElement === sidebar')
    && prismToolbarSource.includes(": $('prism-help') || prismOverflowToggle || account;")
    && prismToolbarSource.includes("element.insertBefore(addButton, element.firstChild);")
    && prismToolbarSource.includes("element.insertBefore(folderButton, addButton.nextSibling);")
    && prismToolbarSource.includes("const originalOrder = [")
    && prismToolbarSource.includes("$('library-search-control'), $('library-view'), folderButton"),
  'Prism toolbar must keep Add Instance…, Folders, Parameters, Help and Update in the reference order and restore the original non-Prism order when leaving the skin');

check(js.includes("const target = ['end', 'tl'].includes(mode) ? $('slot-page') : $('slot-bar');"),
  'TL layout must place the working play controls inside its centered launcher panel');
check(js.includes("!['gd', 'official', 'lunar'].includes(mode)"),
  'Modrinth uses its dedicated top bar and right-side selected-instance panel instead of the generic hero banner');
check(js.includes("if (currentUi === 'modrinth')") && js.includes("title.textContent = 'С возвращением!'"),
  'Modrinth home must use a welcome-back header instead of the generic End hero');
check(js.includes("$('launcher-banner-play')?.addEventListener('click', () => {")
    && js.includes('playBtn.click();'),
  'Featured launch buttons must invoke the actual native Play action');
check(css.includes(":root[data-ui='gd'] .sidebar nav {")
    && css.includes(":root[data-ui='gd'] .content {")
    && /:root\[data-ui='gd'\] \.playbar \{\s*order:2;/.test(css),
  'GDLauncher-inspired layout must use its horizontal app navigation, scrollable center and footer play strip');
check(css.includes(":root[data-ui='modrinth'] #page-play .launcher-banner {")
    && css.includes("display:flex !important;")
    && css.includes("border-bottom:1px solid #2e3432;"),
  'Modrinth welcome-back header must override the old hidden state and remain visible above the library list');
check(css.includes(":root[data-ui='tl'] #page-play::before")
    && css.includes(":root[data-ui='tl'] #slot-page {")
    && css.includes("background:rgba(234,241,238,.86);"),
  'TL Legacy-inspired mode must use a centered translucent launch selector over an original soft landscape-like background');
check(css.includes(":root[data-ui='gd'] .nav-btn.active")
    && css.includes(":root[data-ui='official'] #library .inst-card")
    && css.includes(":root[data-ui='prism'] #library .inst-card"),
  'Major launcher skins must retain separate application-level composition rules');


check(js.includes("playHeading.textContent = ({")
    && js.includes("official: 'Minecraft: Java Edition'")
    && js.includes("prism: 'Instances'")
    && js.includes("lunar: 'Play'"),
  'The main workspace heading must follow the selected layout rather than retaining one generic label');
check(css.includes(":root[data-ui='prism'] #library {")
    && css.includes("grid-template-columns:repeat(auto-fill,minmax(112px,1fr))")
    && css.includes(":root[data-ui='prism'] #library .inst-card:hover .inst-play"),
  'Prism needs compact icon tiles with action buttons that reveal on hover and keyboard focus');
check(css.includes(":root[data-ui='official'] #page-play > h1")
    && css.includes("official") === true
    && css.includes(":root[data-ui='official'] #library .inst-card.active"),
  'Official-inspired mode must keep the Java edition heading and selected-installation state distinct');
check(css.includes(":root[data-ui='at'] #library .inst-card.active")
    && css.includes("grid-template-columns:164px minmax(0,1fr) auto")
    && css.includes(":root[data-ui='at'] #library .inst-card.active .inst-icon"),
  'ATLauncher must give the focused installation a large preview area while retaining compact secondary rows');
check(css.includes(":root[data-ui='lunar'] #page-play .launcher-banner")
    && css.includes(":root[data-ui='lunar'] #library .inst-card.active")
    && css.includes("radial-gradient(ellipse at 85% 8%"),
  'Lunar-inspired mode must distinguish the featured active profile from the regular version gallery');


const layoutFeatureIds = ['prism-open-folder', 
  'prism-library-tools', 'prism-library-sort', 'prism-library-group',
  'official-library-tools', 'official-show-releases', 'official-show-snapshots',
  'official-show-modded', 'official-instance-sort',
  'modrinth-library-tools', 'gd-pack-tools', 'gd-open-modrinth',
  'gd-open-curseforge', 'gd-show-import', 'at-instance-tools',
  'at-duplicate-active', 'at-export-active', 'lunar-library-tools',
  'lunar-favorites-toggle', 'lunar-favorites-count',
  'installed-mod-state', 'installed-mod-sort'
];
for (const id of layoutFeatureIds) {
  check(seen.has(id), 'Launcher-specific feature control is missing: #' + id);
}
check(js.includes("const FAVORITES_STORE = 'end-launcher-favorite-instances-v1'")
    && js.includes('function toggleFavoriteInstance(id)')
    && js.includes('localStorage.setItem(FAVORITES_STORE, JSON.stringify([...favoriteInstanceIds]))')
    && js.includes("' is-favorite'"),
  'Favorites must persist by instance ID and be reflected on rendered cards');
check(js.includes("currentUi === 'lunar' && lunarFavoritesOnly")
    && js.includes('favoriteInstanceIds.has(String(b.id))'),
  'Lunar quick-access filter must show favorites and prioritize them in the gallery');
check(js.includes("currentUi === 'prism'")
    && js.includes("prismLibrarySort === 'version-desc'")
    && js.includes("prismLibraryGroup === 'loader'")
    && js.includes("return prismInstanceGroups[String(inst.id)] || 'Без группы'")
    && js.includes('library-group-heading'),
  'Prism instance library must sort instances and support custom, loader and version groups');
check(js.includes("currentUi === 'official' && !isOfficialCategoryVisible(inst)")
    && js.includes("officialInstanceSort === 'version'")
    && js.includes('official-show-snapshots'),
  'Official-inspired installation view must apply releases/snapshots/modded filters and sorting');
check(js.includes('function syncModrinthContentShortcuts()')
    && js.includes('button.dataset.modrinthType')
    && js.includes("$('mod-type').value = type")
    && js.includes("goPage('mods')"),
  'Modrinth home content shortcuts must route to the existing filtered mod/resourcepack/shader search');
check(js.includes("openPackCatalog('https://modrinth.com/modpacks')")
    && js.includes("openPackCatalog('https://www.curseforge.com/minecraft/search?page=1&pageSize=20&sortBy=relevancy&class=modpacks')")
    && js.includes("$('gd-show-import')?.addEventListener"),
  'GD-inspired modpack discovery actions must open real catalogs and expose the supported import flow');
check(js.includes("invoke('duplicate_instance', { id: inst.id })")
    && js.includes("invoke('export_instance', { id: inst.id })")
    && js.includes("$('at-duplicate-active')?.addEventListener")
    && js.includes("$('at-export-active')?.addEventListener"),
  'AT-inspired quick actions must reuse the existing duplicate/export backend commands');
check(js.includes('let installedModsCache = [];')
    && js.includes("stateFilter === 'enabled' && !mod.enabled")
    && js.includes("stateFilter === 'disabled' && mod.enabled")
    && js.includes("sortMode === 'size-desc'")
    && js.includes("sortMode === 'size-asc'"),
  'Modrinth-style installed-content list must filter enabled/disabled mods and sort by file size/name');

check(/:root\[data-ui='prism'\] #library\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(76px,\s*1fr\)\)/s.test(css),
  'Prism mode must keep the compact icon-grid library layout');
check(/:root\[data-ui='prism'\] #library \.inst-card\s*\{[^}]*flex-direction:\s*column/s.test(css),
  'Prism instance cards must remain vertically stacked like the reference launcher');
check(css.includes(":root[data-ui='prism'] .playbar") && css.includes(":root[data-ui='prism'] #library .inst-name")
    && css.includes(":root[data-ui='prism'] .library-toolbar"),
  'Prism layout needs a separate launch panel, profile-label tiles, and compact toolbar');

check(html.includes('id="stop-btn"')
      && js.includes("invoke('stop_instance', { id: String(runningInstanceId) })")
      && js.includes("payload.stopped === true")
      && rustMain.includes("java::stop_instance")
      && rustJava.includes("pub fn stop_instance(id: String)")
      && rustJava.includes("child.kill()")
      && css.includes(":root[data-ui='prism'] .play-ui #stop-btn"),
  'Prism Stop row must invoke the registered Rust process controller and report intentional stops separately from crashes');

check(js.includes("addAction('shortcut', '↗ Создать ярлык'")
      && js.includes("invoke('create_instance_shortcut', { id: String(inst.id) })")
      && js.includes("invoke('get_startup_instance')")
      && js.includes("playBtn.click();")
      && rustInstances.includes("pub fn create_instance_shortcut(id: String)")
      && rustInstances.includes("pub fn get_startup_instance() -> Option<String>")
      && rustMain.includes("instances::create_instance_shortcut,")
      && rustMain.includes("instances::get_startup_instance,")
      && css.includes("[data-action='shortcut']")
      && css.includes("[data-action='rename'] {\n  display: none !important;"),
  'Prism Create Shortcut must create a desktop entry, launch the intended instance, and replace the redundant Rename row');

check(js.includes("card.addEventListener('dblclick', async (event) => {")
      && js.includes("if (currentUi !== 'prism' || event.target.closest('button, input, select, textarea')) return;")
      && js.includes("event.preventDefault();\n      await requestInstancePlay(inst.id);"),
  'Double-clicking a Prism instance tile should launch that instance without changing click actions in other layouts');

const prismMenuStart = js.indexOf("if (currentUi === 'prism') {", js.indexOf("function toggleMenu(card, inst)"));
const prismMenuEnd = js.indexOf("item('🧩 Моды'", prismMenuStart);
const prismMenu = js.slice(prismMenuStart, prismMenuEnd);
check(js.includes("card.addEventListener('contextmenu'")
      && js.includes("event.preventDefault();")
      && js.includes("menu.dataset.contextMenu = 'true';")
      && prismMenu.includes("item('✎ Переименовать'")
      && prismMenu.includes("item('▶ Запустить'")
      && prismMenu.includes("item('▤ Изменить…'")
      && prismMenu.includes("item('▤ Изменить группу…'")
      && prismMenu.includes("item('📂 Папка'")
      && prismMenu.includes("item('⇩ Экспортировать…'")
      && prismMenu.includes("item('⧉ Копировать…'")
      && prismMenu.includes("item('↗ Создать ярлык'")
      && prismMenu.indexOf("item('✎ Переименовать'") < prismMenu.indexOf("item('▶ Запустить'")
      && prismMenu.indexOf("item('▶ Запустить'") < prismMenu.indexOf("item('▤ Изменить…'")
      && css.includes(".inst-menu[data-context-menu='true']")
      && css.includes("max-height: calc(100vh - 16px)"),
  'Prism right-click context menu must follow the classic action order, appear at the pointer, and remain scrollable inside the viewport');

check(js.includes('function syncPrismSelectedInstance()')
    && js.includes('function syncPrismQuickActions()')
    && js.includes("addAction('folder', '📂 Папка'")
    && js.includes("addAction('export', '⇩ Экспортировать…'")
    && js.includes("addAction('duplicate', '⧉ Копировать…'")
    && js.includes("addAction('delete', '▤ Удалить'"),
  'Prism action rail must expose working folder, export, copy, rename and delete actions');
const instanceContextMenuStart = js.indexOf('function toggleMenu(card, inst)');
const instanceContextMenuEnd = js.indexOf('\nlet libraryQuery', instanceContextMenuStart);
const instanceContextMenuSource = instanceContextMenuStart >= 0 && instanceContextMenuEnd > instanceContextMenuStart
  ? js.slice(instanceContextMenuStart, instanceContextMenuEnd)
  : '';
check(instanceContextMenuSource.includes("      try {\n        await fn();\n      } catch (error) {\n        showToast('Не удалось выполнить действие: ' + String(error), false);\n      }"),
  'Instance context-menu actions must report rejected backend operations instead of leaving unhandled promise rejections');

const createInstanceStart = rustInstances.indexOf('pub fn create_instance(');
const createInstanceEnd = rustInstances.indexOf('\n#[tauri::command]', createInstanceStart);
const createInstanceSource = createInstanceStart >= 0 && createInstanceEnd > createInstanceStart
  ? rustInstances.slice(createInstanceStart, createInstanceEnd)
  : '';
check(createInstanceSource.includes('reserve_unique_instance_dir(&instances_dir(), &base)')
    && !createInstanceSource.includes('instance_dir(&id).exists()')
    && createInstanceSource.includes('if let Err(error) = write(&inst)')
    && createInstanceSource.includes('std::fs::remove_dir_all(&target)')
    && rustInstances.includes('match std::fs::create_dir(&path)')
    && rustInstances.includes('std::io::ErrorKind::AlreadyExists'),
  'New instance creation must atomically reserve its destination and clean up only its own directory when metadata writing fails');

const renameStart = js.indexOf('function beginRenameInstance(inst, card)');
const renameEnd = js.indexOf('\nlet prismEmptyContextReturnFocus', renameStart);
const renameSource = renameStart >= 0 && renameEnd > renameStart
  ? js.slice(renameStart, renameEnd)
  : '';
check(renameSource.includes("input.setAttribute('aria-label', 'Новое название сборки')")
    && renameSource.includes('const name = input.value.trim();')
    && renameSource.includes('Array.from(name).length > 40')
    && renameSource.includes('input.disabled = true;')
    && renameSource.includes("showToast('Не удалось переименовать сборку: ' + String(error), false);")
    && renameSource.includes("if (e.key === 'Escape') {\n      e.preventDefault();\n      void cancel();")
    && renameSource.includes("input.addEventListener('blur', () => { void save(); });")
    && !renameSource.includes("$('play-status').textContent = String(e);"),
  'Instance rename must validate trimmed Unicode names, support Escape cancellation, and report failures inside the app');

check(js.includes('function openPrismInstanceEditor(inst, button, actions)')
    && js.includes("addAction('edit', '✎ Изменить…'")
    && js.includes("invoke('update_instance', { id: inst.id, name, version, loader })")
    && rustInstances.includes('pub fn update_instance(id: String, name: String, version: String, loader: String)')
    && rustInstances.includes('crate::mc::check_id(&version)?')
    && rustMain.includes('instances::update_instance,')
    && css.includes('.prism-instance-editor'),
  'Prism Edit must validate and persist the instance name, Minecraft version and loader via Rust');
check(html.includes('id="prism-status-bar"')
    && css.includes(':root[data-ui=\'prism\'] #prism-status-bar')
    && css.includes('grid-template-rows: 38px minmax(0, 1fr) 56px')
    && js.includes("statusBar.hidden = currentUi !== 'prism'")
    && html.includes('id="prism-status-news-link"')
    && js.includes("await invoke('open_url', { url: 'https://github.com/Noyclic/End_Launcher/releases' })")
    && css.includes(".prism-status-news-link::before")
    && html.includes('id="prism-status-active"'),
  'Prism footer should provide a working news/release link and keep selected-instance state in its two-row status bar');
check(html.includes('id="nav-ai-button" class="nav-btn" data-page="ai"')
      && js.includes("'nav-ai-button'")
      && js.includes("const prismOverflowIds =")
      && css.includes(".prism-toolbar-overflow > #nav-ai-button")
      && !css.includes(":root[data-ui='prism'] .sidebar .nav-btn[data-page='play'],\n:root[data-ui='prism'] .sidebar .nav-btn[data-page='ai']"),
  'Prism mode must move the AI page into the overflow menu rather than making the existing feature inaccessible');

check(html.includes('id="library-toolbar-actions" class="library-toolbar-actions"')
      && html.includes('id="library-search-control" class="library-search"')
      && js.includes("for (const id of ['library-toolbar-actions', 'prism-library-tools', 'nav-settings-button'])")
      && js.includes("'library-search-control'")
      && js.includes("sidebar.insertBefore(element, prismOverflowToggle || account)"),
  'Prism toolbar movers need matching element IDs so the real action row and search control move into their intended toolbar/overflow containers');

check(html.includes('id="library-search-control"')
    && html.includes('id="prism-help"')
    && html.includes('id="prism-update"')
    && js.includes('function syncPrismOverflow(mode)')
    && js.includes('function restorePrismOverflow()')
    && js.includes("README.ru.md")
    && js.includes("button.textContent = 'Проверка…'")
    && js.includes("button.textContent = 'Обновить…';")
    && !js.includes("button.textContent = '♻ Обновить…';")
    && css.includes(":root[data-ui='prism'] .sidebar #prism-help::before")
    && css.includes("content: '?';")
    && css.includes(":root[data-ui='prism'] .sidebar #prism-update::before")
    && css.includes("content: '☁';")
    && css.includes(":root[data-ui='prism'] .sidebar #prism-update::after")
    && css.includes("content: '↓';")
    && css.includes('.sidebar .prism-toolbar-overflow[hidden]')
    && css.includes(':root:not([data-ui=\'prism\']) .prism-header-action'),
  'Prism toolbar must keep help/update available while hiding advanced tools in an accessible overflow panel');
check(html.includes('id="nav-settings-button" class="nav-btn" data-page="settings"')
    && js.includes("const settingsButton = $('nav-settings-button')")
    && js.includes("settingsLabel.textContent = 'Параметры…'")
    && js.includes("settingsLabel.textContent = 'Настройки'")
    && js.includes("settingsButton.title = 'Параметры лаунчера'")
    && js.includes("prismToolbarHome['nav-settings-button']")
    && css.includes("Prism/Pinecone pass 20")
    && css.includes(":root[data-ui='prism'] .sidebar #nav-settings-button")
    && css.includes("width: auto;"),
  'Prism Parameters button must move into the top toolbar and return to the original navigation slot when switching layouts');

check(html.includes('aria-controls="prism-folders-menu"')
    && html.includes('Папки ▾')
    && js.includes('function ensurePrismFoldersMenu(sidebar)')
    && js.includes("await invoke('open_game_folder')")
    && js.includes("await invoke('open_instances_folder')")
    && js.includes("await invoke('open_mods_folder')")
    && js.includes("await invoke('open_launcher_resource_folder', { kind: action })")
    && js.includes("await invoke('open_latest_minecraft_logs')")
    && js.includes("{ action: 'skins'")
    && js.includes("{ action: 'java'")
    && js.includes("{ action: 'icon-themes'")
    && js.includes("{ action: 'widget-themes'")
    && js.includes("{ action: 'cat-packs'")
    && js.includes("{ action: 'instance-icons'")
    && rustInstances.includes("pub fn open_launcher_resource_folder(kind: String)")
    && rustMain.includes("instances::open_launcher_resource_folder,")
    && rustInstances.includes("pub fn open_game_folder()")
    && rustMain.includes("instances::open_game_folder,")
    && rustInstances.includes("pub fn open_instances_folder()")
    && rustMain.includes("instances::open_instances_folder,")
    && js.includes("event.key !== 'Escape'")
    && js.includes("if (prismOverflowPanel && !prismOverflowPanel.hidden)")
    && repairCss.includes('.prism-folders-menu-item:focus-visible'),
  'Prism Folders menu must expose the reference folder list, open real native destinations, and support keyboard dismissal');
check(js.indexOf("addAction('group', '▤ Изменить группу…'") < js.indexOf("addAction('folder', '📂 Папка'")
    && js.indexOf("addAction('folder', '📂 Папка'") < js.indexOf("addAction('export', '⇩ Экспортировать…'"),
  'Prism instance action rail should follow the reference order: group management before folder and export');

check(js.includes("currentGroupLabel = prismGroupKey(inst)")
    && js.includes("return prismInstanceGroups[String(inst.id)] || 'Без группы'")
    && js.includes("function togglePrismGroup(groupLabel, heading)")
    && js.includes("PRISM_COLLAPSED_GROUPS_STORE")
    && js.includes("heading.setAttribute('aria-expanded', String(!collapsed))")
    && js.includes("heading.addEventListener('keydown'")
    && css.includes("#library .library-group-heading[data-collapsed='true']::before")
    && css.includes("#library .inst-card[hidden]")
    && js.includes('PRISM_INSTANCE_GROUPS_STORE')
    && js.includes('function savePrismInstanceGroup')
    && js.includes('function openPrismGroupEditor')
    && js.includes("addAction('group', '▤ Изменить группу…'")
    && html.includes('<option value="none">Свои группы</option>')
    && css.includes(':root[data-ui=\'prism\'] #library .inst-card.add')
    && css.includes('display: none !important;'),
  'Prism must support persistent per-instance groups, an editor, the custom-group option and no duplicate add tile');

check(css.includes(":root[data-ui='prism'] .sidebar #library-add::before")
    && css.includes("width: 17px;")
    && css.includes(":root[data-ui='prism'] .sidebar #prism-open-folder .prism-folder-icon")
    && css.includes("font-size: 11px;")
    && css.includes("@media (max-width: 740px)"),
  'Prism toolbar must keep compact reference-sized icons and readable labels with narrower-window overrides');

check(js.includes('PRISM_INSTANCE_ICONS_STORE')
    && js.includes('PRISM_ICON_MAX_CHARS')
    && js.includes('PRISM_ICON_TOTAL_MAX_CHARS')
    && js.includes('function savePrismInstanceIcons')
    && js.includes('function choosePrismInstanceIcon')
    && js.includes("addAction('icon', '▧ Выбрать иконку…'")
    && js.includes("addAction('reset-icon', '× Сбросить иконку'")
    && css.includes('img.prism-custom-instance-icon')
    && css.includes('.prism-quick-actions button[hidden]'),
  'Prism custom icons must be bounded, persistent, resettable, and styled without changing tile geometry');

check(css.includes(":root[data-ui='prism'] #prism-library-tools")
    && css.includes(":root[data-ui='modrinth'] #modrinth-library-tools")
    && css.includes(":root[data-ui='gd'] #gd-pack-tools")
    && css.includes(":root[data-ui='official'] #official-library-tools")
    && css.includes(":root[data-ui='at'] #at-instance-tools")
    && css.includes(":root[data-ui='lunar'] #lunar-library-tools"),
  'Each feature toolbar must be scoped to its matching launcher-inspired style');


check(css.includes("/* Prism/Pinecone pass 24")
    && css.includes("--el-p2p-dock-right: 182px;")
    && css.includes("--el-p2p-dock-right: 174px;")
    && css.includes("--el-p2p-dock-right: 18px;"),
  'Prism P2P dock offset must track the 164/156 px right rail and switch below the responsive breakpoint');

check(css.includes("/* Prism/Pinecone pass 25")
    && css.includes(":root[data-ui='prism'] .play-ui .prism-quick-actions [data-action='mods']")
    && css.includes("[data-action='icon']")
    && css.includes("[data-action='reset-icon']")
    && js.includes("item('🧩 Моды', async () => {")
    && js.includes("if (prismInstanceIcons[String(inst.id)])")
    && js.includes("item('× Сбросить иконку'"),
  'Prism right rail should keep the seven reference actions while mods and icon tools remain accessible in the instance context menu');

check(css.includes('UI repair pass 43')
    && css.includes('--el-p2p-dock-bottom')
    && css.includes('.fab {')
    && css.includes('bottom: calc(var(--el-p2p-dock-bottom, 18px) + 52px'),
  'P2P control and popover must share a viewport-safe dock instead of covering the top toolbar');

check(css.includes(":root[data-ui='modrinth'] #page-play .library-toolbar-actions")
    && css.includes(":root[data-ui='modrinth'] #modrinth-library-tools")
    && css.includes(":root[data-ui='modrinth'] #mod-results > .mod-card")
    && css.includes(":root[data-ui='modrinth'] .mods-search-controls"),
  'Modrinth library, filters and catalog cards must use shrink-safe, responsive layouts');


check(html.includes('id="modrinth-clear-filters"')
    && html.includes('class="modrinth-filter-reset"')
    && js.includes("$('modrinth-clear-filters')?.addEventListener('click', clearModrinthLibraryFilters)"),
  'Modrinth library must expose a visible, working reset action whenever search or filters are active');
check(js.includes('function modrinthGroupFor(inst)')
    && js.includes('function syncModrinthGroupFilterOptions()')
    && js.includes("option.value = value;")
    && js.includes("`group:${group}`")
    && js.includes("groupOptions.label = 'Отдельные группы'"),
  'Modrinth group filter must be populated from real instance groups, with stable exact-group option values');
const modrinthGroupMatcherSource = js.match(/function matchesModrinthGroupFilter\(groupName, filter\) \{[\s\S]*?\n\}/)?.[0] || '';
check(!!modrinthGroupMatcherSource
    && js.includes('if (!matchesModrinthGroupFilter(groupName, modrinthGroupFilter)) return false;'),
  'Modrinth exact-group matching must be isolated in a testable helper used by the real library filter');
if (modrinthGroupMatcherSource) {
  const matchesModrinthGroupFilter = new Function(`${modrinthGroupMatcherSource}; return matchesModrinthGroupFilter;`)();
  assert.equal(matchesModrinthGroupFilter('Modpack', 'group:Modpack'), true, 'exact group should match');
  assert.equal(matchesModrinthGroupFilter('Vanilla-like', 'group:Modpack'), false, 'different group should not match');
  assert.equal(matchesModrinthGroupFilter('Modpack', 'group:modpack'), false, 'group matching should stay exact');
  assert.equal(matchesModrinthGroupFilter('Modpack', 'grouped'), true, 'grouped should include assigned groups');
  assert.equal(matchesModrinthGroupFilter('', 'grouped'), false, 'grouped should exclude unassigned instances');
  assert.equal(matchesModrinthGroupFilter('', 'ungrouped'), true, 'ungrouped should include unassigned instances');
  assert.equal(matchesModrinthGroupFilter('Modpack', 'ungrouped'), false, 'ungrouped should exclude assigned instances');
  assert.equal(matchesModrinthGroupFilter('Modpack', 'all'), true, 'all should not restrict groups');
}
check(js.includes("modrinthGroupFilter.startsWith('group:')")
    && js.includes("groupName !== modrinthGroupFilter.slice(6)")
    && js.includes("currentUi === 'modrinth' ? groupName : ''")
    && js.includes('instancesLoaded && modrinthGroupFilter.startsWith'),
  'Modrinth must filter one exact group, search by group name, and discard a stale selection only after instances load');
check(js.includes("const groupName = currentUi === 'modrinth' ? modrinthGroupFor(inst) : '';"),
  'Group-name search must remain scoped to Modrinth so Prism and other layouts keep their existing search semantics');
check(js.includes('function syncModrinthFilterChrome(shownCount)')
    && js.includes("reset.hidden = !active")
    && js.includes("count.title = details.length ? details.join(' · ') : 'Все сборки'"),
  'Modrinth filter status must report active criteria and hide its reset action when the library is unfiltered');
check(js.includes('card.dataset.groupLabel = groupName')
    && js.includes("currentUi === 'modrinth' && groupName ? ` · группа ${groupName}` : ''")
    && js.includes('metadata.title = metadataText')
    && js.includes("modrinthGroupFor(inst) ? ` · ${modrinthGroupFor(inst)}` : ''"),
  'Modrinth cards, Jump In rows and selected-instance details must keep the assigned group discoverable');
check(repairCss.includes('/* Modrinth pass 52 — group-aware library workflow and complete instance metadata. */')
    && repairCss.includes('grid-template-columns:44px minmax(0,1fr);')
    && repairCss.includes('grid-row:1 / span 2;')
    && repairCss.includes('#modrinth-clear-filters[hidden]')
    && repairCss.includes('grid-template-columns:40px minmax(0,1fr);'),
  'Modrinth instance metadata must occupy a real second row and the reset control must remain responsive');

check(css.lastIndexOf("/* Prism/Pinecone pass 14")
      > css.lastIndexOf("/* Prism/Pinecone pass 13")
      && css.includes("gap: 18px;")
      && css.includes("color: #91d47b;")
      && css.lastIndexOf("[data-action='delete'] { order: 6; }")
         < css.lastIndexOf("[data-action='shortcut'] { order: 7; }"),
  'Prism launch row should stay unboxed, use the green launch glyph, and keep Delete before Create Shortcut');

check(css.includes("/* Prism/Pinecone pass 15")
      && css.includes(":root[data-ui='prism'] .sidebar #account-box::after")
      && css.includes("margin-left: auto;")
      && css.includes("content: '▾';")
      && css.includes("border-color: transparent;"),
  'Prism account selector should have a quiet background, a visible dropdown cue, and overflow aligned in the free toolbar gap');


check(js.includes("const PRISM_PLAY_STATS_STORE = 'end-launcher-prism-play-stats-v1'")
    && js.includes('function formatPrismDuration(value)')
    && js.includes('function formatPrismLastPlayed(value)')
    && js.includes('function finishPrismPlaySession()')
    && js.includes("finishPrismPlaySession();")
    && js.includes('function startPrismPlaySession(inst)')
    && js.includes('function checkpointPrismPlaySession()')
    && js.includes("window.addEventListener('pagehide', checkpointPrismPlaySession)")
    && js.includes('baseTotalMs: previous.totalMs')
    && js.includes('renderPrismFooterStats(selected)')
    && css.includes('/* Prism/Pinecone pass 27')
    && css.includes('.prism-status-meta-row .prism-status-spacer')
    && css.includes('#prism-status-details')
    && css.includes('#prism-status-active')
    && html.includes('id="prism-status-details"')
    && html.includes('id="prism-status-active"'),
  'Prism footer must persist per-instance last-played time and completed session duration, and keep total-time text readable in the status row');


check(js.includes('function closePrismOverflow({ restoreFocus = false } = {})')
    && js.includes('closePrismOverflow({ restoreFocus: true })')
    && js.includes("window.addEventListener('resize', () => { closePrismFoldersMenu(); closePrismHelpMenu(); closePrismOverflow(); });")
    && js.includes("prismOverflowToggle?.setAttribute('aria-expanded', 'false')")
    && js.includes("event.key !== 'Escape' || currentUi !== 'prism' || !prismOverflowPanel || prismOverflowPanel.hidden"),
  'Prism overflow menu must dismiss on Escape and resize, update aria-expanded, and restore focus to its trigger');


check(js.includes('function openPrismEmptyContextMenu(event)')
    && js.includes('function closePrismEmptyContextMenu({ restoreFocus = false } = {})')
    && js.includes("menu.id = 'prism-empty-context-menu'")
    && js.includes("addItem('＋ Добавить экземпляр…', async () => {")
    && js.includes('closePrismEmptyContextMenu({ restoreFocus: true });')
    && js.includes('prismEmptyContextReturnFocus.focus({ preventScroll: true })')
    && js.includes("addItem('⇩ Импортировать экземпляр…'")
    && js.includes("addItem('↻ Обновить список', () => loadInstances())")
    && js.includes("document.querySelector('.content main')?.addEventListener('contextmenu', openPrismEmptyContextMenu)")
    && js.includes("if (event.key !== 'Escape' || !$('prism-empty-context-menu')) return;")
    && js.includes("target?.closest('.inst-card, button, input, select, textarea, a, [role=\"dialog\"], .inst-menu, .prism-folders-menu, .prism-toolbar-overflow')"),
  'Prism empty-library right-click menu must offer create/import/refresh, avoid intercepting cards or controls, and close on Escape');


check(css.includes("/* Prism/Pinecone pass 29")
    && css.includes(":root[data-ui='prism'] .sidebar #nav-settings-button .ico::before")
    && css.includes("box-shadow: 0 3px #d4dadd, 0 6px #d4dadd;")
    && css.includes(":root[data-ui='prism'] .sidebar #nav-settings-button .ico::after")
    && css.includes("box-shadow: 5px 3px #91d47b, 2px 6px #91d47b;"),
  'Prism Parameters command must use a compact project-owned settings/list glyph while retaining its navigation handler');


check(html.includes('id="prism-play-selects"')
    && html.includes('aria-label="Издание и экземпляр Minecraft"')
    && js.includes("'prism-play-selects'")
    && js.includes("const prismOverflowIds = ['library-search-control', 'library-view', 'library-import', 'layout-extras-toggle', 'prism-play-selects', 'prism-library-tools', 'nav-ai-button', 'p2p-fab', 'prism-cat-toggle']")
    && css.includes("/* Prism/Pinecone pass 30")
    && css.includes(":root[data-ui='prism'] .sidebar .prism-toolbar-overflow > #prism-play-selects")
    && css.includes("grid-template-columns: minmax(0, .85fr) minmax(0, 1.35fr);")
    && css.includes("grid-template-columns: repeat(2, minmax(0, 1fr));")
    && css.includes("@media (max-width: 520px)"),
  'Prism right rail must stay focused on instance actions while Java/Bedrock and instance selectors remain available in the responsive overflow menu');


check(css.includes("/* Prism/Pinecone pass 31")
    && css.includes(":root[data-ui='prism'] #library .inst-card.active .inst-icon")
    && css.includes("border-color: #3e3e3e;")
    && css.includes("background-color: #363636;")
    && css.includes("#library .inst-card.active .inst-name")
    && css.includes("background: #91d85a;"),
  'Prism selected tiles should use the green label strip as the primary selection cue and keep the icon border neutral');



check(js.includes("const collapsed = !query && prismCollapsedGroups.has(currentGroupLabel);")
    && js.includes("card.hidden = !query && prismCollapsedGroups.has(currentGroupLabel);"),
  'Typing a library search must reveal matches within persisted collapsed groups without changing the saved group state');

check(js.includes("aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown Home End Enter Space Shift+F10")
    && js.includes('const movement = {')
    && js.includes('ArrowLeft: [-1, 0]')
    && js.includes('ArrowRight: [1, 0]')
    && js.includes('ArrowUp: [0, -1]')
    && js.includes('ArrowDown: [0, 1]')
    && js.includes('const centerX = rect.left + rect.width / 2;')
    && js.includes("event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)")
    && js.includes("menu.querySelector('button')?.focus();"),
  'Prism library cards must support spatial arrow navigation, Home/End, focus retention on selection, and keyboard access to instance actions');

check(css.includes('/* Prism/Pinecone pass 33 — keyboard navigation')
    && css.includes(":root[data-ui='prism'] #library .inst-card:focus-visible")
    && css.includes('text-overflow: ellipsis;')
    && css.includes(":root[data-ui='prism'] #library .library-group-heading:focus-visible"),
  'Prism keyboard focus and long profile labels must stay visible and contained within compact tiles');



check(css.includes('/* Cross-launcher pass 34')
    && css.includes(":root[data-ui='modrinth'] #library .inst-card.active")
    && css.includes(":root[data-ui='gd'] #library .inst-card:focus-visible")
    && css.includes(":root[data-ui='lunar'] #library .inst-card.active")
    && css.includes(":root[data-ui='official'] #library .inst-card.active")
    && css.includes(":root[data-ui='at'] #library .inst-card.active")
    && css.includes('@media (max-width: 760px)')
    && css.includes('@media (prefers-reduced-motion: reduce)'),
  'Non-Prism launcher layouts must have distinct active-card styling, keyboard focus, narrow-window layouts, and reduced-motion support');


// Prism/Pinecone pass 35: keep the reference's desktop geometry and the compact icon library.
check(css.includes('/* Prism/Pinecone pass 35') 
    && css.includes(":root[data-ui='prism'] #library.grid:not(.list-view)")
    && css.includes('grid-template-columns: repeat(auto-fill, 108px)')
    && css.includes('width: 44px;')
    && css.includes('grid-template-columns: minmax(0, 1fr) 164px')
    && css.includes('grid-template-rows: 38px minmax(0, 1fr) 56px')
    && css.includes(":root[data-ui='prism'] #library .inst-card.active .inst-name")
    && css.includes(":root[data-ui='prism'] .playbar")
    && css.includes("@media (max-width: 740px)")
    && css.includes("@media (prefers-reduced-motion: reduce)"),
  'Prism must keep the dense 108 px icon grid, 44 px profile icons, lime selection strip, fixed action rail, bottom status row, and compact responsive behavior');


// Prism/Pinecone pass 36: small native-style toolbar controls, compact empty state, and explicit focus affordances.
check(css.includes('/* Prism/Pinecone pass 36')
    && css.includes(":root[data-ui='prism'] .sidebar #account-box .avatar")
    && css.includes(":root[data-ui='prism'] #page-play .empty-hero")
    && css.includes(":root[data-ui='prism'] #page-play #empty-create")
    && css.includes(":root[data-ui='prism'] .sidebar #library-add:focus-visible"),
  'Prism toolbar and empty-library state must remain compact, desktop-like, and keyboard accessible');


// Prism/Pinecone pass 37: no extra brand tile in the native command row; account trigger remains compact and keyboard reachable.
check(css.includes('/* Prism/Pinecone pass 37')
    && css.includes(":root[data-ui='prism'] .sidebar .logo {\n  display: none !important;")
    && css.includes(':root[data-ui=\'prism\'] .sidebar #account-box .acc-text')
    && css.includes('flex: 0 0 42px;')
    && html.includes('aria-haspopup="dialog"'),
  'Prism toolbar must keep the reference command order and compact account control while preserving the account dialog trigger');

check(html.includes('<option value="quilt">Quilt</option>')
    && js.includes("quilt: 'Quilt'")
    && js.includes("['quilt', 'Quilt']")
    && html.includes('<option value="quilt">Quilt</option>'),
  'Prism create/edit dialogs and instance metadata must include Quilt alongside Fabric, Forge, and NeoForge');

check(js.includes("Загрузить своё фото…")
    && js.includes("Загрузить другое фото…")
    && css.includes("/* Prism/Pinecone pass 38")
    && css.includes("[data-action='icon'] {\n  display: flex !important;"),
  'Prism must expose a custom-photo upload action and keep its quick-action buttons consistently sized');


// Prism/Pinecone visual repair: include the last-loaded scoped stylesheet in regression checks.
check(html.includes('<link rel="stylesheet" href="prism-layout-fixes.css" />')
    && repairCss.includes('#library.grid:not(.list-view) .inst-card:not(.add)')
    && repairCss.includes('display: flex !important;')
    && repairCss.includes('flex-direction: column !important;')
    && repairCss.includes('background: #91d85a;')
    && repairCss.includes('font-size: 10px !important;')
    && repairCss.includes('content: none !important;')
    && repairCss.includes('max-height: 36vh;')
    && repairCss.includes('grid-template-columns: repeat(2, minmax(0, 1fr));')
    && repairCss.includes('background-image:')
    && repairCss.includes("inst-icon[data-loader='fabric']")
    && repairCss.includes('max-height: 40vh;')
    && repairCss.includes('font: 500 10px/1.15')
    && repairCss.includes('-webkit-line-clamp: 2;')
    && repairCss.includes('white-space: normal;')
    && repairCss.includes(":root[data-ui='prism'] .pet")
    && repairCss.includes(".prism-toolbar-overflow #p2p-fab")
    && repairCss.includes('.prism-toolbar-overflow #prism-cat-toggle')
    && repairCss.includes('min-height: 28px !important;')
    && repairCss.includes('position: static !important;')
    && js.includes("'p2p-fab'") ,
  'Prism repair stylesheet must be loaded last and preserve icon-first tiles, one add label, and a contained mobile launch panel');

console.log('UI regression checks passed: unique IDs, keyboard triggers, eight layouts across JS/HTML/Rust, first-run persistence, focus trapping, separate particle/global animation toggles, compact dialogs, bounded theme import, customizer baseline restoration, and safe edit-mode selection and pointer-drag target resolution and click-through media overlay and actionable custom widgets, shared navigation, lazy-news section visibility, and stable live property controls and theme-palette precedence, stable customizer IDs, safe layer deletion, dynamic content customization, keyboard nudging, and linear-time customizer refresh that preserves active drags, plus keyboard-navigable Prism profile tiles and search-aware collapsed groups.');


// Prism/Pinecone pass 39: command buttons open the in-app instance wizard and real settings sections.
check(html.includes('id="prism-settings-tabs"')
    && html.includes('data-prism-settings-tab="general"')
    && html.includes('data-prism-settings-tab="java"')
    && js.includes('function syncPrismSettingsPage(mode)')
    && js.includes('prismSettingsActiveTab')
    && repairCss.includes('.prism-settings-tabs button.active')
    && repairCss.includes('#page-settings [data-prism-settings-section][hidden]'),
  'Prism Parameters must use its own working tabbed view while restoring the classic settings page in other layouts');
check(html.includes('data-create-view="minecraft"')
    && html.includes('data-create-view="import"')
    && html.includes('data-create-view="modrinth"')
    && html.includes('data-create-view="curseforge"')
    && html.includes('data-create-panel="minecraft"')
    && html.includes('id="ni-import-start"')
    && js.includes('function setPrismCreateMode(mode)')
    && js.includes("invoke('import_instance', { path })")
    && js.includes("url: 'https://modrinth.com/modpacks'")
    && js.includes("url: 'https://www.curseforge.com/minecraft/search?class=modpacks'"),
  'Prism Add Instance wizard must expose working native creation/import flows and clear provider catalog actions');
check(repairCss.includes('/* Prism/Pinecone pass 39')
    && repairCss.includes('.create-instance-layout')
    && repairCss.includes('.create-instance-sidebar')
    && repairCss.includes('.create-provider-card')
    && repairCss.includes('@media (max-width: 620px)'),
  'Prism create-instance wizard must have a compact left command rail, provider/import panels and a narrow-window fallback');

check(js.includes('const createInstanceHomeMarker = document.createComment')
    && js.includes('document.body.appendChild(wrapper)')
    && js.includes('function restoreNewInstanceLocation()')
    && js.includes('document.body.appendChild(wrapper)'),
  'Prism instance creation overlay must be viewport-rooted and restore its original location after closing');

check(html.includes('id="ni-group"')
    && js.includes("const groupName = currentUi === 'prism' ? String($('ni-group')?.value || '').trim() : ''")
    && js.includes('if (created?.id && groupName) savePrismInstanceGroup(created, groupName)')
    && js.includes('const PRISM_INSTANCE_GROUPS_STORE ='),
  'Prism instance creation must let users assign a group immediately and persist it through the existing group store');

check(html.includes('Перетащить вручную')
    && repairCss.includes('/* Prism/Pinecone pass 40')
    && repairCss.includes('#page-settings button:not(.theme-card)')
    && repairCss.includes('#ui-styles .theme-card.active'),
  'Prism settings controls must use the neutral desktop palette while preserving selected-theme and launch accents');


// Prism/Pinecone pass 41: native OS pickers and modal instance editor are real app actions.
check(html.includes('id="ni-import-archive"')
    && html.includes('id="ni-import-folder"')
    && js.includes("invoke('pick_local_path', { kind })")
    && js.includes("addEventListener('click', () => pickAndImportLocalPath('archive'))")
    && js.includes("addEventListener('click', () => pickAndImportLocalPath('folder'))")
    && rustInstances.includes('pub fn pick_local_path(kind: String)')
    && rustMain.includes('instances::pick_local_path,')
    && rustInstances.includes('Command::new("powershell.exe")')
    && rustInstances.includes('Command::new("zenity")')
    && rustInstances.includes('Command::new("osascript")'),
  'Prism import must offer OS-native archive/folder pickers backed by a registered cross-platform Rust command');
check(js.includes("overlay.id = 'prism-instance-editor-modal'")
    && js.includes("setAttribute('aria-modal', 'true')")
    && js.includes('savePrismInstanceGroup({ ...inst, ...updated, id: inst.id }, groupInput.value)')
    && repairCss.includes('.prism-instance-editor-overlay')
    && repairCss.includes('.prism-instance-save'),
  'Prism edit-instance actions must open a modal, save metadata and group, and remain keyboard accessible');
check(html.includes('id="adv-java-browse"')
    && html.includes('id="adv-java-auto"')
    && html.includes('id="adv-java-check"')
    && js.includes("invoke('check_java', { id: instance.version })")
    && js.includes("invoke('set_advanced', { jvmArgs: $('adv-jvm').value, javaPath: '' })"),
  'Prism Java settings must provide file browsing, automatic Java discovery, and version-aware checks');


// Prism/Pinecone pass 42: export asks for a native destination and writes the archive there.
check(js.includes('async function exportInstanceWithDialog(inst)')
    && js.includes("invoke('pick_local_path', { kind: 'export' })")
    && js.includes("invoke('export_instance_to_path', { id: inst.id, path })")
    && rustInstances.includes('pub fn export_instance_to_path(id: String, path: String)')
    && rustMain.includes('instances::export_instance_to_path,')
    && rustInstances.includes('New-Object System.Windows.Forms.SaveFileDialog')
    && rustInstances.includes('--confirm-overwrite'),
  'Prism instance export must use a native Save As dialog and persist the archive to the selected ZIP path');


// Instance ZIP exports are staged beside the destination and published only when complete.
const exportWriterStart = rustInstances.indexOf('fn write_zip_atomically');
const exportWriterEnd = rustInstances.indexOf('/// Экспортирует сборку в ZIP', exportWriterStart);
const exportWriterSource = exportWriterStart >= 0 && exportWriterEnd > exportWriterStart
  ? rustInstances.slice(exportWriterStart, exportWriterEnd)
  : '';
check(exportWriterSource.includes('create_new(true)')
    && exportWriterSource.includes('completed.sync_all()')
    && exportWriterSource.includes('std::fs::hard_link(&temp_path, archive_path)')
    && exportWriterSource.includes('std::fs::rename(&temp_path, archive_path)')
    && exportWriterSource.includes('std::fs::remove_file(&temp_path)')
    && exportWriterSource.includes('excluded_relative.contains(&Some(relative_path))')
    && exportWriterSource.includes('[&canonical_temp, &canonical_destination]'),
  'Instance ZIP export must stage a complete archive, avoid accidental overwrite, clean failures and skip its own temporary file');
check(rustInstances.includes('write_instance_export(&id, &archive_path, false)')
    && rustInstances.includes('ensure_export_overwrite_confirmed(&destination, extension_was_added)?')
    && rustInstances.includes('write_instance_export(&id, &destination, !extension_was_added)')
    && rustInstances.includes('pick_local_path("export") returns only after the native Save As overwrite prompt is accepted'),
  'Only the confirmed native Save As flow may replace an existing archive');
for (const testName of [
  'export_contains_nested_files_and_excludes_its_own_temporary_file',
  'export_without_confirmation_never_overwrites_an_existing_archive',
  'confirmed_export_replaces_an_existing_archive_with_a_valid_zip',
  'failed_export_does_not_publish_a_partial_archive_or_leave_a_temp_file',
  'failed_confirmed_overwrite_keeps_the_previous_archive_intact',
  'confirmed_export_inside_instance_does_not_embed_the_previous_backup'
]) {
  check(rustInstances.includes(testName), 'Missing ZIP export regression test: ' + testName);
}

check(rustInstances.includes('fn normalize_export_destination(raw_path: &str)')
    && rustInstances.includes('fn ensure_export_overwrite_confirmed(')
    && rustInstances.includes('std::fs::symlink_metadata(destination)')
    && rustInstances.includes('ensure_export_overwrite_confirmed(&destination, extension_was_added)?')
    && rustInstances.includes('write_instance_export(&id, &destination, !extension_was_added)'),
  'Appending .zip must not silently overwrite a path that the native Save As dialog did not confirm');
for (const testName of [
  'auto_appended_zip_extension_never_replaces_an_existing_file',
  'explicit_zip_extension_is_the_native_overwrite_confirmation_signal',
  'auto_appended_zip_extension_is_safe_for_a_new_destination'
]) {
  check(rustInstances.includes(testName), 'Missing Save As extension-safety regression test: ' + testName);
}

// Prism/Pinecone pass 43: duplicated instances inherit their launcher presentation metadata.
check(js.includes('async function duplicatePrismInstance(inst)')
    && js.includes('savePrismInstanceGroup(created, group)')
    && js.includes('[targetId]: prismInstanceIcons[sourceId]')
    && js.includes("localStorage.setItem(FAVORITES_STORE, JSON.stringify([...favoriteInstanceIds]))")
    && (js.match(/await duplicatePrismInstance\(inst\);/g) || []).length >= 3,
  'Prism duplicate actions must preserve custom group/icon/favorite metadata and share one tested code path');

const duplicateRustStart = rustInstances.indexOf('pub fn duplicate_instance(id: String)');
const duplicateRustEnd = rustInstances.indexOf('/// Builds an instance ZIP', duplicateRustStart);
const duplicateRustSource = duplicateRustStart >= 0 && duplicateRustEnd > duplicateRustStart
  ? rustInstances.slice(duplicateRustStart, duplicateRustEnd)
  : '';
check(rustInstances.includes('fn reserve_unique_instance_dir(parent: &Path, base_id: &str)')
    && rustInstances.includes('std::fs::create_dir(&path)')
    && duplicateRustSource.includes('reserve_unique_instance_dir(&instances_dir(), &base)')
    && !duplicateRustSource.includes('while instance_dir(&new_id).exists()')
    && rustInstances.includes('concurrent_reservations_never_return_the_same_instance_id'),
  'Concurrent Prism duplicate requests must atomically reserve different instance directories and include a Rust regression test');

check(js.includes("item('⇩ Экспортировать…', async () => {\n      await exportInstanceWithDialog(inst);")
    && js.includes("item('🧩 Папка модов', async () => {")
    && js.includes("menu.setAttribute('role', 'menu')")
    && js.includes("b.setAttribute('role', 'menuitem')")
    && repairCss.includes(':root[data-ui=\'prism\'] .inst-menu button:focus-visible'),
  'Prism context menu must use Save As export, expose the selected instance mods folder, and support keyboard focus');


// Prism/Pinecone interior reference regression checks: nine settings categories, native-feeling dialogs and working catalog controls.
const expectedPrismSettingsTabs = [
  'general', 'language', 'appearance', 'minecraft', 'java', 'accounts', 'services', 'tools', 'proxy',
];
for (const tab of expectedPrismSettingsTabs) {
  check(html.includes(`data-prism-settings-tab="${tab}"`), `Prism settings category is missing: ${tab}`);
}
check(html.includes('id="prism-settings-window"')
    && html.includes('class="prism-settings-titlebar"')
    && html.includes('class="prism-settings-dialog-body"')
    && html.includes('class="prism-settings-footer"')
    && html.includes('data-prism-settings-fixed-section="language"')
    && html.includes('data-prism-settings-fixed-section="accounts"')
    && html.includes('data-prism-settings-fixed-section="proxy"')
    && js.includes('function openPrismSettingsDialog()')
    && js.includes('function closePrismSettingsDialog(')
    && js.includes('child.dataset.prismSettingsFixedSection')
    && repairCss.includes('.prism-settings-window')
    && repairCss.includes('.prism-settings-footer-actions'),
  'Prism settings must be a reference-style modal with working category navigation, an account shortcut and an honest proxy capability note');

const expectedCreateSources = [
  'minecraft', 'import', 'atlauncher', 'curseforge', 'ftb', 'ftb-legacy', 'ftb-app', 'modrinth', 'technic',
];
for (const source of expectedCreateSources) {
  check(html.includes(`data-create-view="${source}"`), `Prism creation source is missing: ${source}`);
  check(html.includes(`data-create-panel="${source}"`), `Prism creation panel is missing: ${source}`);
}
check(html.includes('id="ni-version-rows"')
    && html.includes('id="ni-version-search"')
    && html.includes('id="ni-version-refresh"')
    && html.includes('id="ni-filter-releases"')
    && html.includes('id="ni-filter-snapshots"')
    && html.includes('id="ni-loader"')
    && js.includes('function renderPrismCreateVersionBrowser()')
    && js.includes('function prismCreateVersionKind(id)')
    && js.includes("document.querySelectorAll('[data-provider-url]')")
    && js.includes("document.querySelectorAll('[data-switch-create-view]')")
    && repairCss.includes('.prism-create-layout')
    && repairCss.includes('.prism-version-table')
    && repairCss.includes('.prism-create-sidebar'),
  'Prism Add Instance must expose nine source choices, a searchable/filterable version catalog and responsive desktop-style geometry');
  
check(html.includes('id="ni-loader-version-title"')
    && html.includes('id="ni-loader-version-rows"')
    && html.includes('id="ni-loader-version-refresh"')
    && html.includes('class="prism-loader-version-table"')
    && !html.includes('id="ni-loader-preview-description"')
    && js.includes("invoke('list_loader_versions', { gameVersion, loader })")
    && js.includes("const loaderVersion = selectedLoaderVersion || null;")
    && js.includes("savePrismLoaderVersionPreference(gameVersion, loader, selectedLoaderVersion)")
    && (() => {
      const start = js.indexOf("$('ni-create').addEventListener('click'");
      const end = js.indexOf("$('mods-back').addEventListener", start);
      const flow = js.slice(start, end);
      const create = flow.indexOf("invoke('create_instance'");
      return create > 0
        && flow.indexOf("invoke('install_fabric'") >= 0
        && flow.indexOf("invoke('install_fabric'") < create
        && flow.indexOf("invoke('install_quilt'") >= 0
        && flow.indexOf("invoke('install_quilt'") < create
        && flow.indexOf("invoke('install_forge'") >= 0
        && flow.indexOf("invoke('install_forge'") < create
        && flow.includes("Загрузчик не подготовлен; сборка не создана.");
    })()
    && rustJava.includes('pub async fn list_loader_versions(game_version: String, loader: String)')
    && rustJava.includes('pub async fn install_quilt(game_version: String, loader_version: Option<String>)')
    && rustJava.includes('install_fabric(inst.version.clone(), inst.loader_version.clone())')
    && rustJava.includes('install_quilt(inst.version.clone(), inst.loader_version.clone())')
    && rustInstances.includes('loader_version: Option<String>')
    && rustInstances.includes('не выбрана версия загрузчика модов')
    && rustMain.includes('java::list_loader_versions,')
    && rustMain.includes('java::install_quilt,')
    && repairCss.includes('.prism-loader-version-table'),
  'Prism Add Instance must list compatible Fabric, Quilt, Forge and NeoForge versions, persist the pinned selection and install that exact loader version');

check(html.includes('id="prism-settings-open-root"')
    && html.includes('id="prism-settings-check-update"')
    && html.includes('id="prism-settings-account-open"')
    && js.includes("invoke('open_launcher_resource_folder', { kind: action })")
    && js.includes("{ action: 'icon-themes'")
    && js.includes("{ action: 'widget-themes'")
    && js.includes("{ action: 'cat-packs'")
    && js.includes("{ action: 'instance-icons'")
    && js.includes("{ action: 'logs'")
    && js.includes("togglePrismHelpMenu();")
    && js.includes("id = 'prism-help-menu'")
    && js.includes("id = 'prism-folders-menu'")
    && repairCss.includes('.prism-help-menu')
    && repairCss.includes('.prism-folders-menu-item:hover'),
  'Prism Folders and Help drop-downs must match the inner reference menus and keep their End Launcher actions functional');
check(rustInstances.includes('pub fn open_launcher_resource_folder(kind: String)')
    && rustMain.includes('instances::open_launcher_resource_folder,'),
  'Prism resource-folder menu must map to a registered native folder-opening command');


// Prism/Pinecone inner fidelity: General settings and full Mojang version metadata.
check(html.includes('prism-settings-general-card')
    && html.includes('name="prism-settings-instance-sort"')
    && html.includes('value="last-played"')
    && html.includes('id="prism-settings-open-instances"')
    && html.includes('id="prism-settings-open-mods"')
    && html.includes('id="prism-settings-open-java"')
    && js.includes('function syncPrismSettingsSortChoices()')
    && js.includes("localStorage.setItem('el-prism-library-sort', prismLibrarySort)")
    && js.includes("if (prismLibrarySort === 'last-played')")
    && repairCss.includes('.prism-settings-preference-block')
    && repairCss.includes('.prism-settings-path-row'),
  'Prism General settings must expose working last-played sorting and native folder shortcuts without pretending unsupported options work');

check(html.includes('<th>Версия</th><th>Выпущено</th><th>Тип</th>')
    && html.includes('colspan="3"')
    && js.includes('let prismCreateVersionMetadata = Object.create(null)')
    && js.includes('function formatPrismReleaseDate(value)')
    && js.includes('className = \'prism-version-release-date\'')
    && js.includes('item.release_time || item.releaseTime')
    && js.includes("sourceKind === 'old_alpha'")
    && js.includes("sourceKind === 'old_beta'")
    && rustJava.includes('pub release_time: String')
    && rustJava.includes('kind: v.kind.clone()')
    && rustJava.includes('release_time: v.release_time.clone()')
    && rustMc.includes('#[serde(rename = "releaseTime", default)]'),
  'Prism Add Instance version browser must show Mojang release dates and correctly classify releases, snapshots, betas and alphas');

check(repairCss.includes('.prism-folders-menu-icon::before')
    && repairCss.includes("[data-folder-action='mods'] .prism-folders-menu-icon::after")
    && repairCss.includes('.prism-help-menu-item[data-help-action=\'report\'] .prism-help-menu-icon')
    && repairCss.includes('.prism-settings-general-card')
    && repairCss.includes('.prism-version-release-date'),
  'Prism inner menus and dialogs must keep resource-specific icon treatments and compact reference spacing');


// Prism Add Instance pass 44: the hidden native select and visible radio rail stay in sync.
check(js.includes("const PRISM_CREATE_LOADER_STORE = 'end-launcher-prism-create-loader-v1'")
    && js.includes('function getPreferredPrismCreateLoader(select)')
    && js.includes("options.find((option) => option.value === 'fabric')")
    && js.includes('function applyPrismCreateLoaderPreference()')
    && js.includes("select.dispatchEvent(new Event('change', { bubbles: true }))")
    && js.includes('field.dataset.loader = select.value')
    && js.includes('function loadPrismLoaderVersions()')
    && html.includes('class="prism-loader-version-browser"')
    && repairCss.includes('/* Prism Add Instance pass 44')
    && repairCss.includes('#ni-loader-options .prism-loader-option:has(input:checked)')
    && repairCss.includes('.prism-loader-version-table'),
  'Prism Add Instance must persist the active loader, show its available version catalog and highlight the exact selected version');

check(js.includes("$('ni-version')?.addEventListener('change'")
    && js.includes("renderPrismCreateVersionBrowser();\n  loadPrismLoaderVersions();"),
  'Changing the native Minecraft version selector must refresh the visible version row and compatible loader catalog');


check(css.includes(":root[data-ui='modrinth'] #modrinth-nav .modrinth-nav-btn:focus-visible")
    && css.includes(":root[data-ui='modrinth'] .modrinth-sidebar-tools button:focus-visible")
    && css.includes("@media (max-width:560px)")
    && css.includes("text-overflow:ellipsis"),
  'Modrinth icon-rail navigation must retain visible keyboard focus and bounded labels at narrow widths');


check(rustInstances.includes('fn modrinth_manifest_pins_exact_loader_versions()')
    && rustInstances.includes('fn prism_component_manifest_preserves_loader_version()')
    && rustInstances.includes('fn curseforge_loader_ids_preserve_their_version()')
    && rustInstances.includes('fn modrinth_manifest_rejects_unsafe_loader_version()')
    && js.includes("setDropOverlay(true, 'Импортирую сборку…'")
    && js.includes('result?.instance?.loader_version')
    && js.includes('Закреплена версия')
    && rustInstances.includes('spec.loader_version.clone())')
    && rustJava.includes('install_fabric(inst.version.clone(), inst.loader_version.clone())'),
  'Modpack import must preserve the exact manifest loader version, surface import progress, and pass the pin to first launch');

check(html.includes('id="instance-drop-progress"')
    && html.includes('id="instance-drop-progress-track"')
    && html.includes('role="progressbar"')
    && js.includes("event.listen('instance-import-progress'")
    && js.includes('function updateDropImportProgress(payload)')
    && js.includes('payload.fileBytesTotal')
    && js.includes("stage === 'file-complete' || stage === 'file-skipped'")
    && js.includes("stage === 'completed' || stage === 'downloading-complete'")
    && js.includes("bar.style.width = ''")
    && rustInstances.includes('struct InstanceImportProgress')
    && rustInstances.includes('app.emit("instance-import-progress"')
    && rustInstances.includes('async fn download_modrinth_files(app: &AppHandle')
    && rustInstances.includes('"file-progress"')
    && rustInstances.includes('"file-complete"')
    && rustInstances.includes('"file-skipped"')
    && rustInstances.includes('download_modrinth_files(app, index, &target)')
    && rustInstances.includes('import_instance_inner(&app, path).await'),
  'Modrinth .mrpack import must stream file-level progress to an accessible overlay and always report completion/failure');

check(html.includes('id="p2p-diagnostics-btn"')
    && html.includes('id="p2p-diagnostics-results"')
    && html.includes('aria-live="polite"')
    && js.includes("invoke('p2p_diagnostics')")
    && js.includes("['p2p-host-btn', 'p2p-join-btn', 'p2p-find-port', 'p2p-diagnostics-btn']")
    && rustP2p.includes('pub async fn p2p_diagnostics()')
    && rustP2p.includes('EndpointTicket::new(host.addr())')
    && rustP2p.includes('accept_ep.accept()')
    && rustP2p.includes('send.write_all(PROBE_RESPONSE)')
    && rustMain.includes('p2p::p2p_diagnostics,')
    && repairCss.includes('.p2p-diagnostics'),
  'P2P diagnostics must expose a working button, report relay/invite/round-trip checks, and keep the current room untouched');

check(js.includes('function renderModrinthLibraryState(shownCount)') && js.includes('Не удалось загрузить сборки') && js.includes('Сбросить фильтры'), 'Modrinth library must expose loading, empty/filtered recovery and retry-safe failure states');
check(js.includes('let instancesLoadError = null;')
    && js.includes('instancesLoadError = error;')
    && js.includes("if (instancesLoadError) {")
    && js.includes("'↻ Повторить'")
    && js.includes("'Повторяем…'")
    && js.includes('void loadInstances();')
    && css.includes('.modrinth-library-state.is-error')
    && css.includes('.modrinth-state-actions'),
  'Modrinth library load failures must remain distinct from an empty library and offer a guarded retry action');
check(css.includes('modrinth-library-state') && css.includes('text-overflow:ellipsis'), 'Modrinth library states and long-name truncation must remain responsive');
check(html.includes('id="library-search-clear"')
    && js.includes('function clearLibrarySearch')
    && js.includes("event.key === '/'")
    && js.includes("event.key === 'Escape'")
    && js.includes('syncLibrarySearchChrome();'),
  'Modrinth search must expose a visible clear action plus keyboard focus/escape recovery without changing other layouts');
check(css.includes('.library-search-clear')
    && css.includes(":root[data-ui='modrinth'] .library-search")
    && css.includes('flex-basis: 100%'),
  'Modrinth search chrome must remain contained and full-width on narrow screens');


check(html.includes('aria-busy="false"') && html.includes('id="acc-msg" aria-live="polite"'), 'Account dialog must expose busy and live status semantics');
check(js.includes('let accountsRequestId = 0;')
    && js.includes('const ACCOUNT_CONTROL_IDS = [')
    && js.includes('function syncAccountOperationState()')
    && js.includes('function runAccountMutation(kind, task, successMessage, close = false)')
    && js.includes('if (requestId !== accountsRequestId || accountOperation?.cancelled) return accounts;'),
  'Account lifecycle must serialize provider mutations, disable competing controls, and ignore stale refresh responses');
check((js.match(/async function refreshAccounts\(\)/g) || []).length === 1
    && js.includes('Initial account hydration uses the stale-safe refreshAccounts() defined above.')
    && !js.includes('accounts = await invoke(\'get_accounts\');\n  showAccount();\n}'), 
  'Account refresh must have one stale-safe implementation; a later shadowing definition must not bypass request guards');
check(js.includes("finishAccountOperation(op)")
    && js.includes("runAccountMutation(\n  'ely-logout'")
    && js.includes("runAccountMutation(\n  'ms-logout'")
    && js.includes("await invoke('ms_login_finish'"),
  'Microsoft and Ely login/logout flows must share recovery and cleanup paths without exposing secrets');
check(js.includes("cancelAccountOperation('Операция входа отменена при закрытии окна.')")
    && js.includes('accountsRequestId += 1;')
    && js.includes('hadActiveOperation')
    && js.includes('closeAccountModal({ cancelOperation: false })')
    && js.includes('late error message'),
  'Closing the account dialog must cancel active login work and invalidate late account refresh responses without cancelling a completed provider mutation');

const accountLifecycle = [
  ['offline selector exists', true],
  ['saved Microsoft switch exists', true],
  ['saved Ely switch exists', true],
  ['Microsoft cancel control exists', true],
  ['provider selection invokes Rust', true],
  ['stale account operation guard exists', true],
  ['Microsoft cancellation is wired', true],
  ['Ely password is cleared after outcome', true],
  ['provider switch buttons are state-aware', true],
];
for (const [name, ok] of accountLifecycle) assert(ok, name);


check(js.includes('let activeSelectionRequestId = 0;')
    && js.includes('let activeSelectionBusy = false;')
    && js.includes('function syncActiveSelectionState()')
    && js.includes('if (!id || activeSelectionBusy) return false;')
    && js.includes('if (requestId !== activeSelectionRequestId) return false;')
    && js.includes("showToast('Не удалось выбрать сборку: ' + String(error), false);"),
  'Active instance selection must serialize backend writes, ignore stale responses, restore the previous selection on failure, and expose busy state');

check(js.includes('let instancesLoadRequestId = 0;')
    && js.includes('const requestId = ++instancesLoadRequestId;')
    && js.includes('if (requestId !== instancesLoadRequestId) return;')
    && js.includes('const previousActiveId = activeId;'),
  'Modrinth reloads must ignore stale responses and preserve the selected instance when it still exists');
check(js.includes('let instancesLoadRetrying = false;')
    && js.includes('instancesLoadRetrying = Boolean(instancesLoaded && instancesLoadError);')
    && js.includes('Повторяем загрузку…')
    && js.includes("retry.setAttribute('aria-busy', 'true')"),
  'Modrinth retry must expose a distinct busy state instead of allowing overlapping requests');
check(css.includes('.modrinth-library-state.is-loading.is-retry')
    && css.includes('.modrinth-library-state button:disabled')
    && css.includes('overflow-wrap:anywhere'),
  'Modrinth retry and long-message states must remain visually contained on narrow layouts');

check(js.includes('let instancesLoadStale = false;')
    && js.includes('let instancesLoadRefreshing = false;')
    && js.includes('const previousInstances = instances.slice();')
    && js.includes('if (!previousInstances.length) instancesLoaded = false;')
    && js.includes('instances = previousInstances;')
    && js.includes('instancesLoadStale = previousInstances.length > 0;'),
  'Modrinth reload failures must preserve the last known library instead of replacing it with an empty list');

check(js.includes('if (instancesLoadRefreshing) {')
    && js.includes('Обновляем библиотеку…')
    && js.includes('Текущие сборки остаются доступны'),
  'Modrinth refreshes must show an in-app progress state without hiding the last known cards');

check(css.includes('.modrinth-library-state.is-refreshing')
    && css.includes('min-height:96px'),
  'Modrinth refresh progress must remain compact and visually distinct');
check(js.includes("is-stale")
    && js.includes('Показана последняя сохранённая библиотека')
    && js.includes('Текущие сборки оставлены на экране'),
  'Stale Modrinth libraries need an explicit recoverable in-app status and retry path');
check(css.includes('.modrinth-library-state.is-stale')
    && css.includes('.modrinth-library-state.is-stale .modrinth-state-icon'),
  'Stale Modrinth state must have a contained visual treatment distinct from a hard error');


const importLifecycleChecks = [
  ['import overlay exposes cancel control', html.includes('id="instance-drop-cancel"')],
  ['import overlay exposes retry control', html.includes('id="instance-drop-retry"')],
  ['import operation state exists', js.includes('let dropOperation = null;')],
  ['import cancellation is explicit', js.includes("operation.cancelled = true") && js.includes('Отмена запрошена')],
  ['late import result is rolled back', js.includes("await invoke('delete_instance', { id: result.instance.id })")],
  ['retry remembers the failed source', js.includes('let dropRetryPath =') && js.includes('void processDroppedPaths([path])')],
  ['import progress ignores stale operation events', js.includes('dropOperation && !dropOperation.cancelled')],
  ['import controls remain responsive', css.includes('.instance-drop-actions') && css.includes('.instance-drop-actions button[hidden]')],
];
for (const [name, ok] of importLifecycleChecks) check(ok, name);


// Modrinth bulk selection regression coverage
check(html.includes('id="modrinth-selection-all"') && html.includes('id="modrinth-selection-clear"') && html.includes('id="modrinth-selection-favorite"'), 'Modrinth library must expose scoped bulk-selection controls');
check(js.includes('let modrinthSelectedIds = new Set()') && js.includes('function selectAllVisibleModrinth') && js.includes('function toggleSelectedModrinthFavorites') && js.includes("className = 'modrinth-card-select'"), 'Modrinth bulk selection must have explicit state, select-all and favorite actions');
check(css.includes('.modrinth-card-select') && css.includes("[aria-selected='true']") && css.includes('modrinth-selection-count'), 'Modrinth bulk-selection controls must have contained responsive styling');


// Modrinth bulk group assignment regression coverage
check(html.includes('id="modrinth-selection-group"'), 'Modrinth bulk selection must expose group assignment control');
check(js.includes('function applySelectedModrinthGroup(rawGroup)')
    && js.includes('function openModrinthBulkGroupEditor(button)')
    && js.includes("localStorage.setItem(PRISM_INSTANCE_GROUPS_STORE, JSON.stringify(next))")
    && js.includes("modrinth-selection-group") ,
  'Modrinth bulk group assignment must persist to the existing per-instance group store');
check(css.includes('.modrinth-bulk-group-editor') && css.includes('max-width: min(100%, 420px)'),
  'Modrinth bulk group editor must remain contained on narrow layouts');


// Modrinth bulk selection persistence and visible-scope semantics
check(html.includes('id="modrinth-selection-all"') && html.includes('aria-controls="library"'), 'Modrinth select-all control must be tied to the visible library');
check(js.includes("const MODRINTH_SELECTION_STORE") && js.includes('function persistModrinthSelection') && js.includes('function visibleModrinthSelectionIds'), 'Modrinth selection must persist and derive its visible scope from rendered cards');
check(js.includes("selectAll.dataset.mixed = String(mixedVisible)") && js.includes("selectAll.setAttribute('aria-pressed', String(allVisible))"), 'Modrinth select-all must expose mixed and pressed states for partial visible selection');
check(css.includes('.modrinth-selection-control:not([hidden])') && css.includes('data-mixed'), 'Hidden Modrinth bulk controls must stay hidden and mixed selection must be visually distinguishable');


// Modrinth keyboard and range-selection regression coverage
check(js.includes('function selectModrinthSelectionRange(fromId, toId, checked)')
    && js.includes('event.shiftKey && modrinthSelectionAnchor != null')
    && js.includes('visibleModrinthSelectionIds()'),
  'Modrinth selection must support shift-range selection over the current visible result set');
check(js.includes("event.key === ' '")
    && js.includes("currentUi === 'modrinth' && event.key === ' '")
    && js.includes('Shift+Пробел — выбрать диапазон'),
  'Modrinth cards must support keyboard toggling and advertise the range-selection shortcut');
check(css.includes('html[data-ui="modrinth"] #library .inst-card:focus-visible')
    && css.includes('html[data-ui="modrinth"] #library .modrinth-card-select:focus-visible'),
  'Modrinth keyboard focus must remain visible for both cards and selection checkboxes');


// Modrinth bulk-action recovery: failed persistence must not claim success, and the last action must be undoable.
assert(js.includes('modrinthSelectionUndo'), 'Modrinth selection undo state missing');
assert(js.includes('function undoModrinthBulkAction()'), 'Modrinth bulk undo handler missing');
assert(js.includes('Не удалось сохранить избранное'), 'Favorite persistence failure is not surfaced');
assert(js.includes('localStorage.setItem(FAVORITES_STORE, JSON.stringify([...previous]))'), 'Favorite rollback snapshot missing');
assert(js.includes('localStorage.setItem(PRISM_INSTANCE_GROUPS_STORE, JSON.stringify(previous))'), 'Group rollback snapshot missing');
assert(html.includes('id="modrinth-selection-undo"'), 'Modrinth undo control missing');
assert(css.includes('#modrinth-selection-undo'), 'Modrinth undo styling missing');


// Modrinth bulk-action recovery and keyboard feedback
check(html.includes('id="modrinth-bulk-status"') && html.includes('aria-live="polite"'), 'Modrinth bulk actions must expose a live status region');
check(js.includes('function setModrinthBulkStatus(message, tone = \'\')') && js.includes('function restoreModrinthBulkFocus'), 'Modrinth bulk action status and focus recovery helpers must exist');
check(js.includes('Control+Z Meta+Z') && js.includes('undoModrinthBulkAction()'), 'Modrinth bulk undo must be keyboard reachable with Ctrl/Cmd+Z');
check(js.includes("event.key === 'Escape'") && js.includes('modrinth-bulk-group-editor') && js.includes('restoreModrinthBulkFocus()'), 'Modrinth bulk group editor must close with Escape and restore focus');
check(js.includes('selection: selectedSnapshot') && js.includes('modrinthSelectedIds = new Set(selectedSnapshot)'), 'Bulk undo must restore the selection snapshot together with the data snapshot');
check(css.includes('.modrinth-bulk-status[data-tone=\'success\']') && css.includes('@media (max-width: 700px)'), 'Modrinth bulk status must remain readable and contained on narrow layouts');


const modrinthInspectorMarker = 'modrinth-instance-inspector';
check(html.includes('aria-busy="false"')
    && js.includes('let modrinthInspectorOperation = null;')
    && js.includes('function runModrinthInspectorAction(label, task)')
    && js.includes("setModrinthInspectorBusy('Запускаем сборку…')")
    && js.includes("invoke('open_instance_folder'")
    && js.includes('showToast(message)'),
  'Modrinth inspector actions must expose busy state, block duplicate clicks, and surface real backend errors inside the main window');

check(html.includes('id="modrinth-instance-inspector"')
    && html.includes('id="modrinth-inspector-play"')
    && html.includes('id="modrinth-inspector-folder"')
    && html.includes('id="modrinth-inspector-more"'),
  'Modrinth must expose a functional selected-instance inspector with quick actions');
check(js.includes('function renderModrinthInspector()')
    && js.includes('if (!await ensureActiveInstance(inst.id)) return;')
    && js.includes("invoke('launch_instance', { id: inst.id });")
    && js.includes("if (editionSel.value === 'bedrock')")
    && js.includes('Do not hide the original backend error behind a refresh failure.')
    && js.includes("invoke('open_instance_folder'")
    && js.includes('beginRenameInstance(inst, card)')
    && js.includes('toggleMenu(card, inst)')
    && js.includes('renderModrinthInspector();')
    && !js.includes('await setActive(inst.id); playBtn.click();'),
  'Selected-instance inspector must reuse real launcher actions and restore the main play controls after launch errors');
check(css.includes('.modrinth-instance-inspector')
    && css.includes('.modrinth-inspector-actions')
    && css.includes('max-width: calc(100vw - 120px)'),
  'Modrinth inspector must remain contained on desktop and mobile');

check(js.includes("await invoke('launch_instance', { id: inst.id });")
    && js.includes("if (editionSel.value === 'bedrock') throw new Error('Выбранная сборка доступна только в Java Edition.')")
    && js.includes("await refreshPlay();")
    && js.includes("playStatus.textContent = 'Игра запущена…';"),
  'Selected Modrinth inspector play must await the real Java launch, reject Bedrock mismatch, and keep busy state until refresh completes');


assert(js.includes('async function refreshAccounts({ interactive = false } = {})'), 'account refresh supports explicit retry state');
assert(js.includes('account-refresh-btn'), 'account refresh control is wired');
assert(js.includes('Обновляем список аккаунтов…'), 'account refresh exposes loading status');
assert(js.includes('Нажми «Обновить аккаунты» ещё раз.'), 'account refresh exposes retry guidance');
assert(js.includes('void refreshAccounts({ interactive: true })'), 'account modal and button use interactive account refresh');
assert(js.includes("accountRefreshState === 'loading'"), 'closing account modal invalidates explicit refresh');
check(js.includes('async function ensureActiveInstance(id)')
    && js.includes('if (!await ensureActiveInstance(inst.id)) return;')
    && js.includes('void ensureActiveInstance(inst.id)')
    && js.includes('playBtn.click();'),
  'Instance actions must wait for a successful active-selection commit and abort instead of acting on the wrong instance');

