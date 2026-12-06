#!/usr/bin/env python3
"""Build the offline data bundle for the theme-library PWA.

The knowledge rules in this repository remain governed by AGENTS.md and the
Taoguba learning handbook. This script only builds a *theme library* from
observed limit-up reasons and public Jiuyan article metadata. It deliberately
does not classify market cycles or produce trading recommendations.
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import re
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any


PWA_ROOT = Path(__file__).resolve().parents[1]
WORKSPACE = PWA_ROOT.parent
SOURCE_DIR = PWA_ROOT / "source_data"
HISTORY_FILE = SOURCE_DIR / "first_board_data.json.gz"
LIANBAN_FILE = SOURCE_DIR / "lianban_snapshot.json"
LATEST_POOL_FILE = SOURCE_DIR / "latest_pool.json"
INDUSTRY_SEED_FILE = SOURCE_DIR / "industry_seed.json"
STOCK_CODES_FILE = SOURCE_DIR / "stock_codes.json"
STOCK_PARTNERS_FILE = SOURCE_DIR / "stock_partners.json"
POOL_DIR = WORKSPACE / "复盘工具" / "out" / "pool"
OUT_FILE = PWA_ROOT / "data" / "themes.json"

if not HISTORY_FILE.exists():
    HISTORY_FILE = WORKSPACE / "连板统计PWA-flat" / "first_board_data.json"
if not LIANBAN_FILE.exists():
    LIANBAN_FILE = WORKSPACE / "连板统计PWA-flat" / "lianban_snapshot.json"


DIRECTIONS = [
    {
        "id": "ai-optics",
        "name": "AI算力与光互连",
        "short": "AI算力",
        "themeIds": ["ai-infra", "compute-service", "optical-link", "advanced-pcb", "semiconductor", "semiconductor-material", "lithography", "memory-advanced-packaging"],
    },
    {
        "id": "robotics",
        "name": "人形机器人",
        "short": "机器人",
        "themeIds": ["robotics"],
    },
    {
        "id": "space",
        "name": "商业航天",
        "short": "航天",
        "themeIds": ["commercial-space"],
    },
    {
        "id": "fusion",
        "name": "可控核聚变",
        "short": "核聚变",
        "themeIds": ["fusion"],
    },
    {
        "id": "new-storage",
        "name": "固态电池与储能",
        "short": "储能",
        "themeIds": ["solid-state-battery", "wind-power", "solar-power", "energy-storage"],
    },
    {
        "id": "edge-ai",
        "name": "AI端侧与智能终端",
        "short": "AI端侧",
        "themeIds": ["ai-edge", "media-ai"],
    },
    {
        "id": "other",
        "name": "其他轮动",
        "short": "其他",
        "themeIds": [],
    },
]

CATEGORIES = [
    {"id": "all", "name": "全部", "short": "全部"},
    *[
        {"id": direction["id"], "name": direction["name"], "short": direction["short"]}
        for direction in DIRECTIONS
    ],
]

THEME_TO_DIRECTION = {
    theme_id: direction["id"]
    for direction in DIRECTIONS
    for theme_id in direction["themeIds"]
}


# Editorial taxonomy inspired by public Jiuyan navigation (异动 / 产业库 /
# 时间轴 / 题材研选), GitHub theme-graph projects, and the local KPL topic
# labels. The category is only a browsing layer; it never replaces the source
# limit-up reason.
THEME_CONFIG: list[dict[str, Any]] = [
    {
        "id": "ai-infra",
        "name": "AI算力基建",
        "category": "ai",
        "aliases": ["数据中心", "液冷服务器", "AI服务器", "服务器"],
        "summary": "偏向算力基础设施硬件，包括AI服务器、交换机、高速连接、液冷、电源和数据中心设备。核心看资本开支、机柜功率、订单交付和客户结构。",
        "chain": [
            ("上游", "AI芯片", "服务器电源", "高速连接"),
            ("中游", "AI服务器", "交换机", "液冷系统"),
            ("下游", "数据中心", "云厂商", "智算中心"),
        ],
        "watch": ["云厂商资本开支", "服务器与液冷订单", "机柜功率和交付"],
        "tags": ["AI基建", "硬件"],
        "featured": True,
    },
    {
        "id": "compute-service",
        "name": "算力租赁与运营",
        "category": "ai",
        "aliases": ["算力", "算力租赁"],
        "summary": "偏向算力本身和运营服务，包括算力租赁、算力合同、云服务和智算平台。核心看签约金额、上架率、利用率、回款和实际收入兑现。",
        "chain": [
            ("上游", "GPU与服务器", "IDC机房", "电力网络"),
            ("中游", "算力租赁", "云服务", "智算平台"),
            ("下游", "模型公司", "行业客户", "推理应用"),
        ],
        "watch": ["算力合同金额", "上架率与利用率", "回款和收入确认"],
        "tags": ["算力运营", "服务"],
        "featured": True,
    },
    {
        "id": "optical-link",
        "name": "光通信与CPO",
        "category": "ai",
        "aliases": ["CPO概念", "光通信", "光纤概念"],
        "summary": "AI集群带宽升级推动高速光模块、光器件、光纤和CPO方案迭代。核心变量是速率升级节奏、客户认证和产能兑现。",
        "chain": [
            ("上游", "光芯片", "光纤光缆", "精密器件"),
            ("中游", "800G/1.6T光模块", "CPO交换"),
            ("下游", "智算中心", "电信网络"),
        ],
        "watch": ["北美云资本开支", "高速产品占比", "客户认证与扩产"],
        "tags": ["AI基建", "海外映射"],
        "featured": True,
    },
    {
        "id": "advanced-pcb",
        "name": "高阶PCB",
        "category": "ai",
        "aliases": ["PCB概念", "PCB", "覆铜板", "玻璃基板"],
        "summary": "AI服务器、交换机和先进封装提升高层数、高频高速板材需求。覆铜板价格、良率和客户结构是区分环节的重要证据。",
        "chain": [
            ("上游", "覆铜板", "电子布", "树脂"),
            ("中游", "高阶PCB", "HDI", "玻璃基载板"),
            ("下游", "AI服务器", "交换机", "消费电子"),
        ],
        "watch": ["AI板占比", "覆铜板价格", "扩产与良率"],
        "tags": ["AI基建", "涨价链"],
    },
    {
        "id": "memory-advanced-packaging",
        "name": "存储与先进封装",
        "category": "chip",
        "aliases": ["存储芯片", "先进封装", "芯片"],
        "summary": "存储周期、HBM需求和先进封装扩产共同驱动。需要区分原厂、封测、设备、材料及仅参股或传闻的公司。",
        "chain": [
            ("上游", "晶圆", "封装材料", "设备"),
            ("中游", "存储芯片", "封测与先进封装"),
            ("下游", "AI服务器", "手机", "汽车电子"),
        ],
        "watch": ["存储报价", "原厂资本开支", "先进封装订单"],
        "tags": ["半导体周期", "国产替代"],
        "featured": True,
    },
    {
        "id": "semiconductor",
        "name": "半导体设备与芯片",
        "category": "chip",
        "aliases": ["半导体", "元器件", "半导体设备", "晶圆制造", "芯片设计"],
        "summary": "覆盖晶圆制造、设备、零部件和芯片设计。信息密度高，但“沾边”公司多，优先核对收入占比、客户验证和订单周期。",
        "chain": [
            ("上游", "硅片", "设备零部件", "电子特气"),
            ("中游", "晶圆制造", "封测", "芯片设计"),
            ("下游", "算力", "汽车", "工业与消费电子"),
        ],
        "watch": ["晶圆厂稼动率", "国产设备验证", "订单确认口径"],
        "tags": ["国产替代", "硬科技"],
    },
    {
        "id": "semiconductor-material",
        "name": "半导体材料",
        "category": "chip",
        "aliases": ["化学制品"],
        "summary": "以电子级溶剂、光刻胶、电子特气和湿电子化学品为代表。近期公开页出现了PGME紧缺与涨价线索，但需要以公司披露和实际供货验证。",
        "chain": [
            ("上游", "基础化工原料", "高纯提纯"),
            ("中游", "电子级溶剂", "光刻胶", "电子特气"),
            ("下游", "晶圆制造", "封测"),
        ],
        "watch": ["产品等级", "客户认证", "价格与供货公告"],
        "tags": ["国产替代", "涨价链"],
        "featured": True,
    },
    {
        "id": "lithography",
        "name": "光刻机与光学元件",
        "category": "chip",
        "aliases": ["光刻机"],
        "summary": "光刻设备国产化涉及光源、镜头、精密运动、真空和光学元件。事件常由中标、验证或项目进展触发，需核对主体与上市公司关系。",
        "chain": [
            ("上游", "光学材料", "精密运动", "真空部件"),
            ("中游", "光源与镜头", "光刻设备"),
            ("下游", "晶圆制造", "先进封装"),
        ],
        "watch": ["中标主体", "验证节点", "关联关系与收入贡献"],
        "tags": ["国产替代", "设备"],
        "featured": True,
    },
    {
        "id": "robotics",
        "name": "人形机器人",
        "category": "manufacturing",
        "aliases": ["机器人概念", "人形机器人"],
        "summary": "从本体、关节、丝杠、减速器、传感器到控制算法。量产预期容易先行，真实进度要看定点、送样、产能和订单。",
        "chain": [
            ("上游", "芯片", "传感器", "丝杠与减速器"),
            ("中游", "关节模组", "本体制造", "控制算法"),
            ("下游", "工业场景", "商业服务", "家庭场景"),
        ],
        "watch": ["量产定点", "核心件降本", "订单和交付"],
        "tags": ["新质生产力", "量产预期"],
        "featured": True,
    },
    {
        "id": "autonomous-driving",
        "name": "智能驾驶与FSD",
        "category": "manufacturing",
        "aliases": ["无人驾驶"],
        "summary": "公开页近日集中讨论FSD国内落地、纯视觉方案和线控制动等硬件。需要区分直接供应链、潜在合作与名称联想。",
        "chain": [
            ("上游", "车载芯片", "摄像头", "线控制动"),
            ("中游", "域控制器", "智驾方案", "整车"),
            ("下游", "Robotaxi", "乘用车", "运营服务"),
        ],
        "watch": ["法规落地", "车型定点", "单车价值与收入占比"],
        "tags": ["FSD", "汽车智能化"],
        "featured": True,
    },
    {
        "id": "commercial-space",
        "name": "商业航天",
        "category": "manufacturing",
        "aliases": ["商业航天"],
        "summary": "火箭、卫星制造、地面站和卫星应用共同构成产业链。催化通常来自发射节奏、星座招标和重大项目，产业周期较长。",
        "chain": [
            ("上游", "航天材料", "发动机", "电子元器件"),
            ("中游", "火箭", "卫星制造", "地面站"),
            ("下游", "通信", "遥感", "导航与数据服务"),
        ],
        "watch": ["发射频次", "星座招标", "合同确认"],
        "tags": ["空天", "产业趋势"],
    },
    {
        "id": "solid-state-battery",
        "name": "固态电池",
        "category": "energy",
        "aliases": ["固态电池", "锂电池概念"],
        "summary": "技术路线覆盖硫化物、氧化物、聚合物及半固态过渡方案。中试线、装车验证和材料体系进展比口头规划更重要。",
        "chain": [
            ("上游", "锂盐", "固态电解质", "正负极材料"),
            ("中游", "电芯", "模组", "电池设备"),
            ("下游", "新能源汽车", "储能", "机器人"),
        ],
        "watch": ["中试线进度", "装车验证", "循环与成本数据"],
        "tags": ["新能源", "技术迭代"],
        "featured": True,
    },
    {
        "id": "power-grid",
        "name": "特高压与电网设备",
        "category": "energy",
        "aliases": ["电网设备", "电力"],
        "summary": "主网投资、特高压招标和配网数字化提供订单线索，出海也是重要变量。公开页近日出现“招标放量迎拐点”的专题讨论。",
        "chain": [
            ("上游", "铜铝材", "绝缘材料", "功率器件"),
            ("中游", "变压器", "开关", "换流阀", "线缆"),
            ("下游", "特高压工程", "配电网", "海外电网"),
        ],
        "watch": ["招标批次", "订单交付", "海外收入"],
        "tags": ["电网投资", "出海"],
        "featured": True,
    },
    {
        "id": "fusion",
        "name": "可控核聚变",
        "category": "energy",
        "aliases": ["可控核聚变", "核电核能", "燃气轮机"],
        "summary": "以重大实验装置和工程招标为催化，覆盖超导材料、真空、电源、包层与精密制造。主题远期空间大，商业化时间仍需严格区分。",
        "chain": [
            ("上游", "超导材料", "特种钢", "真空与电源"),
            ("中游", "磁体", "包层", "实验装置集成"),
            ("下游", "聚变发电", "科研工程"),
        ],
        "watch": ["装置招标", "技术验证", "项目资本开支"],
        "tags": ["前沿能源", "工程化"],
    },
    {
        "id": "wind-power",
        "name": "风电与海风",
        "category": "energy",
        "aliases": ["风电设备", "风电"],
        "summary": "覆盖整机、塔筒桩基、海缆、铸锻件和叶片材料。关注海风招标、并网节奏、出口和零部件盈利修复。",
        "chain": [
            ("上游", "铸锻件", "叶片材料", "轴承"),
            ("中游", "整机", "塔筒桩基", "海缆"),
            ("下游", "陆上风场", "海上风场", "海外项目"),
        ],
        "watch": ["海风招标与并网", "整机价格", "出口订单"],
        "tags": ["风电", "海风"],
    },
    {
        "id": "solar-power",
        "name": "光伏产业链",
        "category": "energy",
        "aliases": ["光伏设备"],
        "summary": "覆盖硅料、硅片、电池片、组件、逆变器、玻璃胶膜和光伏设备。核心看产业链价格、排产、技术迭代和海外需求。",
        "chain": [
            ("上游", "硅料", "硅片", "玻璃与胶膜"),
            ("中游", "电池片", "组件", "逆变器", "设备"),
            ("下游", "集中式电站", "分布式光伏", "海外市场"),
        ],
        "watch": ["硅料与组件价格", "排产和库存", "新技术与海外订单"],
        "tags": ["光伏", "新能源"],
    },
    {
        "id": "energy-storage",
        "name": "储能系统",
        "category": "energy",
        "aliases": ["储能"],
        "summary": "覆盖储能电芯、PCS、BMS、系统集成、温控消防和电池安全。关注招标价格、海外大储、利用率和盈利兑现。",
        "chain": [
            ("上游", "电芯", "电力电子", "温控消防"),
            ("中游", "PCS", "BMS", "系统集成"),
            ("下游", "独立储能", "工商业储能", "海外大储"),
        ],
        "watch": ["储能招标价格", "海外订单", "利用率和回款"],
        "tags": ["储能", "新能源"],
    },
    {
        "id": "innovative-drug",
        "name": "创新药",
        "category": "health",
        "aliases": ["创新药"],
        "summary": "临床数据、授权交易、审批和医保支付是核心催化。需要区分研发阶段、适应症竞争和商业化能力。",
        "chain": [
            ("上游", "靶点发现", "CRO/CDMO"),
            ("中游", "临床研发", "药品生产"),
            ("下游", "医院", "医保", "海外授权"),
        ],
        "watch": ["临床读数", "BD授权", "审批与放量"],
        "tags": ["医药", "出海授权"],
        "featured": True,
    },
    {
        "id": "medical",
        "name": "医疗器械与服务",
        "category": "health",
        "aliases": ["医疗器械", "医疗服务"],
        "summary": "设备更新、院内需求和国产替代构成主要线索。单个产品获批或集采结果通常只影响局部公司，需核对业务占比。",
        "chain": [
            ("上游", "核心零部件", "试剂"),
            ("中游", "诊断设备", "治疗设备", "医疗服务"),
            ("下游", "医院", "基层医疗", "消费医疗"),
        ],
        "watch": ["院端采购", "集采", "产品注册与放量"],
        "tags": ["医疗", "设备更新"],
    },
    {
        "id": "brain-computer",
        "name": "脑机接口",
        "category": "health",
        "aliases": ["人脑工程"],
        "summary": "覆盖神经信号采集、电极、算法和康复场景。国内进展常由临床、政策与科研项目推动，产业化仍处早期。",
        "chain": [
            ("上游", "电极材料", "信号芯片", "传感器"),
            ("中游", "采集设备", "解码算法"),
            ("下游", "康复医疗", "神经疾病", "人机交互"),
        ],
        "watch": ["临床试验", "器械审批", "真实应用场景"],
        "tags": ["前沿医疗", "政策"],
    },
    {
        "id": "new-retail",
        "name": "新零售与黄金消费",
        "category": "consumer",
        "aliases": ["新零售", "黄金概念", "家居用品", "饮料乳品"],
        "summary": "包括门店调改、IP消费、黄金珠宝和家居更新。催化常来自消费数据、金价、门店效率和资本运作。",
        "chain": [
            ("上游", "品牌与商品", "黄金原料"),
            ("中游", "商超", "连锁门店", "电商运营"),
            ("下游", "消费者", "会员与即时零售"),
        ],
        "watch": ["同店增长", "金价", "门店调改效果"],
        "tags": ["消费", "内需"],
    },
    {
        "id": "media-ai",
        "name": "AI应用与传媒",
        "category": "consumer",
        "aliases": ["AI智能体", "AI应用", "AI营销", "广告营销", "影视院线", "文化传媒", "短剧游戏", "游戏", "出版业"],
        "summary": "模型能力向营销、影视、游戏、出版和短剧渗透。要区分工具降本、内容爆款和仅发布合作意向。",
        "chain": [
            ("上游", "模型", "算力", "版权与IP"),
            ("中游", "营销工具", "影视制作", "游戏研发"),
            ("下游", "广告主", "平台", "消费者"),
        ],
        "watch": ["付费率", "爆款与留存", "AI产品收入"],
        "tags": ["AIGC", "传媒"],
    },
    {
        "id": "post-quantum",
        "name": "后量子密码",
        "category": "ai",
        "aliases": [],
        "summary": "公开页近日连续讨论PQC标准迁移和密码升级。A股映射主要在商用密码、安全软件和网络安全，需核对产品是否真正支持PQC。",
        "chain": [
            ("上游", "密码算法", "安全芯片"),
            ("中游", "商用密码", "安全软件", "身份认证"),
            ("下游", "政务", "金融", "企业安全"),
        ],
        "watch": ["PQC产品适配", "商用密码改造", "订单真实性"],
        "tags": ["网络安全", "PQC"],
        "featured": True,
    },
    {
        "id": "ai-edge",
        "name": "AI端侧与智能终端",
        "category": "ai",
        "aliases": ["消费电子", "光学光电"],
        "summary": "AI手机、AI眼镜和新型智能终端带动主控SoC、蓝牙/WiFi、存储电源、光学显示、声学结构件与Agent应用更新。核心变量是新品周期、规格升级和单机价值。",
        "chain": [
            ("上游", "主控SoC", "蓝牙/WiFi", "存储与电源管理"),
            ("中游", "光波导", "微显示", "声学与精密结构件"),
            ("下游", "AI手机", "AI眼镜", "办公与生产力Agent"),
        ],
        "watch": ["终端新品与出货", "单机价值量", "芯片导入与生态收入"],
        "tags": ["AI硬件", "端侧智能"],
        "featured": True,
    },
    {
        "id": "real-estate",
        "name": "地产与基建",
        "category": "cycle",
        "aliases": ["房地产开发", "基础建设", "水泥", "装修装饰"],
        "summary": "政策、销售、化债和基建投资共同影响。主题波动常来自政策预期，需要用销售与订单验证链式传导。",
        "chain": [
            ("上游", "水泥", "建材", "工程机械"),
            ("中游", "施工", "房地产开发"),
            ("下游", "销售", "竣工", "城市更新"),
        ],
        "watch": ["销售数据", "化债进度", "新开工与竣工"],
        "tags": ["稳增长", "政策"],
    },
    {
        "id": "finance",
        "name": "券商与金融",
        "category": "cycle",
        "aliases": ["证券", "多元金融"],
        "summary": "成交额、资本市场改革和并购整合是主要观察变量。单日成交放大不等于盈利持续改善。",
        "chain": [
            ("上游", "金融IT", "数据服务"),
            ("中游", "券商", "多元金融"),
            ("下游", "投资者", "企业融资"),
        ],
        "watch": ["市场成交额", "并购进展", "政策口径"],
        "tags": ["大金融", "并购"],
    },
]

KNOWN_THEME_ALIASES = {
    alias
    for config in THEME_CONFIG
    for alias in config.get("aliases") or []
}

GENERIC_THEME_LABELS = {
    "控制权变更",
    "控制权变更预期",
    "中报预增",
    "三季报预增",
    "年报预增",
    "一季报预增",
    "业绩预增",
    "扭亏",
}


EVENTS = [
    {
        "date": "2026-12-06",
        "title": "加密货币暴跌！后量子密码PQC概念股持续引起关注",
        "author": "概念百科",
        "themes": ["post-quantum"],
        "url": "https://www.jiuyangongshe.com/a/11h1vmtwctk",
        "summary": "公开页标题聚焦PQC概念股与量子密码升级。这里仅记录标题级线索，未将帖子归因当作公司确认事实。",
        "stocks": ["格尔软件", "三未信安"],
    },
    {
        "date": "2026-12-05",
        "title": "后量子密码核心梳理 亚马逊、苹果、微软等巨头敦促量子密码升级",
        "author": "炒谷养娃2007",
        "themes": ["post-quantum"],
        "url": "https://www.jiuyangongshe.com/a/k11y9lm08y",
        "summary": "公开页标题指向PQC迁移与海外科技巨头动向。",
        "stocks": ["格尔软件", "神州信息", "电科网安", "大唐电信", "三未信安"],
    },
    {
        "date": "2026-12-05",
        "title": "特斯拉FSD最大弹性标的-伯特利",
        "author": "无名小韭22591205",
        "themes": ["autonomous-driving"],
        "url": "https://www.jiuyangongshe.com/a/2zcxbsqkj3x",
        "summary": "公开页标题把FSD与伯特利直接关联；文章观点未经本站复核。",
        "stocks": ["伯特利", "浙江世宝", "联创电子", "德赛西威"],
    },
    {
        "date": "2026-12-05",
        "title": "FSD正式落地国内！纯视觉唯一刚需硬件",
        "author": "无名小韭29730108",
        "themes": ["autonomous-driving"],
        "url": "https://www.jiuyangongshe.com/a/2gwxt0c39c3",
        "summary": "公开页讨论FSD落地和纯视觉硬件链，适合作为线索入口，需继续核对法规和供应链。",
        "stocks": ["联创电子"],
    },
    {
        "date": "2026-12-05",
        "title": "高华科技 参股公司近期中标上海光机所 光刻机",
        "author": "逻辑挖掘分享",
        "themes": ["lithography"],
        "url": "https://www.jiuyangongshe.com/a/2zcxbba3md7",
        "summary": "公开页标题提到参股公司中标。参股关系、中标金额与收入并表口径需要另查公告。",
        "stocks": ["高华科技", "波长光电", "茂莱光学", "福光股份", "蓝英装备"],
    },
    {
        "date": "2026-12-05",
        "title": "袖珍股帝奥微战略布局人形机器人产业",
        "author": "韭皇炒rose",
        "themes": ["robotics"],
        "url": "https://www.jiuyangongshe.com/a/2gwyghmww5d",
        "summary": "公开页把人形机器人作为线索，并列出芯片、本体和自动化相关公司。",
        "stocks": ["帝奥微", "瑞芯微", "埃斯顿", "飞亚达"],
    },
    {
        "date": "2026-12-04",
        "title": "重磅深度！特高压专题：招标放量迎拐点，交直共振启新周期！",
        "author": "微笑天使",
        "themes": ["power-grid"],
        "url": "https://www.jiuyangongshe.com/a/7261fad4f83b44a78238a5ca362383b3",
        "summary": "公开页标题强调特高压招标放量，正文观点未在本站二次核验。",
        "stocks": [],
    },
    {
        "date": "2026-12-04",
        "title": "【建投食饮||杨骥】酒类板块上涨点评（20261204）",
        "author": "蓝天白云",
        "themes": ["new-retail"],
        "url": "https://www.jiuyangongshe.com/a/554fec482c144edb875ff70f0f4c6e37",
        "summary": "公开页记录酒类板块点评。消费主题仍需回到价格、库存和动销数据。",
        "stocks": ["贵州茅台"],
    },
    {
        "date": "2026-12-03",
        "title": "PGME紧缺+全品级涨价：这条被忽视的半导体材料支线",
        "author": "浮生若梦",
        "themes": ["semiconductor-material"],
        "url": "https://www.jiuyangongshe.com/a/4esr61xtg60",
        "summary": "公开页提出PGME紧缺与涨价线索。产品等级、供给缺口和上市公司供货关系需要公告验证。",
        "stocks": ["怡达股份"],
    },
    {
        "date": "2026-12-02",
        "title": "昇腾950出海引爆算力链！18家A股谁真接单，谁只是蹭热点？",
        "author": "傅员外",
        "themes": ["ai-infra"],
        "url": "https://www.jiuyangongshe.com/a/3yaqq9wfl43",
        "summary": "公开页围绕昇腾算力链和订单真实性展开，标题本身就是“区分真接单与蹭热点”的提醒。",
        "stocks": ["拓维信息"],
    },
]


RESEARCH = [
    {
        "name": "jiuyan-mcp",
        "repo": "Zessi-C/jiuyan-mcp",
        "url": "https://github.com/Zessi-C/jiuyan-mcp",
        "stars": 11,
        "license": "MIT",
        "role": "韭研公社公开数据适配器",
        "verdict": "唯一适合后续接入韭研公开时间轴、热榜、搜索和社区栏目的现成项目；不提供题材库 UI。",
    },
    {
        "name": "jiuyan-stock-sentiment-skill",
        "repo": "Mingdi-hub/jiuyan-stock-sentiment-skill",
        "url": "https://github.com/Mingdi-hub/jiuyan-stock-sentiment-skill",
        "stars": 6,
        "license": "MIT",
        "role": "个股讨论帖抓取",
        "verdict": "适合后续做单股舆情卡，不是题材分类库。",
    },
    {
        "name": "astock-board",
        "repo": "Ecustkiller/astock-board",
        "url": "https://github.com/Ecustkiller/astock-board",
        "stars": 0,
        "license": "无许可证",
        "role": "开盘啦题材/涨停看板",
        "verdict": "产品形态最接近，能参考数据接口与信息架构；无许可证，不复制代码。",
    },
    {
        "name": "theme-purity-radar",
        "repo": "zsyy8374-ddx/theme-purity-radar",
        "url": "https://github.com/zsyy8374-ddx/theme-purity-radar",
        "stars": 0,
        "license": "MIT",
        "role": "题材纯度评分",
        "verdict": "提供成分股十维评分思路，但不做题材知识库，且关键成分数据依赖问财。",
    },
    {
        "name": "tide-plugin",
        "repo": "impharaon/tide-plugin",
        "url": "https://github.com/impharaon/tide-plugin",
        "stars": 0,
        "license": "无许可证",
        "role": "产业链/概念/题材知识图谱",
        "verdict": "信息架构值得借鉴，但核心是远程付费 MCP 发行镜像，不是可自托管的开源库。",
    },
    {
        "name": "a-share-daily-review-dashboard",
        "repo": "Neoooo0909/a-share-daily-review-dashboard",
        "url": "https://github.com/Neoooo0909/a-share-daily-review-dashboard",
        "stars": 1,
        "license": "Apache-2.0",
        "role": "A股复盘看板",
        "verdict": "许可证清晰，但重点是情绪和涨停广度，不是独立的题材资料库。",
    },
]


STOCK_CODES = {
    "伯特利": "603596",
    "拓普集团": "601689",
    "保隆科技": "603197",
    "浙江世宝": "002703",
    "恒帅股份": "300969",
    "联创电子": "002036",
    "德赛西威": "002920",
    "格尔软件": "603232",
    "神州信息": "000555",
    "电科网安": "002268",
    "大唐电信": "600198",
    "三未信安": "688489",
    "怡达股份": "300721",
    "帝奥微": "688381",
    "瑞芯微": "603893",
    "埃斯顿": "002747",
    "拓维信息": "002261",
    "高华科技": "688539",
    "波长光电": "301421",
    "茂莱光学": "688502",
    "福光股份": "688010",
    "蓝英装备": "300293",
    "贵州茅台": "600519",
    "飞亚达": "000026",
    "万达电影": "002739",
    "京东方A": "000725",
    "北京君正": "300223",
    "华扬联众": "603825",
    "华虹公司": "688347",
    "南都电源": "300068",
    "深天马A": "000050",
    "雪人股份": "002639",
    "青鸟消防": "002960",
    "韦尔股份": "603501",
}


def clean_name(value: str) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def code_from_symbol(symbol: str) -> str:
    match = re.search(r"(\d{6})$", str(symbol or ""))
    return match.group(1) if match else str(symbol or "")


def load_json(path: Path) -> Any:
    if path.suffix == ".gz":
        with gzip.open(path, "rt", encoding="utf-8") as handle:
            return json.load(handle)
    with path.open(encoding="utf-8") as handle:
        return json.load(handle)


def parse_latest_pool() -> tuple[str, dict[str, dict[str, Any]]]:
    """Read the newest local Eastmoney limit-up pool snapshot."""
    if LATEST_POOL_FILE.exists():
        raw = load_json(LATEST_POOL_FILE)
        result: dict[str, dict[str, Any]] = {}
        for row in raw.get("pool") or []:
            code = str(row.get("code") or "").zfill(6)
            if not code:
                continue
            result[code] = {
                "name": clean_name(row.get("name")),
                "boards": int(row.get("boards") or 0),
                "sealTime": str(row.get("sealTime") or ""),
                "opens": int(row.get("opens") or 0),
                "industry": clean_name(row.get("industry")),
            }
        return str(raw.get("date") or ""), result

    candidates: list[tuple[str, Path, dict[str, Any]]] = []
    for path in POOL_DIR.glob("zt_*.json"):
        try:
            raw = load_json(path)
            qdate = str((raw.get("data") or {}).get("qdate") or "")
            if len(qdate) == 8:
                candidates.append((qdate, path, raw))
        except (OSError, ValueError, TypeError):
            continue
    if not candidates:
        return "", {}
    qdate, _, raw = max(candidates, key=lambda item: item[0])
    pool = raw.get("data", {}).get("pool") or []
    result: dict[str, dict[str, Any]] = {}
    for row in pool:
        code = str(row.get("c") or "").zfill(6)
        if not code:
            continue
        result[code] = {
            "name": clean_name(row.get("n")),
            "boards": int(row.get("lbc") or 0),
            "sealTime": str(row.get("fbt") or ""),
            "opens": int(row.get("zbc") or 0),
            "industry": clean_name(row.get("hybk")),
        }
    latest = f"{qdate[:4]}-{qdate[4:6]}-{qdate[6:]}" if qdate else ""
    return latest, result


def load_history() -> tuple[dict[str, Any], dict[str, dict[str, Any]], dict[str, list[str]]]:
    payload = load_json(HISTORY_FILE)
    days = payload.get("days") or {}
    stock_index: dict[str, dict[str, Any]] = {}
    theme_days: dict[str, list[str]] = defaultdict(list)

    for day in sorted(days):
        bucket = days[day]
        for row in bucket.get("stocks") or []:
            code = code_from_symbol(row.get("sym"))
            name = clean_name(row.get("name"))
            theme = clean_name(row.get("theme"))
            reason = clean_name(row.get("reason"))
            if not code or not name:
                continue
            item = stock_index.setdefault(
                code,
                {
                    "code": code,
                    "name": name,
                    "themes": Counter(),
                    "reasons": Counter(),
                    "dates": [],
                    "change": "",
                },
            )
            item["name"] = name
            reason_tokens = {
                clean_name(token)
                for token in re.split(r"[+＋;；,，、]", reason)
                if clean_name(token)
            }
            labels = {
                label
                for label in ({theme} | reason_tokens)
                if label in KNOWN_THEME_ALIASES and label not in GENERIC_THEME_LABELS
            }
            for label in labels:
                item["themes"][label] += 1
            if reason:
                item["reasons"][reason] += 1
            item["dates"].append(day)
            item["change"] = str(row.get("change") or "")
            for label in labels:
                theme_days[label].append(day)

    for item in stock_index.values():
        item["dates"] = sorted(set(item["dates"]))
        item["lastSeen"] = item["dates"][-1] if item["dates"] else ""
        item["firstSeen"] = item["dates"][0] if item["dates"] else ""
        item["appearances"] = len(item["dates"])
        item["primaryTheme"] = item["themes"].most_common(1)[0][0] if item["themes"] else ""
        item["latestReason"] = ""
        if item["reasons"]:
            item["latestReason"] = item["reasons"].most_common(1)[0][0]

    return payload, stock_index, theme_days


def merge_lianban(
    stock_index: dict[str, dict[str, Any]],
) -> tuple[str, dict[str, int]]:
    if not LIANBAN_FILE.exists():
        return "", {}
    payload = load_json(LIANBAN_FILE)
    latest_date = ""
    board_best: dict[str, int] = {}
    for day, bucket in sorted((payload.get("days") or {}).items()):
        for row in bucket.get("stocks") or []:
            code = code_from_symbol(row.get("sym"))
            if not code:
                continue
            boards = int(row.get("boards") or 0)
            if boards:
                board_best[code] = max(board_best.get(code, 0), boards)
                latest_date = max(latest_date, day)
            if code in stock_index:
                stock_index[code]["snapshotBoard"] = max(
                    int(stock_index[code].get("snapshotBoard") or 0), boards
                )
    return latest_date, board_best


def aggregate_events() -> tuple[list[dict[str, Any]], dict[str, list[dict[str, Any]]]]:
    events: list[dict[str, Any]] = []
    by_theme: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for raw in EVENTS:
        event = dict(raw)
        event["source"] = "韭研公社公开页"
        event["verification"] = "标题与公开链接已核对；全文观点未代替公告核验"
        events.append(event)
        for theme_id in event["themes"]:
            by_theme[theme_id].append(event)
    events.sort(key=lambda row: (row["date"], row["title"]), reverse=True)
    return events, by_theme


def load_industry_seed() -> tuple[dict[str, list[dict[str, Any]]], dict[str, Any]]:
    """Load the user-provided industry chain candidates by theme."""
    if not INDUSTRY_SEED_FILE.exists():
        return {}, {}
    raw = load_json(INDUSTRY_SEED_FILE)
    code_payload = load_json(STOCK_CODES_FILE) if STOCK_CODES_FILE.exists() else {}
    code_by_name = code_payload.get("codes") or {}
    partner_payload = load_json(STOCK_PARTNERS_FILE) if STOCK_PARTNERS_FILE.exists() else {}
    partner_by_name = partner_payload.get("stocks") or {}
    by_theme: dict[str, list[dict[str, Any]]] = defaultdict(list)
    seen: set[tuple[str, str]] = set()
    for direction in raw.get("directions") or []:
        for group in direction.get("groups") or []:
            for segment in group.get("segments") or []:
                for theme_id in segment.get("themeIds") or []:
                    for stock_name in segment.get("stocks") or []:
                        name = clean_name(stock_name)
                        key = (str(theme_id), name)
                        if not name or key in seen:
                            continue
                        seen.add(key)
                        by_theme[str(theme_id)].append({
                            "name": name,
                            "code": code_by_name.get(name) or STOCK_CODES.get(name, ""),
                            "direction": clean_name(direction.get("name")),
                            "group": clean_name(group.get("name")),
                            "segment": clean_name(segment.get("name")),
                            "chainPath": " / ".join([
                                clean_name(direction.get("name")),
                                clean_name(group.get("name")),
                                clean_name(segment.get("name")),
                            ]),
                            "evidence": "产业核心候选",
                            "verification": "待公告与收入占比核验",
                            "partners": partner_by_name.get(name, []),
                        })
    return by_theme, raw.get("meta") or {}


def weekly_series(stock_index: dict[str, dict[str, Any]], aliases: list[str], end: date) -> list[dict[str, Any]]:
    counts: Counter[str] = Counter()
    for item in stock_index.values():
        matched = any(alias in item["themes"] for alias in aliases)
        if not matched:
            continue
        for day_text in item["dates"]:
            try:
                day = date.fromisoformat(day_text)
            except ValueError:
                continue
            if day > end:
                continue
            week_start = day - timedelta(days=day.weekday())
            counts[week_start.isoformat()] += 1
    starts = [end - timedelta(days=end.weekday()) - timedelta(weeks=i) for i in range(11, -1, -1)]
    return [{"week": start.isoformat(), "count": counts[start.isoformat()]} for start in starts]


def recent_count(stock_index: dict[str, dict[str, Any]], aliases: list[str], end: date, days: int) -> int:
    start = end - timedelta(days=days)
    total = 0
    for item in stock_index.values():
        if not any(alias in item["themes"] for alias in aliases):
            continue
        total += sum(1 for day_text in item["dates"] if start < date.fromisoformat(day_text) <= end)
    return total


def stock_record(
    item: dict[str, Any],
    latest_pool: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    code = item["code"]
    pool = latest_pool.get(code) or {}
    return {
        "code": code,
        "name": item["name"],
        "primaryTheme": item.get("primaryTheme") or "当前线索",
        "appearances": int(item.get("appearances") or 0),
        "lastSeen": item.get("lastSeen") or "",
        "latestReason": (item.get("latestReason") or "")[:180],
        "latestBoard": int(pool.get("boards") or item.get("snapshotBoard") or 0),
        "latestSealTime": pool.get("sealTime") or "",
        "latestOpens": int(pool.get("opens") or 0),
        "industry": pool.get("industry") or "",
        "evidence": "近期涨停样本" if item.get("appearances") else "公开页线索",
    }


def build_theme(
    config: dict[str, Any],
    stock_index: dict[str, dict[str, Any]],
    latest_pool: dict[str, dict[str, Any]],
    latest_pool_date: str,
    event_map: dict[str, list[dict[str, Any]]],
    industry_seed: dict[str, list[dict[str, Any]]],
    stock_by_name: dict[str, dict[str, Any]],
    history_end: date,
) -> dict[str, Any]:
    aliases = [clean_name(alias) for alias in config.get("aliases") or []]
    matched_codes: set[str] = set()

    for code, item in stock_index.items():
        if any(alias in item["themes"] for alias in aliases):
            matched_codes.add(code)

    events = event_map.get(config["id"], [])
    for event in events:
        for stock_name in event.get("stocks") or []:
            code = STOCK_CODES.get(stock_name)
            if code:
                matched_codes.add(code)
                if code not in stock_index:
                    stock_index[code] = {
                        "code": code,
                        "name": stock_name,
                        "themes": Counter(),
                        "reasons": Counter(),
                        "dates": [],
                        "change": "",
                        "lastSeen": event["date"],
                        "firstSeen": event["date"],
                        "appearances": 0,
                        "primaryTheme": "公开页线索",
                        "latestReason": event["title"],
                    }
                stock_index[code]["lastSeen"] = max(
                    stock_index[code].get("lastSeen") or "", event["date"]
                )

    recent = recent_count(stock_index, aliases, history_end, 30) if aliases else 0
    total = sum(
        int(stock_index[code].get("appearances") or 0)
        for code in matched_codes
        if code in stock_index
    )
    active_days = len({history_end for _ in [0]})
    if aliases:
        active_days = 0
        for item in stock_index.values():
            if any(alias in item["themes"] for alias in aliases):
                active_days += len(item["dates"])

    stocks = [
        stock_record(stock_index[code], latest_pool)
        for code in matched_codes
        if code in stock_index
    ]
    stocks.sort(
        key=lambda row: (
            -int(row["latestBoard"]),
            -int(row["appearances"]),
            row["lastSeen"],
            row["code"],
        ),
        reverse=False,
    )
    # Ensure newest event-linked names stay visible even if local history is thin.
    stocks.sort(key=lambda row: (row["lastSeen"], row["latestBoard"], row["appearances"]), reverse=True)
    core_stocks = []
    for item in industry_seed.get(config["id"], []):
        observed = stock_by_name.get(item["name"])
        core_stocks.append({
            **item,
            "code": item.get("code") or (observed or {}).get("code", ""),
            "observed": bool(observed),
            "appearances": int((observed or {}).get("appearances") or 0),
            "lastSeen": (observed or {}).get("lastSeen") or "",
            "latestBoard": int(
                (latest_pool.get((observed or {}).get("code", "")) or {}).get("boards") or 0
            ),
        })

    return {
        "id": config["id"],
        "name": config["name"],
        "category": config["category"],
        "aliases": aliases,
        "summary": config["summary"],
        "chain": [
            {"stage": stage, "items": [item for item in items if item]}
            for stage, *items in config["chain"]
        ],
        "watch": config["watch"],
        "tags": config["tags"],
        "featured": bool(config.get("featured")),
        "metrics": {
            "sampleAppearances": total,
            "uniqueStocks": len(matched_codes),
            "coreCandidates": len(core_stocks),
            "recent30Appearances": recent,
            "series": weekly_series(stock_index, aliases, history_end) if aliases else [],
            "latestPoolDate": latest_pool_date,
            "latestBoard": max([int(row["latestBoard"]) for row in stocks] or [0]),
        },
        "stocks": stocks,
        "coreStocks": core_stocks,
        "events": events,
        "eventCount": len(events),
        "freshness": events[0]["date"] if events else (stocks[0]["lastSeen"] if stocks else ""),
    }


def normalize_heat(themes: list[dict[str, Any]]) -> None:
    values = [
        math.log1p(theme["metrics"]["recent30Appearances"])
        + theme["metrics"]["uniqueStocks"] * 0.005
        + theme["eventCount"] * 0.18
        for theme in themes
    ]
    top = max(values or [1])
    for theme, value in zip(themes, values):
        theme["metrics"]["heat"] = round(18 + 82 * value / top) if top else 0


def build_bundle() -> dict[str, Any]:
    history, stock_index, _ = load_history()
    latest_pool_date, latest_pool = parse_latest_pool()
    lianban_date, _ = merge_lianban(stock_index)
    events, event_map = aggregate_events()
    industry_seed, industry_meta = load_industry_seed()
    stock_by_name = {item["name"]: item for item in stock_index.values()}

    history_days = sorted((history.get("days") or {}).keys())
    if not history_days:
        raise RuntimeError("first_board_data.json has no history days")
    history_end = date.fromisoformat(history_days[-1])

    themes = [
        build_theme(
            config,
            stock_index,
            latest_pool,
            latest_pool_date,
            event_map,
            industry_seed,
            stock_by_name,
            history_end,
        )
        for config in THEME_CONFIG
    ]
    for theme in themes:
        theme["category"] = THEME_TO_DIRECTION.get(theme["id"], "other")
    normalize_heat(themes)
    themes.sort(
        key=lambda row: (
            -int(row["featured"]),
            -row["eventCount"],
            -row["metrics"]["heat"],
            row["name"],
        )
    )

    categories = []
    for category in CATEGORIES:
        count = len(themes) if category["id"] == "all" else sum(
            1 for theme in themes if theme["category"] == category["id"]
        )
        categories.append({**category, "count": count})

    stock_map: dict[str, dict[str, Any]] = {}
    for theme in themes:
        for stock in [*theme["stocks"], *theme["coreStocks"]]:
            stock_key = stock.get("code") or stock["name"]
            target = stock_map.setdefault(
                stock_key,
                {
                    **stock,
                    "themeIds": [],
                    "themeNames": [],
                    "evidenceTypes": [],
                },
            )
            evidence = stock.get("evidence") or "近期涨停样本"
            if evidence not in target["evidenceTypes"]:
                target["evidenceTypes"].append(evidence)
            if theme["id"] not in target["themeIds"]:
                target["themeIds"].append(theme["id"])
                target["themeNames"].append(theme["name"])
    stocks = sorted(
        stock_map.values(),
        key=lambda row: (row["lastSeen"], row["latestBoard"], row["appearances"]),
        reverse=True,
    )

    now = datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds")
    return {
        "meta": {
            "title": "潜庐题材库",
            "generatedAt": now,
            "historyStart": history_days[0],
            "historyEnd": history_days[-1],
            "historyDays": len(history_days),
            "lianbanSnapshotDate": lianban_date,
            "latestPoolDate": latest_pool_date,
            "publicEventDate": events[0]["date"] if events else "",
            "sourceSummary": [
                "首板历史：东方财富涨停池 + 开盘啦涨停原因（本地快照）",
                "最新连板：东方财富涨停池（本地快照）",
                "事件线索：韭研公社公开页标题与链接",
                "题材分类：本应用编辑层，不替代行业分类或公司公告",
                f"产业核心池：{industry_meta.get('source', '用户提供的产业方向清单')}（候选，待公告核验）",
                "自动更新：交易日盘后由 GitHub Actions 重建并部署",
            ],
            "disclaimer": "仅作公开信息整理与研究，不构成投资建议。主题归类与来源归因可能存在误差，涉及公司业务和订单均需回到公告核验。",
        },
        "categories": categories,
        "themes": themes,
        "events": events,
        "stocks": stocks,
        "research": RESEARCH,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT_FILE)
    args = parser.parse_args()

    bundle = build_bundle()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(
        json.dumps(bundle, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(
        f"built {len(bundle['themes'])} themes, "
        f"{len(bundle['events'])} events, {len(bundle['stocks'])} stocks -> {args.out}"
    )


if __name__ == "__main__":
    main()
