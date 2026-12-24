import assert from 'node:assert/strict';
import test from 'node:test';
import { action, at, groupCard, holdClose, pages, setup, verifyEventually } from './fixture.js';

async function hitPoint(button) {
  const box = await button.boundingBox();
  assert.ok(box && box.width >= 24 && box.height >= 24);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function checkVisibleClose(p) {
  const failed = await p.locator('.tab-row').evaluateAll(rows => rows.filter(row => {
    const close = row.querySelector('[data-action="close"]');
    if (!close) return true;
    const rect = close.getBoundingClientRect();
    const style = getComputedStyle(close);
    return style.visibility !== 'visible' || style.opacity !== '1' || style.pointerEvents === 'none' ||
      rect.width < 24 || rect.height < 24 || !close.contains(document.elementFromPoint(
        rect.left + rect.width / 2, rect.top + rect.height / 2));
  }).length);
  assert.equal(failed, 0, 'all visible rows expose a directly clickable × before hover');
}

test('a four-page website exposes one-tap close for three, including when folded', async t => {
  const f = await setup(t);
  const p = f.page;
  const tabs = ['usage', 'study', 'one', 'info'].map((name, i) => ({
    url: 'https://gemini.google.com/app/' + name, title: '对话 ' + name, pinned: i === 0,
  }));
  const ids = await f.add(tabs);
  await f.show();
  const site = p.locator('.block.site');
  const close = action(site, 'close-block');
  await close.waitFor();
  await p.mouse.move(2, 2);
  await checkVisibleClose(p);
  assert.equal(await close.textContent(), '关闭 3 个');
  await action(site, 'fold').click();
  assert.equal(await site.locator('.tab-row').count(), 0);
  await close.click();
  await p.getByText('已关闭 3 个标签页').waitFor();
  assert.equal(await p.locator('dialog[open],#menu:not([hidden])').count(), 0);
  assert.deepEqual((await f.tabs()).filter(t => ids.includes(t.id)).map(t => t.id), [ids[0]]);
  await p.locator('#toast .undo').click();
  await verifyEventually(async () => (await f.tabs()).filter(t => t.url.startsWith('https://gemini.')).map(t => t.url),
    tabs.map(t => t.url));
});

test('mouse stays on the next × while a site count drops below a neighbour and then to one', async t => {
  const f = await setup(t);
  const p = f.page;
  const list = [...pages('a', 'b', 'c', 'd'), ...pages('1', '2', '3').map(entry =>
    ({ ...entry, url: entry.url.replace('lab.', 'other.') }))];
  const ids = await f.add(list);
  await f.show();
  const first = action(at(p, ids[0]), 'close');
  const point = await hitPoint(first);
  await at(p, ids[0]).hover();
  assert.deepEqual(await hitPoint(first), point, 'hover must not move the close target');
  const release = await holdClose(p);
  for (let i = 0; i < 4; i++) {
    assert.deepEqual(await hitPoint(action(at(p, ids[i]), 'close')), point);
    await p.mouse.click(point.x, point.y);
  }
  assert.equal(await p.locator('.tab-row').count(), 3);
  assert.equal((await f.tabs()).filter(t => ids.includes(t.id)).length, 7, 'test gate is still locked');
  await release();
  await p.getByText('已关闭 4 个标签页').waitFor();
  assert.deepEqual((await f.tabs()).filter(t => ids.includes(t.id)).map(t => t.id), ids.slice(4));
  await p.locator('#toast .undo').click();
  await verifyEventually(async () => (await f.tabs()).filter(t => t.url.startsWith('https:')).map(t => t.url),
    list.map(t => t.url));
});

test('middle click closes precisely the pointed tab without focusing it or stealing wheel scrolling', async t => {
  const f = await setup(t);
  const p = f.page;
  const [other, target, remaining] = await f.add(pages('same', 'same', 'last'));
  await f.group([other], '另一组', 'yellow');
  const group = await f.group([target, remaining], '这一组', 'blue');
  await f.show();
  const row = at(p, target);
  await row.waitFor();
  await checkVisibleClose(p);
  const active = (await f.tabs()).find(t => t.active).id;
  await p.evaluate(() => {
    window.mouseLog = [];
    for (const type of ['mousedown', 'auxclick', 'wheel']) window.addEventListener(type, e =>
      window.mouseLog.push([type, e.defaultPrevented]));
  });
  await row.hover();
  await p.mouse.wheel(0, 28);
  await p.waitForFunction(() => window.mouseLog.some(e => e[0] === 'wheel'));
  await row.locator('.row-title').click({ button: 'middle' });
  await p.getByText('已关闭 1 个标签页').waitFor();
  const current = await f.tabs();
  assert.ok(current.some(t => t.id === other));
  assert.ok(!current.some(t => t.id === target));
  assert.equal(current.find(t => t.active).id, active);
  assert.equal(current.find(t => t.id === remaining).groupId, group);
  const events = await p.evaluate(() => window.mouseLog);
  assert.deepEqual(events, [['wheel', false], ['mousedown', true], ['auxclick', true]]);
});

test('a group button closes all of its members, not other same-URL or same-name tabs, and restores in order', async t => {
  const f = await setup(t);
  const p = f.page;
  const entries = pages('a','b','c','d','e','f','g','h','a');
  const ids = await f.add(entries);
  const group = await f.group(ids.slice(0, 8), '今日', 'green');
  const other = await f.group(ids.slice(8), '今日', 'green');
  await f.show();
  const card = groupCard(p, group);
  await card.waitFor();
  assert.equal(await card.locator('.tab-row').count(), 6);
  assert.equal(await action(card, 'close-block').textContent(), '关闭 8 个');
  await action(card, 'close-block').click();
  await p.getByText('已关闭 8 个标签页').waitFor();
  assert.deepEqual((await f.groups()).map(g => g.id), [other]);
  await p.locator('#toast .undo').click();
  await p.getByText('已重新打开 8 个标签页').waitFor();
  const recreated = (await f.groups()).find(g => g.id !== other);
  assert.equal(recreated.title, '今日');
  assert.equal(recreated.color, 'green');
  assert.deepEqual((await f.tabs()).filter(t => t.groupId === recreated.id).map(t => t.url),
    entries.slice(0, 8).map(e => e.url));
});

test('search closes only matches, the window control keeps protected tabs, and saved records ignore middle click', async t => {
  const f = await setup(t);
  const p = f.page;
  const [pin, one, two, three] = await f.add([{...pages('pin')[0],pinned:true}, ...pages('abc1','abc2','other')]);
  await f.api(() => chrome.storage.local.set({ deferred: [{id:'saved',url:'https://lab.test/saved',title:'留存'}] }));
  await f.show();
  await p.locator('#search').fill('abc');
  const sweep = p.locator('#sweep');
  await sweep.waitFor();
  assert.equal(await sweep.textContent(), '关闭匹配的 2 个');
  await sweep.click();
  await p.getByText('已关闭 2 个标签页').waitFor();
  assert.deepEqual((await f.tabs()).filter(t => [pin, one, two, three].includes(t.id)).map(t => t.id), [pin, three]);
  await p.locator('#search').press('Escape');
  assert.equal(await sweep.textContent(), '关闭全部 1 个');
  await sweep.click();
  await verifyEventually(async () => (await f.tabs()).some(t => t.id === three), false);
  assert.ok((await f.tabs()).some(t => t.id === pin));
  await p.locator('[data-route=saved]').click();
  await at(p, 'saved').click({ button: 'middle' });
  assert.equal(await action(at(p, 'saved'), 'close').count(), 0);
  assert.equal((await f.storage()).deferred.length, 1);
});

test('a successful close produces a real Web Audio signal and a bounded, temporary burst with opt-outs', async t => {
  const f = await setup(t);
  const p = f.page;
  const [one, two, three] = await f.add(pages('one','two','three'));
  await f.show();
  await p.evaluate(() => {
    const original = AudioContext.prototype.createGain;
    window.played = 0;
    window.peak = 0;
    AudioContext.prototype.createGain = function () {
      window.played++;
      const gain = original.call(this);
      const analyser = this.createAnalyser();
      gain.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let frames = 0;
      const measure = () => {
        analyser.getFloatTimeDomainData(samples);
        window.peak = Math.max(window.peak, ...samples);
        if (++frames < 20) requestAnimationFrame(measure);
      };
      requestAnimationFrame(measure);
      return gain;
    };
  });
  await action(at(p, one), 'close').click();
  await p.locator('.confetti').waitFor({state:'attached'});
  assert.equal(await p.locator('.confetti i').count(), 17);
  await p.waitForFunction(() => window.peak > 0.0001);
  await p.locator('.confetti').waitFor({state:'detached'});
  await p.locator('#sound').click();
  await verifyEventually(async () => (await f.storage()).closeSound, false);
  await action(at(p, two), 'close').click();
  await p.locator('.confetti').waitFor({state:'attached'});
  assert.equal(await p.evaluate(() => window.played), 1);
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.reload();
  await p.locator('#sound[aria-pressed=false]').waitFor();
  await at(p, three).click({button:'middle'});
  await p.getByText('已关闭 1 个标签页').waitFor();
  assert.equal(await p.locator('.confetti,.close-flash').count(), 0);
});

test('a refresh between press and release cannot replace a close control or lose keyboard focus', async t => {
  // 单列连续关闭四页，跨列时只允许同列的下一页接住点击。
  const f = await setup(t, { width: 540 });
  const p = f.page;
  const ids = await f.add(pages('a','b','c','d','e','f'));
  await f.show();
  const first = action(at(p, ids[0]), 'close');
  const { x, y } = await hitPoint(first);
  await p.mouse.move(x, y);
  for (let i = 0; i < 4; i++) {
    await p.mouse.down();
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    // 跨过扩展的 65ms 刷新合并周期，模拟用户按住鼠标时收到窗口变更。
    await p.waitForTimeout(110);
    await p.mouse.up();
  }
  await p.getByText('已关闭 4 个标签页').waitFor();
  assert.deepEqual((await f.tabs()).filter(t => ids.includes(t.id)).map(t => t.id), ids.slice(4));
  const current = action(at(p, ids[4]), 'close');
  await current.focus();
  await p.keyboard.press('Enter');
  await p.getByText('已关闭 5 个标签页').waitFor();
  assert.ok(await action(at(p, ids[5]), 'close').evaluate(el => document.activeElement === el));
});

test('rapid clicks refill only the current column and stop at its end, including after a refresh', async t => {
  const f = await setup(t, { width: 1430 });
  const p = f.page;
  const ids = await f.add(pages('a','b','c','d','e','f','g','h','i'));
  await f.api(() => chrome.storage.local.set({ viewMode: 'group' }));
  await f.show();
  const close = i => action(at(p, ids[i]), 'close');
  const point = await hitPoint(close(0));
  const other = await hitPoint(close(1));
  assert.equal((await hitPoint(close(3))).x, point.x);
  assert.notEqual(other.x, point.x);
  for (const i of [0, 3, 6]) {
    assert.deepEqual(await hitPoint(close(i)), point);
    assert.deepEqual(await hitPoint(close(1)), other);
    await p.mouse.click(point.x, point.y);
    await at(p, ids[i]).waitFor({ state: 'detached' });
    if (i === 0) {
      await p.getByText('已关闭 1 个标签页').waitFor();
      await p.waitForTimeout(250);
    }
  }
  // 同一列清空后，下一击不应落到隔壁列的标签上。
  await p.mouse.click(point.x, point.y);
  await p.getByText('已关闭 3 个标签页').waitFor();
  assert.deepEqual(await hitPoint(close(1)), other);
  assert.deepEqual((await f.tabs()).filter(t => ids.includes(t.id)).map(t => t.id), ids.filter((_, i) => i % 3));
  await p.mouse.move(2, 2);
  await p.waitForFunction(() => document.querySelector('.loose').style.minHeight === '');
  await verifyEventually(async () => (await hitPoint(close(1))).y, other.y);
  await p.locator('#toast .undo').click();
  await verifyEventually(async () => (await f.tabs()).filter(t => t.url.startsWith('https:')).map(t => t.url),
    pages('a','b','c','d','e','f','g','h','i').map(t => t.url));
});

test('a closed group holds its space while aiming, then the group underneath slides into it', async t => {
  const f = await setup(t, { width: 1150 });
  const p = f.page;
  const ids = await f.add(pages('a','b','c','d','e','f','g','h'));
  const groups = [];
  for (let i = 0; i < 4; i++) groups.push(await f.group(ids.slice(2*i, 2*i+2), '项目 ' + i, 'blue'));
  await f.show();
  const card = i => groupCard(p, groups[i]);
  const top = await card(0).boundingBox();
  const side = await card(1).boundingBox();
  const below = await card(2).boundingBox();
  assert.equal(top.x, below.x);
  assert.ok(below.y > top.y);
  const release = await holdClose(p);
  await action(card(0), 'close-block').click();
  const slot = p.locator('.close-slot');
  assert.deepEqual(await slot.boundingBox(), top);
  assert.equal(await slot.locator('button').count(), 0);
  assert.equal(await slot.locator('.icon').isVisible(), false);
  await action(card(1), 'close-block').hover();
  await release();
  await p.getByText('已关闭 2 个标签页').waitFor();
  await slot.locator('.icon').waitFor();
  await p.waitForTimeout(780);
  assert.deepEqual(await card(1).boundingBox(), side);
  assert.deepEqual(await card(2).boundingBox(), below);
  await p.mouse.move(1, 1);
  await p.waitForFunction(() => document.querySelectorAll('.block')[0]?.getAnimations().length);
  await slot.waitFor({ state: 'detached' });
  await verifyEventually(() => card(2).boundingBox(), top);
  assert.deepEqual(await card(1).boundingBox(), side);
  assert.equal(await p.locator('dialog[open]').count(), 0);
  await p.locator('#toast .undo').click();
  await p.getByText('已重新打开 2 个标签页').waitFor();
  await verifyEventually(() => p.locator('.block.group').count(), 4);
});

test('pressing a moving close target keeps it in place until release and closes exactly that tab', async t => {
  const f = await setup(t, { width: 920 });
  const p = f.page;
  const ids = await f.add(pages('a', 'b', 'c', 'd'));
  const groups = [];
  for (const id of ids) groups.push(await f.group([id], '项目 ' + id, 'green'));
  await f.show();
  await action(groupCard(p, groups[0]), 'close-block').click();
  await p.mouse.move(1, 1);
  // 放慢收拢动画，确定按下时按钮仍在移动。
  await p.waitForFunction(() => {
    const move = document.querySelector('.block')?.getAnimations()[0];
    if (!move) return false;
    for (const animation of document.querySelector('#board').getAnimations({ subtree: true })) {
      animation.playbackRate = .05;
    }
    return true;
  });
  const moving = action(at(p, ids[2]), 'close');
  const point = await hitPoint(moving);
  await p.mouse.move(point.x, point.y);
  await p.mouse.down();
  const pressed = await hitPoint(moving);
  await p.waitForTimeout(260);
  assert.deepEqual(await hitPoint(moving), pressed);
  await p.mouse.up();
  await at(p, ids[2]).waitFor({ state: 'detached' });
  await verifyEventually(async () => (await f.tabs()).filter(t => ids.includes(t.id)).map(t => t.id), [ids[1], ids[3]]);
});

test('pinned chips retain their slots, view changes cancel holds and reduced motion skips all slides', async t => {
  const f = await setup(t);
  const p = f.page;
  const [first, second] = await f.add(pages('one','two','three').map(entry => ({ ...entry, pinned: true })));
  await f.add(pages('loose'));
  await f.api(() => chrome.storage.local.set({ viewMode: 'group' }));
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await f.show();
  const point = await hitPoint(action(at(p, second), 'close'));
  await action(at(p, first), 'close').click();
  assert.deepEqual(await hitPoint(action(at(p, second), 'close')), point);
  await p.mouse.move(0, 0);
  await p.locator('.pin-space').waitFor({ state: 'detached' });
  assert.ok((await hitPoint(action(at(p, second), 'close'))).x < point.x);
  assert.equal(await p.evaluate(() => document.getAnimations().length), 0);
  await action(at(p, second), 'close').click();
  await p.locator('.pin-space').waitFor();
  await p.locator('[data-mode=domain]').click();
  assert.equal(await p.locator('.pin-space,.close-slot').count(), 0);
  assert.equal(await p.locator('.tab-row').count(), 2);
});

test('single click on the group detail toolbar keeps a sibling window intact', async t => {
  const f = await setup(t);
  const p = f.page;
  const ids = await f.add(pages('group1','group2','group3','outside'));
  const gid = await f.group(ids.slice(0,3), '工作', 'blue');
  const [other] = await Promise.all([
    f.api(() => chrome.windows.create({url:'about:blank',focused:false})), f.context.waitForEvent('page')
  ]);
  const [sibling] = await f.add(pages('group1'), other.id);
  await f.show();
  await p.locator('[data-group="' + gid + '"]').click();
  await action(p.locator('#heading'), 'close-block').click();
  await p.getByText('已关闭 3 个标签页').waitFor();
  await verifyEventually(async () => (await f.tabs()).filter(t=>ids.includes(t.id)).map(t=>t.id), [ids[3]]);
  assert.equal((await f.tabs()).find(t => t.id === sibling).windowId, other.id);
  assert.equal(await p.locator('#sweep').isVisible(), false);
  const before = await at(p, sibling).boundingBox();
  await action(p.locator('.window-heading').filter({hasText:'当前窗口'}), 'close-window-tabs').click();
  await verifyEventually(async () => (await f.tabs()).some(t => ids.includes(t.id)), false);
  await p.locator('#scope').waitFor({ state: 'hidden' });
  assert.deepEqual(await at(p, sibling).boundingBox(), before);
  assert.ok((await f.tabs()).some(t => t.id === sibling));
});

test('a stale quick close rolls back without a success burst or a replacement by URL', async t => {
  const f = await setup(t);
  const p = f.page;
  const [id, other] = await f.add(pages('same', 'same'));
  const group = await f.group([other], '保留', 'blue');
  await f.show();
  const release = await holdClose(p);
  await action(at(p, id), 'close').click();
  await f.api(({id,group}) => chrome.tabs.group({tabIds:[id],groupId:group}), {id,group});
  await release();
  await p.getByText(/已变化/).waitFor();
  await at(groupCard(p,group),id).waitFor();
  assert.equal(await p.locator('.confetti').count(),0);
  assert.equal((await f.tabs()).filter(tab => tab.groupId===group).length,2);
});

test('a close near the bottom moves recovery away from the next click', async t => {
  const f = await setup(t, {width: 1120, height: 540});
  const p = f.page;
  const ids = await f.add(pages(...Array.from({length: 16}, (_, i) => 'tab-' + i)));
  await f.group(ids, '长列表', 'orange');
  await f.show();
  await p.locator('[data-route=group]').click();
  const close = action(at(p, ids[12]), 'close');
  await close.waitFor();
  await close.evaluate(button => button.scrollIntoView({block: 'end'}));
  const hit = await hitPoint(close);
  assert.ok(hit.y > 425);
  await p.mouse.click(hit.x, hit.y);
  await p.getByText('已关闭 1 个标签页').waitFor();
  const recovery = await p.locator('#toast').boundingBox();
  assert.ok(recovery.y + recovery.height < hit.y);
  assert.ok((await f.tabs()).some(tab => tab.id === ids[13]));
});
