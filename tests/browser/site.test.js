import assert from 'node:assert/strict';
import test from 'node:test';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import axe from 'axe-core';

const base = 'https://cearl.cc/tab-out/';
test('bilingual site demo closes 3 + 2 sample tabs, reopens them and works without scripts', async t => {
  const b = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  t.after(() => b.close());
  const context = await b.newContext();
  const requests = [];
  await context.route('**/*', route => {
    const url = route.request().url();
    if (url === 'https://cearl.cc/metrics/site.js') {
      return route.fulfill({ contentType: 'text/javascript', body:
        'window.demoEvents = []; window.cearlMetrics = { track: name => window.demoEvents.push(name) };' });
    }
    if (!url.startsWith(base)) {
      requests.push(url);
      return route.abort();
    }
    const file = url.slice(base.length);
    return route.fulfill({ path: resolve('site', file + (url.endsWith('/') ? 'index.html' : '')) });
  });
  const p = await context.newPage();
  p.setDefaultTimeout(4000);
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  for (const [path,width] of [['',1440],['en/',375]]) {
    await p.setViewportSize({width,height:1080});
    await p.emulateMedia({ reducedMotion: path ? 'reduce' : 'no-preference' });
    await p.goto(base + path);
    const panel = p.locator('.panel').first();
    const count = p.locator('#total');
    const initial = Number(await count.textContent());
    const first = panel.locator('.entry:visible button').first();
    const point = await first.boundingBox();
    for (let i=0;i<3;i++) {
      assert.deepEqual(await first.boundingBox(),point);
      await p.mouse.click(point.x+15,point.y+15);
    }
    assert.equal(await panel.locator('.entry:visible').count(),2);
    await panel.locator('h2 button').click();
    await p.mouse.move(2,2);
    assert.equal(await count.textContent(),String(initial-5));
    await panel.waitFor({state:'hidden'});
    await p.locator('#reopen').press('Enter');
    assert.equal(await count.textContent(),String(initial));
    assert.deepEqual(await p.evaluate(() => window.demoEvents), ['demo_start', 'demo_complete', 'demo_reopen']);
    await first.press('Enter');
    assert.equal(await count.textContent(),String(initial-1));
    await p.locator('#again').click();
    await p.evaluate(axe.source);
    assert.deepEqual(await p.evaluate(async () => (await axe.run(document)).violations.map(v=>v.id)), []);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    await p.locator('.lang').click();
    assert.equal(p.url(), base + (path ? '' : 'en/'));
  }
  await p.route('**/demo.js',r=>r.abort());
  await p.goto(base);
  assert.ok(await p.locator('.fallback img').isVisible());
  assert.ok(await p.locator('.pitch .install').isVisible());
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
});
