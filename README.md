# 潜庐 · 题材库 PWA

一个零依赖、可离线安装的 A 股题材研究库。当前版本把“题材浏览”和“行业分类”分开，按以下路径组织信息：

`公开催化 → 事件题材 → 产业链框架 → 关联标样本 → 继续核验项`

题材页采用移动端优先的两列紧凑卡片，详情中再展示产业结构、核心候选和盘面样本，并提供题材搜索、分类筛选、公开催化时间轴、本机收藏和离线安装。应用只做公开信息整理，不判断市场情绪周期，也不输出个股买卖建议。

题材库第一层按用户提供的六大产业方向组织：AI算力与光互连、人形机器人、
商业航天、可控核聚变、固态电池与储能、AI端侧与智能终端；其余方向收在
“其他轮动”。“控制权变更”“业绩预增”等属性词不再作为独立题材，相关股票会按
涨停原因中的真实主题重新归类。

AI算力进一步拆成“AI算力基建”和“算力租赁与运营”：前者覆盖服务器、交换机、
液冷、电源和IDC设备，后者覆盖算力合同、云服务、上架率、利用率和收入兑现，
避免把算力硬件与算力运营混成一个题材。

新能源部分拆成“风电与海风”“光伏产业链”“储能系统”和“固态电池”，分别覆盖
整机与零部件、硅料至组件与设备、PCS/BMS/系统集成及固态电池材料与设备。

不再保留独立的“产业链”页面和题材导图。产业链框架、核心候选分支和盘面涨停样本都
合并到题材详情中，应用默认直接打开两列题材卡片页。

### 新题材雷达

`data/radar.json` 每天由 `tools/build_radar.py` 生成，扫描：

- 最新涨停原因中尚未进入常规题材库的新词；
- 韭研公社公开页标题与关联股票；
- 名称字辈、生肖、谐音和玄学标题等情绪映射。

“新题材候选”按样本股票数和相关标题数标注线索强度；“玄学映射”只代表市场
名称或情绪联想，不代表公司业务。公开页暂时不可用时，雷达仍会使用涨停原因
更新新题材候选，并保留来源告警。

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

- `source_data/first_board_data.json.gz`：东方财富涨停池 + 开盘啦涨停原因的压缩历史。
- `source_data/latest_pool.json`：最近一个交易日涨停池与连板数。
- `source_data/industry_seed.json`：用户提供的六大产业方向核心候选池，独立于涨停样本。
- 本地开发时会兼容旧的 `../连板统计PWA-flat` 和复盘工具目录。
- 韭研公社公开首页中可追溯的文章标题与链接。

输出：

- `data/themes.json`：26 个题材、公开催化、关联股票、产业链与 GitHub 选型审计。

重新生成：

```bash
cd 题材库PWA
python3 tools/update_data.py --allow-latest
python3 tools/build_themes.py
```

注意：题材别名与关联标来自涨停原因的主题材字段，不用行业分类冒充题材。公开页只核对标题与链接，不把帖子观点当成公司确认事实。

### 自动更新

`.github/workflows/update-theme-data.yml` 在 A 股交易日北京时间 16:40 和
17:20 自动运行：

1. 从东方财富读取最近交易日涨停池；
2. 从开盘啦读取同日涨停原因；
3. 日期未对齐或涨停原因为空时拒绝写入，保留上一份有效数据；
4. 重建 `themes.json` 并校验题材数、标的数和数据日期；
5. 自动提交 `source_data`、`data/themes.json` 和 Service Worker 缓存版本；
6. 直接部署 GitHub Pages，不依赖人工上传。

非交易日、节假日或上游暂无新数据时，任务不会覆盖现有快照。GitHub
Actions 的执行失败会在仓库 Actions 页面明确显示。

自动刷新的是首板样本、涨停原因、关联标的变化和近 30 日样本热度。
用户提供的产业核心候选池不会随涨停数据删除；页面将其与“盘面涨停样本”
分开显示。进入某只公司的收入占比、订单和题材纯度仍必须回到公告核验。
韭研公社文章属于公开页编辑线索，目前保留已核验的静态事件记录；新增事件仍需
经过主题归因和来源核验，不能用关键词自动硬塞进题材。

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

## 后续可选

如果需要把韭研时间轴也纳入每日更新，可以接入 MIT 许可的 `jiuyan-mcp`
拉取公开时间轴与热榜，再单独做事件归因与人工核验。不要在前端直接高频抓取韭研页面。
