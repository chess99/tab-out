import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { unzipSync, zipSync } from 'fflate';

const root = new URL('../', import.meta.url);
const extension = new URL('extension/', root);
const manifest = JSON.parse(await readFile(new URL('manifest.json', extension), 'utf8'));

// 只打包运行时清单，避免将本地分组规则、开发依赖和测试数据一并分发。
const files = new Set([
  'manifest.json', manifest.chrome_url_overrides.newtab, manifest.background.service_worker,
  '_locales/en/messages.json', '_locales/zh_CN/messages.json', 'i18n.js',
  'app.js', 'board.js', 'close-layout.js', 'dialogs.js', 'feedback.js', 'model.js', 'operations.js', 'preferences.js', 'ui.js', 'style.css',
  ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon),
]);
const contents = { LICENSE: await readFile(new URL('LICENSE', root)) };
for (const path of files) contents[path] = await readFile(new URL(path, extension));
const archive = zipSync(contents, { level: 9, mtime: new Date(2026, 0, 1) });
const unpacked = unzipSync(archive);
for (const [path, bytes] of Object.entries(contents)) {
  if (!bytes.equals(unpacked[path])) throw new Error('ZIP verification failed: ' + path);
}
const destination = new URL('dist-pack/', root);
await mkdir(destination, { recursive: true });
const zip = new URL('tab-out-' + manifest.version + '.zip', destination);
await writeFile(zip, archive);
console.log(fileURLToPath(zip), archive.byteLength + ' bytes');
