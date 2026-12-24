import {
  address, displayTitle, duplicates, groupBy, groupTitle, NO_GROUP,
  protection, queryMatches, sections, windowName,
} from './model.js';
import { $, button, dot, el, favicon, icon, tool } from './ui.js';

const PREVIEW = 6;

function itemSet(state) {
  const { snapshot, saved, scope, query, route } = state;
  const rows = snapshot.rows.filter(t => (!scope || t.windowId === scope) && !state.closing.has(t.id));
  const groups = new Map();
  for (const [id, tabs] of groupBy(rows, t => t.groupId)) {
    if (id !== NO_GROUP) groups.set(id, { ...snapshot.groups.get(id), tabs });
  }
  const loose = rows.filter(t => t.groupId === NO_GROUP && !t.pinned);
  const pinned = rows.filter(t => t.pinned);
  const sets = duplicates(rows, state.preferred);
  const copies = new Set(sets.flatMap(set => set.extras.map(t => t.id)));
  const memberIds = new Set(sets.filter(set => set.members.some(t =>
    queryMatches(t, query, groups.get(t.groupId)?.title))).flatMap(set => set.members.map(t => t.id)));
  const group = groups.get(state.groupId);
  const isSaved = route === 'saved';
  const base = isSaved ? (state.archive ? saved.archived : saved.active)
    : route === 'duplicates' ? rows.filter(t => memberIds.has(t.id))
    : route === 'loose' ? loose : route === 'pinned' ? pinned : group ? group.tabs : rows;
  const results = route === 'duplicates' ? base : base.filter(tab => {
    const source = isSaved ? tab.group : groups.get(tab.groupId);
    return queryMatches(tab, query, source ? groupTitle(source) : '');
  });
  const visibleIds = new Set(results.map(tab => tab.id));
  const selected = results.filter(t => state.selected.has(t.id));
  const dashboards = snapshot.dashboards.filter(t => !state.closing.has(t.id) &&
    t.id !== state.ownId && t.windowId === snapshot.currentWindowId && t.groupId === NO_GROUP && !protection(t));
  return {
    rows, groups, loose, pinned, sets, copies, group, isSaved, results, selected, dashboards, visibleIds,
    blocks: new Map(), ordered: [], data: new Map(results.map(t => [String(t.id), t])),
  };
}

function navItem(route, symbol, label, count, active) {
  const node = button('nav', label, null, 'nav-item');
  node.dataset.route = route;
  node.title = label;
  if (active) node.setAttribute('aria-current', 'page');
  node.replaceChildren(symbol, el('span', 'nav-name truncate', label), el('span', 'count', count));
  return node;
}

function navigation(state, view) {
  const { route } = state;
  const entries = [
    navItem('all', icon('grid'), '全部标签页', view.rows.length, route === 'all'),
    navItem('duplicates', icon('duplicate'), '重复项', view.copies.size, route === 'duplicates'),
    navItem('saved', icon('bookmark'), '稍后看', state.saved.active.length, route === 'saved'),
  ];
  $('#destinations').replaceChildren(...entries);
  const links = [];
  const byTitle = groupBy([...view.groups.values()], groupTitle);
  if (view.pinned.length) links.push(navItem('pinned', icon('pin'), '已固定', view.pinned.length, route === 'pinned'));
  for (const group of view.groups.values()) {
    const name = groupTitle(group);
    const node = navItem('group', dot(group.color), name, group.tabs.length, state.groupId === group.id);
    const context = windowName(state.snapshot, group.windowId);
    const peers = byTitle.get(name);
    if (peers.length > 1) {
      const sameWindow = peers.filter(other => other.windowId === group.windowId);
      const detail = [context, sameWindow.length > 1 ? displayTitle(group.tabs[0]) : '']
        .filter(Boolean).join(' · ');
      const hint = el('small', 'truncate', detail);
      if (sameWindow.length > 1) {
        hint.dataset.first = group.tabs[0].id;
        hint.dataset.context = context;
      }
      node.querySelector('.nav-name').append(hint);
    }
    node.dataset.group = group.id;
    node.dataset.drop = group.id;
    node.title = name + ' · ' + (node.querySelector('small')?.textContent || context);
    node.setAttribute('aria-label', node.title);
    links.push(node);
  }
  const loose = navItem('loose', icon('loose'), '未分组', view.loose.length, route === 'loose');
  loose.dataset.drop = NO_GROUP;
  if (view.groups.size || view.pinned.length || route === 'loose') links.push(loose);
  $('#groups').replaceChildren(...(links.length ? [el('h2', 'nav-heading', '快速定位'), ...links] : []));

  const select = $('#windows');
  $('#scope').hidden = view.isSaved || state.snapshot.windowIds.length < 2;
  if (!$('#scope').hidden) {
    const options = state.snapshot.windowIds.map(id => {
      const current = state.snapshot.rows.find(t => t.windowId === id && t.active);
      const option = new Option(windowName(state.snapshot, id), String(id));
      if (current) option.title = displayTitle(current);
      return option;
    });
    select.replaceChildren(new Option('全部窗口', ''), ...options);
    select.value = String(state.scope || '');
  }
}

