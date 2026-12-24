import {
  allowedTargets, buildSnapshot, canDeduplicate, DASHBOARD, NO_GROUP, protection, webURL,
} from './model.js';

export class ActionError extends Error {}

const stale = () => new ActionError('errorStale');

async function snapshot(source) {
  const [tabs, groups] = await Promise.all([chrome.tabs.query({}), chrome.tabGroups.query({})]);
  return buildSnapshot(tabs.filter(t => !!t.incognito === !!source.incognito),
    groups, source.windowId, chrome.runtime.getURL(DASHBOARD));
}

async function focus(id) {
  const tab = await chrome.tabs.get(id);
  if (tab.groupId !== NO_GROUP) {
    const group = await chrome.tabGroups.get(tab.groupId);
    if (group.collapsed) await chrome.tabGroups.update(group.id, { collapsed: false });
  }
  const activated = await chrome.tabs.update(id, { active: true });
  await chrome.windows.update(activated.windowId, { focused: true });
}

// groupId / windowId 仅在同一 Chrome 会话中有效。浏览器重启后不按名称猜测。
async function sessionId() {
  const { session } = await chrome.storage.session.get('session');
  if (session) return session;
  const id = crypto.randomUUID();
  await chrome.storage.session.set({ session: id });
  return id;
}

function describe(tab, groups, session) {
  const { url, title, index, windowId, pinned } = tab;
  const group = groups.get(tab.groupId);
  const location = { url, title, index, windowId, pinned, session, sourceId: tab.id };
  if (group && !group.missing) {
    location.group = {
      id: group.id, title: group.title || '', color: group.color, collapsed: group.collapsed,
      offset: index - group.start,
      key: [session, windowId, group.id].join('/'),
    };
  }
  return location;
}

async function loadShelf() {
  const { deferred = [] } = await chrome.storage.local.get('deferred');
  if (!Array.isArray(deferred)) throw new ActionError('errorShelf');
  return deferred;
}

async function storeShelf(deferred) {
  try {
    await chrome.storage.local.set({ deferred });
  } catch {
    throw new ActionError('errorStorage');
  }
}

async function saveBeforeClosing(tabs, state, session) {
  const deferred = await loadShelf();
  const savedAt = new Date().toISOString();
  for (const tab of tabs) {
    const item = describe(tab, state.groups, session);
    // 同一页面反复保存只更新一条；不同标签页即使同址，也分别保留。
    const existing = deferred.find(d => d && !d.dismissed && !d.completed &&
      d.session === session && d.sourceId === tab.id && d.url === item.url);
    if (existing) {
      if (!item.group) delete existing.group;
      Object.assign(existing, item, { savedAt });
    } else deferred.push({ ...item, id: crypto.randomUUID(), savedAt, completed: false, dismissed: false });
  }
  // 写入失败必须在任何关闭操作之前退出。
  await storeShelf(deferred);
}

async function changeSaved({ cmd, ids, removed }) {
  const items = await loadShelf();
  if (cmd === 'recover') {
    if (!removed || !webURL(removed.url) || items.some(row => row?.id === removed.id)) throw stale();
    await storeShelf([...items, removed]);
    return { count: 1 };
  }
  if (cmd === 'dismiss') {
    const index = items.findIndex(row => row && row.id === ids[0]);
    if (index < 0) throw stale();
    const [record] = items.splice(index, 1);
    await storeShelf(items);
    return { count: 1, removed: record };
  }
  let count = 0;
  for (const row of items) {
    if (!row || !ids.includes(row.id)) continue;
    row.completed = cmd === 'archive';
    if (row.completed) row.completedAt = new Date().toISOString();
    else delete row.completedAt;
    count++;
  }
  if (!count) throw stale();
  await storeShelf(items);
  return { count };
}

async function makeGroup(ids, windowId, details) {
  const groupId = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId } });
  return chrome.tabGroups.update(groupId, { title: details.title, color: details.color });
}

