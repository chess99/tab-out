// 所有动态值都用替换参数传入。标题和组名按纯文本处理。
export function t(key, ...values) {
  return chrome.i18n.getMessage(key, values.map(String));
}

export function qty(key, count, ...values) {
  return t(count === 1 ? key + 'One' : key, count, ...values);
}

export function localizePage() {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const node of document.querySelectorAll('[data-label]')) {
    node.setAttribute('aria-label', t(node.dataset.label));
  }
  for (const node of document.querySelectorAll('[data-text]')) {
    node.textContent = t(node.dataset.text);
  }
}
