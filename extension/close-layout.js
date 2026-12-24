import { t } from './i18n.js';
import { el, icon } from './ui.js';
import { placeRows } from './model.js';

const PAUSE = 650;
const SLIDE = 210;
const REFILL = 135;
const AIM = 170;

function readBoard(board) {
  return [...board.querySelectorAll('.blocks')].map(grid => {
    const cards = [...grid.children].map(card => {
      const rows = card.querySelector('.rows');
      const pinned = card.matches('.pinned:not(.detail)');
      const tabs = [...card.querySelectorAll('.tab-row')];
      return {
        key: card.dataset.key, title: card.getAttribute('aria-label'),
        height: card.getBoundingClientRect().height, wide: card.classList.contains('wide'),
        columns: !rows || pinned ? 1 : getComputedStyle(rows).gridTemplateColumns.split(' ').length,
        slots: tabs.map(row => row.dataset.id),
        widths: pinned && tabs.map(row => row.getBoundingClientRect().width),
      };
    });
    const small = [...grid.querySelectorAll('.block:not(.wide)')];
    const columns = small.filter(node => node.offsetTop === small[0].offsetTop).length || 1;
    const heading = grid.previousElementSibling;
    return { id: grid.dataset.window, cards, columns,
      title: heading?.matches('.window-heading') && heading.querySelector('.truncate').textContent };
  });
}

function fillCard(card, plan, compact) {
  if (!compact) card.style.minHeight = plan.height + 'px';
  const list = card.querySelector('.rows');
  if (!list) return;
  if (plan.columns === 1 && !plan.widths) return;
  const tabs = new Map([...list.children].map(row => [row.dataset.id, row]));
  if (plan.widths) {
    if (compact) return;
    // 固定标签宽度不一，暂留原宽度，避免将相邻标签的 × 推到指针下。
    plan.slots.forEach((id, i) => {
      if (tabs.has(id)) list.append(tabs.get(id));
      else {
        const space = el('span', 'pin-space');
        space.style.width = plan.widths[i] + 'px';
        space.setAttribute('aria-hidden', 'true');
        list.append(space);
      }
    });
    return;
  }
  plan.slots = placeRows(plan.slots, [...tabs.keys()], plan.columns, compact);
  plan.slots.forEach((id, i) => {
    const row = tabs.get(id);
    if (!compact) row.style.gridArea = (1 + Math.floor(i / plan.columns)) + ' / ' + (1 + i % plan.columns);
    list.append(row);
  });
}

function placeholder(plan) {
  const node = el('div', 'close-slot pending' + (plan.wide ? ' wide' : ''), icon('check'),
    el('span', 'truncate', plan.title), el('span', '', t('closed')));
  node.style.height = plan.height + 'px';
  node.setAttribute('aria-hidden', 'true');
  return node;
}

function arrange(board, grids, compact, view) {
  const current = new Map([...board.querySelectorAll('.blocks')].map(grid => [grid.dataset.window, grid]));
  let anchor = null;
  for (const plan of grids) {
    let grid = current.get(plan.id);
    if (!grid) {
      if (compact) continue;
      grid = el('div', 'blocks');
      if (anchor) anchor.after(grid);
      else board.prepend(grid);
    }
    // 清空一个窗口后，Chrome 的下一次快照可能连剩余窗口的标题也一起省去。
    if (!compact && plan.title && !grid.previousElementSibling?.matches('.window-heading')) {
      const label = el('div', 'window-heading', icon('window'), plan.title);
      label.setAttribute('aria-hidden', 'true');
      grid.before(label);
    }
    anchor = grid;
    const cards = new Map([...grid.children].map(card => [card.dataset.key, card]));
    if (compact) {
      const small = plan.cards.filter(c => !c.wide);
      const packed = placeRows(small, small.filter(c => cards.has(c.key)), plan.columns, true);
      let i = 0;
      plan.cards = plan.cards.map(c => c.wide ? c : packed[i++]).filter(c => c && cards.has(c.key));
    }
    for (const c of plan.cards) {
      const card = cards.get(c.key);
      if (card) fillCard(card, c, compact);
      grid.append(card || (c.placeholder ??= placeholder(c)));
    }
  }
  // 键盘顺序和 Shift 范围跟随面板；Chrome 标签条和恢复顺序不变。
  view.ordered = [...board.querySelectorAll('.tab-row')].map(row => view.data.get(row.dataset.id));
}

function measure(board, interrupted = false) {
  const rects = new Map();
  for (const card of board.querySelectorAll('.block')) {
    const box = card.getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight) continue;
    rects.set(card.dataset.key, box);
    for (const row of card.querySelectorAll('.tab-row')) {
      const rect = row.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > innerHeight) continue;
      if (interrupted) {
        // 连点时沿用尚未滑到位的图文位置，避免上一段动画瞬间跳到终点。
        const transform = getComputedStyle(row.querySelector('.favicon')).transform;
        if (transform !== 'none') rect.y += new DOMMatrix(transform).m42;
      }
      rects.set(row.dataset.id, rect);
    }
  }
  return rects;
}

