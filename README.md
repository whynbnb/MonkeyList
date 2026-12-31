# MonkeyList

一组自用的浏览器 UserScript 用户脚本集合，用于优化若干网站的使用体验。

所有脚本均为纯前端脚本，不依赖任何后端服务，数据只保存在浏览器本地（`localStorage`）。

## 脚本列表

| 脚本 | 作用站点 | 版本 | 文件 |
| --- | --- | --- | --- |
| LinuxDo Trust Level Enhancer | linux.do | 0.75.4 | [`linuxdo/linuxdo-trust-level-enhancer.user.js`](linuxdo/linuxdo-trust-level-enhancer.user.js) |
| GitHub Release Asset Navigator | github.com 的 Releases 页面 | 0.7.2 | [`github/github-release-assets.user.js`](github/github-release-assets.user.js) |
| New API 常规 TPS（不含首字） | New API 的 `/usage-logs` 页面 | 1.2.1 | [`newapi/newapi-conventional-tps.user.js`](newapi/newapi-conventional-tps.user.js) |
| Bilibili Header Simplifier | bilibili.com 及常用子域名 | 0.8.1 | [`bilibili/bilibili-header-simplifier.user.js`](bilibili/bilibili-header-simplifier.user.js) |
| Zhihu Question Info | zhihu.com 问题页面 | 0.1.0 | [`zhihu/zhihu-question-info.user.js`](zhihu/zhihu-question-info.user.js) |
| 2048 自动玩（小众软件论坛） | meta.appinn.net | 1.4.0 | [`2048/auto-2048.user.js`](2048/auto-2048.user.js) |

## 安装

