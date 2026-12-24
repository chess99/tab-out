import { DASHBOARD, isDashboard, webURL } from './model.js';
import { ActionError, execute } from './operations.js';

const home = chrome.runtime.getURL(DASHBOARD);
let queue = Promise.resolve();

// 所有新标签页共用一个写入队列，避免多个窗口对 deferred 的读改写互相覆盖。
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!sender.tab || sender.id !== chrome.runtime.id || !isDashboard(sender.url, home)) return;
  const run = queue.then(() => execute(message, sender.tab));
  queue = run.catch(() => {});
  run.then(result => respond({ result }), error => respond({ error: error instanceof ActionError ? error.message : 'actionFailed' }));
  return true;
});

let badgePending = false;
function requestBadge() {
  if (badgePending) return;
  badgePending = true;
  setTimeout(async () => {
    badgePending = false;
    const tabs = await chrome.tabs.query({});
    const count = tabs.filter(t => !t.incognito && webURL(t.url)).length;
    await chrome.action.setBadgeText({ text: count ? String(count) : '' });
    await chrome.action.setBadgeBackgroundColor({ color: '#64594f' });
  }, 80);
}

chrome.runtime.onInstalled.addListener(requestBadge);
chrome.runtime.onStartup.addListener(requestBadge);
chrome.tabs.onCreated.addListener(requestBadge);
chrome.tabs.onRemoved.addListener(requestBadge);
chrome.tabs.onReplaced.addListener(requestBadge);
chrome.tabs.onUpdated.addListener((_, change) => {
  if (change.url) requestBadge();
});
requestBadge();

// 图标优先唤起本窗口的管理页，避免越打开越多。普通新标签页仍由 Chrome 创建。
chrome.action.onClicked.addListener(async tab => {
  const pages = await chrome.tabs.query({ windowId: tab.windowId });
  const current = pages.find(t => isDashboard(t.url, home) && !t.pendingUrl && t.active) ||
    pages.find(t => isDashboard(t.url, home) && !t.pendingUrl && t.groupId === -1);
  if (current) await chrome.tabs.update(current.id, { active: true });
  else await chrome.tabs.create({ windowId: tab.windowId, url: home });
});