function switcher(items, active, action) {
  const segment = el('div', 'segment');
  for (const [value, label, symbol] of items) {
    const part = button(action, label, symbol, 'segment-part');
    part.dataset.mode = value;
    part.setAttribute('aria-pressed', String(value === active));
    segment.append(part);
  }
  return segment;
}

function closeLabel(tabs, label) {
  const count = tabs.filter(t => !protection(t)).length;
  return count ? label + ' ' + count + ' 个' : '';
}

function quickClose(tabs, subject) {
  const label = closeLabel(tabs, '关闭');
  if (!label) return null;
  const close = button('close-block', label, null, 'close-block');
  close.title = `${subject} · ${label}标签页（跳过受保护的页面）`;
  close.setAttribute('aria-label', `${subject}，${label}标签页`);
  return close;
}

function heading(state, view) {
  const slots = $('#heading');
  const { route, selecting, query } = state;
  const left = el('div', 'heading-left');
  const right = el('div', 'heading-right');
  const matchCount = el('span', 'match-count', view.results.length);
  const names = { all: '全部标签页', loose: '未分组', pinned: '已固定', saved: '稍后看', duplicates: '重复项' };
  const name = view.group ? groupTitle(view.group) : names[route];
  left.append(el('h1', '', view.group && dot(view.group.color), el('span', 'truncate', name)), matchCount);
  if (view.isSaved) {
    right.append(switcher([['active', '待看', 'bookmark'], ['archive', '已归档', 'archive']],
      state.archive ? 'archive' : 'active', 'shelf-mode'));
  } else if (route === 'duplicates') {
    const number = view.results.filter(t => view.copies.has(t.id)).length;
    matchCount.textContent = number;
    if (number > 0) right.append(button('clean', '清理 ' + number + ' 个副本', 'duplicate', 'button primary'));
  } else if (route === 'all') {
    right.append(switcher([['group', '标签组', 'group'], ['domain', '网站', 'globe']], state.mode, 'switch'));
  }
  const sweep = $('#sweep');
  const canSweep = route === 'all' && (state.scope || state.snapshot.windowIds.length === 1);
  const label = canSweep && closeLabel(view.results, query ? '关闭匹配的' : '关闭全部');
  sweep.hidden = !label;
  sweep.disabled = selecting;
  if (label) {
    sweep.replaceChildren(icon('close'), label);
    sweep.title = `${label}标签页，跳过固定、播放中、当前页和窗口最后一页`;
  }
  $('#choose').hidden = view.isSaved || route === 'duplicates';
  $('#choose').disabled = !view.results.length && !selecting;
  $('#choose').setAttribute('aria-pressed', String(selecting));
  $('#choose').replaceChildren(icon(selecting ? 'close' : 'select'), selecting ? '取消' : '多选');
  const placeholder = view.isSaved ? (state.archive ? '搜索已归档的页面' : '搜索稍后看') : '搜索标题、网址或标签组';
  $('#search').placeholder = placeholder;
  $('#search').setAttribute('aria-label', placeholder);
  $('#tools > .segment')?.remove();
  const compact = route === 'all';
  slots.classList.toggle('sr-only', compact);
  if (compact) $('#tools').insertBefore(right.firstElementChild, $('#choose'));
  slots.replaceChildren(left, right);
  $('#results').textContent = query ? `找到 ${view.results.length} 个标签页` : '';
}

