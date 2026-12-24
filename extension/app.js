import { t, qty, localizePage } from './i18n.js';
import {
  buildSnapshot, DASHBOARD, groupTitle, NO_GROUP, protection, sameTab, savedLists, tabRef,
} from './model.js';
import { loadRules } from './preferences.js';
import { render, selection, updateMetadata } from './board.js';
import { $, button, el, icon, notify, openMenu } from './ui.js';
import { chooseGroup, confirmTabs, editGroup, showHelp } from './dialogs.js';
import { initFeedback, prepareClose } from './feedback.js';
import { closeLayout } from './close-layout.js';

const home = chrome.runtime.getURL(DASHBOARD);
const state = {
  route: 'all', groupId: null, scope: null, mode: null, query: '', archive: false,
  selecting: false, selected: new Set(), anchor: null, folded: new Map(), expanded: new Set(), preferred: new Map(),
  closing: new Set(), siteOrder: new Map(),
  snapshot: null, saved: null, ownId: null, rules: {},
};
let view;
let revision = 0;
let timer;
let busy = false;
let dragging = null;
let deferredRefresh = false;
let autoView = true;
let recent;
let pressedPointer;
const layout = closeLayout($('#board'), draw, () => pressedPointer != null || dragging || busy ||
  state.closing.size || !$('#menu').hidden || $('#dialog').open);

localizePage();
$('.search').prepend(icon('search'));
$('#scope').prepend(icon('window'));
$('#scope').append(icon('down'));
$('#keys').prepend(icon('keyboard'));

function rememberFocus() {
  const element = document.activeElement;
  if (!element?.dataset.action || !element.isConnected || element.closest('dialog,#menu')) return;
  const { action, route, group, mode } = element.dataset;
  const id = element.closest('.tab-row')?.dataset.id;
  const key = element.closest('.block')?.dataset.key;
  return () => {
    if (element.isConnected) return;
    const candidate = [...document.querySelectorAll('[data-action]')].find(node =>
      node.dataset.action === action && node.dataset.route === route && node.dataset.group === group &&
      node.dataset.mode === mode && node.closest('.tab-row')?.dataset.id === id &&
      node.closest('.block')?.dataset.key === key);
    candidate?.focus({ preventScroll: true });
  };
}

function draw(reason) {
  if (!state.snapshot) return;
  const previous = layout.before(reason);
  const refocus = rememberFocus();
  const { windowIds } = state.snapshot;
  const rows = state.snapshot.rows.filter(t => !state.closing.has(t.id));
  if (!windowIds.includes(state.scope)) state.scope = null;
  if ((state.route === 'group' && !rows.some(t => t.groupId === state.groupId)) ||
      (state.route === 'pinned' && !rows.some(t => t.pinned))) {
    state.groupId = null;
    state.route = 'all';
  }
  view = render(state);
  layout.after(view, previous);
  for (const id of state.selected) if (!view.visibleIds.has(id)) state.selected.delete(id);
  document.body.classList.toggle('selecting', state.selecting);
  refocus?.();
}

// 标签与分组变更常常成批到达。只提交最新的快照，后台页重新可见时再校准。
function deferIfInteracting() {
  deferredRefresh = pressedPointer != null || !!dragging || !$('#menu').hidden || $('#dialog').open;
  return deferredRefresh;
}

async function refresh() {
  clearTimeout(timer);
  timer = null;
  if (document.hidden || busy || state.closing.size || deferIfInteracting()) return;
  if (layout.moving) return schedule();
  const ticket = ++revision;
  try {
    const [current, tabs, groups, storage] = await Promise.all([
      chrome.tabs.getCurrent(), chrome.tabs.query({}), chrome.tabGroups.query({}),
      chrome.storage.local.get(['deferred', 'viewMode', 'closeSound']),
    ]);
    if (ticket !== revision || busy || !current || deferIfInteracting()) return;
    state.ownId = current.id;
    state.snapshot = buildSnapshot(tabs.filter(t => t.incognito === current.incognito),
      groups, current.windowId, home);
    state.saved = savedLists(storage.deferred);
    if (!state.mode) {
      initFeedback(storage.closeSound);
      autoView = !['group', 'domain'].includes(storage.viewMode);
      state.mode = !autoView ? storage.viewMode :
        (state.snapshot.groups.size ? 'group' : 'domain');
    }
    draw('refresh');
    layout.schedule();
  } catch (error) {
    if (ticket !== revision) return;
    console.error(t('brand'), error);
    $('#board').replaceChildren(el('div', 'empty', t('readFailure'), button('retry', t('retry'), 'restore')));
    $('#board').setAttribute('aria-busy', 'false');
  }
}

