# 潜庐 · 题材库 PWA

一个零依赖、可离线安装的 A 股题材研究库。当前版本把“题材浏览”和“行业分类”分开，按以下路径组织信息：

`公开催化 → 事件题材 → 产业链框架 → 关联标样本 → 继续核验项`

页面默认用移动端优先的可折叠思维导图展示题材，支持在导图与列表之间切换，并提供题材搜索、分类筛选、产业链视图、公开催化时间轴、本机收藏和离线安装。应用只做公开信息整理，不判断市场情绪周期，也不输出个股买卖建议。

## 先看结论：有没有现成项目

检索日期：2026-12-06。GitHub 上没有可直接作为“题材库 PWA”底座的高星、维护稳定项目。

| 项目 | 当前情况 | 可复用部分 | 结论 |
|---|---|---|---|
| [Zessi-C/jiuyan-mcp](https://github.com/Zessi-C/jiuyan-mcp) | 11★，MIT，2026-11 更新 | 韭研公开时间轴、热榜、搜索、社区栏目；签名与匿名接口 | **最值得后续接入**，但它只有数据适配层，没有题材库 UI |
| [Mingdi-hub/jiuyan-stock-sentiment-skill](https://github.com/Mingdi-hub/jiuyan-stock-sentiment-skill) | 6★，MIT | 单股讨论帖抓取 | 适合做个股舆情卡，不是题材库 |
| [Ecustkiller/astock-board](https://github.com/Ecustkiller/astock-board) | 0★，无许可证 | 开盘啦题材/涨停数据代理、看板形态 | 形态接近，**不能复制代码** |
| [zsyy8374-ddx/theme-purity-radar](https://github.com/zsyy8374-ddx/theme-purity-radar) | 0★，MIT | 概念成分股“纯度”评分思路 | 不是知识库，关键数据源还依赖问财 |
| [impharaon/tide-plugin](https://github.com/impharaon/tide-plugin) | 0★，无许可证 | 产业链/概念/题材三层图谱信息架构 | 核心是远程付费服务，不是可自托管开源库 |
| [Neoooo0909/a-share-daily-review-dashboard](https://github.com/Neoooo0909/a-share-daily-review-dashboard) | 1★，Apache-2.0 | 情绪与涨停广度看板 | 许可证清楚，但不是题材资料库 |

因此本版本采用自建轻量 PWA：不照搬候选仓库代码，只借鉴公开站点的栏目组织与产业链视图。

## 参考的韭研栏目

根据韭研公社公开首页与公开数据接口，题材相关内容主要分布在：

- 异动：板块字段、板块逻辑、个股异动明细；需要站内登录态。
- 产业库 / 时间轴：产业链、事件、题材标签与日期。
- 社群：纪要、题材、复盘、短文、资讯、个股六类内容。
- 热度：最新发布、最新热度、最新互动、30 天热度。

本应用将其收敛成五个移动端入口：雷达、题材、产业链、催化、收藏。

## 数据层

构建脚本：[tools/build_themes.py](tools/build_themes.py)

输入：

- `../连板统计PWA-flat/first_board_data.json`：东方财富涨停池 + 开盘啦涨停原因，覆盖 2026-01-05 至 2026-11-23。
- `../连板统计PWA-flat/lianban_snapshot.json`：本地连板快照。
- `../复盘工具/out/pool/zt_*.json`：最新本地涨停池。
- 韭研公社公开首页中可追溯的文章标题与链接。

输出：

- `data/themes.json`：26 个题材、公开催化、关联股票、产业链与 GitHub 选型审计。

重新生成：

```bash
python3 题材库PWA/tools/build_themes.py
```

注意：题材别名与关联标来自涨停原因的主题材字段，不用行业分类冒充题材。公开页只核对标题与链接，不把帖子观点当成公司确认事实。

### 自动更新边界

当前 `themes.json` 是静态快照。GitHub Pages 工作流只负责在代码推送后重新部署，
**不会自行抓取新的行情或题材数据**。因此现在仍需在盘后重新生成数据并提交，
或者另外配置一个独立的数据更新工作流。自动更新必须同时解决数据源稳定性、
接口签名、频率限制和来源归因核验，不能把旧快照当成实时行情。

## 本地运行

Service Worker 需要通过 HTTP 访问，不要直接双击 `index.html`。

```bash
cd 题材库PWA
python3 -m http.server 8789
```

打开 `http://127.0.0.1:8789/`。

## 部署

把 `题材库PWA` 作为独立 GitHub 仓库推送后，页面会由
`.github/workflows/pages.yml` 自动部署到 GitHub Pages。首次推送后，若
Pages 没有自动开启，在仓库 `Settings → Pages` 中把 Source 设为
`GitHub Actions`，再重新运行 `Deploy theme library`。

部署地址通常是：

```text
https://<GitHub用户名>.github.io/<仓库名>/
```

也可以部署到 Cloudflare Pages 或任意静态网站。`manifest.webmanifest`
的路径均为相对路径。

iPhone Safari：分享 → 添加到主屏幕。  
Android Chrome：菜单 → 安装应用。

## 后续接入

如果要做“每天自动更新”，优先使用 MIT 许可的 `jiuyan-mcp` 拉取公开时间轴与热榜，再由独立的 GitHub Actions 生成 `themes.json`。不要在前端直接高频抓取韭研页面。