// 在新布局上从旧位置滑入。局部补位只移动图文，× 和中键的命中区立即就位。
function slide(board, from, compact, motions) {
  const to = measure(board);
  let delay = 0;
  function animate(node, transform, duration, done) {
    const anim = node.animate([{ transform }, { transform: 'none' }],
      { duration: duration - delay, delay, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.24,1)' });
    motions.add(anim);
    anim.onfinish = anim.oncancel = () => {
      motions.delete(anim);
      done?.();
    };
  }
  function move(node, dx, dy, duration = SLIDE) {
    if (Math.abs(dx) + Math.abs(dy) < .5) return;
    animate(node, `translate(${dx}px, ${dy}px)`, duration);
  }
  for (const card of board.querySelectorAll('.block')) {
    const key = card.dataset.key;
    const a = from.get(key), b = to.get(key);
    if (!a || !b) continue;
    const x = a.left - b.left, y = a.top - b.top;
    // 先让上移的卡片离开原行，再向左展开末行，避免两张卡片的操作区相互遮挡。
    delay = compact && x > 0 && b.width > a.width ? 90 : 0;
    move(card, x, y);
    // 末行卡片可能横向铺开。只缩放背景，标题和按钮分别平移，文字不变形。
    if (compact && !card.matches('.pinned:not(.detail)') && (a.width !== b.width || a.height !== b.height)) {
      const surface = el('div', 'slide-surface');
      card.append(surface);
      card.classList.add('resizing');
      animate(surface, `scale(${a.width / b.width}, ${a.height / b.height})`, SLIDE, () => {
        card.classList.remove('resizing');
        surface.remove();
      });
      for (const control of card.querySelectorAll('.block-head > :not(.block-title)')) {
        move(control, a.width - b.width, 0);
      }
    }
    for (const row of card.querySelectorAll('.tab-row')) {
      const id = row.dataset.id;
      const before = from.get(id), after = to.get(id);
      if (!before || !after) continue;
      const dx = before.left - after.left - x, dy = before.top - after.top - y;
      if (compact) {
        move(row, dx, dy);
        if (before.width !== after.width) {
          for (const control of row.querySelectorAll('.row-close, .row-actions')) {
            move(control, before.width - after.width, 0);
          }
        }
      } else if (dx || dy) {
        for (const child of row.querySelector('.tab-main').children) {
          child.style.pointerEvents = 'none';
          animate(child, `translate(${dx}px, ${dy}px)`, REFILL, () => { child.style.pointerEvents = ''; });
        }
      }
    }
  }
}

export function closeLayout(board, redraw, blocked) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const hover = matchMedia('(hover: hover)');
  const motions = new Set();
  let grids, expected, timer, deadline, held = false;

  function reset() {
    clearTimeout(timer);
    held = false;
    grids = expected = null;
    for (const motion of motions) motion.cancel();
    motions.clear();
  }

  function settle() {
    if (!held || blocked()) return;
    if (hover.matches && board.querySelector('.row-close:hover, .close-block:hover, .row-actions:hover')) return;
    held = false;
    redraw('compact');
  }

  function schedule(grace = 0) {
    if (!held) return;
    clearTimeout(timer);
    const now = performance.now();
    deadline = Math.max(deadline, now + grace);
    timer = setTimeout(settle, deadline - now);
  }

  function begin(view, closing) {
    if (!held) {
      grids = readBoard(board);
      held = true;
    }
    const removed = new Set(closing.map(t => t.id));
    expected = [];
    for (const [key, block] of view.blocks) {
      const ids = block.tabs.map(t => t.id).filter(id => !removed.has(id));
      if (ids.length) expected.push({ key, ids });
    }
    deadline = performance.now() + PAUSE;
    schedule();
  }

  function before(reason) {
    if (!reason) reset();
    if (!grids || reduced.matches || reason === 'refresh') return;
    const positions = measure(board, motions.size > 0);
    if (reason === 'compact') {
      for (const slot of board.querySelectorAll('.close-slot')) {
        const rect = slot.getBoundingClientRect();
        if (rect.bottom < 0 || rect.top > innerHeight) continue;
        const trail = slot.cloneNode(true);
        Object.assign(trail.style, { position: 'fixed', left: rect.x + 'px', top: rect.y + 'px', width: rect.width + 'px' });
        document.body.append(trail);
        const anim = trail.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.95)' }],
          { duration: REFILL, easing: 'ease-out' });
        anim.onfinish = anim.oncancel = () => trail.remove();
      }
    }
    for (const motion of motions) motion.cancel();
    motions.clear();
    return positions;
  }

  function after(view, from) {
    if (!grids) return;
    // 外部新开、移组、撤销或关闭被拒绝时，以新快照为准，不能重放过期的空位。
    const current = [...view.blocks.values()];
    if (!current.length || current.length !== expected.length || current.some(({ key, tabs }, i) =>
      key !== expected[i].key || tabs.length !== expected[i].ids.length ||
      tabs.some((t, j) => t.id !== expected[i].ids[j]))) {
      reset();
      return;
    }
    arrange(board, grids, !held, view);
    if (from) slide(board, from, !held, motions);
  }

  function pause() {
    for (const motion of motions) {
      // 单独 pause() 要到下一帧才停，快速移动的 × 此时可能已滑出按下点。
      const time = motion.currentTime;
      motion.pause();
      motion.currentTime = time;
    }
  }
  function resume() {
    for (const motion of motions) motion.play();
    schedule(AIM);
  }
  function confirm() {
    for (const slot of board.querySelectorAll('.close-slot.pending')) slot.classList.remove('pending');
    schedule();
  }
  const idle = () => schedule(AIM);
  board.addEventListener('pointermove', idle);
  board.addEventListener('pointerleave', idle);
  window.addEventListener('scroll', idle, { passive: true });
  window.addEventListener('resize', () => { if (grids) redraw(); });
  return { begin, before, after, pause, resume, confirm, idle, schedule, get moving() { return motions.size > 0; } };
}
