import {
  buildSnapshot, DASHBOARD, groupTitle, NO_GROUP, protection, sameTab, savedLists, tabRef,
} from './model.js';
import { loadRules } from './preferences.js';
import { render, selection, updateMetadata } from './board.js';
import { $, button, el, icon, notify, openMenu } from './ui.js';
import { chooseGroup, confirmTabs, editGroup, showHelp } from './dialogs.js';

const home = chrome.runtime.getURL(DASHBOARD);
const state = {
  route: 'all', groupId: null, scope: null, mode: null, query: '', archive: false,
  selecting: false, selected: new Set(), anchor: null, folded: new Map(), expanded: new Set(), preferred: new Map(),
  snapshot: null, saved: null, ownId: null, rules: {},
};
let view;
let revision = 0;
let timer;
let busy = false;
let dragging = null;
let deferredRefresh = false;
let autoView = true;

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

function draw() {
  if (!state.snapshot) return;
  const refocus = rememberFocus();
  const { rows, windowIds } = state.snapshot;
  if (!windowIds.includes(state.scope)) state.scope = null;
  if ((state.route === 'group' && !rows.some(t => t.groupId === state.groupId)) ||
      (state.route === 'pinned' && !rows.some(t => t.pinned))) {
    state.groupId = null;
    state.route = 'all';
  }
  view = render(state);
  for (const id of state.selected) if (!view.visibleIds.has(id)) state.selected.delete(id);
  document.body.classList.toggle('selecting', state.selecting);
  refocus?.();
}

// 标签与分组变更常常成批到达。只提交最新的快照，后台页重新可见时再校准。
function deferIfInteracting() {
  deferredRefresh = !!dragging || !$('#menu').hidden || $('#dialog').open;
  return deferredRefresh;
}

