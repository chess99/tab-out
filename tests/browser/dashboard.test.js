import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, verifyEventually, pages, at, action, groupCard, rowAction } from './fixture.js';

test('Chrome new tab, toolbar, dashboard duplicates, web-only count and keyboard search', async t => {
  const f = await setup(t);
  const p = f.page;
  const [first, second] = await f.add(pages('apple', 'pear'));
  await p.goto('chrome://newtab/');
  await at(p, first).waitFor();
  assert.equal(await p.title(), 'Cearl Tab Out');
  assert.equal(await p.locator('[data-route=all] .count').textContent(), '2');
  assert.equal(await p.locator('#search').evaluate(e => document.activeElement === e), false);
  await verifyEventually(() => f.api(() => chrome.action.getBadgeText({})), '2');
  const extra = await f.context.newPage();
  await extra.goto(f.base + 'index.html');
  await p.bringToFront();
  await p.locator('[data-action=extras]').click();
  await verifyEventually(async () => f.context.pages().includes(extra), false);
  assert.equal(await p.locator('[data-route=all] .count').textContent(), '2');
  await p.keyboard.press('/');
  await p.keyboard.type('pear');
  await verifyEventually(() => p.locator('.tab-row').count(), 1);
  await p.keyboard.press('Enter');
  await verifyEventually(async () => (await f.tabs()).find(t => t.active)?.id, second);
  const client = await f.context.browser().newBrowserCDPSession();
  const { targetInfos } = await client.send('Target.getTargets', { filter: [{ type: 'tab' }] });
  const { targetId } = targetInfos.find(t => t.url.endsWith('/pear'));
  await client.send('Extensions.triggerAction', { id: new URL(f.base).host, targetId });
  await verifyEventually(async () => (await f.tabs()).find(t => t.active)?.url, 'chrome://newtab/');
  assert.equal((await f.tabs()).length, 3);
});

test('pinned tabs keep their positions and close targets when save appears at the wrap boundary', async t => {
  const f = await setup(t, { width: 1440 });
  const p = f.page;
  const titles = ['任务清单', '一条需要截断的很长很长的标签页标题', 'example.com', '文档中心', 'Sitemaps'];
  await f.add(titles.map((title, i) => ({ title, url: 'https://lab.test/' + i, pinned: true })));
  await f.api(() => chrome.storage.local.set({ viewMode: 'group' }));
  await f.show();
  const rows = p.locator('.pinned .tab-row');
  const last = rows.last();
  await last.waitFor();
  // 按实际字体测量，让最后一项刚好能放下。
  await last.evaluate(row => {
    const list = row.parentElement;
    const width = row.getBoundingClientRect().right - list.getBoundingClientRect().left;
    list.style.flex = '0 0 ' + Math.ceil(width) + 'px';
  });
  const layout = () => rows.evaluateAll(items => items.map(row => {
    const { x, y, width } = row.getBoundingClientRect();
    const title = row.querySelector('.row-title').getBoundingClientRect();
    return [x, y, width, title.x, title.width, row.querySelector('.row-close').getBoundingClientRect().x];
  }));
  const initial = await layout();
  assert.equal(new Set(initial.map(item => item[1])).size, 1);
  for (const row of await rows.all()) {
    await row.hover();
    assert.deepEqual(await layout(), initial);
  }
  const save = action(last, 'save');
  await save.hover();
  assert.deepEqual(await layout(), initial);
  await p.mouse.move(0, 0);
  await last.locator('.tab-main').focus();
  await p.keyboard.press('Tab');
  assert.ok(await save.evaluate(button => button.matches(':focus-visible')));
  assert.equal(await last.locator('.row-actions').evaluate(el => getComputedStyle(el).opacity), '1');
  assert.deepEqual(await layout(), initial);
});

test('switching views keeps one pinned strip with shared folding, search and protected counts', async t => {
  const f = await setup(t, { width: 1440 });
  const p = f.page;
  const pins = pages('a','b','c','d','e').map((entry, i) => ({
    ...entry, pinned: true, url: 'https://pin' + i + '.test/' + i,
  }));
  const regular = pages('one','two','three').map((entry, i) => ({
    ...entry, url: 'https://pin' + i + '.test/page',
  }));
  const ids = await f.add([...pins, ...regular, ...pages('doc1','doc2')]);
  await f.api(() => chrome.storage.local.set({ viewMode: 'group' }));
  await f.show();
  const strip = p.locator('.blocks > .pinned:first-child');
  await strip.waitFor();
  const positions = () => strip.locator('.tab-row').evaluateAll(rows => rows.map(row => {
    const { x, y, width } = row.getBoundingClientRect();
    return [row.dataset.id, x, y, width];
  }));
  const initial = await positions();
  assert.equal(initial.length, 5);
  await p.locator('[data-mode=domain]').click();
  assert.deepEqual(await positions(), initial);
  assert.equal(await p.locator('.tab-row').count(), ids.length);
  assert.equal(await p.locator('.block.loose .block-title .count').textContent(), '3');
  assert.equal(await action(p.locator('.block.loose'), 'close-block').textContent(), '关闭 3 个');
  assert.equal(await p.locator('#sweep').textContent(), '关闭全部 5 个');
  await action(strip, 'fold').click();
  await p.locator('[data-mode=group]').click();
  assert.equal(await action(strip, 'fold').getAttribute('aria-expanded'), 'false');
  await p.locator('[data-mode=domain]').click();
  await p.locator('#search').fill('pin0.test');
  await at(strip, ids[0]).waitFor();
  assert.equal(await p.locator('.tab-row').count(), 2);
  assert.equal(await p.locator('#sweep').textContent(), '关闭匹配的 1 个');
  await p.locator('#search').press('Escape');
  assert.equal(await action(strip, 'fold').getAttribute('aria-expanded'), 'false');
  await action(strip, 'fold').click();
  assert.deepEqual(await positions(), initial);
  await p.locator('#sweep').click();
  await p.getByText('已关闭 5 个标签页').waitFor();
  assert.deepEqual((await f.tabs()).filter(t => ids.includes(t.id)).map(t => t.id), ids.slice(0, 5));
  assert.deepEqual(await positions(), initial);
});

