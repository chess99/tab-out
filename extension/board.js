import { t, qty } from './i18n.js';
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
    navItem('all', icon('grid'), t('allTabs'), view.rows.length, route === 'all'),
    navItem('duplicates', icon('duplicate'), t('duplicates'), view.copies.size, route === 'duplicates'),
    navItem('saved', icon('bookmark'), t('readLater'), state.saved.active.length, route === 'saved'),
  ];
  $('#destinations').replaceChildren(...entries);
  const links = [];
  const byTitle = groupBy([...view.groups.values()], groupTitle);
  if (view.pinned.length) links.push(navItem('pinned', icon('pin'), t('pinned'), view.pinned.length, route === 'pinned'));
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
  const loose = navItem('loose', icon('loose'), t('ungrouped'), view.loose.length, route === 'loose');
  loose.dataset.drop = NO_GROUP;
  if (view.groups.size || view.pinned.length || route === 'loose') links.push(loose);
  $('#groups').replaceChildren(...(links.length ? [el('h2', 'nav-heading', t('quickJump')), ...links] : []));

  const select = $('#windows');
  $('#scope').hidden = view.isSaved || state.snapshot.windowIds.length < 2;
  if (!$('#scope').hidden) {
    const options = state.snapshot.windowIds.map(id => {
      const current = state.snapshot.rows.find(t => t.windowId === id && t.active);
      const option = new Option(windowName(state.snapshot, id), String(id));
      if (current) option.title = displayTitle(current);
      return option;
    });
    select.replaceChildren(new Option(t('allWindows'), ''), ...options);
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

function closeLabel(tabs, key = 'closeCount') {
  const count = tabs.filter(t => !protection(t)).length;
  if (!count) return '';
  return key === 'matchCount' ? qty(key, count) : t(key, count);
}

function quickClose(tabs, subject) {
  const label = closeLabel(tabs);
  if (!label) return null;
  const close = button('close-block', label, null, 'close-block');
  close.title = t('groupCloseHint', subject, label);
  close.setAttribute('aria-label', t('groupCloseLabel', subject, label));
  return close;
}

function heading(state, view) {
  const slots = $('#heading');
  const { route, selecting, query } = state;
  const left = el('div', 'heading-left');
  const right = el('div', 'heading-right');
  const matchCount = el('span', 'match-count', view.results.length);
  const names = { all: t('allTabs'), loose: t('ungrouped'), pinned: t('pinned'), saved: t('readLater'), duplicates: t('duplicates') };
  const name = view.group ? groupTitle(view.group) : names[route];
  left.append(el('h1', '', view.group && dot(view.group.color), el('span', 'truncate', name)), matchCount);
  if (view.isSaved) {
    right.append(switcher([['active', t('toRead'), 'bookmark'], ['archive', t('archived'), 'archive']],
      state.archive ? 'archive' : 'active', 'shelf-mode'));
  } else if (route === 'duplicates') {
    const number = view.results.filter(t => view.copies.has(t.id)).length;
    matchCount.textContent = number;
    if (number > 0) right.append(button('clean', qty('cleanup', number), 'duplicate', 'button primary'));
  } else if (route === 'all') {
    right.append(switcher([['group', t('groupMode'), 'group'], ['domain', t('sites'), 'globe']], state.mode, 'switch'));
  }
  const sweep = $('#sweep');
  const canSweep = route === 'all' && (state.scope || state.snapshot.windowIds.length === 1);
  const label = canSweep && closeLabel(view.results, query ? 'matchCount' : 'sweepCount');
  sweep.hidden = !label;
  sweep.disabled = selecting;
  if (label) {
    sweep.replaceChildren(icon('close'), label);
    sweep.title = t('sweepHint', label);
  }
  $('#choose').hidden = view.isSaved || route === 'duplicates';
  $('#choose').disabled = !view.results.length && !selecting;
  $('#choose').setAttribute('aria-pressed', String(selecting));
  $('#choose').replaceChildren(icon(selecting ? 'close' : 'select'), selecting ? t('cancel') : t('select'));
  const placeholder = view.isSaved ? (state.archive ? t('searchArchive') : t('searchSaved')) : t('search');
  $('#search').placeholder = placeholder;
  $('#search').setAttribute('aria-label', placeholder);
  $('#tools > .segment')?.remove();
  const compact = route === 'all';
  slots.classList.toggle('sr-only', compact);
  if (compact) $('#tools').insertBefore(right.firstElementChild, $('#choose'));
  slots.replaceChildren(left, right);
  $('#results').textContent = query ? qty('results', view.results.length) : '';
}

function shortDate(item) {
  const time = new Date(item.completedAt || item.savedAt);
  if (!Number.isFinite(time.getTime())) return '';
  const now = new Date();
  const locale = document.documentElement.lang;
  if (time.toDateString() === now.toDateString()) return time.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  return time.toLocaleDateString(locale, {
    ...(now.getFullYear() !== time.getFullYear() ? { year: 'numeric' } : {}), month: 'short', day: 'numeric',
  });
}

function positionLabel(tab) {
  const place = t('tabPosition', tab.index + 1);
  if (!tab.lastAccessed) return place;
  const minutes = Math.max(0, Math.floor((Date.now() - tab.lastAccessed) / 60000));
  const age = !minutes ? t('now') : minutes < 60 ? qty('minutes', minutes) :
    minutes < 1440 ? qty('hours', Math.floor(minutes / 60)) : qty('days', Math.floor(minutes / 1440));
  return place + ' · ' + t('lastVisit', age);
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
    actions.append(tool(completed ? 'unarchive' : 'archive', completed ? t('unarchive') : t('archive'),
      completed ? 'restore' : 'check'), tool('dismiss', t('dismiss'), 'trash', 'danger'));
  } else {
    if (state.selecting) {
      const chosen = state.selected.has(tab.id);
      main.setAttribute('aria-pressed', String(chosen));
      main.prepend(el('span', 'select-box', chosen && icon('check')));
      item.classList.toggle('selected', chosen);
    }
    if (protection(tab) && block.kind !== 'pinned') {
      const reason = t(protection(tab));
      const flag = el('span', 'protected', icon(tab.pinned ? 'pin' : tab.audible ? 'volume' : 'window'));
      flag.title = reason;
      flag.setAttribute('aria-label', reason);
      flags.append(flag);
    }
    if (!duplicate && view.copies.has(tab.id)) flags.append(el('span', 'extra', t('duplicate')));
    if (!state.selecting && !duplicate) {
      if (!tab.pinned && !tab.pendingUrl) actions.append(tool('move', t('moveToGroup'), 'move'));
      if (!tab.pendingUrl) actions.append(tool('save', protection(tab) ? t('saveKeep') : t('saveClose'), 'bookmark'));
    }
    if (!tab.pinned && !tab.pendingUrl && !duplicate) {
      item.draggable = true;
      item.dataset.canDrag = 'true';
    }
  }
  item.append(main);
  if (duplicate) {
    const keep = !view.copies.has(tab.id);
    const choice = button('keep', keep ? t('keep') : t('keepInstead'), keep ? 'check' : null, keep ? 'keeper' : 'alternative');
    choice.setAttribute('aria-pressed', String(keep));
    choice.setAttribute('aria-label', choice.textContent + ' · ' + positionLabel(tab));
    if (block.duplicates.locked) {
      choice.disabled = true;
      choice.replaceChildren(keep ? t('protected') : t('copy'));
      choice.setAttribute('aria-label', choice.textContent);
      choice.title = t('keepHint');
    }
    item.append(choice);
  }
  if (actions.childElementCount) item.append(actions);
  if (!saved) {
    const close = tool('close', t('closeTab'), 'close', 'row-close danger');
    close.disabled = !!tab.pendingUrl;
    close.title = tab.pendingUrl ? t('loading') : tab.alone ? t('closeLast') : t('closeHint');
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
    ? button('fold', t(collapsed ? 'expandGroup' : 'foldGroup', block.title), null, 'block-title', false)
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
    header.append(button('pick-block', all ? t('clearAll') : t('selectAll'), null, 'inline-action'));
  } else if (open) {
    const close = quickClose(tabs, block.title);
    if (close) header.append(close);
    const more = tool('menu', t('moreActions', block.title), 'more');
    more.setAttribute('aria-haspopup', 'menu');
    more.setAttribute('aria-expanded', 'false');
    header.append(more);
  } else if (block.duplicates) {
    const n = tabs.filter(t => view.copies.has(t.id)).length;
    if (n) header.append(button('clean-block', qty('cleanup', n), null, 'inline-action'));
  } else if (group && tabs.length > 1) {
    header.append(button('open-batch', state.query ? t('openPages', tabs.length) : t('openGroup'), 'external', 'inline-action'));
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
      body.append(button('expand', expanded ? t('collapse') : t('showMore', tabs.length - PREVIEW),
        'down', 'expand' + (expanded ? ' reversed' : '')));
    }
  } else body.classList.add('folded');
  return body;
}