function shortDate(item) {
  const time = new Date(item.completedAt || item.savedAt);
  if (!Number.isFinite(time.getTime())) return '';
  const now = new Date();
  if (time.toDateString() === now.toDateString()) return time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  return time.toLocaleDateString('zh-CN', {
    ...(now.getFullYear() !== time.getFullYear() ? { year: 'numeric' } : {}), month: 'short', day: 'numeric',
  });
}

function positionLabel(tab) {
  const place = `第 ${tab.index + 1} 个标签页`;
  if (!tab.lastAccessed) return place;
  const minutes = Math.max(0, Math.floor((Date.now() - tab.lastAccessed) / 60000));
  const age = !minutes ? '刚刚' : minutes < 60 ? minutes + ' 分钟前' :
    minutes < 1440 ? Math.floor(minutes / 60) + ' 小时前' : Math.floor(minutes / 1440) + ' 天前';
  return place + ' · ' + age + '访问';
}

function row(tab, state, view, block) {
  const saved = view.isSaved;
  const duplicate = state.route === 'duplicates';
  const id = String(tab.id);
  const title = displayTitle(tab);
  const item = el('div', 'tab-row');
  item.setAttribute('role', 'group');
  item.setAttribute('aria-label', title);
  item.dataset.id = id;
  view.ordered.push(tab);
  const action = saved ? 'open-saved' : state.selecting ? 'pick' : 'focus';
  const main = button(action, title, null, 'tab-main', false);
  main.title = title + '\n' + tab.url;
  const meta = el('span', 'row-meta');
  const group = saved ? tab.group : view.groups.get(tab.groupId);
  if (duplicate) meta.append(el('span', 'truncate', positionLabel(tab)));
  else if (saved || block.kind !== 'site') meta.append(el('span', 'truncate', address(tab.url)));
  if (group && !saved && block.kind !== 'group' && !duplicate) {
    meta.append(el('span', 'origin truncate', dot(group.color), groupTitle(group)));
  }
  if (block.kind === 'site') {
    const url = new URL(tab.url);
    meta.prepend(el('span', 'truncate', url.pathname + url.search + url.hash));
  }
  if (saved) meta.append(el('span', 'age', shortDate(tab)));
  const text = el('span', 'row-text', el('span', 'row-title truncate', title), meta);
  const flags = el('span', 'flags');
  const actions = el('span', 'row-actions');
  main.append(favicon(tab), text, flags);
  if (saved) {
    const completed = state.archive;
    actions.append(tool(completed ? 'unarchive' : 'archive', completed ? '移回稍后看' : '标为已看，移至归档',
      completed ? 'restore' : 'check'), tool('dismiss', '移除记录', 'trash', 'danger'));
  } else {
    if (state.selecting) {
      const chosen = state.selected.has(tab.id);
      main.setAttribute('aria-pressed', String(chosen));
      main.prepend(el('span', 'select-box', chosen && icon('check')));
      item.classList.toggle('selected', chosen);
    }
    if (protection(tab) && block.kind !== 'pinned') {
      const reason = protection(tab);
      const flag = el('span', 'protected', icon(tab.pinned ? 'pin' : tab.audible ? 'volume' : 'window'));
      flag.title = reason;
      flag.setAttribute('aria-label', reason);
      flags.append(flag);
    }
    if (!duplicate && view.copies.has(tab.id)) flags.append(el('span', 'extra', '重复'));
    if (!state.selecting && !duplicate) {
      if (!tab.pinned && !tab.pendingUrl) actions.append(tool('move', '移至标签组', 'move'));
      if (!tab.pendingUrl) actions.append(tool('save', protection(tab) ? '保存到稍后看，保留原页' : '保存到稍后看并关闭', 'bookmark'));
    }
    if (!tab.pinned && !tab.pendingUrl && !duplicate) {
      item.draggable = true;
      item.dataset.canDrag = 'true';
    }
  }
  item.append(main);
  if (duplicate) {
    const keep = !view.copies.has(tab.id);
    const choice = button('keep', keep ? '保留' : '改为保留', keep ? 'check' : null, keep ? 'keeper' : 'alternative');
    choice.setAttribute('aria-pressed', String(keep));
    choice.setAttribute('aria-label', choice.textContent + ' · ' + positionLabel(tab));
    if (block.duplicates.locked) {
      choice.disabled = true;
      choice.replaceChildren(keep ? '受保护' : '副本');
      choice.setAttribute('aria-label', choice.textContent);
      choice.title = '固定、播放中或窗口当前页始终保留';
    }
    item.append(choice);
  }
  if (actions.childElementCount) item.append(actions);
  if (!saved) {
    const close = tool('close', '关闭标签页', 'close', 'row-close danger');
    close.disabled = !!tab.pendingUrl;
    close.title = tab.pendingUrl ? '页面正在跳转' : tab.alone ? '关闭此页也会关闭窗口' : '关闭标签页（也可按鼠标中键）';
    item.append(close);
  }
  return item;
}