async function refresh() {
  clearTimeout(timer);
  timer = null;
  if (document.hidden || busy || deferIfInteracting()) return;
  const ticket = ++revision;
  try {
    const [current, tabs, groups, storage] = await Promise.all([
      chrome.tabs.getCurrent(), chrome.tabs.query({}), chrome.tabGroups.query({}),
      chrome.storage.local.get(['deferred', 'viewMode']),
    ]);
    if (ticket !== revision || busy || !current || deferIfInteracting()) return;
    state.ownId = current.id;
    state.snapshot = buildSnapshot(tabs.filter(t => t.incognito === current.incognito),
      groups, current.windowId, home);
    state.saved = savedLists(storage.deferred);
    if (!state.mode) {
      autoView = !['group', 'domain'].includes(storage.viewMode);
      state.mode = !autoView ? storage.viewMode :
        (state.snapshot.groups.size ? 'group' : 'domain');
    }
    draw();
  } catch (error) {
    if (ticket !== revision) return;
    console.error('Tab Out', error);
    $('#board').replaceChildren(el('div', 'empty', '无法读取标签页', button('retry', '重试', 'restore')));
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
  clearSelection();
  state.route = route;
  state.groupId = groupId;
  state.archive = false;
  state.query = $('#search').value = '';
  window.scrollTo(0, 0);
  draw();
}

function changeView(mode) {
  autoView = false;
  state.mode = mode;
  clearSelection();
  draw();
  chrome.storage.local.set({ viewMode: mode }).catch(() => notify('未能保存视图偏好'));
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

async function command(cmd, details = {}) {
  if (busy) return;
  busy = true;
  revision++;
  document.body.classList.add('busy');
  try {
    const response = await chrome.runtime.sendMessage({ cmd, ...details });
    if (response?.error) {
      const message = response.error;
      notify(/[\u4e00-\u9fa5]/.test(message) ? message : '操作未完成，已刷新标签页');
      return;
    }
    if (!response?.result) throw new Error('No response');
    clearSelection();
    return response.result;
  } catch (error) {
    console.error('Tab Out', error);
    notify('操作未完成，请刷新后重试');
  } finally {
    busy = false;
    document.body.classList.remove('busy');
    await refresh();
  }
}

async function reopen(items) {
  const result = await command('reopen', { items });
  if (result) notify(result.partial ? '部分页面未能恢复到原组' : `已重新打开 ${result.count} 个标签页`);
}

async function closeTabs(tabs, cmd = 'close', batch = false) {
  const single = !batch && tabs.length === 1 && cmd === 'close';
  const closing = single ? tabs : tabs.filter(t => !protection(t));
  if (!closing.length) return notify('没有可关闭的标签页');
  const guard = single ? protection(tabs[0]) : '';
  const kept = tabs.length - closing.length;
  // 在确认前冻结保留名单，不能把后来新开的同址页当成原来那一份。
  const keepers = cmd === 'dedup' ? view.sets.flatMap(set => set.keep.map(tabRef)) : [];
  if (!single || guard) {
    const title = cmd === 'dedup' ? `清理 ${closing.length} 个重复副本？`
      : guard ? `关闭${guard}？` : `关闭 ${closing.length} 个标签页？`;
    const note = cmd === 'dedup' ? '仅关闭下列副本，每个窗口的每个标签组内都会保留原页。'
      : guard === '窗口最后一页' ? '这个窗口也会关闭。'
      : (kept ? `另有 ${kept} 个受保护的标签页会保留。` : '') + '重新打开只能恢复网址，未保存的内容可能丢失。';
    if (!await confirmTabs(state.snapshot, { title, tabs: closing, note, accept: cmd === 'dedup' ? '清理副本' : '关闭标签页', danger: true })) return;
  }
  const result = await command(cmd, { refs: closing.map(tabRef), confirmed: guard || null, keepers });
  if (!result) return;
  const label = cmd === 'dedup' ? `已清理 ${result.count} 个副本` : `已关闭 ${result.count} 个标签页`;
  notify(label + (result.kept ? `，另有 ${result.kept} 个未关闭` : ''), '重新打开', () => reopen(result.items));
}

async function saveTabs(tabs, batch = false) {
  if (batch || tabs.length > 1) {
    const keep = tabs.filter(protection).length;
    const note = `保存后将关闭 ${tabs.length - keep} 个标签页。` + (keep ? `另有 ${keep} 个仅保存，不关闭。` : '');
    if (!await confirmTabs(state.snapshot, { title: '保存到稍后看？', tabs, note, accept: '保存', saving: true })) return;
  }
  const result = await command('save', { refs: tabs.map(tabRef), preserve: tabs.filter(protection).map(t => t.id) });
  if (result) notify('已保存到稍后看' + (result.kept ? `，保留 ${result.kept} 个原页` : ''), '查看', () => navigate('saved'));
}

async function savedAction(cmd, item) {
  const result = await command(cmd, { ids: [item.id] });
  if (!result) return;
  const changes = {
    archive: ['已归档', 'unarchive'], unarchive: ['已移回稍后看', 'archive'], dismiss: ['记录已移除', 'recover'],
  };
  const [label, reverse] = changes[cmd];
  notify(label, '撤销', () => command(reverse, { ids: [item.id], removed: result.removed }));
}

async function openSaved(items) {
  const result = await command('openSaved', { ids: items.map(item => item.id) });
  if (result?.partial) notify('部分页面未能恢复到原组');
}

async function edit(group) {
  const changes = await editGroup(group);
  if (!changes) return;
  const result = await command('edit', { id: group.id, windowId: group.windowId, changes });
  if (result) notify('已更新标签组');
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
  notify(dest.target === NO_GROUP ? `已移出 ${result.count} 个标签页` : `已将 ${result.count} 个标签页移入“${name}”`);
}

async function dissolve(tabs, group) {
  if (await confirmTabs(state.snapshot, {
    title: `将标签页移出“${groupTitle(group)}”？`, tabs,
    note: '所有网页都会保留。移出最后一页后，Chrome 会移除空组。', accept: '移出分组',
  })) await move(tabs, NO_GROUP);
}

function blockMenu(trigger, block) {
  const { tabs, group } = block;
  const available = tabs.filter(t => !protection(t));
  const extras = tabs.filter(t => view.copies.has(t.id));
  const fullGroup = group && !state.query && !group.missing;
  openMenu(trigger, [
    fullGroup && state.route !== 'group' && ['编辑标签组', 'edit', () => edit(group)],
    ['选择这 ' + tabs.length + ' 个标签页', 'select', () => {
      state.selecting = true;
      draw();
      setPicked(tabs, true);
    }],
    tabs.every(t => !t.pinned && !t.pendingUrl) && ['移至标签组…', 'move', () => move(tabs)],
    ['保存到稍后看…', 'bookmark', () => saveTabs(tabs, true)],
    extras.length && ['清理 ' + extras.length + ' 个副本…', 'duplicate', () => closeTabs(extras, 'dedup', true)],
    fullGroup && ['移出分组，保留网页…', 'ungroup', () => dissolve(tabs, group)],
    available.length && ['关闭 ' + available.length + ' 个标签页…', 'close', () => closeTabs(tabs, 'close', true), 'danger'],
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
    case 'close': return closeTabs([tab]);
    case 'save': return saveTabs([tab]);
    case 'move': return move([tab]);
    case 'menu': return blockMenu(control, block);
    case 'close-picked': return closeTabs(view.selected, 'close', true);
    case 'save-picked': return saveTabs(view.selected, true);
    case 'move-picked': return move(view.selected);
    case 'edit-group': return edit(view.group);
    case 'keep':
      state.preferred.set(block.duplicates.key, tab.id);
      return draw();
    case 'clean':
    case 'clean-block': return closeTabs((block?.tabs || view.results).filter(t => view.copies.has(t.id)), 'dedup', true);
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
    case 'extras': return command('dashboards', { refs: view.dashboards.map(tabRef) }).then(result => {
      if (result) notify(`已关闭 ${result.count} 个多余的 Tab Out 页`);
    });
  }
}

document.addEventListener('click', dispatch);

function clearSearch() {
  state.query = $('#search').value = '';
  draw();
  $('#search').focus();
}

$('#search').addEventListener('input', event => {
  state.query = event.target.value.trim();
  window.scrollTo(0, 0);
  draw();
});

$('#windows').addEventListener('change', event => {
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
    return notify('拖动时请选择同一窗口内未固定的标签页');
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
  popup.addEventListener('close', () => { if (deferredRefresh) schedule(); });
}
window.addEventListener('focus', schedule);

state.rules = await loadRules().catch(() => ({}));
await refresh();
