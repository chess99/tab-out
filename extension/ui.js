import { t } from './i18n.js';
const paths = {
  search: 'M19 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0zm-2.35 5.65L21 21',
  tabs: 'M4 8h16v12H4zM7 4h10',
  group: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  globe: 'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM2 12h20M12 2c-5.5 5.5-5.5 14.5 0 20 5.5-5.5 5.5-14.5 0-20Z',
  loose: 'M3 7V5a2 2 0 0 1 2-2h2m4 0h2m4 0h2a2 2 0 0 1 2 2v2m0 4v2m0 4v2a2 2 0 0 1-2 2h-2m-4 0h-2m-4 0H5a2 2 0 0 1-2-2v-2m0-4v-2',
  duplicate: 'M8 10a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2zM4 16a2 2 0 0 1-1-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 1',
  bookmark: 'M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4Z',
  select: 'M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10M8 11l4 4 9-10',
  move: 'M3 17V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM9 14h7m-3-3 3 3-3 3',
  edit: 'm14 5 5 5M4 20l5-1L21 7l-4-4L5 15Z',
  ungroup: 'M4 7h16v13H4zM8 3h8M8 13h8',
  close: 'm6 6 12 12M18 6 6 18',
  check: 'm5 12 4 4L19 6',
  plus: 'M12 5v14M5 12h14',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  back: 'M20 12H4m7-7-7 7 7 7',
  restore: 'M3 4v6h6M3.5 10a9 9 0 1 1 2 8',
  external: 'M6 18 18 6M7 6h11v11',
  pin: 'm14 3 7 7-3 1-4 4-1 4-8-8 4-1 4-4zM9 15l-6 6',
  volume: 'M3 9h4l5-5v16l-5-5H3ZM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  muted: 'M3 9h4l5-5v16l-5-5H3ZM16 9l6 6m0-6-6 6',
  window: 'M3 4h18v16H3ZM3 9h18',
  keyboard: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15h8',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  trash: 'M3 6h18m-12 0V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  archive: 'M3 4h18v5H3zM5 9v11h14V9m-9 4h4',
};

export const $ = selector => document.querySelector(selector);

// 外部标题、网址和组名只作为文本节点写入。
export function el(tag, className, ...content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...content.filter(value => value !== null && value !== undefined && value !== false));
  return node;
}

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon' + (name === 'more' ? ' dots' : ''));
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

export function button(action, label, symbol, className = 'button', text = true) {
  const node = el('button', className, symbol && icon(symbol), text && label);
  node.type = 'button';
  if (action) node.dataset.action = action;
  node.setAttribute('aria-label', label);
  if (!text) node.title = label;
  return node;
}

export const tool = (action, label, symbol, style = '') =>
  button(action, label, symbol, 'tool ' + style, false);

export function dot(color) {
  const node = el('span', 'group-dot');
  node.dataset.color = color || 'grey';
  return node;
}

export function favicon(tab) {
  const holder = el('span', 'favicon');
  holder.setAttribute('aria-hidden', 'true');
  const img = el('img');
  img.alt = '';
  img.width = 16;
  img.height = 16;
  img.loading = 'lazy';
  img.addEventListener('error', () => holder.replaceChildren(icon('globe')), { once: true });
  // 从 Chrome 已有的站点图标缓存读取。没有图标时不访问外部服务。
  const url = new URL(chrome.runtime.getURL('_favicon/'));
  url.searchParams.set('pageUrl', tab.url);
  url.searchParams.set('size', '32');
  img.src = tab.favIconUrl?.startsWith('data:image/') ? tab.favIconUrl : url.href;
  holder.append(img);
  return holder;
}

let notificationTimer;
export function notify(message, action, callback, avoidBottom = false) {
  clearTimeout(notificationTimer);
  const toast = $('#toast');
  toast.classList.toggle('above', avoidBottom);
  const hide = () => { toast.hidden = true; toast.replaceChildren(); };
  toast.replaceChildren(el('span', '', message));
  if (action) {
    const link = button(null, action, null, 'undo');
    link.onclick = () => { hide(); callback(); };
    toast.append(link);
  }
  const close = tool(null, t('dismissToast'), 'close');
  close.onclick = hide;
  toast.append(close);
  toast.hidden = false;
  notificationTimer = setTimeout(hide, action ? 12000 : 4200);
}

let menuTrigger;
export function closeMenu(restoreFocus = false) {
  const menu = $('#menu');
  if (menu.hidden) return;
  menu.hidden = true;
  menu.replaceChildren();
  if (menuTrigger) menuTrigger.setAttribute('aria-expanded', 'false');
  if (restoreFocus) menuTrigger?.focus({ preventScroll: true });
  menuTrigger = null;
  menu.dispatchEvent(new Event('close'));
}

export function openMenu(trigger, items) {
  if (menuTrigger === trigger) return closeMenu(true);
  closeMenu();
  const menu = $('#menu');
  menuTrigger = trigger;
  trigger.setAttribute('aria-expanded', 'true');
  for (const item of items) {
    if (!item) continue;
    const [label, symbol, fn, style] = item;
    const choice = button(null, label, symbol, style || '');
    choice.setAttribute('role', 'menuitem');
    choice.onclick = () => { closeMenu(true); fn(); };
    menu.append(choice);
  }
  menu.hidden = false;
  const box = trigger.getBoundingClientRect();
  const left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, box.right - menu.offsetWidth));
  menu.style.left = left + 'px';
  menu.style.top = (box.bottom + menu.offsetHeight + 12 < innerHeight ?
    box.bottom + 5 : Math.max(8, box.top - menu.offsetHeight - 5)) + 'px';
  menu.firstElementChild?.focus({ preventScroll: true });
}

document.addEventListener('pointerdown', event => {
  if (!$('#menu').contains(event.target) && !menuTrigger?.contains(event.target)) closeMenu();
}, true);
document.addEventListener('keydown', event => {
  if (!menuTrigger) return;
  if (event.key === 'Escape' || event.key === 'Tab') {
    event.stopPropagation();
    closeMenu(true);
    return;
  }
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
  event.preventDefault();
  const buttons = [...$('#menu').children];
  const delta = event.key === 'ArrowDown' ? 1 : -1;
  buttons[(buttons.indexOf(document.activeElement) + delta + buttons.length) % buttons.length].focus();
}, true);
window.addEventListener('resize', () => closeMenu());
window.addEventListener('scroll', () => closeMenu());