function empty(state, view) {
  const saved = view.isSaved;
  const isSearch = !!state.query;
  const title = isSearch ? t('noMatches') : saved ? (state.archive ? t('noArchive') : t('noSaved'))
    : state.route === 'duplicates' ? t('noDuplicates')
    : state.route === 'loose' ? t('noLoose') : t('noTabs');
  const widen = !saved && (state.route !== 'all' || state.scope);
  const detail = isSearch ? (widen ? button('search-all', t('searchAll'), null, 'inline-action')
    : button('clear-search', t('clearSearch'), null, 'inline-action'))
    : saved && !state.archive ? el('p', '', t('saveIntro'))
    : state.route === 'duplicates' ? el('p', '', t('duplicateIntro')) : null;
  return el('div', 'empty', icon(isSearch ? 'search' : saved ? 'bookmark' : 'tabs'), el('h2', '', title), detail);
}

function renderBoard(state, view) {
  const board = $('#board');
  const nodes = [];
  if (state.route === 'all' && !state.query && !state.selecting && view.dashboards.length &&
      (!state.scope || state.scope === state.snapshot.currentWindowId)) {
    nodes.push(el('div', 'extras', icon('tabs'), qty('extras', view.dashboards.length),
      button('extras', t('closeExtras'), null, 'inline-action')));
  }
  if (!view.results.length) nodes.push(empty(state, view));
  else if (view.isSaved) {
    for (const [key, tabs] of groupBy(view.results, t => t.group?.key || 'single')) {
      const group = tabs[0].group;
      const block = { key, tabs, group, kind: 'saved', title: group ? groupTitle(group) : state.archive ? t('archived') : t('singles') };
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
                title: (group ? groupTitle(group) : t('ungrouped')) + ' · ' + set.members[0].url.replace(/^https?:\/\//, ''),
                tabs: set.members.filter(t => view.visibleIds.has(t.id)) };
            })
        : [{ id: state.route, kind: group ? 'group' : state.route, tabs, group,
          title: group ? groupTitle(group) : state.route === 'loose' ? t('ungrouped') : t('pinned') }];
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
  const move = button('move-picked', t('move'), 'move');
  const save = button('save-picked', t('saveSelected'), 'bookmark');
  const close = button('close-picked', closeLabel(picked) || t('close'), 'close', 'button sweep');
  const all = picked.length === view.results.length;
  const canMove = picked.length && picked.every(t => t.windowId === picked[0].windowId && !t.pinned && !t.pendingUrl);
  move.disabled = !canMove;
  if (!canMove) move.title = t('moveHint');
  save.disabled = !picked.length || picked.some(t => t.pendingUrl);
  close.disabled = !picked.some(t => !protection(t));
  bar.replaceChildren(el('strong', '', t('selected', picked.length)),
    button('pick-all', all ? t('clear') : t('selectAll'), null, 'inline-action'), move, save, close, tool('select', t('endSelection'), 'close'));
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
    const label = block.tabs.every(t => state.selected.has(t.id)) ? t('clearAll') : t('selectAll');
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