function blockNode(block, state, view) {
  const { key, tabs, group, kind } = block;
  view.blocks.set(key, block);
  const single = state.route !== 'all';
  const pinned = kind === 'pinned';
  const wide = single || kind === 'loose' || pinned;
  const expanded = wide || !!state.query || state.expanded.has(key) || state.selecting;
  const collapsed = !state.query && !single && !state.selecting && (state.folded.get(key) ?? !!group?.collapsed);
  const body = el('section', 'block ' + kind + (wide ? ' wide' : ''));
  body.setAttribute('aria-label', block.title);
  body.dataset.key = key;
  if (kind === 'group' && !group.missing) body.dataset.drop = group.id;
  if (kind === 'loose' && block.id === 'loose') body.dataset.drop = NO_GROUP;
  const header = el('div', 'block-head');
  const canFold = !single && !state.selecting && !state.query;
  const handle = canFold
    ? button('fold', (collapsed ? '展开列表 ' : '收起列表 ') + block.title, null, 'block-title', false)
    : el('h2', 'block-title');
  const title = el('span', 'truncate', block.title);
  if (canFold) {
    handle.append(icon(collapsed ? 'right' : 'down'));
    handle.setAttribute('aria-expanded', String(!collapsed));
  }
  if (group) handle.append(dot(group.color));
  else if (pinned || kind === 'home' || kind === 'loose') handle.append(icon(pinned ? 'pin' : kind === 'home' ? 'bookmark' : 'loose'));
  handle.append(title, el('span', 'count', tabs.length));
  header.append(handle);
  const open = !view.isSaved && !block.duplicates;
  if (state.selecting) {
    const all = tabs.every(t => state.selected.has(t.id));
    header.append(button('pick-block', all ? '取消全选' : '全选', null, 'inline-action'));
  } else if (open) {
    const close = quickClose(tabs, block.title);
    if (close) header.append(close);
    const more = tool('menu', block.title + '的更多操作', 'more');
    more.setAttribute('aria-haspopup', 'menu');
    more.setAttribute('aria-expanded', 'false');
    header.append(more);
  } else if (block.duplicates) {
    const n = tabs.filter(t => view.copies.has(t.id)).length;
    if (n) header.append(button('clean-block', '清理 ' + n + ' 个副本', null, 'inline-action'));
  } else if (group && tabs.length > 1) {
    header.append(button('open-batch', state.query ? '打开这 ' + tabs.length + ' 页' : '打开整组', 'external', 'inline-action'));
  }
  if (single && open && (view.group || state.scope || state.snapshot.windowIds.length === 1)) {
    for (const control of header.querySelectorAll('[data-action]')) {
      control.dataset.key = key;
      $('#heading .heading-right').append(control);
    }
    body.classList.add('detail');
  } else body.append(header);
  if (!collapsed) {
    const entries = el('div', 'rows');
    for (const tab of expanded ? tabs : tabs.slice(0, PREVIEW)) entries.append(row(tab, state, view, block));
    body.append(entries);
    if (!wide && !state.query && !state.selecting && tabs.length > PREVIEW) {
      body.append(button('expand', expanded ? '收起' : '再显示 ' + (tabs.length - PREVIEW) + ' 个',
        'down', 'expand' + (expanded ? ' reversed' : '')));
    }
  } else body.classList.add('folded');
  return body;
}