async function restore(message, state, source, session) {
  const undo = message.cmd === 'reopen';
  const deferred = undo ? [] : await loadShelf();
  const items = (undo ? message.items : deferred.filter(d => d && !d.dismissed && message.ids.includes(d.id)))
    .filter(item => webURL(item.url)).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  if (!items.length) throw stale();

  const origins = new Set([...state.rows, ...state.dashboards].map(t => t.windowId));
  const linked = new Map();
  const opened = [];
  const reused = new Set();
  let rebound = false;
  let partial = false;
  for (const item of items) {
    const savedGroup = item.group;
    let group = linked.get(savedGroup?.key);
    if (savedGroup && !group && item.session === session) {
      const live = state.groups.get(savedGroup.id);
      if (live && !live.missing && origins.has(live.windowId)) group = live;
    }
    const windowId = group?.windowId ??
      (item.session === session && origins.has(item.windowId) ? item.windowId : source.windowId);
    // 稍后看只在原任务内复用已打开的页面。重新打开已关闭的副本则保留份数。
    const matches = t => !reused.has(t.id) && !t.pendingUrl && t.windowId === windowId &&
      t.groupId === (group?.id ?? NO_GROUP) && t.url === item.url;
    const existing = !undo && (!savedGroup || group) && (
      state.rows.find(t => item.session === session && t.id === item.sourceId && matches(t)) || state.rows.find(matches));
    if (existing) {
      reused.add(existing.id);
      opened.push(existing.id);
      if (item.sourceId !== existing.id || item.session !== session) {
        Object.assign(item, { sourceId: existing.id, session, windowId });
        rebound = true;
      }
      continue;
    }
    try {
      const options = { url: item.url, windowId, active: false };
      if (undo) {
        options.pinned = !!item.pinned;
        if (windowId === item.windowId && Number.isInteger(item.index)) options.index = item.index;
      }
      // 原组可能整组移动过，恢复时相对当前组首定位，不用保存时的绝对位置。
      if (group && Number.isInteger(savedGroup.offset) && !linked.has(savedGroup.key)) {
        const members = await chrome.tabs.query({ groupId: group.id, windowId });
        if (members.length) {
          options.index = Math.min(...members.map(tab => tab.index)) + Math.min(savedGroup.offset, members.length);
        }
      }
      const tab = await chrome.tabs.create(options);
      opened.push(tab.id);
      if (!undo) {
        Object.assign(item, { sourceId: tab.id, session, windowId });
        rebound = true;
      }
      if (savedGroup) {
        if (!group) {
          group = await makeGroup([tab.id], windowId, savedGroup);
          linked.set(savedGroup.key, group);
          if (undo && savedGroup.collapsed) await chrome.tabGroups.update(group.id, { collapsed: true });
        } else if (tab.groupId !== group.id) await chrome.tabs.group({ tabIds: [tab.id], groupId: group.id });
      } else if (tab.groupId !== NO_GROUP) await chrome.tabs.ungroup(tab.id);
    } catch {
      partial = true;
    }
  }
  if (!opened.length) throw new ActionError('errorOpen');
  if (!undo && rebound) {
    for (const row of deferred) {
      const group = linked.get(row?.group?.key);
      if (!group) continue;
      row.session = session;
      row.windowId = group.windowId;
      row.group.id = group.id;
      row.group.key = [session, group.windowId, group.id].join('/');
    }
    await storeShelf(deferred);
  }
  if (!undo) await focus(opened[0]);
  return { count: opened.length, partial };
}

async function move(tabs, message, state) {
  const { target, create } = message;
  const windowId = tabs[0].windowId;
  if (tabs.some(t => t.windowId !== windowId || t.pinned || t.pendingUrl)) {
    throw new ActionError('errorMove');
  }
  const ids = tabs.filter(t => create || t.groupId !== target).map(t => t.id);
  if (!ids.length) return { count: 0 };
  if (create) await makeGroup(ids, windowId, create);
  else if (target === NO_GROUP) await chrome.tabs.ungroup(ids);
  else {
    const group = state.groups.get(target);
    if (!group || group.missing || group.windowId !== windowId) throw stale();
    await chrome.tabs.group({ tabIds: ids, groupId: target });
  }
  return { count: ids.length };
}

export async function execute(message, source) {
  const { cmd } = message;
  if (['archive', 'unarchive', 'dismiss', 'recover'].includes(cmd)) return changeSaved(message);
  const session = await sessionId();
  let state = await snapshot(source);
  if (cmd === 'openSaved' || cmd === 'reopen') return restore(message, state, source, session);
  if (cmd === 'focus') {
    if (!state.rows.some(t => t.id === message.id)) throw stale();
    await focus(message.id);
    return {};
  }
  if (cmd === 'edit') {
    const group = state.groups.get(message.id);
    if (!group || group.missing || group.windowId !== message.windowId) throw stale();
    await chrome.tabGroups.update(group.id, message.changes);
    return {};
  }
  const extras = cmd === 'dashboards';
  let tabs = allowedTargets(message.refs, extras ? state.dashboards : state.rows);
  if (!tabs.length || tabs.length !== message.refs.length) throw stale();
  if (cmd === 'move') return move(tabs, message, state);
  if (!['close', 'dedup', 'save', 'dashboards'].includes(cmd)) throw new ActionError('errorUnknown');

  if (cmd === 'save') {
    if (source.incognito) throw new ActionError('errorPrivate');
    // 确认时或保存时受到保护的页面，此操作最多只保存，不能升级为关闭。
    const preserve = new Set([...message.preserve, ...tabs.filter(protection).map(t => t.id)]);
    await saveBeforeClosing(tabs, state, session);
    state = await snapshot(source);
    tabs = allowedTargets(message.refs, state.rows).filter(t => !preserve.has(t.id));
  }
  if (cmd === 'dedup' && !canDeduplicate(tabs, message.keepers, state.rows)) throw stale();
  if (extras) tabs = tabs.filter(t => t.id !== source.id && t.windowId === source.windowId && t.groupId === NO_GROUP);

  const closing = tabs.filter(t => !protection(t) ||
    (cmd === 'close' && message.refs.length === 1 && !t.pendingUrl && message.confirmed === protection(t)));
  const backup = closing.map(t => describe(t, state.groups, session));
  if (closing.length) {
    // 逐个提交 ID，再读取 Chrome 的实际结果，避免有页面取消关闭时误报成功。
    await Promise.allSettled(closing.map(t => chrome.tabs.remove(t.id)));
  }
  const remaining = new Set((await chrome.tabs.query({})).map(t => t.id));
  const closed = closing.filter(t => !remaining.has(t.id));
  if (!closed.length && cmd !== 'save') throw new ActionError('errorNoClose');
  return {
    count: closed.length, kept: message.refs.length - closed.length,
    items: cmd === 'close' || cmd === 'dedup' ? backup.filter((_, i) => !remaining.has(closing[i].id)) : [],
  };
}
