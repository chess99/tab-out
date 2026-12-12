# Tab Out · by Cearl

在 Chrome 新标签页里找回正在做的事。按标签组找项目，按网站找页面，把暂时不用的一组网页留到稍后。

![三个原生组、固定页和未分组页面](docs/screenshots/groups.png)

## 日常使用

- **找页面**　输入标题、网址或组名，多个词用空格隔开。点击结果会切到对应窗口的原标签页。打开新标签页时，地址栏仍可直接输入。
- **整理分组**　把页面拖进同一窗口的标签组，或拖到“未分组”。也可用行内的移动按钮，或先多选再创建、移入、移出原生组。点击卡片标题只折叠本页列表。
- **清理副本**　完整网址、窗口和原生组都相同才算重复。先看保留项，必要时点“改为保留”，确认后清理。固定页、播放中的页面、各窗口当前页和窗口最后一页会跳过批量关闭。
- **稍后看**　点书签保存并关闭普通网页。也可以通过组菜单成批保存，受保护的页面会保留。再次打开时优先回到原组。待看记录可以标为已看、移回待看或移除。
- **找回误关页面**　关闭后可在短时提示中点“重新打开”。扩展按网址恢复页面，无法还原表单、滚动位置、播放进度或网页内部状态。

[按网站查看](docs/screenshots/sites.png) · [选择保留副本](docs/screenshots/duplicates.png) · [移动多页](docs/screenshots/move.png)

### 键盘操作

| 操作 | 按键 |
| --- | --- |
| 页面获得焦点后搜索 | `/` |
| 浏览、打开结果 | `↑`、`↓`、`Enter` |
| 增减选择 | `Ctrl` 或 `⌘` + 点击 |
| 连续选择 | `Shift` + 点击 |
| 多选时全选当前结果 | `Ctrl` 或 `⌘` + `A` |
| 取消多选、清除搜索、返回 | `Esc` |

## 安装与更新

Chrome 102 及以上支持本版本。下载发行 ZIP 后解压，或克隆本仓库。打开 `chrome://extensions`，启用开发者模式，选择“加载已解压的扩展程序”，指向包含 `manifest.json` 的目录。源码目录是 `extension/`，不需要编译。

开发版更新时，保留相同目录和扩展 ID，点击重新加载。商店安装版和另行加载的开发版通常拥有不同 ID，各自使用独立存储。要保留原有“稍后看”，不要先卸载旧扩展。

上游个人配置仍可放在 `extension/config.local.js`，支持 `LOCAL_LANDING_PAGE_PATTERNS` 和 `LOCAL_CUSTOM_GROUPS`。只使用可信任的本地配置。该文件默认不进入 Git 和发布包。

## 权限与本地数据

| 权限 | 用途 |
| --- | --- |
| `tabs` | 读取标签页标题、网址及窗口位置，跳转、移动、打开和关闭页面 |
| `tabGroups` | 读取和编辑 Chrome 原生标签组 |
| `storage` | 本机保存视图偏好、待看与归档记录，以及浏览器会话标识 |
| `favicon` | 从 Chrome 本地缓存读取网站图标 |

不需要账户、后台服务器或网站常驻权限。新标签页使用系统字体，扩展不向第三方图标服务提交域名。只有主动打开网页或项目链接时，浏览器才访问相应站点。Chrome 自身的标签组同步由浏览器设置决定。

## 开发

扩展运行时无第三方依赖。测试、打包和截图工具使用 Node.js 20+、pnpm 和 Chromium。

```bash
pnpm install --frozen-lockfile
pnpm exec playwright-core install chromium
pnpm verify
pnpm screenshots
```

`pnpm verify` 执行单元测试、真实扩展交互测试和无障碍检查，并生成 `dist-pack/tab-out-<version>.zip`。单独打包可运行 `pnpm pack:extension`。截图脚本从 ZIP 加载扩展，在临时配置中打开本地模拟页面，不使用日常浏览数据。

[产品与架构设计](docs/DESIGN.md) · [更新记录](CHANGELOG.md) · [MIT 许可证](LICENSE)

基于 [Zara Zhang 的 Tab Out](https://github.com/zarazhangrui/tab-out) 开发，分支维护者为 [Cearl](https://github.com/chess99)。
