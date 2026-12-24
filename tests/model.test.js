import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  address, allowedTargets, buildSnapshot, canDeduplicate, displayTitle, duplicates, groupTitle,
  isDashboard, placeRows, protection, queryMatches, savedLists, sections, siteFor, tabRef, webURL,
} from '../extension/model.js';

// Node 中没有扩展宿主，使用打包用的中文词典验证模型生成的显示名称。
const messages = JSON.parse(await readFile(new URL('../extension/_locales/zh_CN/messages.json', import.meta.url), 'utf8'));
globalThis.chrome = { i18n: {
  getMessage: (key, args) => messages[key].message.replace(/\$arg(\d)\$/g, (_, i) => args[i - 1]),
} };

const home = 'chrome-extension://example/index.html';

test('English and Chinese messages cover the same keys and match the store materials', async () => {
  const en = JSON.parse(await readFile(new URL('../extension/_locales/en/messages.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(en).sort(), Object.keys(messages).sort());
  const listing = await readFile(new URL('../docs/store/README.md', import.meta.url), 'utf8');
  for (const bundle of [en, messages]) {
    const name = bundle.extensionName.message;
    const summary = bundle.extensionDescription.message;
    assert.ok(name.length <= 75 && summary.length <= 132);
    assert.ok(listing.includes(name) && listing.includes(summary));
    for (const {message, placeholders} of Object.values(bundle)) {
      assert.ok(message.trim());
      for (const [,key] of message.matchAll(/\$(arg\d)\$/g)) assert.ok(placeholders[key].content);
    }
  }
});
const url = 'https://docs.test/a?q=1#part';
const tab = (id, partial = {}) => ({ id, index: id, windowId: 1, groupId: -1, url, ...partial });

test('column refill preserves neighbours, uses newly revealed previews and packs only overflow', () => {
  const original = ['a','b','c','d','e','f'];
  const rest = original.slice(1);
  const held = placeRows(original, rest, 2, false);
  assert.deepEqual([...held], ['c','b','e','d',undefined,'f']);
  assert.deepEqual(placeRows(held, rest, 2, true), ['c','b','e','d','f']);
  assert.deepEqual(placeRows(original, [...rest, 'g'], 2, false), ['c','b','e','d','g','f']);
  assert.deepEqual(placeRows(held, ['b','d','f'], 2, true), ['d','b','f']);
  assert.deepEqual(placeRows(original, [], 3, true), []);
});

test('only actionable web pages are counted, including local files', () => {
  for (const value of [undefined, '', 'xxx', 'chrome://settings', 'about:blank', 'data:text/plain,hello',
    home, 'edge://newtab/', 'javascript:alert(1)', 'chrome-untrusted://foo']) assert.equal(webURL(value), null);
  for (const value of ['file:///docs/one.pdf', url, 'http://localhost:3000/']) assert.ok(webURL(value));
  assert.equal(isDashboard(home + '#saved', home), true);
  assert.equal(isDashboard('chrome://newtab/', home), true);
  assert.equal(isDashboard('chrome-extension://other/index.html', home), false);
});

test('current window first, then actual tab position, with missing group metadata preserved', () => {
  const snapshot = buildSnapshot([tab(5), tab(1, { groupId: 3, index: 5 }), tab(4, { groupId: 2, index: 0 }),
    tab(9, { windowId: 4 }), tab(10, { url: home }), tab(11, { url: 'chrome://settings/' })],
  [{ id: 3, title: 'group', color: 'blue', windowId: 1 }], 4, home);
  assert.deepEqual(snapshot.rows.map(t => t.id), [9, 4, 5, 1]);
  assert.equal(snapshot.dashboards.length, 1);
  assert.equal(snapshot.rows[0].alone, true);
  assert.equal(snapshot.groups.get(2).missing, true);
  const blocks = sections(snapshot.rows.slice(1), 'group', snapshot.groups);
  assert.deepEqual(blocks.map(b => b.id), ['group:2', 'group:3', 'loose']);
  assert.equal(groupTitle(blocks[0].group), '未命名组');
});

test('same address in a different window, group, query or fragment is an independent task', () => {
  const rows = [
    tab(1), tab(2, { lastAccessed: 10 }), tab(3, { groupId: 8 }), tab(4, { windowId: 3 }),
    tab(5, { url: url + 'b' }), tab(6, { url: url.replace('1', '2') }),
  ];
  const [set, other] = duplicates(rows);
  assert.equal(other, undefined);
  assert.deepEqual(set.extras.map(t => t.id), [1]);
  const [manual] = duplicates(rows, new Map([[set.key, 1]]));
  assert.deepEqual(manual.extras.map(t => t.id), [2]);
  assert.equal(canDeduplicate(manual.extras, manual.keep.map(tabRef), rows), true);
});

test('a protected original always survives even if another copy was preferred', () => {
  const tabs = [tab(1, { pinned: true }), tab(2, { audible: true }), tab(3, { active: true }), tab(4)];
  const [set] = duplicates(tabs);
  assert.deepEqual(set.keep.map(t => t.id), [1, 2, 3]);
  assert.deepEqual(duplicates(tabs, new Map([[set.key, 4]]))[0].extras.map(t => t.id), [4]);
  assert.equal(duplicates(tabs.slice(0, 3)).length, 0);
  for (const t of [...set.keep, tab(5, { alone: true }), tab(6, { pendingUrl: 'https://new.test' })]) assert.ok(protection(t));
});

test('navigation, regrouping and window moves invalidate a destructive selection', () => {
  const refs = [tabRef(tab(1)), tabRef(tab(2)), tabRef(tab(3)), tabRef(tab(4))];
  const live = [tab(1, { url: 'https://else.test' }), tab(2, { windowId: 2 }), tab(3, { groupId: 3 }), tab(4), tab(5)];
  assert.deepEqual(allowedTargets(refs, live).map(t => t.id), [4]);
  assert.deepEqual(allowedTargets([refs[3], refs[3]], live).map(t => t.id), [4]);
});

test('a new matching URL cannot stand in for a missing keeper', () => {
  const victim = tab(1);
  const keepers = [tabRef(tab(2))];
  assert.equal(canDeduplicate([victim], keepers, [victim, tab(3)]), false);
  assert.equal(canDeduplicate([victim], keepers, [victim, tab(2, { groupId: 4 })]), false);
  assert.equal(canDeduplicate([victim], [tabRef(victim)], [victim]), false);
  assert.equal(canDeduplicate([tab(1, { audible: true })], keepers, [victim, tab(2)]), false);
});

test('both modes separate pins before classifying sites, homepages and custom groups', () => {
  const pins = [
    tab(1, { pinned: true, url: 'https://github.com/' }),
    tab(2, { pinned: true, url: 'https://work.test/p' }),
    tab(3, { pinned: true }),
  ];
  const rules = { custom: [{ hostname: 'work.test', groupKey: 'work' }] };
  const rows = [...pins, tab(4)];
  for (const mode of ['group', 'domain']) {
    const blocks = sections(rows, mode, new Map(), rules);
    assert.deepEqual(blocks.map(b => b.id), ['pinned', mode === 'group' ? 'loose' : 'other']);
    assert.deepEqual(blocks[0].tabs, pins);
    assert.deepEqual(blocks[1].tabs, [rows[3]]);
    assert.deepEqual(sections(pins, mode, new Map(), rules), [blocks[0]]);
  }
});

test('site mode keeps custom rules, landing pages, local files and ports distinct', () => {
  const rules = {
    home: [{ hostname: 'start.test', pathExact: ['/inbox'] }],
    custom: [{ hostnameEndsWith: '.work.test', pathPrefix: '/p', groupKey: 'work', groupLabel: '项目' }],
  };
  const rows = [
    'https://github.com/', 'https://github.com/project/page', 'https://start.test/inbox',
    'https://a.work.test/p/1', 'https://b.work.test/p/2', 'file:///d:/a.pdf',
    'http://localhost:5000', 'http://localhost:3000', 'https://mail.google.com/mail/u/0/#inbox/42',
  ].map((url, id) => tab(id, { url }));
  const blocks = sections(rows, 'domain', new Map(), rules);
  assert.deepEqual(blocks[0].tabs.map(t => t.id), [0, 2]);
  assert.deepEqual(blocks[1].tabs.map(t => t.id), [3, 4]);
  assert.equal(blocks[1].title, '项目');
  assert.equal(address(rows[5].url), '本地文件');
  assert.notEqual(siteFor(rows[6]).id, siteFor(rows[7]).id);
  assert.equal(address(rows[6].url), 'localhost:5000');
  assert.equal(blocks.flatMap(b => b.tabs).length, rows.length);
});

test('search combines title, decoded path and group name and accepts one Chinese character', () => {
  const row = tab(1, { title: 'Project (2026) · issue #12', url: 'https://doc.test/%E6%B5%8B%E8%AF%95' });
  assert.ok(queryMatches(row, 'PROJ 测 研究', '用户研究'));
  assert.ok(queryMatches(row, '  测 '));
  assert.equal(queryMatches(row, '研究'), false);
  assert.match(displayTitle(row), /2026/);
  assert.equal(displayTitle({ url: 'file:///d:/%E6%B5%8B.pdf' }), '测.pdf');
});

test('legacy saved data retains completion state, filters dismissed and unusable records', () => {
  const rows = [{ id: '1', url }, { id:'2', url, completed: true }, { id:'3', url, dismissed: true },
    null, { id: '4', url: 'javascript:alert(0)' }];
  const { active, archived } = savedLists(rows);
  assert.deepEqual(active.map(t => t.id), ['1']);
  assert.deepEqual(archived.map(t => t.id), ['2']);
  assert.equal(rows.length, 5);
});

test('no host permissions, third party icons, external fonts or content scripts', async () => {
  const read = file => readFile(new URL('../extension/' + file, import.meta.url), 'utf8');
  const manifest = JSON.parse(await read('manifest.json'));
  assert.deepEqual(manifest.permissions, ['tabs', 'storage', 'tabGroups', 'favicon']);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.chrome_url_overrides.newtab, 'index.html');
  assert.match(manifest.content_security_policy.extension_pages, /connect-src 'self'/);
  for (const file of ['index.html', 'ui.js', 'app.js', 'board.js']) {
    assert.doesNotMatch(await read(file), /fonts\.googleapis|s2\/favicons|innerHTML|onerror=/);
  }
});
