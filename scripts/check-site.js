import { readFile, readdir, stat } from 'node:fs/promises';
import assert from 'node:assert/strict';

const root = new URL('../site/', import.meta.url);
const base = 'https://cearl.cc/tab-out/';
const urls = new Set();
const map = await readFile(new URL('sitemap.xml', root), 'utf8');
for (const path of await readdir(root, { recursive: true })) {
  if (!path.endsWith('.html')) continue;
  const file = path.replaceAll('\\', '/');
  const html = await readFile(new URL(file, root), 'utf8');
  const href = base + file.replace(/index\.html$/, '');
  urls.add(href);
  const english = file.startsWith('en/');
  const route = file.replace(/^en\//, '').replace(/index\.html$/, '');
  assert.ok(html.includes('<html lang="' + (english ? 'en' : 'zh-CN') + '">'), href);
  assert.ok(html.includes('rel="canonical" href="' + href + '"'), href);
  for (const language of ['zh-CN', 'en', 'x-default']) {
    const alternate = base + (language === 'en' ? 'en/' : '') + route;
    assert.ok(html.includes('hreflang="' + language + '" href="' + alternate + '"'), href);
  }
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1]);
  assert.equal(schema.url, href);
  assert.equal(html.match(/<h1>/g)?.length, 1);
  assert.equal(html.match(/<script defer src="\/metrics\/site\.js"><\/script>/g)?.length, 1, href);
  assert.doesNotMatch(html, /github\.com\/chess99\/tab-out\/releases\/(tag|download)\//);
  if (!route) assert.ok(html.includes('https://github.com/chess99/tab-out/releases/latest'));
  if (route !== 'privacy/') assert.ok(html.includes('https://chromewebstore.google.com/detail/ljlnbkkghklkaeiialfimfijlamafoph'));
  for (const [, path] of html.matchAll(/(?:href|src|content)="([^"]+)"/g)) {
    if (!/^(?:\.|https:)/.test(path)) continue;
    const url = new URL(path, href);
    if (!url.href.startsWith(base)) {
      assert.ok(path.startsWith('https://'), 'Link escapes /tab-out/: ' + path);
      continue;
    }
    const key = url.pathname.slice('/tab-out/'.length);
    const target = new URL(key + (url.pathname.endsWith('/') ? 'index.html' : ''), root);
    assert.ok((await stat(target)).isFile(), url.href);
    if (url.hash) assert.ok((await readFile(target, 'utf8')).includes('id="' + url.hash.slice(1) + '"'), url.href);
  }
}
assert.deepEqual(urls, new Set([...map.matchAll(/<loc>(.+?)<\/loc>/g)].map(m => m[1])));
assert.ok(urls.size >= 10);
console.log('Verified', urls.size, 'localized pages, metadata, links and sitemap.');