function schedule() {
  ++revision;
  if (!timer && !document.hidden && !busy && !dragging) timer = setTimeout(refresh, 65);
}

function clearSelection() {
  state.selecting = false;
  state.selected.clear();
  state.anchor = null;
}

function navigate(route, groupId = null) {
  state.siteOrder.clear();
  clearSelection();
  state.route = route;
  state.groupId = groupId;
  state.archive = false;
  state.query = $('#search').value = '';
  window.scrollTo(0, 0);
  draw();
}

function changeView(mode) {
  state.siteOrder.clear();
  autoView = false;
  state.mode = mode;
  clearSelection();
  draw();
  chrome.storage.local.set({ viewMode: mode }).catch(() => notify(t('preferenceFailure')));
}

function setPicked(tabs, checked) {
  for (const tab of tabs) {
    if (checked) state.selected.add(tab.id);
    else state.selected.delete(tab.id);
  }
  selection(state, view);
}

function pick(tab, shift) {
  if (!state.selecting) {
    state.selecting = true;
    draw();
  }
  const from = view.ordered.findIndex(t => t.id === state.anchor);
  const to = view.ordered.findIndex(t => t.id === tab.id);
  const range = shift && from >= 0 && to >= 0 ?
    view.ordered.slice(Math.min(from, to), Math.max(from, to) + 1) : [tab];
  setPicked(range, !state.selected.has(tab.id));
  state.anchor = tab.id;
}

async function send(cmd, details) {
  try {
    const response = await chrome.runtime.sendMessage({ cmd, ...details });
    if (response?.error) {
      notify(t(response.error) || t('actionFailed'));
      return;
    }
    if (!response?.result) throw new Error('No response');
    return response.result;
  } catch (error) {
    console.error(t('brand'), error);
    notify(t('retryFailure'));
  }
}

async function command(cmd, details = {}) {
  if (busy) return;
  busy = true;
  revision++;
  document.body.classList.add('busy');
  try {
    const result = await send(cmd, details);
    if (result) clearSelection();
    return result;
  } finally {
    busy = false;
    document.body.classList.remove('busy');
    await refresh();
  }
}

async function reopen(items) {
  const result = await command('reopen', { items });
  if (result) notify(result.partial ? t('partialRestore') : qty('reopened', result.count));
}

function holdSiteOrder() {
  if (state.mode !== 'domain' || state.route !== 'all' || state.siteOrder.size) return;
  for (const block of view.blocks.values()) {
    if (block.kind === 'pinned') continue;
    const id = block.tabs[0].windowId;
    if (!state.siteOrder.has(id)) state.siteOrder.set(id, new Map());
    const order = state.siteOrder.get(id);
    order.set(block.id, order.size);
  }
}

// 连点期间保留第一下之前的顺序。后续的标签会向前补位，不能直接复用补位后的 index。
function startBatch(cmd, control) {
  const now = performance.now();
  if (!recent || recent.cmd !== cmd || now - recent.last > 1800 || recent.restore ||
      (!recent.pending && $('#toast').hidden)) {
    const positions = new Map(state.snapshot.rows.map(t => {
      const start = state.snapshot.groups.get(t.groupId)?.start;
      return [t.id, { index: t.index, offset: start === undefined ? undefined : t.index - start }];
    }));
    recent = { cmd, positions, items: [], pending: 0, kept: 0 };
  }
  recent.last = now;
  recent.avoidBottom = control.getBoundingClientRect().bottom > innerHeight - 115;
  recent.pending++;
  return recent;
}

