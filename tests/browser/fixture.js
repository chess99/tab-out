import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

export const pages = (...names) => names.map(id => ({ url: 'https://lab.test/' + id, title: '页面 ' + id }));
export const at = (page, id) => page.locator('.tab-row[data-id="' + id + '"]');
export const action = (node, name) => node.locator('[data-action="' + name + '"]');
export const groupCard = (page, groupId) => page.locator('.block[data-drop="' + groupId + '"]');

export async function rowAction(p, id, name) {
  const row = at(p, id);
  await row.hover();
  await action(row, name).click();
}

// 模拟点击后、后台收到请求前发生的浏览器变化，不依赖弹窗或固定的等待时间。
export async function holdClose(page) {
  await page.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    const gate = new Promise(resolve => { window.releaseClose = resolve; });
    chrome.runtime.sendMessage = async message => {
      if (message.cmd === 'close' || message.cmd === 'dedup') await gate;
      return send(message);
    };
  });
  return () => page.evaluate(() => window.releaseClose());
}

export async function verifyEventually(getter, expected) {
  const deadline = Date.now() + 5000;
  let value;
  do {
    value = await getter();
    if (JSON.stringify(value) === JSON.stringify(expected)) return;
    await new Promise(resolve => setTimeout(resolve, 35));
  } while (Date.now() < deadline);
  assert.deepEqual(value, expected);
}

export async function setup(t, config) {
  const f = await launchFixture(config);
  t.after(async () => {
    const { errors, requests } = f;
    await f.context.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
  });
  return f;
}

export async function launchFixture({ dir = 'extension', width = 1430, height = 900, locale = 'zh-CN' } = {}) {
  const path = resolve(dir);
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, locale, viewport: { width, height },
    // locale 只控制页面环境，扩展的本地化清单还需要设置浏览器语言。
    env: { ...process.env, LANG: locale.replace('-', '_') + '.UTF-8' },
    args: ['--lang=' + locale, '--enable-unsafe-extension-debugging', '--disable-extensions-except=' + path, '--load-extension=' + path,
      '--host-resolver-rules=MAP * ~NOTFOUND'],
  });
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 8000 });
  const base = new URL('.', worker.url()).href;
  const page = context.pages()[0];
  const errors = [];
  const requests = [];
  const fixtures = new Map();
  context.setDefaultTimeout(6000);
  context.on('weberror', event => errors.push(event.error().message));
  await context.route(/^https?:/, route => {
    const url = route.request().url().split('#')[0];
    const fixture = fixtures.get(url);
    if (!fixture) {
      requests.push(url);
      return route.abort();
    }
    const { title, color = '#235597', glyph = new URL(url).hostname[0].toUpperCase() } = fixture;
    const icon = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="8" fill="' + color + '"/><text x="16" y="24" fill="white" font-size="23" font-family="Arial" font-weight="bold" text-anchor="middle">' + glyph + '</text></svg>';
    return route.fulfill({
      contentType: 'text/html;charset=UTF-8',
      body: '<!doctype html><title>' + title.replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</title><link rel="icon" href="data:image/svg+xml,' + encodeURIComponent(icon) + '">',
    });
  });
  const api = (fn, arg) => worker.evaluate(fn, arg);
  const tabs = () => api(() => chrome.tabs.query({}));
  const groups = () => api(() => chrome.tabGroups.query({}));
  const storage = () => api(() => chrome.storage.local.get(null));
  const add = async (entries, windowId) => {
    const ids = [];
    for (const row of entries) {
      const { url, pinned = false } = row;
      fixtures.set(url.split('#')[0], row);
      // 从扩展直接打开网址时，首个请求会早于 Playwright 拦截器。
      const [tab, target] = await Promise.all([
        api(opts => chrome.tabs.create(opts), {
          url: 'about:blank', pinned, active: false, ...(windowId ? { windowId } : {}),
        }),
        context.waitForEvent('page'),
      ]);
      await target.goto(url);
      ids.push(tab.id);
    }
    return ids;
  };
  const group = (tabIds, title, color, collapsed = false) => api(async options => {
    const { tabIds, ...changes } = options;
    const id = await chrome.tabs.group({ tabIds });
    await chrome.tabGroups.update(id, changes);
    return id;
  }, { tabIds, title, color, collapsed });
  const show = async () => {
    await page.goto(base + 'index.html');
    await page.bringToFront();
  };
  return { context, page, worker, base, api, tabs, groups, storage, add, group, show, errors, requests };
}
