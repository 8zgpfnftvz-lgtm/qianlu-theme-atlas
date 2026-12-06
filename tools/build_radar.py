#!/usr/bin/env python3
"""Build emerging-theme and mystical-mapping radar data."""

from __future__ import annotations

import gzip
import html
import json
import re
import subprocess
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
HISTORY_FILE = ROOT / "source_data" / "first_board_data.json.gz"
THEMES_FILE = ROOT / "data" / "themes.json"
OUTPUT_FILE = ROOT / "data" / "radar.json"
JIYAN_HOME = "https://www.jiuyangongshe.com/"
BEIJING = timezone(timedelta(hours=8))

GENERIC_LABELS = {
    "并购重组", "股权转让", "控制权变更", "控制权变更预期",
    "中报预增", "三季报预增", "年报预增", "一季报预增", "业绩预增",
    "国企改革", "央企改革", "地方国企", "低价股", "破净", "壳资源",
}

MYSTIC_KEYWORDS = [
    "玄学", "生肖", "字辈", "谐音", "跨年龙", "龙年", "蛇年", "马年",
    "东方系", "名字炒作", "麻将", "方位炒作",
]

NAME_FAMILIES = [
    ("龙", "龙字辈"), ("马", "马字辈"), ("华", "华字辈"),
    ("东方", "东方系"), ("西", "西字辈"), ("南", "南字辈"), ("北", "北字辈"),
]


def load_json(path: Path) -> dict[str, Any]:
    if path.suffix == ".gz":
        with gzip.open(path, "rt", encoding="utf-8") as handle:
            value = json.load(handle)
    else:
        value = json.loads(path.read_text(encoding="utf-8"))
    return value if isinstance(value, dict) else {}


def clean_html(value: str) -> str:
    value = re.sub(r"<[^>]+>", " ", value or "")
    return re.sub(r"\s+", " ", html.unescape(value)).strip()


def request_text(url: str) -> str:
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml",
            "Accept-Language": "zh-CN,zh;q=0.9",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.read().decode("utf-8", "replace")
    except Exception:
        completed = subprocess.run(
            ["curl", "-L", "--max-time", "30", "-sS", url],
            capture_output=True,
            text=True,
            timeout=40,
            check=False,
        )
        if completed.returncode != 0:
            raise RuntimeError(completed.stderr.strip() or "Jiuyan request failed")
        return completed.stdout


def parse_jiuyan(source: str) -> tuple[list[str], list[str]]:
    titles = []
    for match in re.finditer(
        r'<div class="book-title[^"]*"[^>]*>(.*?)</div>',
        source,
        re.S,
    ):
        title = clean_html(match.group(1))
        if len(title) >= 6 and title not in titles:
            titles.append(title)

    stock_names = []
    for match in re.finditer(
        r'href="/search/[^"]+\?k=([^&"]+)[^"]*"[^>]*>(.*?)</a>',
        source,
        re.S,
    ):
        encoded = match.group(1)
        name = clean_html(match.group(2)) or urllib.parse.unquote(encoded)
        name = clean_html(name)
        if 2 <= len(name) <= 12 and name not in stock_names:
            stock_names.append(name)
    return titles[:20], stock_names[:120]


def confidence(stock_count: int, source_count: int, cap: int = 88) -> tuple[int, str]:
    score = min(cap, 8 + stock_count * 13 + source_count * 8)
    if score >= 60:
        return score, "共识增强"
    if score >= 35:
        return score, "正在形成"
    return score, "新线索"