function finishBatch(batch, result, count) {
  batch.pending--;
  if (result) {
    batch.kept += result.kept;
    for (const item of result.items) {
      const position = batch.positions.get(item.sourceId);
      if (position) {
        item.index = position.index;
        if (item.group && Number.isFinite(position.offset)) item.group.offset = position.offset;
      }
      batch.items.push(item);
    }
  } else batch.kept += count;
  if (!batch.pending && !batch.items.length && recent === batch) recent = null;
  if (batch.pending || !batch.items.length) return;
  if (batch.restore) return reopen(batch.items);
  if (batch !== recent) return;
  const label = qty(batch.cmd === 'dedup' ? 'cleaned' : 'closedTabs', batch.items.length);
  notify(label + (batch.kept ? t('kept', batch.kept) : ''), t('reopen'), () => {
    batch.restore = true;
    if (!batch.pending) reopen(batch.items);
  }, batch.avoidBottom);
  // 恢复信息只在当前页面短暂保留，不写浏览历史。
  clearTimeout(batch.timer);
  batch.timer = setTimeout(() => { if (recent === batch) recent = null; }, 12000);
}

async function closeTabs(tabs, control, cmd = 'close') {
  const single = cmd === 'single';
  const closing = tabs.filter(t => !state.closing.has(t.id) && !t.pendingUrl && (single || !protection(t)));
  if (!closing.length) return;
  const guard = single ? protection(closing[0]) : '';
  if (single && closing[0].alone && !await confirmTabs(state.snapshot, {
    title: t('confirmLast'), tabs: closing, note: t('lastNote'), accept: t('closeWindow'), danger: true,
  })) return;
  const type = single ? 'close' : cmd;
  const keepers = type === 'dedup' ? view.sets.flatMap(set => set.keep.map(tabRef)) : [];
  const target = single ? control.closest('.tab-row') :
    closing.length === tabs.length && control.closest('.block');
  const celebrate = prepareClose(control, target || control);
  const refocus = single && control.matches(':focus-visible') && target ?
    [...target.closest('.rows').querySelectorAll('.tab-row')] : [];
  const column = refocus.filter(row => row.offsetLeft === target.offsetLeft);
  const batch = startBatch(type, control);
  holdSiteOrder();
  layout.begin(view, closing);
  if (!single) clearSelection();
  ++revision;
  // 只锁定被点中的 ID。画面先补位，后台串行核验；失败时按 Chrome 实况回填。
  for (const t of closing) state.closing.add(t.id);
  draw('close');
  if (refocus.length) {
    const list = column.length > 1 ? column : refocus;
    const index = list.indexOf(target);
    const next = list[index + 1] ?? list[index - 1];
    if (next) document.querySelector(`.tab-row[data-id="${next.dataset.id}"] .row-close`)?.focus({ preventScroll: true });
  }
  const result = await send(type, { refs: closing.map(tabRef), confirmed: guard || null, keepers });
  const removed = new Set(result?.items.map(t => t.sourceId));
  state.snapshot.rows = state.snapshot.rows.filter(t => !removed.has(t.id));
  for (const t of closing) state.closing.delete(t.id);
  if (removed.size !== closing.length && !deferIfInteracting()) draw();
  if (!state.closing.size && removed.size === closing.length) layout.confirm();
  finishBatch(batch, result, closing.length);
  schedule();
  if (result) celebrate(result.count);
}

async function saveTabs(tabs, batch = false) {
  if (batch || tabs.length > 1) {
    const keep = tabs.filter(protection).length;
    const note = [qty('saveNote', tabs.length - keep), keep && t('saveExcept', keep)].filter(Boolean).join(' ');
    if (!await confirmTabs(state.snapshot, { title: t('confirmSave'), tabs, note, accept: t('save'), saving: true })) return;
  }
  const result = await command('save', { refs: tabs.map(tabRef), preserve: tabs.filter(protection).map(t => t.id) });
  if (result) notify(t('saved') + (result.kept ? t('savedKept', result.kept) : ''), t('view'), () => navigate('saved'));
}

