# Chrome 网上应用店发布素材

[现有商店条目](https://chromewebstore.google.com/detail/ljlnbkkghklkaeiialfimfijlamafoph) · [更新记录](../../CHANGELOG.md)

适用于 Cearl Tab Out 1.3.0。使用现有扩展 ID 更新。中文、英文安装包共用，界面和清单随 Chrome 语言切换。

[官网](https://cearl.cc/tab-out/) · [English](https://cearl.cc/tab-out/en/) · [隐私说明](https://cearl.cc/tab-out/privacy/) · [Privacy](https://cearl.cc/tab-out/en/privacy/)

## 图标与宣传图

![三层标签与关闭符号](icon-128.png) ![点击关闭标签页，彩屑散开](promo-small.png)

| 用途 | 文件 |
| --- | --- |
| 商店小宣传图 | [440 × 280 PNG](promo-small.png) · [SVG 源文件](promo-small.svg) |
| 扩展图标 | [128 px](icon-128.png) · [48 px](icon-48.png) · [16 px](icon-16.png) · [SVG 源文件](icon.svg) |
| 中文界面截图 | [标签组](../screenshots/groups.png) · [按网站查看](../screenshots/sites.png) · [重复项](../screenshots/duplicates.png) · [移动多页](../screenshots/move.png) · [稍后看](../screenshots/saved.png) |
| 英文界面截图 | [Groups](../screenshots/en/groups.png) · [Sites](../screenshots/en/sites.png) · [Duplicates](../screenshots/en/duplicates.png) · [Move](../screenshots/en/move.png) · [Read later](../screenshots/en/saved.png) |
| 仓库演示 | [原地连点、关闭整组与恢复](../screenshots/close-tabs.gif) |

小宣传图在不同语言的商店页面共用，采用无文字构图。128 像素图标保留四周各 16 像素的透明边距。导出 16 和 48 像素图标时，使用 SVG 的 `16 16 96 96` 视框。

## 简体中文

**名称**

Cearl Tab Out – 批量关闭标签页

**摘要**

把新标签页变成标签管理面板。按网站或标签组批量关闭，自动跳过固定页。连点同一个 × 逐页清理，查找重复标签页，误关还能整批找回。

**详细说明**

查完旅行攻略，想关掉刚才看的五个页面？打开新标签页，点「京都旅行」旁的「关闭 5 个」。如果还想逐页看一眼，就把鼠标停在第一行的 × 上，连点几下。

Cearl Tab Out 会替换 Chrome 默认的新标签页。按标签组查看手头的项目，或者按域名查看同一网站的页面。固定标签在两种视图里都留在顶部。

连续关页时，同一列的下一页向上补位，其他列暂时不动。关闭整组后，原处会短暂显示一个勾。等你停手，剩下的卡片再滑动收拢。支持鼠标中键关页，音效可以关闭，动画跟随系统的减少动态效果设置。

- 按标题、网址或组名搜索，跳到原标签页，或批量关闭匹配项。

- 在同一个窗口内拖动或多选页面，整理 Chrome 原生标签组。

- 清理重复标签页时，只比较同一窗口、同一组里的完整网址。在不同项目中打开的同一份文档会分别保留。

- 把暂时用不到的资料整组存进「稍后看」，下次再一起打开。

批量关闭会跳过固定页、播放声音的页面、各窗口当前页和最后一页。误关后可在 12 秒内点「重新打开」，一次找回刚关掉的一批网址。表单、滚动位置和播放进度无法恢复。

无需账号。扩展在本机整理标签页，不上传浏览数据。稍后看、归档和偏好保存在本机。

## English

**Name**

Cearl Tab Out – Close Tabs by Site or Group

**Summary**

Turn your new tab page into a tab manager. Close tabs by site or group, remove duplicates and reopen the last batch in one click.

**Detailed description**

Finished planning a trip? Open a new tab and close all five tabs in your Kyoto group with one click. If you’d rather check each page first, keep your pointer over the first × and click through the column.

Cearl Tab Out replaces Chrome’s default New Tab page. View your projects as Chrome tab groups or see open tabs grouped by domain. Your pinned tabs stay at the top in both views.

As you close tabs, the next one in the same column moves up. Other columns stay still. Close a whole group and a checkmark briefly holds its place. The remaining cards slide together when you pause. You can also middle-click a row, mute the closing sound or use your system’s reduced motion setting.

- Search by title, URL or group name. Jump to the original tab or close the matching tabs in bulk.

- Drag tabs between groups in the same window or select several to create a new group.

- Close duplicate tabs within the same window and group. Only exact URLs match, so a document used in two separate projects stays in both.

- Save a group for later and reopen its pages together.

Bulk closing skips pinned tabs, tabs playing audio, the active tab in each window and the last tab in a window. Made a mistake? Click Reopen within 12 seconds to bring back the last batch of URLs. Unsaved forms, scroll positions and playback progress cannot be restored.

No account required. The extension manages tabs locally and does not upload browsing data. Saved pages, archives and preferences stay on your device.

## 发布检查

1. 运行 `pnpm verify` 和 `pnpm screenshots`。检查 `dist-pack/tab-out-1.3.0.zip` 包含两套语言文件和图标，不包含站点与本地配置。网站在 `site/` 下，由 Pages 工作流单独发布。
2. 在现有商店条目中上传 ZIP。名称和摘要来自 `extension/_locales/` 下对应语言的清单消息。每个语言分别填写详细说明，上传上表的五张截图。在宣传图栏上传共用的小宣传图。
3. 核对网站和隐私声明链接、权限说明与发布区域，提交后检查审核状态。按语言比较发布前后等长时间内的商店展示、安装与卸载报告。

### 官方参考

[商店展示与搜索](https://developer.chrome.com/docs/webstore/discovery) · [标题与摘要](https://developer.chrome.com/docs/webstore/best-listing) · [名称长度](https://developer.chrome.com/docs/extensions/reference/manifest/name) · [图片规格](https://developer.chrome.com/docs/webstore/images) · [商店本地化](https://developer.chrome.com/docs/webstore/cws-dashboard-listing) · [扩展国际化](https://developer.chrome.com/docs/extensions/reference/api/i18n) · [元数据政策](https://developer.chrome.com/docs/webstore/program-policies/listing-requirements) · [商店指标](https://developer.chrome.com/docs/webstore/metrics)
