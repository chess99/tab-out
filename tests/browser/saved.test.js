import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, verifyEventually, pages, at, action, groupCard, rowAction, holdClose } from './fixture.js';

test('save a group, restore its order and color, and never merge with its namesake', async t => {
  const f = await setup(t);
  const p = f.page;
  const entries = pages('first', 'second', 'third', 'first');
  const ids = await f.add(entries);
  const original = await f.group(ids.slice(0, 3), '收件箱', 'purple');
  const other = await f.group(ids.slice(3), '收件箱', 'purple');
  await f.show();
  await action(groupCard(p, original), 'menu').click();
  await p.getByRole('menuitem', { name: /保存到稍后看/ }).click();
  await p.locator('dialog .primary').click();
  await groupCard(p, original).waitFor({ state: 'detached' });
  assert.equal((await f.storage()).deferred.length, 3);
  assert.deepEqual((await f.groups()).map(g => g.id), [other]);
  await p.locator('[data-route=saved]').click();
  await p.locator('[data-action=open-batch]').click();
  await verifyEventually(async () => (await f.tabs()).filter(t => t.groupId !== -1).length, 4);
  const recreated = (await f.groups()).find(g => g.id !== other);
  assert.equal(recreated.title, '收件箱');
  assert.equal(recreated.color, 'purple');
  assert.deepEqual((await f.tabs()).filter(t => t.groupId === recreated.id).map(t => t.url),
    entries.slice(0, 3).map(e => e.url));
  assert.deepEqual((await f.tabs()).filter(t => t.groupId === other).map(t => t.id), [ids[3]]);
  await p.bringToFront();
  await p.locator('[data-action=open-batch]').click();
  await verifyEventually(async () => (await f.tabs()).find(t => t.active)?.groupId, recreated.id);
  assert.equal((await f.tabs()).filter(t => t.groupId !== -1).length, 4);
});

test('saving a single tab returns it to the same group and preserves old records through archive and undo', async t => {
  const f = await setup(t);
  const p = f.page;
  const [a, b] = await f.add(pages('first', 'second'));
  const id = await f.group([a, b], '测试', 'blue');
  const old = [
    { id: '123', title: '教程 <img src=x> "课件"', url: 'https://before.test/guide', savedAt: '2025-04-10T00:00:00Z' },
    { id: '124', title: '已阅读', url: 'https://before.test/archive', completed: true },
    { id: '125', title: '移除', url: 'https://before.test/hidden', dismissed: true },
  ];
  await f.api(deferred => chrome.storage.local.set({ deferred }), old);
  await f.show();
  await rowAction(p, b, 'save');
  await p.locator('#toast .undo').click();
  await p.getByText(old[0].title, { exact: true }).waitFor();
  assert.equal(await p.locator('img[src=x]').count(), 0);
  await rowAction(p, '123', 'archive');
  await p.locator('[data-mode=archive]').click();
  await at(p, '123').waitFor();
  assert.equal(await p.locator('.tab-row').count(), 2);
  await p.locator('#search').fill('教');
  assert.equal(await p.locator('.tab-row').count(), 1);
  await p.locator('#search').press('Escape');
  await rowAction(p, '123', 'unarchive');
  await p.locator('[data-mode=active]').click();
  await rowAction(p, '123', 'dismiss');
  await at(p, '123').waitFor({ state: 'detached' });
  assert.equal((await f.storage()).deferred.some(record => record.id === '123'), false);
  await p.locator('#toast .undo').click();
  await at(p, '123').waitFor();
  assert.equal(await at(p, '125').count(), 0);
  await p.getByRole('button', { name: '页面 second', exact: true }).click();
  await verifyEventually(async () => (await f.tabs()).find(t => t.active)?.groupId, id);
  assert.equal((await f.tabs()).filter(t => t.groupId === id).length, 2);
});