def build() -> dict[str, Any]:
    history = load_json(HISTORY_FILE)
    theme_bundle = load_json(THEMES_FILE)
    days = history.get("days") or {}
    if not days:
        raise RuntimeError("first-board history is empty")
    latest_day = max(days)
    day = days[latest_day]
    stocks = day.get("stocks") or []

    source_warning = ""
    try:
        source = request_text(JIYAN_HOME)
        titles, page_stocks = parse_jiuyan(source)
    except Exception as exc:
        titles, page_stocks = [], []
        source_warning = f"韭研公开页暂不可用：{exc}"
    title_text = " ".join(titles)

    known = set()
    for theme in theme_bundle.get("themes") or []:
        known.add(theme.get("name") or "")
        known.update(theme.get("aliases") or [])
    known = {clean_html(item) for item in known if item}

    theme_groups: dict[str, list[str]] = defaultdict(list)
    for stock in stocks:
        label = clean_html(stock.get("theme"))
        if label:
            theme_groups[label].append(stock.get("name") or "")

    new_themes = []
    for term, names in theme_groups.items():
        if term in known or term in GENERIC_LABELS or len(term) < 2:
            continue
        article_hits = sum(term in title for title in titles)
        if len(names) < 2 and article_hits < 2:
            continue
        score, state = confidence(len(names), article_hits)
        new_themes.append({
            "term": term,
            "stockCount": len(names),
            "articleCount": article_hits,
            "stocks": list(dict.fromkeys(names))[:12],
            "confidence": score,
            "state": state,
            "sourceTitles": [title for title in titles if term in title][:3],
        })
    new_themes.sort(key=lambda item: (-item["confidence"], item["term"]))
    new_themes = new_themes[:8]

    mystical_terms = {
        keyword for keyword in MYSTIC_KEYWORDS if keyword in title_text
    }
    for stock in stocks:
        reason = f"{stock.get('theme', '')} {stock.get('reasonDetail', '')}"
        for keyword in MYSTIC_KEYWORDS:
            if keyword in reason:
                mystical_terms.add(keyword)

    universe = list(dict.fromkeys(
        [stock.get("name") or "" for stock in stocks] + page_stocks
    ))
    mystic_candidates = []
    for needle, label in NAME_FAMILIES:
        matched = [name for name in universe if needle in name]
        if len(matched) < 2:
            continue
        source_count = sum(needle in title for title in titles)
        direct_signal = any(
            term in title_text or term in mystical_terms
            for term in (label, "字辈", "玄学", "生肖", "谐音")
        )
        if not direct_signal and source_count == 0:
            continue
        score, state = confidence(len(matched), source_count, cap=72)
        mystic_candidates.append({
            "term": label,
            "stockCount": len(matched),
            "articleCount": source_count,
            "stocks": matched[:12],
            "confidence": score,
            "state": "情绪映射",
            "sourceTitles": [
                title for title in titles
                if needle in title or any(term in title for term in ("玄学", "字辈", "生肖", "谐音"))
            ][:3],
        })

    for term in mystical_terms:
        if any(item["term"] == term for item in mystic_candidates):
            continue
        related_titles = [title for title in titles if term in title]
        mystic_candidates.append({
            "term": term,
            "stockCount": 0,
            "articleCount": len(related_titles),
            "stocks": [],
            "confidence": 20 if not related_titles else min(48, 20 + len(related_titles) * 8),
            "state": "情绪映射",
            "sourceTitles": related_titles[:3],
        })
    mystic_candidates.sort(key=lambda item: (-item["confidence"], item["term"]))
    mystic_candidates = mystic_candidates[:6]

    now = datetime.now(BEIJING).replace(microsecond=0)
    return {
        "meta": {
            "generatedAt": now.isoformat(),
            "marketDate": latest_day,
            "jiuyanTitleCount": len(titles),
            "note": "新题材为自动聚类线索；玄学概念只表示名称或情绪映射，不代表公司业务。",
            "sourceWarning": source_warning,
        },
        "newThemes": new_themes,
        "mysticThemes": mystic_candidates,
    }


def main() -> None:
    payload = build()
    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    temporary = OUTPUT_FILE.with_suffix(".json.tmp")
    temporary.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    temporary.replace(OUTPUT_FILE)
    print(
        f"radar: {len(payload['newThemes'])} new theme(s), "
        f"{len(payload['mysticThemes'])} mystical mapping(s)"
    )


if __name__ == "__main__":
    main()
