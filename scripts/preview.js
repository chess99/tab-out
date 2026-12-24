// 从打包产物创建截图。标题、图标、页面和保留项全部来自临时测试配置。
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { unzipSync } from 'fflate';
import { action, at, launchFixture } from '../tests/browser/fixture.js';

const { version } = JSON.parse(await readFile('extension/manifest.json', 'utf8'));
const zipped = unzipSync(await readFile(`dist-pack/tab-out-${version}.zip`));
assert(!Object.hasOwn(zipped, 'config.local.js'));
const dir = resolve('.cache', 'smoke-' + version);
for (const [file, bytes] of Object.entries(zipped)) {
  const target = resolve(dir, file);
  assert(target.startsWith(dir + sep));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, bytes);
}

const example = [
  ['mail.google.com/mail/u/0/#inbox', '收件箱', 'Inbox', '#d43e30', 'M'],
  ['calendar.google.com/calendar', '工作日历', 'Work calendar', '#3373d3', '日'],
  ['music.163.com/', '云音乐', 'Music', '#db2d32', '♪'],
  ['figma.com/design/1', '工作台 · 第一版交互稿', 'Dashboard wireframes', '#8454bf', 'F'],
  ['docs.google.com/document/d/42', '可用性测试记录', 'Usability research notes', '#3170d3', 'D'],
  ['dribbble.com/search/print', 'Typography for print', 'Typography for print', '#cf4683', 'D'],
  ['docs.google.com/document/d/42', '可用性测试记录', 'Usability research notes', '#3170d3', 'D'],
  ['www.google.com/maps/kyoto', '京都站周边', 'Kyoto Station', '#269960', 'M'],
  ['www.airbnb.com/rooms/42', '鸭川旁的町屋', 'A townhouse by the river', '#dc425a', 'A'],
  ['docs.google.com/spreadsheets/d/3', '关西行程与预算', 'Trip itinerary and budget', '#249865', 'S'],
  ['www.japan.travel/en/', '京都的四季 · 日本旅行', 'Japan Travel · Kyoto', '#b23529', 'J'],
  ['github.com/team/design-system', 'Design system · Components', 'Design system · Components', '#27262c', 'G'],
  ['developer.mozilla.org/zh-CN/docs/Web/CSS', 'CSS 容器查询 · MDN', 'CSS container queries · MDN', '#303238', 'M'],
  ['localhost:5173/preview', '本地预览 · 首页', 'Local preview', '#7052d8', 'V'],
  ['github.com/team/design-system/pull/88', '合并请求 #88 · 导航栏样式', 'Pull request #88 · Navigation', '#27262c', 'G'],
  ['www.youtube.com/watch?v=21', '从晨雾到日落 · 胶片摄影', 'Kyoto in the morning', '#ef3024', '▶'],
  ['sspai.com/post/182', '把日常写进一本小志', 'A weekend zine', '#cf3339', '少'],
  ['www.notion.so/ideas', '阅读与灵感收集', 'Reading list', '#202226', 'N'],
  ['sspai.com/post/182', '把日常写进一本小志', 'A weekend zine', '#cf3339', '少'],
  ['developer.chrome.com/docs/extensions/', 'Chrome Extensions', 'Chrome Extensions', '#2c72cf', 'C'],
  ['github.com/team/design-system', 'Design system · Components', 'Design system · Components', '#27262c', 'G'],
  ['www.youtube.com/watch?v=88', 'Tokyo Jazz · Live Sessions', 'Tokyo Jazz · Live Sessions', '#ef3024', '▶'],
  ['www.figma.com/community', '设计资源与模板', 'Design templates', '#8454bf', 'F'],
  ['developer.chrome.com/docs/extensions/', 'Chrome Extensions', 'Chrome Extensions', '#2c72cf', 'C'],
];

for (const locale of ['zh-CN', 'en-US']) {
  const en = locale === 'en-US';
  const output = 'docs/screenshots' + (en ? '/en' : '');
  const fixture = await launchFixture({ dir, locale, width: 1280, height: 800 });
  const p = fixture.page;
  try {
    const ids = await fixture.add(example.map(([path, title, english, color, glyph], index) => ({
      url: (path.startsWith('localhost') ? 'http://' : 'https://') + path,
      title: en ? english : title, color, glyph: en && glyph === '日' ? 'C' : en && glyph === '少' ? 'Z' : glyph, pinned: index < 3,
    })));
    await fixture.group(ids.slice(3, 7), en ? 'Design research' : '设计调研', 'purple');
    await fixture.group(ids.slice(7, 11), en ? 'Kyoto trip' : '京都旅行', 'orange');
    await fixture.group(ids.slice(11, 15), en ? 'Development' : '开发工作台', 'blue');
    await fixture.api(en => chrome.storage.local.set({ deferred: [
      { id: 's1', url: 'https://developer.mozilla.org/', title: en ? 'Web documentation' : 'Web 技术文档' },
      { id: 's2', url: 'https://docs.google.com/document/d/1', title: en ? 'Interview outline' : '采访提纲' },
      { id: 's3', url: 'https://www.japan.travel/', title: en ? 'Kansai hiking trails' : '关西徒步路线' },
    ] }), en);
    await p.goto('chrome://newtab/');
    await p.locator('#board[aria-busy=false]').waitFor();
    assert.equal(await p.locator('.tab-row').count(), ids.length);
    assert.equal(await p.locator('[data-route=duplicates] .count').textContent(), '3');
    assert.equal(await fixture.api(() => chrome.runtime.getManifest().version), version);
    assert.equal(await p.locator('#choose').textContent(), en ? 'Select' : '多选');
    await mkdir(output, { recursive: true });
    const shoot = async name => {
      await p.mouse.move(1, 1);
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: output + '/' + name + '.png', animations: 'disabled' });
    };
    await shoot('groups');
    await p.locator('[data-mode=domain]').click();
    await p.emulateMedia({ colorScheme: 'dark' });
    await shoot('sites');
    await p.emulateMedia({ colorScheme: 'light' });
    await p.locator('[data-route=duplicates]').click();
    await shoot('duplicates');
    await p.locator('[data-route=all]').click();
    await p.locator('[data-mode=group]').click();
    await p.locator('#choose').click();
    await action(at(p, ids[15]), 'pick').click();
    await action(at(p, ids[16]), 'pick').click();
    await p.locator('[data-action=move-picked]').click();
    await p.locator('.group-options').waitFor();
    await shoot('move');
    await p.keyboard.press('Escape');
    await p.keyboard.press('Escape');
    await p.locator('[data-route=saved]').click();
    await shoot('saved');
    assert.deepEqual(fixture.errors, []);
    assert.deepEqual(fixture.requests, []);
    console.log('Verified extension archive, screenshots generated for version', version, locale);
  } finally {
    await fixture.context.close();
  }
}
