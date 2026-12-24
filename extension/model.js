import { t } from './i18n.js';
// Chrome 的 ID 决定操作对象。网站、标题和筛选结果只决定它在界面中的位置。
export const GROUP_COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];
export const NO_GROUP = -1;
export const DASHBOARD = 'index.html';

export function webURL(raw) {
  if (typeof raw !== 'string') return null;
  try {
    const url = new URL(raw);
    return ['http:', 'https:', 'file:'].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

export function isDashboard(url, home) {
  return url === 'chrome://newtab/' || url?.split(/[?#]/, 1)[0] === home;
}

export function protection(tab) {
  if (tab.pendingUrl) return 'pending';
  if (tab.alone) return 'last';
  if (tab.pinned) return 'fixed';
  if (tab.audible) return 'audio';
  if (tab.active) return 'activeTab';
  return '';
}

export function groupTitle(group) {
  return group?.title || t('untitledGroup');
}

export function windowName(snapshot, id) {
  return id === snapshot.currentWindowId ? t('currentWindow') : t('windowNumber', snapshot.windowIds.indexOf(id) + 1);
}

export function address(raw) {
  const url = webURL(raw);
  if (!url) return '';
  if (url.protocol === 'file:') return t('localFile');
  return url.host.replace(/^www\./, '');
}

export function displayTitle(tab) {
  // 保留有意义的页面标题，只在标题为空或等于网址时退回路径。
  const title = typeof tab.title === 'string' ? tab.title.trim() : '';
  if (title && title !== tab.url) return title;
  const url = webURL(tab.url);
  if (!url) return tab.url || t('noTitle');
  const path = url.pathname === '/' ? '' : url.pathname;
  try { return decodeURIComponent(path.split('/').filter(Boolean).at(-1) || '') || address(tab.url); }
  catch { return path || address(tab.url); }
}

export function queryMatches(tab, query, group = '') {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  let url = tab.url || '';
  try { url = decodeURIComponent(url); } catch { /* 保留原始地址 */ }
  const haystack = [tab.title, url, tab.url, group].join(' ').toLowerCase();
  return words.every(word => haystack.includes(word));
}

export function tabRef(tab) {
  return { id: tab.id, url: tab.url, windowId: tab.windowId, groupId: tab.groupId };
}

export function sameTab(ref, tab) {
  return !!tab && ref.id === tab.id && ref.url === tab.url &&
    ref.windowId === tab.windowId && ref.groupId === tab.groupId;
}

export function buildSnapshot(rawTabs, rawGroups, currentWindowId, home) {
  const counts = new Map();
  for (const tab of rawTabs) counts.set(tab.windowId, (counts.get(tab.windowId) || 0) + 1);
  const groups = new Map(rawGroups.map(group => [group.id, { ...group }]));
  const rows = [];
  const dashboards = [];
  for (const tab of rawTabs) {
    if (!Number.isInteger(tab.id)) continue;
    const row = { ...tab, alone: counts.get(tab.windowId) === 1, groupId: tab.groupId ?? NO_GROUP };
    const group = groups.get(row.groupId);
    if (group) group.start = Math.min(group.start ?? tab.index, tab.index);
    if (isDashboard(tab.url, home)) {
      dashboards.push(row);
    } else if (webURL(tab.url)) {
      // tabGroups 和 tabs 两个查询之间可能恰好创建了一个组。先保留成员，绝不并入未分组。
      if (row.groupId !== NO_GROUP && !groups.has(row.groupId)) {
        groups.set(row.groupId, { id: row.groupId, windowId: row.windowId, color: 'grey', missing: true });
      }
      rows.push(row);
    }
  }
  const windowIds = [...new Set(rows.map(t => t.windowId))].sort((a, b) =>
    Number(b === currentWindowId) - Number(a === currentWindowId) || a - b);
  const ranks = new Map(windowIds.map((id, i) => [id, i]));
  rows.sort((a, b) => ranks.get(a.windowId) - ranks.get(b.windowId) || a.index - b.index);
  return { rows, dashboards, windowIds, currentWindowId, groups };
}

export function groupBy(items, getKey) {
  const map = new Map();
  for (const item of items) {
    const key = getKey(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

// 不同窗口或不同原生组里的同一地址经常代表不同的任务，不能跨边界去重。
// 有受保护的副本时全部保留，否则保留最近访问的一份，再按标签条顺序决胜。
export function duplicates(tabs, preferred = new Map()) {
  const sets = groupBy(tabs, t => JSON.stringify([t.windowId, t.groupId, t.url]));
  const result = [];
  for (const [key, members] of sets) {
    if (members.length < 2) continue;
    if (members.some(tab => tab.pendingUrl)) continue;
    const safe = members.filter(protection);
    const picked = members.find(t => t.id === preferred.get(key));
    const keep = safe.length ? safe : [picked || members.reduce((a, b) =>
      (a.lastAccessed || 0) >= (b.lastAccessed || 0) ? a : b)];
    const extras = members.filter(t => !keep.includes(t));
    if (extras.length) result.push({ key, keep, extras, members, locked: !!safe.length });
  }
  return result;
}

export function canDeduplicate(targets, refs, live) {
  const victims = new Set(targets.map(t => t.id));
  const survivors = allowedTargets(refs, live).filter(t => !t.pendingUrl && !victims.has(t.id));
  return targets.every(t => !protection(t) && survivors.some(keep =>
    keep.windowId === t.windowId && keep.groupId === t.groupId && keep.url === t.url));
}

const HOME_RULES = [
  { hostname: 'mail.google.com', test: (_, raw) =>
    /^(?:#(?:inbox|sent|drafts|all|starred|important))?$/.test(new URL(raw).hash) },
  { hostname: 'x.com', pathExact: ['/home'] },
  { hostname: 'www.linkedin.com' },
  { hostname: 'github.com' },
  { hostname: 'www.youtube.com' },
];

function matchesRule(rule, url, homepage) {
  try {
    const hostMatches = rule.hostname ? url.hostname === rule.hostname :
      rule.hostnameEndsWith && url.hostname.endsWith(rule.hostnameEndsWith);
    if (!hostMatches) return false;
    if (rule.test) return !!rule.test(url.pathname, url.href);
    if (rule.pathPrefix) return url.pathname.startsWith(rule.pathPrefix);
    if (rule.pathExact) return rule.pathExact.includes(url.pathname);
    return !homepage || url.pathname === '/';
  } catch { return false; }
}

export function siteFor(tab, rules = {}) {
  const url = webURL(tab.url);
  if (!url) return null;
  if (url.protocol === 'file:') return { id: 'files', title: t('localFile'), kind: 'site' };
  if (HOME_RULES.some(r => matchesRule(r, url, true)) || rules.home?.some(r => matchesRule(r, url, true))) {
    return { id: 'home', title: t('homepages'), kind: 'home' };
  }
  const custom = rules.custom?.find(rule => rule?.groupKey && matchesRule(rule, url, false));
  if (custom) return { id: 'custom:' + custom.groupKey, title: custom.groupLabel || custom.groupKey, kind: 'custom' };
  return { id: 'site:' + url.host, title: address(tab.url), kind: 'site' };
}

// 每个窗口先分出固定页，两个视图共用同一个区块和折叠状态。
export function sections(rows, mode, groups, rules, siteOrder = new Map()) {
  const pinned = rows.filter(tab => tab.pinned);
  const regular = pinned.length ? rows.filter(tab => !tab.pinned) : rows;
  const blocks = regularSections(regular, mode, groups, rules, siteOrder);
  if (pinned.length) blocks.unshift({ id: 'pinned', kind: 'pinned', title: t('pinned'), tabs: pinned });
  return blocks;
}

function regularSections(rows, mode, groups, rules, siteOrder) {
  if (mode === 'domain') {
    const sites = new Map();
    for (const tab of rows) {
      const site = siteFor(tab, rules);
      if (!site) continue;
      if (!sites.has(site.id)) sites.set(site.id, { ...site, tabs: [] });
      sites.get(site.id).tabs.push(tab);
    }
    const singletons = [];
    const blocks = [];
    for (const item of sites.values()) {
      if (item.kind === 'site' && item.tabs.length === 1 && !siteOrder.has(item.id)) singletons.push(item.tabs[0]);
      else blocks.push(item);
    }
    // 连续清理时沿用第一下点击前的卡片位置；还剩一页的网站也留在原卡片。
    blocks.sort((a, b) => (siteOrder.get(a.id) ?? Infinity) - (siteOrder.get(b.id) ?? Infinity) ||
      Number(b.kind === 'home') - Number(a.kind === 'home') || b.tabs.length - a.tabs.length);
    if (singletons.length) blocks.push({
      id: 'other', kind: 'loose', title: blocks.length ? t('otherSites') : t('sites'), tabs: singletons,
    });
    return blocks;
  }
  const clusters = groupBy(rows, tab => tab.groupId);
  const blocks = [];
  for (const [id, tabs] of clusters) {
    if (id === NO_GROUP) continue;
    const group = groups.get(id);
    blocks.push({ id: 'group:' + id, kind: 'group', title: groupTitle(group), tabs, group });
  }
  if (clusters.has(NO_GROUP)) {
    blocks.push({ id: 'loose', kind: 'loose', title: t('ungrouped'), tabs: clusters.get(NO_GROUP) });
  }
  return blocks;
}

// 先沿原列向上补位。预览区新露出的页面填在列尾；收拢时只移动超出新网格的尾项。
export function placeRows(slots, live, columns, compact) {
  const remaining = new Set(live);
  const placed = [];
  const heights = Array(columns).fill(0);
  for (let i = 0; i < slots.length; i++) {
    if (!remaining.delete(slots[i])) continue;
    const col = i % columns;
    const dest = heights[col]++ * columns + col;
    if (compact && dest >= live.length) remaining.add(slots[i]);
    else placed[dest] = slots[i];
  }
  let next = 0;
  for (const id of remaining) {
    while (placed[next] !== undefined) next++;
    placed[next++] = id;
  }
  return placed;
}

export function allowedTargets(refs, tabs) {
  const live = new Map(tabs.map(t => [t.id, t]));
  const matches = new Map();
  for (const ref of refs) {
    const tab = live.get(ref.id);
    if (sameTab(ref, tab)) matches.set(ref.id, tab);
  }
  return Array.from(matches.values());
}

export function savedLists(deferred) {
  const items = Array.isArray(deferred) ? deferred.filter(item => item && !item.dismissed && webURL(item.url)) : [];
  return {
    active: items.filter(item => !item.completed).sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt))),
    archived: items.filter(item => item.completed).sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt))),
  };
}