test('failed storage leaves the page open and quick concurrent saves cannot overwrite each other', async t => {
  const f = await setup(t);
  const p = f.page;
  const [a, b] = await f.add(pages('one', 'two'));
  await f.show();
  await f.api(() => {
    self.originalSet = chrome.storage.local.set.bind(chrome.storage.local);
    chrome.storage.local.set = () => Promise.reject(new Error('Test: quota exceeded'));
  });
  await rowAction(p, a, 'save');
  await p.getByText(/本机保存失败/).waitFor();
  assert.ok((await f.tabs()).some(t => t.id === a));
  assert.equal((await f.storage()).deferred, undefined);
  await f.api(() => { chrome.storage.local.set = self.originalSet; });
  const refs = (await f.tabs()).filter(t => t.id === a || t.id === b);
  const results = await p.evaluate(refs => Promise.all(refs.map(t => chrome.runtime.sendMessage({ cmd: 'save', refs: [t], preserve: [] }))), refs);
  assert.deepEqual(results.map(r => r.result?.count), [1, 1]);
  assert.deepEqual((await f.storage()).deferred.map(t => t.title).sort(), ['页面 one', '页面 two']);
  assert.equal((await f.tabs()).filter(t => t.id === a || t.id === b).length, 0);
});

test('a newly pinned tab stays open, even if it was selected before closing', async t => {
  const f = await setup(t);
  const p = f.page;
  const [a,b] = await f.add(pages('first', 'second'));
  await f.show();
  await p.locator('#choose').click();
  await p.locator('[data-action=pick-all]').click();
  const release = await holdClose(p);
  await p.locator('[data-action=close-picked]').click();
  await f.api(id => chrome.tabs.update(id, { pinned: true }), a);
  await release();
  await p.locator('#toast').getByText(/另有 1 个未关闭/).waitFor();
  const live = await f.tabs();
  assert.ok(live.find(t => t.id === a)?.pinned);
  assert.ok(!live.some(t => t.id === b));
});

test('group save preserves intentional identical URLs and restores them to a new group after restart', async t => {
  const f = await setup(t);
  const p = f.page;
  const ids = await f.add(pages('same','same','unique'));
  const original = await f.group(ids, '两个副本', 'cyan');
  await f.show();
  await action(groupCard(p, original), 'menu').click();
  await p.getByRole('menuitem', { name: /保存到稍后看/ }).click();
  await p.locator('dialog .primary').click();
  await p.locator('#toast .undo').click();
  const data = await f.storage();
  assert.equal(data.deferred.length, 3);
  await f.api(() => chrome.storage.session.clear());
  const live = await f.add(pages('other'));
  const other = await f.group(live, '两个副本', 'cyan');
  await p.locator('[data-action=open-batch]').click();
  await verifyEventually(async () => (await f.tabs()).filter(t => t.groupId !== -1).length, 4);
  const restored = (await f.groups()).find(g => g.id !== other);
  assert.deepEqual((await f.tabs()).filter(t => t.groupId === restored.id).map(t => t.url),
    pages('same','same','unique').map(row => row.url));
});

test('saving a protected tab does not close it or create a second entry when repeated', async t => {
  const f = await setup(t);
  const p = f.page;
  const [id] = await f.add([{ ...pages('fixed')[0], pinned: true }]);
  await f.show();
  await rowAction(p, id, 'save');
  await p.getByText(/保留 1 个原页/).waitFor();
  await rowAction(p, id, 'save');
  await verifyEventually(async () => (await f.storage()).deferred.length, 1);
  assert.equal((await f.tabs()).find(tab => tab.id === id).pinned, true);
});

test('a saved page returns to its place even after the original group moves along the strip', async t => {
  const f = await setup(t);
  const p = f.page;
  const [first, middle, last] = await f.add(pages('begin','middle','end','unrelated'));
  const group = await f.group([first, middle, last], '移动过的组', 'green');
  await f.show();
  await rowAction(p, first, 'save');
  await p.locator('#toast .undo').click();
  await f.api(group => chrome.tabGroups.move(group, { index: -1 }), group);
  await p.getByRole('button', { name: '页面 begin', exact: true }).click();
  await verifyEventually(async () => (await f.tabs()).filter(t => t.groupId === group).map(t => t.url),
    pages('begin', 'middle', 'end').map(item => item.url));
});
