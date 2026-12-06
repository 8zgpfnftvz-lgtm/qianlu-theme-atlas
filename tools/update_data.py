#!/usr/bin/env python3
"""Refresh the theme library's market snapshot from public sources.

The GitHub workflow runs this after the A-share close. It intentionally keeps
only observed first-board samples and the latest limit-up pool. Theme/cycle
judgements remain governed by the repository-level strategy handbook.
"""

from __future__ import annotations

import argparse
import datetime as dt
import gzip
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
SOURCE_DIR = ROOT / "source_data"
HISTORY_FILE = SOURCE_DIR / "first_board_data.json.gz"
LATEST_POOL_FILE = SOURCE_DIR / "latest_pool.json"
SW_FILE = ROOT / "sw.js"

EASTMONEY_API = "https://push2ex.eastmoney.com/getTopicZTPool"
KPL_API = "https://apphwhq.longhuvip.com/w1/api/index.php"
KPL_UA = "Dalvik/2.1.0 (Linux; U; Android 12; ALN-AL00 Build/W528JS)"
BEIJING = dt.timezone(dt.timedelta(hours=8))


def beijing_now() -> dt.datetime:
    return dt.datetime.now(BEIJING).replace(microsecond=0)


def clean_text(value: Any) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def market_symbol(code: str, market: int = 0) -> str:
    code = str(code or "").zfill(6)
    if code.startswith(("4", "8", "92")):
        return "bj" + code
    if market == 1 or code.startswith(("6", "9")):
        return "sh" + code
    return "sz" + code


def is_main_board(symbol: str) -> bool:
    return (
        symbol.startswith(("sh600", "sh601", "sh603", "sh605"))
        or symbol.startswith(("sz000", "sz001", "sz002", "sz003"))
    )


def bar_time(value: Any) -> str:
    text = str(int(value or 0)).zfill(6)
    return text[:2] + ":" + text[2:4] + ":" + text[4:] if len(text) == 6 else ""


def curl_json(request: urllib.request.Request) -> dict[str, Any]:
    args = [
        "curl", "-L", "--max-time", "30", "-sS",
        "-X", request.get_method(),
        request.full_url,
    ]
    for key, value in request.header_items():
        args.extend(["-H", f"{key}: {value}"])
    if request.data:
        args.extend(["--data-binary", request.data.decode("utf-8", "replace")])
    completed = subprocess.run(args, capture_output=True, text=True, timeout=40)
    if completed.returncode != 0:
        raise RuntimeError(completed.stderr.strip() or f"curl exited {completed.returncode}")
    payload = json.loads(completed.stdout)
    if not isinstance(payload, dict):
        raise RuntimeError("curl upstream did not return a JSON object")
    return payload


def request_json(request: urllib.request.Request, attempts: int = 3) -> dict[str, Any]:
    last_error: Exception | None = None
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                payload = json.loads(response.read().decode("utf-8", "replace"))
            if not isinstance(payload, dict):
                raise RuntimeError("upstream did not return a JSON object")
            return payload
        except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
            last_error = exc
            try:
                return curl_json(request)
            except (OSError, RuntimeError, subprocess.SubprocessError, json.JSONDecodeError):
                pass
            if attempt + 1 < attempts:
                time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"request failed after {attempts} attempts: {last_error}")


def fetch_eastmoney_pool(day: str) -> tuple[str, list[dict[str, Any]]]:
    query = urllib.parse.urlencode({
        "ut": "7eea3edcaed734bea9cbfc24409ed989",
        "dpt": "wz.ztzt",
        "Pageindex": "0",
        "pagesize": "1000",
        "sort": "fbt:asc",
        "date": day.replace("-", ""),
    })
    request = urllib.request.Request(
        EASTMONEY_API + "?" + query,
        headers={
            "User-Agent": "Mozilla/5.0",
            "Referer": "https://quote.eastmoney.com/",
        },
    )
    payload = request_json(request)
    data = payload.get("data") or {}
    pool = data.get("pool") or []
    qdate = str(data.get("qdate") or "")
    if len(qdate) != 8 or not pool:
        raise RuntimeError("东方财富涨停池为空或日期不可用")
    actual = f"{qdate[:4]}-{qdate[4:6]}-{qdate[6:]}"
    return actual, pool