async function savedAction(cmd, item) {
  const result = await command(cmd, { ids: [item.id] });
  if (!result) return;
  const changes = {
    archive: [t('archived'), 'unarchive'], unarchive: [t('returned'), 'archive'], dismiss: [t('removed'), 'recover'],
  };
  const [label, reverse] = changes[cmd];
  notify(label, t('undo'), () => command(reverse, { ids: [item.id], removed: result.removed }));
}

async function openSaved(items) {
  const result = await command('openSaved', { ids: items.map(item => item.id) });
  if (result?.partial) notify(t('partialRestore'));
}

async function edit(group) {
  const changes = await editGroup(group);
  if (!changes) return;
  const result = await command('edit', { id: group.id, windowId: group.windowId, changes });
  if (result) notify(t('updated'));
}

async function move(tabs, target) {
  const dest = target === undefined ? await chooseGroup(tabs, view.groups) : { target };
  if (!dest) return;
  const result = await command('move', { refs: tabs.map(tabRef), ...dest });
  if (!result?.count) return;
  if (dest.create && autoView) {
    state.mode = 'group';
    draw();
  }
  const name = dest.create ? groupTitle(dest.create) : groupTitle(state.snapshot.groups.get(dest.target));
  notify(dest.target === NO_GROUP ? qty('movedOut', result.count) : qty('movedIn', result.count, name));
}

async function dissolve(tabs, group) {
  if (await confirmTabs(state.snapshot, {
    title: t('removeGroup', groupTitle(group)), tabs,
    note: t('removeNote'), accept: t('ungroup'),
  })) await move(tabs, NO_GROUP);
}

function blockMenu(trigger, block) {
  const { tabs, group } = block;
  const extras = tabs.filter(t => view.copies.has(t.id));
  const fullGroup = group && !state.query && !group.missing;
  openMenu(trigger, [
    fullGroup && [t('editGroup'), 'edit', () => edit(group)],
    [qty('selectBatch', tabs.length), 'select', () => {
      state.selecting = true;
      draw();
      setPicked(tabs, true);
    }],
    tabs.every(t => !t.pinned && !t.pendingUrl) && [t('moveMenu'), 'move', () => move(tabs)],
    [t('saveMenu'), 'bookmark', () => saveTabs(tabs, true)],
    extras.length && [qty('cleanup', extras.length), 'duplicate', () => closeTabs(extras, trigger, 'dedup')],
    fullGroup && [t('ungroupMenu'), 'ungroup', () => dissolve(tabs, group)],
  ]);
}

function dispatch(event) {
  const control = event.target.closest('button[data-action]');
  if (!control || busy) return;
  const { action, mode, route, group } = control.dataset;
  if (action === 'retry') return refresh();
  if (action === 'help') return showHelp();
  if (!view) return;
  const tab = view.data.get(control.closest('.tab-row')?.dataset.id);
  const block = view.blocks.get(control.closest('[data-key]')?.dataset.key);
  switch (action) {
    case 'nav': return navigate(route, group === undefined ? null : Number(group));
    case 'switch': return changeView(mode);
    case 'shelf-mode':
      state.archive = mode === 'archive';
      return draw();
    case 'select':
      if (state.selecting) clearSelection();
      else state.selecting = true;
      return draw();
    case 'pick-all': return setPicked(view.results, view.selected.length !== view.results.length);
    case 'pick-block': return setPicked(block.tabs, !block.tabs.every(t => state.selected.has(t.id)));
    case 'pick': return pick(tab, event.shiftKey);
    case 'focus':
      if (state.route !== 'duplicates' && (event.ctrlKey || event.metaKey || event.shiftKey)) return pick(tab, event.shiftKey);
      return command('focus', { id: tab.id });
    case 'fold':
      state.folded.set(block.key, control.getAttribute('aria-expanded') === 'true');
      return draw();
    case 'expand':
      if (state.expanded.has(block.key)) state.expanded.delete(block.key);
      else state.expanded.add(block.key);
      return draw();
    case 'close': return closeTabs([tab], control, 'single');
    case 'close-block': return closeTabs(block.tabs, control);
    case 'sweep': return closeTabs(view.results, control);
    case 'close-window-tabs': return closeTabs(view.results.filter(t => t.windowId === Number(control.dataset.window)), control);
    case 'save': return saveTabs([tab]);
    case 'move': return move([tab]);
    case 'menu': return blockMenu(control, block);
    case 'close-picked': return closeTabs(view.selected, control);
    case 'save-picked': return saveTabs(view.selected, true);
    case 'move-picked': return move(view.selected);
    case 'keep':
      state.preferred.set(block.duplicates.key, tab.id);
      return draw();
    case 'clean':
    case 'clean-block': return closeTabs((block?.tabs || view.results).filter(t => view.copies.has(t.id)), control, 'dedup');
    case 'archive':
    case 'unarchive':
    case 'dismiss': return savedAction(action, tab);
    case 'open-saved': return openSaved([tab]);
    case 'open-batch': return openSaved(block.tabs);
    case 'clear-search': return clearSearch();
    case 'search-all':
      state.route = 'all';
      state.groupId = null;
      state.scope = null;
      clearSelection();
      draw();
      return $('#search').focus();
    case 'extras': {
      const celebrate = prepareClose(control, control.closest('.extras'));
      return command('dashboards', { refs: view.dashboards.map(tabRef) }).then(result => {
        if (result) {
          celebrate(result.count);
          notify(qty('removedExtras', result.count));
        }
      });
    }
  }
}

