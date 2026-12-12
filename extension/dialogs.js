import { address, displayTitle, GROUP_COLORS, groupBy, groupTitle, NO_GROUP, protection, windowName } from './model.js';
import { $, button, dot, el, favicon, icon, tool } from './ui.js';

function modal(title, content, accept, { danger, value = () => true, focus } = {}) {
  const dialog = $('#dialog');
  const form = el('form');
  const heading = el('h2', '', title);
  heading.id = 'dialog-title';
  const dismiss = tool(null, '关闭', 'close');
  const header = el('header', 'dialog-header', heading, dismiss);
  const actions = el('div', 'dialog-actions');
  form.append(header, content);
  if (accept) {
    const cancel = button(null, '取消', null, 'button quiet');
    cancel.onclick = () => dialog.close();
    const submit = button(null, accept, null, 'button primary' + (danger ? ' destructive' : ''));
    submit.type = 'submit';
    actions.append(cancel, submit);
    form.append(actions);
  }
  dialog.replaceChildren(form);
  return new Promise(resolve => {
    let result;
    dialog.onclose = () => {
      dialog.replaceChildren();
      dialog.onclose = null;
      resolve(result);
    };
    dialog.onclick = e => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom) dialog.close();
    };
    dismiss.onclick = () => dialog.close();
    form.onsubmit = event => {
      event.preventDefault();
      result = value();
      dialog.close();
    };
    dialog.showModal();
    (focus || actions.firstElementChild || dismiss).focus();
  });
}

export function confirmTabs(snapshot, { title, tabs, note, accept, danger = false, saving = false }) {
  const list = el('ul', 'review-tabs');
  list.tabIndex = 0;
  list.setAttribute('aria-label', '本次操作涉及的标签页');
  for (const tab of tabs) {
    const group = snapshot.groups.get(tab.groupId);
    const details = [
      snapshot.windowIds.length > 1 && windowName(snapshot, tab.windowId),
      group && groupTitle(group),
      address(tab.url),
    ].filter(Boolean).join(' · ');
    const meta = el('small', 'truncate', group && dot(group.color), details);
    const label = el('span', 'review-label', el('span', 'truncate', displayTitle(tab)), meta);
    label.title = tab.url;
    const keep = saving && protection(tab) ? el('span', 'keeper', '仅保存') : null;
    list.append(el('li', '', favicon(tab), label, keep));
  }
  const body = el('div', 'review', note && el('p', 'dialog-note', note), list);
  return modal(title, body, accept, { danger });
}

const names = ['灰色', '蓝色', '红色', '黄色', '绿色', '粉色', '紫色', '青色', '橙色'];

function editor(group, initial = '') {
  const input = el('input', 'text-input');
  input.placeholder = '标签组名称';
  input.setAttribute('aria-label', '标签组名称');
  input.value = group?.title || initial;
  input.maxLength = 128;
  const colors = el('div', 'colors');
  colors.setAttribute('role', 'radiogroup');
  colors.setAttribute('aria-label', '标签组颜色');
  GROUP_COLORS.forEach((color, i) => {
    const radio = el('input');
    radio.type = 'radio';
    radio.name = 'color';
    radio.value = color;
    radio.setAttribute('aria-label', names[i]);
    radio.checked = color === (group?.color || 'blue');
    const label = el('label', '', radio, dot(color), icon('check'));
    label.title = names[i];
    colors.append(label);
  });
  const body = el('div', 'group-editor', input, colors);
  const value = () => ({ title: input.value.trim(), color: colors.querySelector(':checked').value });
  return { input, body, value };
}

export function editGroup(group) {
  const { input, body, value } = editor(group);
  return modal('编辑标签组', body, '保存', { focus: input, value });
}

export async function chooseGroup(tabs, groups) {
  const title = tabs.length === 1 ? '移至标签组' : `移动 ${tabs.length} 个标签页`;
  const options = el('div', 'group-options');
  const choices = [...groups.values()].filter(g =>
    !g.missing && g.windowId === tabs[0].windowId && tabs.some(t => t.groupId !== g.id));
  let target;
  function addOption(id, label, symbol, detail) {
    const choice = button(null, label, null, 'option');
    const text = el('span', 'truncate', label);
    if (detail) {
      text.append(el('small', 'truncate', detail));
      choice.title = label + ' · ' + detail;
      choice.setAttribute('aria-label', choice.title);
    }
    choice.replaceChildren(symbol, text);
    choice.onclick = () => {
      target = id;
      $('#dialog').close();
    };
    options.append(choice);
  }
  addOption('new', '新建标签组', icon('plus'));
  const byTitle = groupBy(choices, groupTitle);
  for (const group of choices) {
    const name = groupTitle(group);
    const detail = (!group.title || byTitle.get(name).length > 1) && group.tabs?.length
      ? `${group.tabs.length} 个标签页 · ${displayTitle(group.tabs[0])}` : '';
    addOption(group.id, name, dot(group.color), detail);
  }
  if (tabs.some(t => t.groupId !== NO_GROUP)) addOption(NO_GROUP, '移出标签组', icon('ungroup'));
  await modal(title, options);
  if (target === 'new') {
    const { input, body, value } = editor(null);
    const create = await modal('新建标签组', body, '创建并移入', { focus: input, value });
    if (create) return { create };
  } else if (target !== undefined) return { target };
}

export function showHelp() {
  const list = el('div', 'shortcuts');
  for (const [label, keys] of [
    ['关闭指向的标签页', ['鼠标中键']],
    ['搜索当前列表', ['/']], ['选择搜索结果', ['↑', '↓']], ['打开选中的标签页', ['Enter']],
    ['多选标签页', [navigator.platform.includes('Mac') ? '⌘' : 'Ctrl', '点击']],
    ['连续选择', ['Shift', '点击']], ['多选时全选当前结果', [navigator.platform.includes('Mac') ? '⌘' : 'Ctrl', 'A']],
    ['返回或取消', ['Esc']],
  ]) list.append(el('div', '', label, el('span', '', ...keys.map(key => el('kbd', '', key)))));
  list.append(el('p', 'dialog-note', '也可以拖动标签页到同一窗口的标签组或“未分组”。'));
  const link = el('a', 'credit', 'Tab Out · Cearl · 原作 Zara Zhang', icon('external'));
  link.href = 'https://github.com/chess99/tab-out';
  link.target = '_blank';
  link.rel = 'noopener';
  list.append(link);
  return modal('快捷键', list);
}