def fetch_kpl_reasons(day: str) -> tuple[str, dict[str, dict[str, str]]]:
    params = {
        "a": "GetPlateInfo_w38",
        "st": "100",
        "c": "DailyLimitResumption",
        "PhoneOSNew": "1",
        "DeviceID": "qianlu-theme-bot",
        "VerSion": "5.21.0.2",
        "Index": "0",
        "apiv": "w42",
        "Day": day,
    }
    request = urllib.request.Request(
        KPL_API,
        data=urllib.parse.urlencode(params).encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            "User-Agent": KPL_UA,
            "Connection": "Keep-Alive",
        },
    )
    payload = request_json(request)
    reasons: dict[str, dict[str, str]] = {}
    for group in payload.get("list") or []:
        group_name = clean_text(group.get("ZSName"))
        for row in group.get("StockList") or []:
            if not isinstance(row, list) or len(row) < 18:
                continue
            code = str(row[0] or "").zfill(6)
            if len(code) != 6:
                continue
            symbol = market_symbol(code)
            theme = clean_text(row[16])
            if not theme or theme in ("-", "其他"):
                theme = group_name if group_name and group_name != "其他" else ""
            reasons[symbol] = {
                "name": clean_text(row[1]),
                "theme": theme,
                "detail": clean_text(row[17]),
                "concepts": clean_text(row[11]),
            }
    return clean_text(payload.get("date")), reasons


def compact_pool(pool: list[dict[str, Any]], day: str) -> list[dict[str, Any]]:
    rows = []
    for item in pool:
        code = str(item.get("c") or "").zfill(6)
        if len(code) != 6:
            continue
        rows.append({
            "code": code,
            "name": clean_text(item.get("n")),
            "boards": max(1, int(item.get("lbc") or 1)),
            "sealTime": bar_time(item.get("fbt")),
            "opens": int(item.get("zbc") or 0),
            "industry": clean_text(item.get("hybk")),
        })
    return rows


def first_board_record(
    day: str,
    pool: list[dict[str, Any]],
    reasons: dict[str, dict[str, str]],
    reasons_aligned: bool,
) -> dict[str, Any]:
    stocks = []
    for item in pool:
        code = str(item.get("c") or "").zfill(6)
        market = int(item.get("m") or 0)
        symbol = market_symbol(code, market)
        boards = max(1, int(item.get("lbc") or 1))
        if boards != 1 or not is_main_board(symbol):
            continue
        reason = reasons.get(symbol, {}) if reasons_aligned else {}
        theme = reason.get("theme") or clean_text(item.get("hybk")) or "其他"
        pct = float(item.get("zdp") or 0)
        stocks.append({
            "sym": symbol,
            "name": clean_text(item.get("n")),
            "theme": theme,
            "reason": reason.get("theme") or theme,
            "change": ("+" if pct > 0 else "") + f"{pct:.2f}%",
            "status": "success",
            "statusText": "封板",
            "firstTime": bar_time(item.get("fbt")),
            "opens": int(item.get("zbc") or 0),
            "industry": clean_text(item.get("hybk")),
            "reasonDetail": reason.get("detail") or "",
            "reasonSource": "开盘啦" if reason else "行业",
        })
    source = "东方财富涨停池 + 开盘啦 DailyLimitResumption"
    if not reasons_aligned:
        source += "（涨停原因日期未对齐，行业兜底）"
    return {
        "date": day,
        "source": source,
        "fetchedAt": beijing_now().isoformat(),
        "stocks": sorted(stocks, key=lambda row: (row.get("firstTime") or "", row["sym"])),
    }