test('multiple windows separate duplicate sets and protect a lone tab during bulk close', async t => {
  const f = await setup(t);
  const p = f.page;
  const [local] = await f.add(pages('shared'));
  const [info] = await Promise.all([
    f.api(() => chrome.windows.create({ url: 'about:blank', focused: false })),
    f.context.waitForEvent('page'),
  ]);
  const [remote] = await f.add(pages('shared'), info.id);
  await f.api(id => chrome.tabs.remove(id), info.tabs[0].id);
  await f.show();
  await at(p, remote).waitFor();
  assert.equal(await p.locator('.window-heading').count(), 2);
  assert.equal(await p.locator('[data-route=duplicates] .count').textContent(), '0');
  await p.locator('#windows').selectOption(String(info.id));
  assert.equal(await at(p, local).count(), 0);
  assert.equal(await at(p, remote).count(), 1);
  await rowAction(p, remote, 'close');
  await p.getByText('这个窗口也会关闭。').waitFor();
  await p.keyboard.press('Escape');
  await p.locator('#windows').selectOption('');
  await p.locator('#choose').click();
  await p.locator('[data-action=pick-all]').click();
  assert.equal(await p.locator('[data-action=move-picked]').isDisabled(), true);
  await p.locator('[data-action=close-picked]').click();
  await at(p, local).waitFor({ state: 'detached' });
  await verifyEventually(async () => (await f.tabs()).some(t => t.id === local), false);
  assert.ok((await f.tabs()).some(t => t.id === remote));
});

test('literal tab and group names, live external changes, focus preservation and no outgoing requests', async t => {
  const f = await setup(t);
  const p = f.page;
  const [a] = await f.add([{ title: '<img src=x onerror=alert(1)> 天空 & "海"', url: 'https://unsafe.test/item' }]);
  const group = await f.group([a], '<button>研究</button>', 'red');
  await f.show();
  await groupCard(p, group).getByText('<button>研究</button>').waitFor();
  assert.equal(await at(p, a).getByText('<img src=x onerror=alert(1)> 天空 & "海"').count(), 1);
  assert.equal(await p.locator('img[src=x]').count(), 0);
  await p.locator('#search').fill('研究');
  const [b] = await f.add(pages('other'));
  await f.api(({ tab, groupId }) => chrome.tabs.group({ tabIds: [tab], groupId }), { tab: b, groupId: group });
  await at(p, b).waitFor();
  assert.equal(await p.locator('#search').inputValue(), '研究');
  assert.equal(await p.locator('#search').evaluate(node => document.activeElement === node), true);
  await p.locator('#search').fill('不存在');
  await p.getByText('没有匹配的标签页').waitFor();
  await p.locator('[data-action=clear-search]').click();
  await p.locator('[data-mode=domain]').click();
  await p.reload();
  await p.locator('[data-mode=domain][aria-pressed=true]').waitFor();
  assert.equal(await p.locator('.tab-row').count(), 2);
});

test('expanded groups survive tab changes and search reveals even folded results', async t => {
  const f = await setup(t);
  const p = f.page;
  const ids = await f.add(pages('1','2','3','4','5','6','7','8','9'));
  const id = await f.group(ids, '待处理', 'cyan');
  await f.show();
  const card = groupCard(p, id);
  await action(card, 'expand').click();
  assert.equal(await card.locator('.tab-row').count(), 9);
  await f.api(tab => chrome.tabs.remove(tab), ids[1]);
  await verifyEventually(() => card.locator('.tab-row').count(), 8);
  await action(card, 'fold').click();
  await p.locator('#search').fill('页面 9');
  assert.equal(await card.locator('.tab-row').count(), 1);
  await p.locator('#search').press('Escape');
  assert.equal(await card.locator('.tab-row').count(), 0);
  assert.equal((await f.groups())[0].collapsed, false);
});
