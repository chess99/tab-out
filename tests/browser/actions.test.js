import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, verifyEventually, pages, at, action, groupCard, rowAction } from './fixture.js';

const common = 'https://docs.test/spec';

test('focus, close and manually chosen dedup are exact even with a URL shared by multiple groups', async t => {
  const f = await setup(t);
  const p = f.page;
  const ids = await f.add(Array.from({ length: 5 }, () => ({ url: common, title: '共同文档' })));
  const a = await f.group(ids.slice(0, 2), 'A', 'blue');
  const b = await f.group(ids.slice(2, 4), 'B', 'orange', true);
  await f.show();
  await groupCard(p, b).locator('[data-action=fold]').click();
  await action(at(p, ids[3]), 'focus').click();
  await verifyEventually(async () => (await f.tabs()).find(tab => tab.active)?.id, ids[3]);
  assert.equal((await f.groups()).find(group => group.id === b).collapsed, false);
  await p.bringToFront();
  await rowAction(p, ids[2], 'close');
  await at(p, ids[2]).waitFor({ state: 'detached' });
  const live = await f.tabs();
  assert.ok(live.some(t => t.id === ids[0] && t.groupId === a));
  assert.ok(live.some(t => t.id === ids[3] && t.groupId === b));
  await p.locator('[data-route=duplicates]').click();
  const extra = p.locator('.alternative');
  const kept = Number(await extra.locator('..').getAttribute('data-id'));
  await extra.click();
  await p.locator('[data-action=clean]').click();
  await p.locator('dialog .primary').click();
  await p.locator('.empty').waitFor();
  const remaining = (await f.tabs()).filter(t => t.url === common);
  assert.deepEqual(remaining.map(t => t.id).sort(), [kept, ids[3], ids[4]].sort());
  await p.locator('#toast .undo').click();
  await verifyEventually(async () => (await f.tabs()).filter(t => t.groupId === a).length, 2);
});

test('closing a keeper during confirmation cancels cleanup instead of losing the last copy', async t => {
  const f = await setup(t);
  const p = f.page;
  const ids = await f.add(pages('one', 'one'));
  await f.show();
  await p.locator('[data-route=duplicates]').click();
  const keeper = Number(await p.locator('.keeper').locator('..').getAttribute('data-id'));
  await p.locator('[data-action=clean]').click();
  await f.api(id => chrome.tabs.remove(id), keeper);
  await p.locator('dialog .primary').click();
  await p.locator('#toast').getByText(/已变化/).waitFor();
  assert.ok((await f.tabs()).some(t => t.id === ids.find(id => id !== keeper)));
});

test('select, create a native group, edit its name and color, then move out without closing', async t => {
  const f = await setup(t);
  const p = f.page;
  const ids = await f.add(pages('a', 'b', 'c', 'd'));
  await f.show();
  await p.locator('#choose').click();
  await action(at(p, ids[0]), 'pick').click();
  await action(at(p, ids[2]), 'pick').click({ modifiers: ['Shift'] });
  assert.equal(await p.locator('.tab-row.selected').count(), 3);
  await p.locator('[data-action=move-picked]').click();
  await p.getByRole('button', { name: '新建标签组' }).click();
  await p.getByRole('textbox', { name: '标签组名称' }).fill('计划 A');
  await p.getByRole('radio', { name: '橙色' }).check();
  await p.locator('dialog .primary').click();
  await p.locator('.group .block-title').getByText('计划 A').waitFor();
  const [group] = await f.groups();
  assert.equal(group.color, 'orange');
  assert.deepEqual((await f.tabs()).filter(t => t.groupId === group.id).map(t => t.id), ids.slice(0, 3));
  await action(groupCard(p, group.id), 'menu').click();
  await p.getByRole('menuitem', { name: '编辑标签组' }).click();
  await p.locator('dialog .text-input').fill('临时计划');
  await p.getByRole('radio', { name: '绿色' }).check();
  await p.locator('dialog .primary').click();
  await p.locator('.group .block-title').getByText('临时计划').waitFor();
  assert.equal((await f.groups())[0].color, 'green');
  await action(groupCard(p, group.id), 'menu').click();
  await p.getByRole('menuitem', { name: /保留网页/ }).click();
  await p.locator('dialog .primary').click();
  await verifyEventually(async () => (await f.groups()).length, 0);
  assert.deepEqual((await f.tabs()).filter(t => ids.includes(t.id)).map(t => t.id).sort(), ids.sort());
});

test('external updates and a drag move preserve the underlying group and dashboard fold state', async t => {
  const f = await setup(t);
  const p = f.page;
  const ids = await f.add(pages('a', 'b', 'c'));
  const group = await f.group([ids[0]], '研究', 'blue');
  await f.show();
  const card = groupCard(p, group);
  await action(card, 'fold').click();
  assert.equal(await card.locator('.tab-row').count(), 0);
  assert.equal((await f.groups())[0].collapsed, false);
  await f.api(id => chrome.tabGroups.update(id, { color: 'yellow', title: '笔记' }), group);
  await card.getByText('笔记').waitFor();
  assert.equal(await card.locator('.tab-row').count(), 0);
  await at(p, ids[1]).dragTo(card);
  await verifyEventually(async () => (await f.tabs()).find(t => t.id === ids[1]).groupId, group);
  await action(card, 'fold').click();
  await at(p, ids[1]).waitFor();
  await at(p, ids[1]).dragTo(p.locator('#groups [data-drop="-1"]'));
  await verifyEventually(async () => (await f.tabs()).find(t => t.id === ids[1]).groupId, -1);
});

test('an exact site cleanup respects homepage exclusions, scope, new arrivals and fixed tabs', async t => {
  const f = await setup(t);
  const p = f.page;
  const site = n => ({ title: '文件 ' + n, url: 'https://github.com/' + n });
  const [pinned, home, a, b] = await f.add([{ ...site('pin'), pinned: true }, site(''), site('a'), site('b')]);
  await f.show();
  await action(p.locator('.block.site'), 'menu').click();
  await p.getByRole('menuitem', { name: /关闭 2 个/ }).click();
  await p.getByText(/受保护/).waitFor();
  const [newTab] = await f.add([site('late')]);
  await p.locator('dialog .primary').click();
  await verifyEventually(async () => (await f.tabs()).filter(t => [a, b].includes(t.id)).length, 0);
  const live = await f.tabs();
  for (const id of [home, pinned, newTab]) assert.ok(live.some(t => t.id === id));
});