def load_json(path: Path, fallback: dict[str, Any]) -> dict[str, Any]:
    if not path.exists():
        return fallback
    try:
        if path.suffix == ".gz":
            with gzip.open(path, "rt", encoding="utf-8") as handle:
                value = json.load(handle)
        else:
            value = json.loads(path.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else fallback
    except (OSError, json.JSONDecodeError):
        return fallback


def save_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    raw = (
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"
    ).encode("utf-8")
    if path.suffix == ".gz":
        with temporary.open("wb") as handle:
            with gzip.GzipFile(fileobj=handle, mode="wb", mtime=0) as compressed:
                compressed.write(raw)
    else:
        temporary.write_bytes(raw)
    os.replace(temporary, path)


def import_legacy(path: Path) -> dict[str, Any]:
    legacy = load_json(path, {})
    days = legacy.get("days") or {}
    compact_days: dict[str, Any] = {}
    for day, bucket in sorted(days.items()):
        stocks = []
        for row in bucket.get("stocks") or []:
            stocks.append({
                "sym": clean_text(row.get("sym")),
                "name": clean_text(row.get("name")),
                "theme": clean_text(row.get("theme")),
                "reason": clean_text(row.get("reason")),
                "change": clean_text(row.get("change")),
                "status": clean_text(row.get("status")),
                "statusText": clean_text(row.get("statusText")),
                "firstTime": clean_text(row.get("firstTime")),
                "opens": int(row.get("opens") or 0),
                "industry": clean_text(row.get("industry")),
                "reasonDetail": clean_text(row.get("reasonDetail")),
                "reasonSource": clean_text(row.get("reasonSource")),
            })
        compact_days[day] = {
            "date": day,
            "source": clean_text(bucket.get("source")),
            "fetchedAt": clean_text(bucket.get("fetchedAt")),
            "stocks": stocks,
        }
    return {
        "generatedAt": clean_text(legacy.get("generatedAt")),
        "source": "东方财富涨停池 + 开盘啦 DailyLimitResumption",
        "days": compact_days,
    }


def bump_service_worker(now: dt.datetime) -> None:
    source = SW_FILE.read_text(encoding="utf-8")
    version = f"qianlu-theme-auto-{now:%Y%m%d-%H%M}"
    updated, count = re.subn(
        r'const CACHE_VERSION = "[^"]+";',
        f'const CACHE_VERSION = "{version}";',
        source,
        count=1,
    )
    if count != 1:
        raise RuntimeError("cannot update CACHE_VERSION in sw.js")
    SW_FILE.write_text(updated, encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", help="交易日 YYYY-MM-DD；默认使用北京时间当天")
    parser.add_argument("--allow-latest", action="store_true", help="允许上游返回最近交易日")
    parser.add_argument("--force", action="store_true", help="覆盖已经存在的当日数据")
    parser.add_argument("--import-legacy", type=Path, help="从旧版 first_board_data.json 初始化")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    now = beijing_now()
    history = load_json(
        HISTORY_FILE,
        {
            "generatedAt": "",
            "source": "东方财富涨停池 + 开盘啦 DailyLimitResumption",
            "days": {},
        },
    )

    if args.import_legacy:
        imported = import_legacy(args.import_legacy)
        imported["generatedAt"] = now.isoformat()
        save_json(HISTORY_FILE, imported)
        print(f"Imported {len(imported['days'])} day(s) -> {HISTORY_FILE}")
        return 0

    requested = args.date or now.date().isoformat()
    actual, pool = fetch_eastmoney_pool(requested)
    if actual != requested and not args.allow_latest:
        raise RuntimeError(f"涨停池日期未对齐：请求 {requested}，返回 {actual}")

    days = history.setdefault("days", {})
    existing = days.get(actual) or {}
    if existing.get("stocks") and not args.force:
        print(f"{actual} already present; no market data change.")
        return 0

    reasons_day = ""
    reasons: dict[str, dict[str, str]] = {}
    try:
        reasons_day, reasons = fetch_kpl_reasons(actual)
    except Exception as exc:
        print(f"warning: Kaipanla reasons unavailable: {exc}", file=sys.stderr)

    reasons_aligned = reasons_day == actual
    if not reasons_aligned:
        # Industry labels are not a valid substitute for event themes.
        raise RuntimeError(
            f"开盘啦涨停原因未对齐：涨停池 {actual}，原因日期 {reasons_day or '不可用'}；"
            "拒绝写入行业兜底数据"
        )
    record = first_board_record(actual, pool, reasons, reasons_aligned)
    days[actual] = record
    actual_day = dt.date.fromisoformat(actual)
    cutoff = (actual_day - dt.timedelta(days=400)).isoformat()
    history["days"] = dict(sorted(
        (day, bucket) for day, bucket in days.items() if day >= cutoff
    ))
    history["generatedAt"] = now.isoformat()
    history["source"] = "东方财富涨停池 + 开盘啦 DailyLimitResumption"

    latest = {
        "date": actual,
        "fetchedAt": now.isoformat(),
        "source": "东方财富涨停池",
        "pool": compact_pool(pool, actual),
    }
    save_json(HISTORY_FILE, history)
    save_json(LATEST_POOL_FILE, latest)
    bump_service_worker(now)
    print(
        f"Updated {actual}: {len(record['stocks'])} first board(s), "
        f"{len(latest['pool'])} limit-up row(s), reasons_aligned={reasons_aligned}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