document.addEventListener('click', dispatch);

// 浏览器只会给同一棵 DOM 上的按下和松开发出 click / auxclick。
// 来自上一次关闭的刷新不能在两次事件之间换掉当前按钮。
document.addEventListener('pointerdown', event => {
  if (event.button <= 1 && event.target.closest('.tab-row, button')) {
    pressedPointer = event.pointerId;
    layout.pause();
  }
}, true);
function releasePointer(event) {
  if (pressedPointer == null || (event.pointerId != null && event.pointerId !== pressedPointer)) return;
  pressedPointer = null;
  layout.resume();
  if (deferredRefresh) schedule();
}
document.addEventListener('pointerup', releasePointer, true);
document.addEventListener('pointercancel', releasePointer, true);
window.addEventListener('blur', releasePointer);

// Windows 在按下中键时启动自动滚动。只拦截打开的标签行，正常滚轮与页面其余区域不受影响。
function middleClick(event) {
  if (event.button !== 1 || !view || view.isSaved) return;
  const row = event.target.closest('.tab-row');
  if (!row) return;
  event.preventDefault();
  const tab = view.data.get(row.dataset.id);
  if (event.type === 'auxclick' && tab && !busy) closeTabs([tab], row, 'single');
}
$('#board').addEventListener('mousedown', middleClick);
$('#board').addEventListener('auxclick', middleClick);

function clearSearch() {
  state.siteOrder.clear();
  state.query = $('#search').value = '';
  draw();
  $('#search').focus();
}

$('#search').addEventListener('input', event => {
  state.siteOrder.clear();
  state.query = event.target.value.trim();
  window.scrollTo(0, 0);
  draw();
});

$('#windows').addEventListener('change', event => {
  state.siteOrder.clear();
  state.scope = Number(event.target.value) || null;
  clearSelection();
  if (!['all', 'duplicates'].includes(state.route)) {
    state.route = 'all';
    state.groupId = null;
  }
  draw();
});

document.addEventListener('keydown', e => {
  if (e.isComposing || e.defaultPrevented || $('#dialog').open || !view || busy) return;
  const input = e.target === $('#search');
  const shortcut = e.metaKey || e.ctrlKey;
  if (e.key === 'Escape') {
    if (state.selecting) { clearSelection(); draw(); }
    else if (state.query) { e.preventDefault(); clearSearch(); }
    else if (input) e.target.blur();
    else if (state.route !== 'all') navigate('all');
    return;
  }
  if (e.target.matches('select') || (!input && e.target.matches('input,textarea'))) return;
  if (e.key === '/' && !input && !shortcut && !e.altKey) {
    e.preventDefault();
    $('#search').focus();
    $('#search').select();
  } else if (shortcut && e.key.toLowerCase() === 'a' && state.selecting && !input) {
    e.preventDefault();
    setPicked(view.results, true);
  } else if (!input && shortcut && e.shiftKey && e.key.toLowerCase() === 'g' && state.route === 'all') {
    e.preventDefault();
    changeView(state.mode === 'group' ? 'domain' : 'group');
  } else if (!shortcut && (input || e.target.matches('.tab-main'))) {
    const buttons = [...document.querySelectorAll('.tab-main')];
    if (input && e.key === 'Enter') {
      e.preventDefault();
      buttons[0]?.click();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const index = buttons.indexOf(e.target);
      const next = e.key === 'ArrowUp' ? index - 1 : index + 1;
      (next < 0 ? $('#search') : buttons[next])?.focus();
    }
  }
});

