import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { setup, pages, at, action, groupCard, verifyEventually } from './fixture.js';

test('the upstream local rule format still handles manual groups and landing pages', async t => {
  await mkdir('.cache', { recursive: true });
  const dir = await mkdtemp('.cache/config-');
  await cp('extension', dir, { recursive: true, filter: src => basename(src) !== 'config.local.js' });
  await writeFile(dir + '/config.local.js', `
    const LOCAL_CUSTOM_GROUPS = [{groupKey:'r', groupLabel:'资料库', hostname:'lab.test',pathPrefix:'/research'}];
    const LOCAL_LANDING_PAGE_PATTERNS = [{hostname:'lab.test',pathExact:['/start']}];
  `);
  const f = await setup(t, { dir });
  const [home, research, misc] = await f.add(pages('start', 'research1', 'other'));
  await f.show();
  const p = f.page;
  await p.locator('.block.custom').getByText('资料库').waitFor();
  assert.equal(await at(p.locator('.block.home'), home).count(), 1);
  assert.equal(await at(p.locator('.block.custom'), research).count(), 1);
  await action(p.locator('.block.custom'), 'menu').click();
  await p.getByRole('menuitem', { name: /关闭 1 个/ }).click();
  await p.locator('dialog .primary').click();
  await at(p, research).waitFor({ state: 'detached' });
  for (const id of [home, misc]) assert.ok((await f.tabs()).some(tab => tab.id === id));
});

test('only the changed title updates and same-name group choices expose their members', async t => {
  const f = await setup(t);
  const p = f.page;
  const ids = await f.add(pages('alpha','beta','delta'));
  const a = await f.group([ids[0]], '研究', 'blue');
  const b = await f.group([ids[1]], '研究', 'blue');
  await f.show();
  await groupCard(p, a).waitFor();
  const other = await at(p, ids[1]).elementHandle();
  const alpha = f.context.pages().find(page => page.url().endsWith('/alpha'));
  await alpha.evaluate(() => { document.title = '新标题'; });
  await at(p, ids[0]).getByText('新标题').waitFor();
  assert.equal(await other.evaluate(el => el.isConnected), true);
  await at(p, ids[2]).hover();
  await action(at(p, ids[2]), 'move').click();
  await p.locator('.option').filter({ hasText: '页面 beta' }).click();
  await verifyEventually(async () => (await f.tabs()).find(tab => tab.id === ids[2]).groupId, b);
});

test('small and large windows keep actions reachable, including dialogs and the multi-select bar', async t => {
  const f = await setup(t);
  const p = f.page;
  const ids = await f.add(pages('abc','cde','efg','ghi'));
  const id = await f.group(ids.slice(0, 2), '超长的原生标签组名称'.repeat(8), 'blue');
  await f.show();
  await groupCard(p, id).waitFor();
  for (const width of [320, 390, 524, 765, 912, 1330, 1680]) {
    await p.setViewportSize({ width, height: 740 });
    await p.emulateMedia({ colorScheme: width < 768 ? 'dark' : 'light', reducedMotion: 'reduce' });
    await p.locator('#choose').click();
    await p.locator('[data-action=pick-all]').click();
    const visible = await p.evaluate(() => {
      const elements = document.querySelectorAll('#tools button, #selection button, .block, .nav-item');
      return document.documentElement.scrollWidth <= innerWidth && [...elements].every(e => {
        const box = e.getBoundingClientRect();
        return box.left >= -1 && box.right <= innerWidth + 1;
      });
    });
    assert.equal(visible, true, 'width ' + width);
    await p.locator('[data-action=close-picked]').click();
    await p.locator('dialog[open]').waitFor();
    assert.equal(await p.locator('dialog').evaluate(el => el.scrollWidth <= el.clientWidth), true);
    await p.keyboard.press('Escape');
    await p.keyboard.press('Escape');
    await p.locator('#selection').waitFor({ state: 'hidden' });
  }
  assert.equal((await f.tabs()).filter(tab => ids.includes(tab.id)).length, 4);
});