1. 在浏览器中安装用户脚本管理器，例如 [Tampermonkey](https://www.tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/)。
2. 打开对应脚本的 `.user.js` 文件，选择“安装”或“添加到用户脚本管理器”。
3. 刷新目标网站页面即可生效。

## 功能说明

### LinuxDo Trust Level Enhancer（linux.do 信任等级增强）

针对 linux.do 主题列表与帖子页面的综合增强脚本：

- **信任等级标签**：把分类徽章里的 `LvN` 部分转换成醒目的彩色胶囊标签，并按信任等级给主题行添加左侧色条。
- **楼主头像增强**：
  - 将楼主（OP）头像移到主题标题前并放大为 40px，纵向占两行，置顶/已解决等状态图标排在头像右侧。
  - 带未读/回复数量时，数量角标叠加在头像右下角，不再挤占标题行导致换行。
  - 在设置面板“高级”页提供开关「楼主头像移到标题前并放大」，默认开启；关闭后头像恢复原始位置与大小，楼主的描边/高亮效果仍保留。
- **帖子内容增强**：在帖子页面突出楼主（保留「楼主」标签与高亮，并保留站点自带的 TOPIC OWNER 标记），优先使用站点原生的 `post--topic-owner` / `topic-owner` 标记识别楼主，缺失时再回退到主题数据或首帖用户 ID；支持回复跳转。
- **主题状态识别**：
  - 淡化推广、抽奖类主题；
  - 标记无回复主题；
  - 将发帖时间显示在上方活跃时间列；
  - 淡化超过一周的陈旧主题。
- **用户标记系统**：
  - 可自定义多个标记分组，每个分组可配置标签、颜色、优先级、生效效果和分组备注。
  - 支持给单个用户添加备注，以及记录用户绑定到某分组的原因。
  - 标签悬停提示会显示全部内容：`分组备注`、`用户备注`、`绑定原因`（按存在项分行展示），有备注时标签右上角显示提示圆点。
  - 用户标记会覆盖其他行/帖子效果。
  - 面板内支持标记的导入、导出、合并、去重与分组管理；导入时会自动规整数据（统一颜色与 ID、清理空白和重复项、兼容常见旧字段格式），合并时按更新时间对各分组、效果和关键词规则做差异化合并，冲突项采用最新记录，并自动校验引用，避免覆盖或产生无效数据。
- **关键词规则**：为标题匹配关键词并高亮，可单独设置是否忽略大小写。
- **临时关闭全部效果**：
  - 右键点击右下角悬浮的「标记」按钮可一键暂停/恢复所有页面效果；暂停时按钮变灰并带删除线提示，左键仍可打开设置面板。
  - 设置面板“高级”页提供同名开关，状态与悬浮按钮同步；暂停不影响已保存的数据。
- **设置与管理面板**：通过悬浮「标记」按钮打开，包含规则、标记、高级设置以及数据清理等功能。
- **刷新自动恢复**：页面自身重绘或重置话题行样式后，会自动恢复待回复、淡化、用户标记等状态，并避免重复插入时间标签、徽章或跳转按钮。
- **低开销运行**：仅在顶层页面运行；后台标签页自动暂停监听；只响应话题列表、帖子、用户卡片等实际相关区域的 DOM 变化，并降低轮询频率以控制 CPU 与内存占用。

### Zhihu Question Info（知乎问题信息）

在知乎问题页标题下方显示一条紧凑的信息栏：

- **问题提出时间**：读取页面自带的 `js-initialData` 中的 `created`，与问题日志里的首次创建时间一致。
- **最后修改时间**：读取页面数据中的 `updatedTime`，展示问题最后一次修改时间；未修改时显示“未修改”。
- **第一次回答时间**：如果当前问题加载的回答已经包含全部回答，会直接显示最早回答的时间、作者和链接；否则提供“获取”按钮，按需请求并缓存最早回答。
- **更改记录**：点击“更改记录”后按需请求问题日志并展开最近记录，可查看修改时间、修改人、动作和内容摘要；日志与首次回答结果都会缓存在本地，避免重复请求，并提供“查看完整问题日志”入口。
- **低开销**：页面加载时默认零额外请求；仅在手动点击“获取”或“更改记录”时才请求数据，且支持浅色/深色主题。

### GitHub Release Asset Navigator（GitHub Release 资源导航）

在 GitHub 仓库的 Releases 页面中整理和标记下载资源：

- **推荐构建高亮**：按平台高亮推荐下载项（如 Android `arm64-v8a`、macOS `arm64`、Windows/Linux `x64`）。
- **包格式排序**：按平台偏好对包格式排序并着色，例如：
  - Linux：`AppImage` > `deb` > `rpm`
  - Windows：便携版（portable）> `zip` > 安装包（setup）
- **平台分组**：每个平台分组只显示一次分组标题，不同平台使用各自配色，徽章排列整齐。
- **降噪处理**：淡化管理类文件（`.blockmap`、`.sig`、`.asc`、`.json`、`.yml` 等）、源码包（Source code）以及常见的校验清单/校验和文件（`SHA256SUMS`、`.sha256`、`.md5` 等）；关闭样式后可恢复。
- **每版本独立开关**：每个 Release 的 Assets 标题旁都有“眼睛”按钮，可临时关闭/开启该 Release 的资源样式，开关状态保存在本地。
- 样式按 Release 区块（`section[id^="release-"]`）独立作用，多 Release 页面互不影响。

### New API 常规 TPS（不含首字）

为 New API 用量日志页补充更真实的解码速度指标：

- 在原有 `t/s` 旁追加胶囊标签，显示常规解码吞吐：
  `TPS = completion_tokens / (use_time - ttft)`
- 由于日志耗时与首字时间存在精度/舍入，胶囊显示的是 TPS 区间；鼠标悬停可查看点估计。
- 当首字时间 ≥ 总耗时、无法计算点估计时，显示可确定的下界（如 `≥x t/s`）。
- 当 TPS 很高（默认 ≥ 400）导致解码窗口很短、区间很宽时，弱化显示以提示可信度较低。
- 可配置项：仅允许指定域名运行（`CONFIG.allowedHosts`）、弱化或隐藏原始 `t/s`、是否显示下界、低可信阈值等。
- 默认 `@match` 覆盖所有站点，但脚本只在 `/usage-logs` 路由下生效，建议按注释将 `@match` 改为自己的 New API 域名。

### Bilibili Header Simplifier（B 站顶栏精简）

精简 B 站顶部导航栏：

- 跨常用子域名生效，仅保留：**首页**、**动态**、**稍后再看**、**历史**。
- 隐藏其余入口（包括大会员按钮等）。
- 提供「展开全部」按钮，可临时恢复所有原始入口，再次点击收起。
- 适配新旧两种顶栏结构。

### 2048 自动玩（小众软件论坛）

自动游玩 meta.appinn.net 论坛内嵌的 2048 小游戏：

- 目标合成 **4096**。
- 需要手动点击「运行工件」开始；游戏结束后手动点「再来一局」，脚本会自动接着玩。
- 自动确认 2048 弹窗的继续提示。
- 支持存档续玩。

## 许可证

本项目基于 [MIT License](LICENSE) 开源，Copyright (c) 2026 0x574859。
