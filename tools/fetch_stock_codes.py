#!/usr/bin/env python3
"""Refresh the A-share name-to-code map from Eastmoney's public quote list."""

from __future__ import annotations

import json
import re
import subprocess
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "source_data" / "stock_codes.json"
BEIJING = timezone(timedelta(hours=8))
API = "https://push2.eastmoney.com/api/qt/clist/get"
MARKETS = "m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23,m:0+t:81+s:2048"
LOCAL_UNIVERSE = ROOT.parent / "复盘工具" / "out" / "universe.json"


def request_json(url: str) -> dict:
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0", "Referer": "https://quote.eastmoney.com/"},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read().decode("utf-8", "replace"))
    except Exception:
        completed = subprocess.run(
            ["curl", "-L", "--max-time", "30", "-sS", url],
            capture_output=True,
            text=True,
            timeout=40,
            check=False,
        )
        if completed.returncode != 0:
            raise RuntimeError(completed.stderr.strip() or "stock code request failed")
        return json.loads(completed.stdout)


def main() -> None:
    query = urllib.parse.urlencode({
        "pn": "1",
        "pz": "10000",
        "po": "1",
        "np": "1",
        "fltt": "2",
        "invt": "2",
        "fid": "f12",
        "fs": MARKETS,
        "fields": "f12,f14",
    })
    codes = {}
    source_name = "东方财富 A股行情列表"
    try:
        payload = request_json(API + "?" + query)
        rows = ((payload.get("data") or {}).get("diff") or [])
        for row in rows:
            code = str(row.get("f12") or "").strip()
            name = str(row.get("f14") or "").strip()
            if len(code) == 6 and name:
                codes[name] = code
    except Exception:
        if not LOCAL_UNIVERSE.exists():
            raise
        rows = json.loads(LOCAL_UNIVERSE.read_text(encoding="utf-8"))
        source_name = "本地全市场行情快照"
        for row in rows:
            code = str(row.get("code") or "").strip()
            name = re.sub(r"^(XD|XR|DR)", "", str(row.get("name") or "").strip())
            if len(code) == 6 and name:
                codes[name] = code
    if len(codes) < 4000:
        raise RuntimeError(f"stock code map is incomplete: {len(codes)}")
    payload = {
        "generatedAt": datetime.now(BEIJING).replace(microsecond=0).isoformat(),
        "source": source_name,
        "codes": codes,
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temporary = OUTPUT.with_suffix(".json.tmp")
    temporary.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    temporary.replace(OUTPUT)
    print(f"wrote {len(codes)} stock codes -> {OUTPUT}")


if __name__ == "__main__":
    main()
