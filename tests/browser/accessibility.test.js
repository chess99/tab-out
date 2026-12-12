import test from 'node:test';
import assert from 'node:assert/strict';
import axe from 'axe-core';
import { setup, pages, action, groupCard } from './fixture.js';

test('keyboard review, clear grouping and automated accessibility across the main workflows', async t => {
  const f = await setup(t, { width: 1280, height: 800 });
  const p = f.page;
  const ids = await f.add([...pages('one','one','three','four','five','six'), { ...pages('pin')[0], pinned: true }]);
  const group = await f.group(ids.slice(0, 3), '调研', 'yellow');
  await f.api(() => chrome.storage.local.set({ deferred: [{ id: 'old', url: 'https://lab.test/guide', title: '参考' }] }));
  await f.show();
  await groupCard(p, group).waitFor();
  // 测试运行器只向隔离测试页加载检测器，扩展本身不包含第三方脚本。
  await p.evaluate(axe.source);
  const audit = async label => {
    const findings = await p.evaluate(async () => {
      const report = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      });
      return report.violations.map(check => [check.id, check.nodes.slice(0, 3).map(n => [n.target, n.failureSummary])]);
    });
    assert.deepEqual(findings, [], label);
  };
  await audit('dashboard');
  await p.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await audit('dark');
  await p.locator('#choose').click();
  await action(p, 'pick-all').click();
  await audit('selection');
  await action(p, 'save-picked').click();
  const review = p.locator('.review-tabs');
  await review.waitFor();
  assert.equal(await review.getByText('仅保存').count(), 1);
  assert.equal(await review.getByText(/调研 · lab.test/).count(), 3);
  await review.focus();
  await p.keyboard.press('End');
  await verifyScroll(review);
  await audit('review');
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  await p.locator('[data-route=duplicates]').click();
  await audit('duplicates');
  await p.locator('[data-route=saved]').click();
  await audit('saved');
  await p.locator('#keys').click();
  await audit('shortcuts');
});

async function verifyScroll(review) {
  await review.page().waitForFunction(() => document.querySelector('.review-tabs').scrollTop > 0);
}
