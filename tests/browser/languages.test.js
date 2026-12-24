import test from 'node:test';
import assert from 'node:assert/strict';
import { action, at, setup, verifyEventually } from './fixture.js';

test('English dashboard, native metadata, close protection, menus, counts and recovery', async t => {
  const f = await setup(t, { locale: 'en-US' });
  const p = f.page;
  const [pin, a, b] = await f.add(['Calendar', 'Docs', 'Research'].map((title, i) =>
    ({ title, url: 'https://lab.test/' + i, pinned: i === 0 })));
  await f.group([a,b], 'Travel', 'blue');
  await f.show();
  await at(p, pin).waitFor();
  assert.match(await p.getAttribute('html','lang'), /^en/);
  assert.match(await f.api(() => chrome.runtime.getManifest().name), /^Cearl Tab Out .*Close Tabs/);
  assert.equal(await p.locator('#sweep').textContent(), 'Close all 2');
  for (const width of [320,390,671,807,1240]) {
    await p.setViewportSize({ width, height: 780 });
    const btn = p.locator('#choose');
    const rect = await btn.boundingBox();
    await btn.click();
    assert.equal(await btn.textContent(), 'Cancel');
    assert.deepEqual(await btn.boundingBox(), rect);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await btn.click();
  }
  await p.locator('#keys').click();
  await p.getByRole('heading', { name:'Shortcuts' }).waitFor();
  await p.keyboard.press('Escape');
  await action(p.locator('.block.group'), 'menu').click();
  await p.getByRole('menuitem', {name:'Save for later…'}).click();
  await p.getByText('Saving will close 2 tabs.').waitFor();
  await p.keyboard.press('Escape');
  await action(at(p,a),'close').click();
  await p.getByText('Closed 1 tab').waitFor();
  await p.getByRole('button',{name:'Reopen', exact:true}).click();
  await p.getByText('Reopened 1 tab').waitFor();
  await action(at(p,pin),'close').click();
  await verifyEventually(async () => (await f.tabs()).some(t => t.id === pin), false);
  assert.ok((await f.tabs()).some(t=>t.id===b));
});
