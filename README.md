# Cearl Tab Out

[English](README.en.md) · [在线体验](https://cearl.cc/tab-out/) · [在 Chrome 网上应用店安装](https://chromewebstore.google.com/detail/ljlnbkkghklkaeiialfimfijlamafoph) · [更新记录](CHANGELOG.md)

**连关三页，鼠标不用挪。**

Cearl Tab Out 把 Chrome 的新标签页换成标签页管理面板。想逐页看一眼再关，就连点同一个 ×。查完一批资料，也可以一键关闭整个 Chrome 标签组，或同一网站的多个页面。

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/screenshots/close-tabs.png">
  <img src="docs/screenshots/close-tabs.gif" alt="在京都旅行组内原地连关三页，关闭剩余两页，再一次重新打开五页">
</picture>

*留意左上角的「京都旅行」。原地关掉前三页，再点「关闭 2 个」。关多了，点一次「重新打开」，五页一起回来。*

[在线试用模拟标签页](https://cearl.cc/tab-out/#demo) · [下载最新安装包](https://github.com/chess99/tab-out/releases/latest)

界面随 Chrome 显示简体中文或英文。

## 让下一个 × 留在手边

- **逐页关。** 点 × 或用鼠标中键点整行。同一列的下一页向上补位，旁边几列保持原位。清空一列后，多点一下也不会立刻关掉隔壁的页面。
- **整组关。** 「关闭 N 个」只统计能关的页面。折叠的组也能一键清理。关完的卡片原地留个勾，等你停手再滑动收拢。鼠标已经瞄准下一个关闭按钮时，面板会等你移开。
- **挑着关。** 搜索标题、网址或组名，批量关闭匹配项。页面散落在几个组里，就用「多选」。想退出，原地再点一下「取消」。

关页时有一声轻响和一小束彩屑，整组关闭时更明显。点扬声器可静音。开启系统的「减少动态效果」后，补位和保护规则照常生效，动画停用。

## 工作和旅行都要用地图，算重复吗？

「客户拜访」和「京都旅行」各开了一份相同的地图，**两份都会留下**。如果「京都旅行」里又打开一份相同的地图，才会出现可清理的副本。

「重复项」只比较**同一窗口、同一 Chrome 标签组内的完整网址**。未分组的页面在各自窗口内单独比较。你可以选择保留哪一份，带不同查询参数或锚点的网址会分别保留。

| 想做什么 | 在新标签页里怎么做 |
| --- | --- |
| 找到正在看的文档 | 搜索后点标题，直接跳到原标签页。它在另一个窗口或折叠的组里也能找到 |
| 只关一个网站的页面 | 切到「网站」，找到对应域名，点「关闭 N 个」。切换视图时，顶部「已固定」栏保持位置和折叠状态 |
| 把散落的资料归到一起 | 在同一窗口里拖到已有标签组，或多选后新建组。组名、颜色和成员会同步到 Chrome 标签栏 |
| 这组资料明天还要看 | 从组菜单保存到「稍后看」。写入成功后才关闭普通页。下次可整组打开，尽量恢复原组、颜色和顺序 |
| 误关了一串页面 | 在 12 秒内点提示里的「重新打开」。相邻关闭操作间隔不超过 1.8 秒时，可合并成一批恢复 |

[标签组视图](docs/screenshots/groups.png) · [网站视图](docs/screenshots/sites.png) · [选择保留的副本](docs/screenshots/duplicates.png) · [移动多页](docs/screenshots/move.png)

### 哪些页面会留下？

批量关闭会跳过固定页、正在播放声音的页面、各窗口当前页和窗口最后一页。正在跳转的页面暂时不能关闭。**单独点 × 或按中键可以关闭受保护页**，如果会连同窗口一起关闭，会先请你确认。

重新打开会按网址加载页面。未保存的表单、滚动位置和播放进度无法恢复。

## 安装

从 [Chrome 网上应用店安装 Cearl Tab Out](https://chromewebstore.google.com/detail/ljlnbkkghklkaeiialfimfijlamafoph)，打开一个新标签页即可使用。点击扩展图标会优先回到本窗口已打开的管理面板。

<details>
<summary>从源码安装或更新</summary>

需要 Chrome 102 或更高版本。克隆本仓库，或从 GitHub 下载源码 ZIP 并解压。

```bash
git clone https://github.com/chess99/tab-out.git
```

打开 `chrome://extensions`，启用「开发者模式」，点击「加载已解压的扩展程序」，选择仓库内的 `extension/` 目录。无需编译。使用发行包时，选中直接包含 `manifest.json` 的目录。

更新开发版时请沿用原目录，点击「重新加载」。商店版和单独加载的开发版通常使用不同的扩展 ID，各自保存数据。要保留「稍后看」，请勿先卸载旧扩展。

</details>

<details>
<summary>键盘操作</summary>

| 操作 | 按键 |
| --- | --- |
| 页面获得焦点后搜索 | `/` |
| 浏览、打开结果 | `↑`、`↓`、`Enter` |
| 增减选择 | `Ctrl` 或 `⌘` + 点击 |
| 连续选择 | `Shift` + 点击 |
| 多选时全选当前结果 | `Ctrl` 或 `⌘` + `A` |
| 取消多选、清除搜索、返回 | `Esc` |

</details>

[按网站批量关闭](https://cearl.cc/tab-out/close-tabs-by-domain/) · [同组去重](https://cearl.cc/tab-out/duplicate-tabs/) · [整批恢复](https://cearl.cc/tab-out/reopen-tabs/)

## [隐私与权限](https://cearl.cc/tab-out/privacy/)

无需注册。标签整理在浏览器内完成，扩展不上传浏览数据。网站图标从 Chrome 本地缓存读取。Chrome 自身的标签组同步由浏览器设置决定。

扩展内没有统计脚本。[产品官网](https://cearl.cc/tab-out/privacy/#analytics)在访客允许后统计页面访问、模拟演示和下载入口点击。访客可随时在页尾更改选择。

| 权限 | 用途 |
| --- | --- |
| `tabs` | 读取标签页标题、网址和窗口位置，跳转、移动、打开和关闭页面 |
| `tabGroups` | 读取和编辑 Chrome 原生标签组 |
| `storage` | 本机保存稍后看、归档、偏好和会话标识 |
| `favicon` | 读取 Chrome 缓存的网站图标 |

<details>
<summary>开发、测试和自定义分组</summary>

扩展运行时无第三方依赖。测试、打包和截图使用 Node.js 20+、pnpm 和 Chromium。

```bash
pnpm install --frozen-lockfile
pnpm exec playwright-core install chromium
pnpm verify
pnpm screenshots
```

`pnpm verify` 运行单元测试、真实扩展交互测试、无障碍与官网检查，并生成 `dist-pack/tab-out-<version>.zip`。仅打包可运行 `pnpm pack:extension`。截图脚本在独立配置中加载 ZIP 和模拟页面。

开发版支持在 `extension/config.local.js` 中定义 `LOCAL_LANDING_PAGE_PATTERNS` 和 `LOCAL_CUSTOM_GROUPS`。该文件会作为本地脚本执行，请只使用可信代码。Git 和发布包默认排除这个文件。

[产品与架构设计](docs/DESIGN.md)

</details>

## 项目来源

本项目由 [Cearl](https://github.com/chess99) 独立维护，源自 [Zara Zhang 的 Tab Out](https://github.com/zarazhangrui/tab-out)。原作把按网站分组、关页音效和彩屑带到了新标签页。这个分支重新设计了面板，加入了原生标签组管理、同列连续关页和整批恢复。

[MIT 许可证](LICENSE)