function dropTarget(e) {
  const element = e.target.closest('[data-drop]');
  if (!element || !dragging) return;
  const target = Number(element.dataset.drop);
  const group = state.snapshot.groups.get(target);
  if (target !== NO_GROUP && (!group || group.missing || group.windowId !== dragging[0].windowId)) return;
  const container = element.closest('.block');
  if (container && view.blocks.get(container.dataset.key)?.tabs[0].windowId !== dragging[0].windowId) return;
  if (!dragging.some(t => t.groupId !== target)) return;
  return element;
}

function endDrag() {
  dragging = null;
  layout.idle();
  document.querySelectorAll('.drag-source,.drop-target').forEach(node => node.classList.remove('drag-source', 'drop-target'));
  schedule();
}

$('#board').addEventListener('dragstart', event => {
  const row = event.target.closest('[data-can-drag]');
  if (!row || busy) return event.preventDefault();
  const tab = view.data.get(row.dataset.id);
  dragging = state.selected.has(tab.id) ? view.selected : [tab];
  if (dragging.some(t => t.windowId !== tab.windowId || t.pinned || t.pendingUrl)) {
    dragging = null;
    event.preventDefault();
    return notify(t('dragHint'));
  }
  event.dataTransfer.setData('application/x-tab-out', 'move');
  event.dataTransfer.effectAllowed = 'move';
  row.classList.add('drag-source');
});

document.addEventListener('dragover', event => {
  if (!dragging) return;
  const target = dropTarget(event);
  const last = document.querySelector('.drop-target');
  if (last !== target) last?.classList.remove('drop-target');
  if (target) {
    event.preventDefault();
    target.classList.add('drop-target');
  }
});
document.addEventListener('drop', event => {
  if (!dragging) return;
  event.preventDefault();
  const target = dropTarget(event);
  const tabs = dragging;
  endDrag();
  if (target) move(tabs, Number(target.dataset.drop));
});
document.addEventListener('dragend', endDrag);

for (const event of [
  chrome.tabs.onCreated, chrome.tabs.onRemoved, chrome.tabs.onMoved, chrome.tabs.onActivated,
  chrome.tabs.onAttached, chrome.tabs.onDetached, chrome.tabs.onReplaced,
  chrome.tabGroups.onCreated, chrome.tabGroups.onMoved, chrome.tabGroups.onUpdated, chrome.tabGroups.onRemoved,
]) event.addListener(schedule);
chrome.tabs.onUpdated.addListener((id, changes, current) => {
  if (id === state.ownId && !changes.url) return;
  const tab = view?.data.get(String(id));
  if (tab && !view.isSaved && !state.query && !document.hidden && sameTab(tab, current) &&
      Object.keys(changes).every(k => k === 'title' || k === 'favIconUrl')) {
    updateMetadata(tab, changes, view.groups);
    return;
  }
  if (['url', 'title', 'groupId', 'pinned', 'audible', 'favIconUrl', 'status'].some(key => key in changes)) schedule();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.deferred) schedule();
});
document.addEventListener('visibilitychange', schedule);
for (const popup of [$('#menu'), $('#dialog')]) {
  popup.addEventListener('close', () => {
    layout.idle();
    if (deferredRefresh) schedule();
  });
}
window.addEventListener('focus', schedule);

state.rules = await loadRules().catch(() => ({}));
await refresh();