function empty(state, view) {
  const saved = view.isSaved;
  const isSearch = !!state.query;
  const title = isSearch ? '没有匹配的标签页' : saved ? (state.archive ? '还没有归档' : '稍后看是空的')
    : state.route === 'duplicates' ? '没有可清理的重复项'
    : state.route === 'loose' ? '没有未分组的标签页' : '没有打开的网页';
  const widen = !saved && (state.route !== 'all' || state.scope);
  const detail = isSearch ? (widen ? button('search-all', '在全部标签页中搜索', null, 'inline-action')
    : button('clear-search', '清除搜索', null, 'inline-action'))
    : saved && !state.archive ? el('p', '', '用标签页旁的书签按钮保存页面。')
    : state.route === 'duplicates' ? el('p', '', '只比较同一窗口、同一标签组内的完整网址。') : null;
  return el('div', 'empty', icon(isSearch ? 'search' : saved ? 'bookmark' : 'tabs'), el('h2', '', title), detail);
}

function renderBoard(state, view) {
  const board = $('#board');
  const nodes = [];
  if (state.route === 'all' && !state.query && !state.selecting && view.dashboards.length &&
      (!state.scope || state.scope === state.snapshot.currentWindowId)) {
    nodes.push(el('div', 'extras', icon('tabs'), '当前窗口还有 ' + view.dashboards.length + ' 个 Tab Out 页',
      button('extras', '关闭多余页面', null, 'inline-action')));
  }
  if (!view.results.length) nodes.push(empty(state, view));
  else if (view.isSaved) {
    for (const [key, tabs] of groupBy(view.results, t => t.group?.key || 'single')) {
      const group = tabs[0].group;
      const block = { key, tabs, group, kind: 'saved', title: group ? groupTitle(group) : state.archive ? '已归档' : '单页' };
      nodes.push(blockNode(block, state, view));
    }
  } else {
    const windows = groupBy(view.results, t => t.windowId);
    for (const [id, tabs] of windows) {
      if (state.snapshot.windowIds.length > 1 && !state.scope && !view.group) {
        const label = el('h2', 'window-heading', icon('window'), el('span', 'truncate', windowName(state.snapshot, id)),
          el('span', 'count', tabs.length));
        if (state.route === 'all' && !state.selecting) {
          const close = quickClose(tabs, windowName(state.snapshot, id));
          if (close) {
            close.dataset.action = 'close-window-tabs';
            close.dataset.window = id;
            label.append(close);
          }
        }
        nodes.push(label);
      }
      const group = view.group;
      const blocks = state.route === 'all' ? sections(tabs, state.mode, view.groups, state.rules, state.siteOrder.get(id))
        : state.route === 'duplicates' ? view.sets.filter(set => set.members[0].windowId === id &&
            set.members.some(t => view.visibleIds.has(t.id))).map(set => {
              const group = view.groups.get(set.members[0].groupId);
              return { id: set.key, kind: 'duplicates', duplicates: set, group,
                title: (group ? groupTitle(group) : '未分组') + ' · ' + set.members[0].url.replace(/^https?:\/\//, ''),
                tabs: set.members.filter(t => view.visibleIds.has(t.id)) };
            })
        : [{ id: state.route, kind: group ? 'group' : state.route, tabs, group,
          title: group ? groupTitle(group) : state.route === 'loose' ? '未分组' : '已固定' }];
      const grid = el('div', 'blocks');
      grid.dataset.window = id;
      for (const block of blocks) {
        block.key = id + '/' + block.id;
        grid.append(blockNode(block, state, view));
      }
      nodes.push(grid);
    }
  }
  board.replaceChildren(...nodes);
  board.setAttribute('aria-busy', 'false');
}

export function selection(state, view) {
  const bar = $('#selection');
  bar.hidden = !state.selecting;
  if (bar.hidden) return;
  const picked = view.results.filter(t => state.selected.has(t.id));
  view.selected = picked;
  const move = button('move-picked', '移至组', 'move');
  const save = button('save-picked', '稍后看', 'bookmark');
  const close = button('close-picked', closeLabel(picked, '关闭') || '关闭', 'close', 'button sweep');
  const all = picked.length === view.results.length;
  const canMove = picked.length && picked.every(t => t.windowId === picked[0].windowId && !t.pinned && !t.pendingUrl);
  move.disabled = !canMove;
  if (!canMove) move.title = '请选择同一窗口内未固定的标签页';
  save.disabled = !picked.length || picked.some(t => t.pendingUrl);
  close.disabled = !picked.some(t => !protection(t));
  bar.replaceChildren(el('strong', '', '已选 ' + picked.length),
    button('pick-all', all ? '清空' : '全选', null, 'inline-action'), move, save, close, tool('select', '结束多选', 'close'));
  for (const item of document.querySelectorAll('.tab-row')) {
    const active = state.selected.has(view.data.get(item.dataset.id)?.id);
    item.classList.toggle('selected', active);
    const box = item.querySelector('.select-box');
    if (!box) continue;
    item.querySelector('.tab-main').setAttribute('aria-pressed', String(active));
    box.replaceChildren(...(active ? [icon('check')] : []));
  }
  for (const btn of document.querySelectorAll('[data-action="pick-block"]')) {
    const block = view.blocks.get(btn.closest('[data-key]').dataset.key);
    const label = block.tabs.every(t => state.selected.has(t.id)) ? '取消全选' : '全选';
    btn.textContent = label;
    btn.setAttribute('aria-label', label);
  }
}

export function render(state) {
  const view = itemSet(state);
  navigation(state, view);
  heading(state, view);
  renderBoard(state, view);
  selection(state, view);
  return view;
}

// 播放进度、未读数等标题变化无需重建整张面板。筛选时标题会影响命中范围，仍需重新计算。
export function updateMetadata(tab, changes, groups) {
  const row = document.querySelector(`.tab-row[data-id="${tab.id}"]`);
  Object.assign(tab, changes);
  const hint = document.querySelector(`#groups [data-first="${tab.id}"]`);
  if ('title' in changes && hint) {
    hint.textContent = hint.dataset.context + ' · ' + displayTitle(tab);
    const nav = hint.closest('button');
    nav.title = groupTitle(groups.get(tab.groupId)) + ' · ' + hint.textContent;
    nav.setAttribute('aria-label', nav.title);
  }
  if (!row) return;
  if ('title' in changes) {
    const title = displayTitle(tab);
    row.setAttribute('aria-label', title);
    const main = row.querySelector('.tab-main');
    main.setAttribute('aria-label', title);
    main.title = title + '\n' + tab.url;
    row.querySelector('.row-title').textContent = title;
  }
  if ('favIconUrl' in changes) row.querySelector('.favicon').replaceWith(favicon(tab));
}
