#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
`2026 씨텍상황판` 구글 시트의 `종합판정` 탭 ↔ Seetec-Status 판정 데이터 양방향 동기화

  시트 → 앱 : M열(수동판정)·N열(수동메모)을 읽어 data/manual.json 에 저장하고
              data/history.json · data/latest.json 의 해당 슬롯에 반영한다.
              (자동판정은 auto_status 로 보존, 최종 status 는 수동판정으로 교체)
  앱 → 시트 : data/history.json · data/latest.json 의 자동판정(A~L열)과
              O열 최종판정 수식만 갱신한다. M·N열은 절대 건드리지 않는다.

gog(구글 계정 연결)가 필요한 단계는 이 스크립트에만 있다.
`update_status.py` 는 gog 없이(GitHub Actions 포함) 돌 수 있고,
`data/manual.json` 만 읽어 수동판정을 재적용한다.

사용
  python3 scripts/sync_sheet.py                 # 수동판정 읽기 → 앱 반영 → 시트에 자동판정 쓰기
  python3 scripts/sync_sheet.py --pull-only     # 시트 → 앱
  python3 scripts/sync_sheet.py --push-only     # 앱 → 시트 (A:L, O)
  python3 scripts/sync_sheet.py --init          # 탭 생성 + 헤더/서식 + 전체 적재 (최초 1회)
  python3 scripts/sync_sheet.py --status        # 시트/로컬 상태만 확인
  python3 scripts/sync_sheet.py --dry-run       # 실제 쓰기 없이 계획만 출력
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
MANUAL_PATH = DATA / "manual.json"

SHEET_ID = "1wRwpyXuzoCSYqsI6mq47RHG4t68SwMmI5HldKAcXZzE"
TAB = "종합판정"
HEADERS = [
    "날짜", "구분", "최저파고(m)", "최고파고(m)", "최대풍속(m/s)", "최대돌풍(m/s)",
    "최저시정(m)", "이슬점차(°C)", "해무시간(h)", "특보/도선", "자동판정", "판정사유",
    "수동판정", "수동메모", "최종판정",
]
COL_M, COL_N = 13, 14          # 1-based: M, N
VALID = ("Open", "Caution", "Closed")
SLOTS = (("오전", "am"), ("오후", "pm"))
SLOT_ORDER = {"오전": 0, "오후": 1}


# ------------------------------------------------------------------ gog 호출
class GogError(RuntimeError):
    def __init__(self, msg: str, code: str = ""):
        super().__init__(msg)
        self.code = code


def gog(args: list[str], *, tries: int = 6, delay: float = 15.0,
        timeout: int = 180, readonly: bool = False) -> dict:
    """gog 실행 후 JSON 봉투(dict)를 돌려준다. 429 는 대기 후 재시도."""
    cmd = ["gog"] + (["--readonly"] if readonly else []) + args + ["--json"]
    last: GogError | None = None
    for i in range(tries):
        try:
            p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        except FileNotFoundError as e:               # gog 미설치(GitHub Actions 등)
            raise GogError(f"gog 실행 파일 없음: {e}", "no_gog") from e
        except subprocess.TimeoutExpired as e:
            raise GogError(f"gog 시간 초과({timeout}s): {' '.join(args)}", "timeout") from e
        out = (p.stdout or "").strip()
        try:
            env = json.loads(out)
        except json.JSONDecodeError:
            msg = (p.stderr or out or "").strip().splitlines()
            raise GogError(f"gog 출력 해석 실패: {msg[-1] if msg else p.returncode}") from None
        if env.get("ok"):
            return env
        code = str(env.get("code") or "")
        msg = str(env.get("message") or "")
        last = GogError(msg or code or "gog 실패", code)
        if code in ("rate_limited", "retryable") and i < tries - 1:
            wait = delay * (i + 1)
            print(f"    … {code}: {wait:.0f}초 대기 후 재시도 ({i + 1}/{tries - 1})")
            time.sleep(wait)
            continue
        raise last
    raise last or GogError("gog 실패")


def _find_values(node) -> list | None:
    """gog JSON 봉투 어디에 있든 values 2차원 배열을 찾아낸다."""
    if isinstance(node, dict):
        v = node.get("values")
        if isinstance(v, list):
            return v
        for key in ("result", "data", "file", "spreadsheet"):
            if key in node:
                got = _find_values(node[key])
                if got is not None:
                    return got
        for val in node.values():
            got = _find_values(val)
            if got is not None:
                return got
    elif isinstance(node, list):
        for item in node:
            got = _find_values(item)
            if got is not None:
                return got
    return None


# ------------------------------------------------------------------ 시트 읽기/쓰기
def _load_saved_values(env: dict) -> list | None:
    """gog 가 큰 응답을 파일(tool-results/gog-*.txt)로 저장한 경우 그 파일에서 values 를 읽는다.

    종합판정 탭 전체(733행, ~170KB)는 한 번에 stdout 으로 안 나오고
    `data.values = {omitted: "list", items: N}` + `data.saved_to` 로만 온다.
    """
    if not isinstance(env, dict):
        return None
    data = env.get("data") if isinstance(env.get("data"), dict) else None
    if not data or not data.get("saved_to"):
        return None
    saved = str(data["saved_to"])
    cands = [Path(saved)]
    if not Path(saved).is_absolute():
        cands += [ROOT.parent.parent / saved, Path("/workspace") / saved, Path.cwd() / saved]
    for p in cands:
        try:
            if not p.exists():
                continue
            txt = p.read_text(encoding="utf-8")
            try:
                d = json.loads(txt)
            except json.JSONDecodeError:
                d = json.loads(txt[txt.find("{"):])
            got = _find_values(d)
            if got is None and isinstance(d, dict):
                got = (d.get("data") or {}).get("values")
            if isinstance(got, list):
                return got
        except Exception:  # noqa: BLE001
            continue
    return None


def read_tab(last_row: int = 1000) -> list[list[str]]:
    """종합판정 탭을 읽는다. Sheets 읽기 할당량(429)에 걸리면 Drive xlsx 내려받기로 우회."""
    try:
        env = gog(["sheets", "get", SHEET_ID, f"{TAB}!A1:O{last_row}"], readonly=True, tries=2, delay=5)
        rows = _find_values(env)
        if rows is None:
            rows = _load_saved_values(env)      # 큰 응답은 파일로 저장됨
        rows = rows or []
        return [list(r) + [""] * (15 - len(r)) for r in rows]
    except GogError as e:
        if e.code in ("not_found", "invalid"):
            raise
        print(f"    … 시트 직접 읽기 실패({e.code or 'error'}) — xlsx 내려받기로 대체합니다", flush=True)
        return read_tab_export(last_row)


def read_tab_export(last_row: int = 1000) -> list[list[str]]:
    """gog drive download(xlsx)로 탭 값을 읽는다 — Sheets 읽기 할당량을 쓰지 않는다."""
    cache = ROOT / ".cache"
    cache.mkdir(exist_ok=True)
    out = cache / "tab_export.xlsx"
    try:
        out.unlink()
    except OSError:
        pass
    args = ["drive", "download", SHEET_ID, "--format=xlsx", f"--out={out}"]
    try:
        gog(args, readonly=True, tries=2)
    except GogError as e:
        if "absolute paths are not allowed" in str(e):          # 워크스페이스 밖 경로
            rel = os.path.relpath(out, os.getcwd())
            gog(["drive", "download", SHEET_ID, "--format=xlsx", f"--out={rel}"],
                readonly=True, tries=2)
        else:
            raise
    if not out.exists():
        raise GogError("xlsx 내려받기 결과 파일이 없습니다.", "no_export")
    return parse_xlsx_tab(out, TAB, last_row)


def parse_xlsx_tab(path: Path, tab_name: str, last_row: int = 1000) -> list[list[str]]:
    """xlsx 에서 특정 탭을 15열 문자열 행으로 읽는다(표준 라이브러리만 사용)."""
    import re
    import zipfile
    from xml.etree import ElementTree as ET

    NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    RID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
    with zipfile.ZipFile(path) as z:
        shared: list[str] = []
        try:
            sst = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in sst.findall(f"{NS}si"):
                shared.append("".join(t.text or "" for t in si.iter(f"{NS}t")))
        except KeyError:
            pass
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rid = None
        for sh in wb.iter(f"{NS}sheet"):
            if sh.get("name") == tab_name:
                rid = sh.get(RID)
                break
        if not rid:
            raise GogError(f"xlsx 에 '{tab_name}' 탭이 없습니다.", "not_found")
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        target = None
        for rel in rels:
            if rel.get("Id") == rid:
                target = rel.get("Target")
                break
        if not target:
            raise GogError("xlsx 시트 경로를 찾지 못했습니다.", "not_found")
        sheet_path = target.lstrip("/")
        if not sheet_path.startswith("xl/"):
            sheet_path = "xl/" + sheet_path
        root = ET.fromstring(z.read(sheet_path))

    rows: list[list[str]] = []
    for row in root.iter(f"{NS}row"):
        if int(row.get("r") or 0) > last_row:
            continue
        cells = {}
        for c in row:
            ref = c.get("r") or ""
            m = re.match(r"([A-Z]+)", ref)
            if not m:
                continue
            col = 0
            for ch in m.group(1):
                col = col * 26 + (ord(ch) - 64)
            if col > 15:
                continue
            t = c.get("t")
            v = c.find(f"{NS}v")
            if t == "s" and v is not None:
                try:
                    val = shared[int(v.text)]
                except (ValueError, IndexError):
                    val = ""
            elif t == "inlineStr":
                is_ = c.find(f"{NS}is")
                val = "".join(x.text or "" for x in is_.iter(f"{NS}t")) if is_ is not None else ""
            else:
                val = v.text if v is not None else ""
            cells[col - 1] = val if val is not None else ""
        if not cells:
            continue
        rows.append([cells.get(i, "") for i in range(15)])
    return rows


def tab_exists() -> bool:
    try:
        read_tab(1)
        return True
    except GogError as e:
        if e.code in ("not_found", "empty_results", "invalid"):
            return False
        raise


def add_tab() -> None:
    gog(["sheets", "add-tab", SHEET_ID, TAB])


def norm_date(v) -> str | None:
    s = str(v or "").strip()
    if not s:
        return None
    if len(s) >= 10 and s[4] in "-./ " and s[7] in "-./ ":
        y, m, d = s[:4], s[5:7], s[8:10]
        if y.isdigit() and m.isdigit() and d.isdigit():
            return f"{y}-{int(m):02d}-{int(d):02d}"
    # 엑셀 직렬값으로 넘어온 경우
    try:
        f = float(s)
        if 40000 < f < 60000:
            return date(1899, 12, 30).toordinal() and (
                date.fromordinal(date(1899, 12, 30).toordinal() + int(f)).isoformat()
            )
    except ValueError:
        pass
    for fmt in ("%Y. %m. %d.", "%Y/%m/%d", "%m/%d/%Y"):
        try:
            import datetime as _dt
            return _dt.datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def norm_status(v) -> str | None:
    s = str(v or "").strip()
    if not s:
        return None
    low = s.lower()
    for ok in VALID:
        if low == ok.lower():
            return ok
    if low in ("정상", "오픈", "open "):
        return "Open"
    if low in ("주의",):
        return "Caution"
    if low in ("폐쇄", "클로즈", "close"):
        return "Closed"
    return None


def collect_overrides(rows: list[list[str]], warn=print) -> dict:
    """M(수동판정)·N(수동메모)이 채워진 행만 뽑아 {date: {slot: {status, note}}} 로."""
    out: dict[str, dict[str, dict]] = {}
    for i, row in enumerate(rows[1:], start=2):        # 1행은 헤더
        ds = norm_date(row[0])
        slot = str(row[1] or "").strip()
        if not ds or slot not in ("오전", "오후"):
            continue
        raw_m = str(row[COL_M - 1] if len(row) >= COL_M else "").strip()
        note = str(row[COL_N - 1] if len(row) >= COL_N else "").strip()
        if not raw_m and not note:
            continue
        st = norm_status(raw_m)
        if raw_m and not st:
            warn(f"    ! {i}행({ds} {slot}) 수동판정 값 '{raw_m}' 은 Open/Caution/Closed 가 아니라 무시합니다.")
        if not st and not note:
            continue
        out.setdefault(ds, {})[slot] = {"status": st, "note": note or None}
    return out


def write_values(range_a1: str, values: list[list], *, raw: bool) -> None:
    payload = json.dumps(values, ensure_ascii=False, separators=(",", ":"))
    gog(["sheets", "update", SHEET_ID, range_a1, f"--values-json={payload}",
         f"--input={'RAW' if raw else 'USER_ENTERED'}"], timeout=240)


# ------------------------------------------------------------------ 앱 데이터
def load_json(name: str) -> dict | None:
    p = DATA / name
    if not p.exists():
        return None
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def save_json(name: str, obj: dict) -> None:
    p = DATA / name
    with open(p, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def save_manual(overrides: dict) -> None:
    DATA.mkdir(exist_ok=True)
    payload = {
        "updated_at": time.strftime("%Y-%m-%dT%H:%M:%S+09:00"),
        "source": f"{TAB} 탭 M·N열",
        "sheet_id": SHEET_ID,
        "tab": TAB,
        "overrides": overrides,
    }
    with open(MANUAL_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")


def load_overrides() -> dict:
    try:
        with open(MANUAL_PATH, encoding="utf-8") as f:
            d = json.load(f)
        ov = d.get("overrides")
        return ov if isinstance(ov, dict) else {}
    except FileNotFoundError:
        return {}
    except Exception as e:  # noqa: BLE001
        print(f"    ! data/manual.json 읽기 실패: {e}")
        return {}


def _apply(days: list[dict], overrides: dict) -> int:
    """update_status.py 의 apply_manual 을 우선 사용(로직 한 곳 유지)."""
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from update_status import apply_manual  # type: ignore
        return apply_manual(days, overrides)
    except Exception as e:  # noqa: BLE001
        print(f"    ! update_status.apply_manual 사용 불가({e}) — 내장 로직으로 처리")
        return _apply_fallback(days, overrides)


def _apply_fallback(days: list[dict], overrides: dict) -> int:
    n = 0
    for day in days:
        per = overrides.get(day.get("date") or "")
        if not isinstance(per, dict):
            continue
        for slot, key in SLOTS:
            ov = per.get(slot)
            if not isinstance(ov, dict):
                continue
            s = day.get(key)
            if not s:
                continue
            st = norm_status(ov.get("status"))
            note = str(ov.get("note") or "").strip()
            if not st and not note:
                continue
            s.setdefault("auto_status", s.get("status"))
            s.setdefault("auto_reasons", list(s.get("reasons") or []))
            if st:
                s["manual_status"] = st
                s["manual"] = True
                s["status"] = st
                s["overridden"] = st != s.get("auto_status")
            if note:
                s["manual_note"] = note
            n += 1
    return n


def _reset(days: list[dict]) -> None:
    """이전에 적용된 수동판정을 자동판정으로 되돌린다(시트에서 M·N을 지운 경우)."""
    for day in days:
        for _, key in SLOTS:
            s = day.get(key)
            if not isinstance(s, dict):
                continue
            if s.get("auto_status"):
                s["status"] = s["auto_status"]
            for k in ("auto_status", "auto_reasons", "manual", "manual_status",
                      "manual_note", "overridden"):
                s.pop(k, None)


def _summary(days: list[dict], until: date) -> dict:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from update_status import build_summary  # type: ignore
    return build_summary(days, until)


def pull(overrides: dict | None = None, *, warn=print) -> dict:
    """시트 M·N → data/manual.json → history/latest 반영."""
    if overrides is None:
        overrides = collect_overrides(read_tab(), warn=warn)
    save_manual(overrides)

    stats = {"overrides": sum(len(v) for v in overrides.values()), "dates": len(overrides),
             "applied_history": 0, "applied_latest": 0}
    history, latest = load_json("history.json"), load_json("latest.json")
    if not history or not latest:
        warn("    ! data/history.json 또는 latest.json 이 없어 반영을 건너뜁니다.")
        return stats

    hist_days = history.get("days") or []
    _reset(hist_days)
    stats["applied_history"] = _apply(hist_days, overrides)

    # 예보 구간(latest)은 history 와 겹치는 날짜를 history 쪽 값으로 맞춘다
    latest_days = latest.get("days") or []
    _reset(latest_days)
    hist_idx = {d["date"]: d for d in hist_days}
    for day in latest_days:
        base = hist_idx.get(day["date"])
        if base:
            for _, key in SLOTS:
                if base.get(key):
                    day[key] = base[key]
    stats["applied_latest"] = _apply(latest_days, overrides)


    # 요약(월별·연간) 재계산 — 최종 status 기준
    try:
        until = date.fromisoformat(str(history.get("end") or latest.get("today")))
        all_days = hist_days + [d for d in (latest.get("days") or [])
                                if d["date"] > (history.get("end") or "")]
        summary = _summary(all_days, until)
        history["summary"] = summary
        latest["summary"] = summary["totals"]
        for key in ("history.json", "latest.json"):
            pass
        save_json("history.json", history)
        save_json("latest.json", latest)
    except Exception as e:  # noqa: BLE001
        warn(f"    ! 요약 재계산 실패(파일은 그대로 저장): {e}")
        save_json("history.json", history)
        save_json("latest.json", latest)
    return stats


def _row_key(row: list) -> tuple[str, str] | None:
    """행의 (날짜, 구분) 키 — 종합판정 탭을 날짜+구분 기준으로 잇는 기준."""
    if len(row) < 2:
        return None
    ds = norm_date(row[0])
    slot = str(row[1] or "").strip()
    return (ds, slot) if ds and slot in SLOT_ORDER else None


def combine_with_sheet(rows: list[list], existing: list[list]) -> list[list]:
    """기존 `종합판정` 탭 행(전년도 포함)을 보존한 채 날짜+구분 키로 upsert 후 정렬한다.

    연도가 바뀌어 history.json 이 새 연도만 담게 돼도 기존 연도 행을 덮어쓰거나 지우지 않고
    날짜+구분 기준으로 이어 붙인다(예: 2026-12-31 아래에 2027-01-01…).
    A~L 열만 취급하고 M·N(수동판정·메모) 은 건드리지 않는다.
    """
    by_key: dict[tuple[str, str], list] = {}
    for r in (existing or [])[1:]:
        k = _row_key(r)
        if not k:
            continue
        by_key[k] = [r[i] if i < len(r) else "" for i in range(12)]
    for r in rows:
        k = _row_key(r)
        if k:
            by_key[k] = r
    ordered = sorted(by_key, key=lambda k: (k[0], SLOT_ORDER[k[1]]))
    return [by_key[k] for k in ordered]


def merged_rows() -> list[list]:
    """history(과거)+latest(예보) 를 날짜/슬롯 순으로 합쳐 A~L 값 행을 만든다."""
    history, latest = load_json("history.json"), load_json("latest.json")
    if not history or not latest:
        raise SystemExit("data/history.json 또는 latest.json 이 없습니다. update_status.py 를 먼저 실행하세요.")
    by_date: dict[str, dict] = {}
    for day in (history.get("days") or []) + (latest.get("days") or []):
        by_date[day["date"]] = day           # 뒤에 오는 latest 가 겹치면 덮어씀(예보 보정)

    rows: list[list] = []
    for ds in sorted(by_date):
        day = by_date[ds]
        for slot, key in SLOTS:
            s = day.get(key)
            if not s:
                continue
            auto_status = s.get("auto_status") or s.get("status") or ""
            auto_reasons = s.get("auto_reasons")
            if auto_reasons is None:
                auto_reasons = s.get("reasons") or []
            special = []
            if (s.get("advisory") or {}).get("closed"):
                special.append("특보")
            if (s.get("pilot") or {}).get("cancelled"):
                special.append("도선")
            wave = s.get("wave") or {}
            wind = s.get("wind") or {}
            fog = s.get("fog") or {}
            rows.append([
                ds, slot,
                _n(wave.get("low")), _n(wave.get("high")),
                _n(wind.get("max")), _n(wind.get("gust_max")),
                _n(fog.get("min_visibility"), 0), _n(fog.get("min_dewpoint_spread")),
                _n(fog.get("fog_hours"), 0),
                ", ".join(special),
                auto_status,
                ", ".join(auto_reasons),
            ])
    return rows


def _n(v, nd: int = 1):
    if v is None or v == "":
        return ""
    try:
        f = float(v)
    except (TypeError, ValueError):
        return ""
    return int(f) if nd == 0 else round(f, nd)


def push(*, dry_run: bool = False, existing: list[list] | None = None) -> dict:
    """앱 → 시트(A:L·O). 기존 탭 행을 읽어 전년도 행을 보존한 채 날짜+구분으로 잇는다."""
    rows = merged_rows()
    if not rows:
        raise SystemExit("쓸 행이 없습니다.")
    if existing is None:
        existing = read_tab()
    full = combine_with_sheet(rows, existing)
    end = len(full) + 1
    formulas = [[f'=IF(M{r}<>"",M{r},K{r})'] for r in range(2, end + 1)]

    stats = {"rows": len(full), "merged": len(rows), "kept": max(0, len(existing) - 1),
             "first": full[0][0], "last": full[-1][0], "range": f"2~{end}행"}
    if dry_run:
        print(f"    (dry-run) A2:L{end} {len(full)}행(병합 {len(rows)}행 · 기존 {stats['kept']}행 보존), "
              f"O2:O{end} 수식")
        print(f"    첫 행 {full[0]} / 마지막 행 {full[-1]}")
        return stats

    write_values(f"{TAB}!A2:L{end}", full, raw=True)          # M·N 은 건드리지 않음
    write_values(f"{TAB}!O2:O{end}", formulas, raw=False)
    return stats


# ------------------------------------------------------------------ 서식(최초 1회)
def format_tab(end_row: int) -> list[str]:
    """헤더·고정·열너비·M열 드롭다운·조건부 서식. 실패한 항목은 이름만 모아 돌려준다."""
    done, failed = [], []

    def step(name: str, fn):
        try:
            print(f"    · {name} …", flush=True)
            fn()
            done.append(name)
        except GogError as e:
            print(f"    ! {name} 실패: {e}", flush=True)
            failed.append(f"{name}({e})")

    header_fmt = json.dumps({
        "backgroundColor": {"red": 0.176, "green": 0.227, "blue": 0.31},
        "textFormat": {"bold": True, "foregroundColor": {"red": 1, "green": 1, "blue": 1}},
        "horizontalAlignment": "CENTER",
        "verticalAlignment": "MIDDLE",
        "wrapStrategy": "WRAP",
    })
    step("헤더 서식", lambda: gog([
        "sheets", "format", SHEET_ID, f"{TAB}!A1:O1",
        f"--format-json={header_fmt}",
        "--format-fields=backgroundColor,textFormat.bold,textFormat.foregroundColor,"
        "horizontalAlignment,verticalAlignment,wrapStrategy",
    ]))
    step("머리글 고정", lambda: gog([
        "sheets", "freeze", SHEET_ID, "--rows=1", "--cols=2", f"--sheet={TAB}"]))
    step("열 너비", lambda: gog(["sheets", "resize-columns", SHEET_ID, f"{TAB}!A:O", "--auto"]))

    def validation():
        args = ["sheets", "validation", "set", "--type=ONE_OF_LIST", SHEET_ID,
                f"{TAB}!M2:M{end_row}", "--strict=false", "--show-custom-ui"]
        for v in VALID:
            args.append(f"--value={v}")
        args.append("--input-message=비워 두면 K열 자동판정을 씁니다. Open / Caution / Closed 중 선택.")
        gog(args)

    step("M열 드롭다운", validation)

    colors = {
        "Closed": {"red": 0.99, "green": 0.86, "blue": 0.86},
        "Caution": {"red": 1.0, "green": 0.94, "blue": 0.78},
        "Open": {"red": 0.85, "green": 0.95, "blue": 0.87},
    }
    for col in ("K", "M", "O"):
        for status, bg in colors.items():
            fmt = json.dumps({"backgroundColor": bg})
            step(f"{col}열 {status} 색", lambda col=col, status=status, fmt=fmt: gog([
                "sheets", "conditional-format", "add", SHEET_ID, f"{TAB}!{col}2:{col}{end_row}",
                "--type=text-eq", f"--expr={status}", f"--format-json={fmt}",
                "--format-fields=backgroundColor",
            ]))
    return done, failed


def ensure_tab() -> bool:
    """탭이 없으면 만들고 True(새로 만듦)를 돌려준다."""
    try:
        rows = read_tab(3)
    except GogError as e:
        if e.code not in ("not_found", "invalid", "empty_results"):
            raise
        add_tab()
        return True
    if not rows or not any(str(c).strip() for c in rows[0]):
        write_values(f"{TAB}!A1:O1", [HEADERS], raw=True)
        return True
    if [str(c).strip() for c in rows[0][:len(HEADERS)]] != HEADERS:
        print("    … 헤더가 예상과 달라 A1:O1 을 다시 씁니다.")
        write_values(f"{TAB}!A1:O1", [HEADERS], raw=True)
    return False


# ------------------------------------------------------------------ CLI
def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="종합판정 탭 ↔ Seetec-Status 동기화")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--pull-only", action="store_true", help="시트 → 앱")
    g.add_argument("--push-only", action="store_true", help="앱 → 시트")
    g.add_argument("--init", action="store_true", help="탭·서식 생성 후 전체 적재")
    g.add_argument("--status", action="store_true", help="상태만 확인")
    ap.add_argument("--dry-run", action="store_true", help="실제 쓰기 없이 계획만")
    args = ap.parse_args(argv)

    try:
        if args.status:
            rows = read_tab()
            ov = collect_overrides(rows, warn=lambda *_: None)
            print(f"[i] {TAB}: {len(rows) - 1}행 · 수동판정 {sum(len(v) for v in ov.values())}건"
                  f" ({len(ov)}일)")
            print(f"[i] data/manual.json: {sum(len(v) for v in load_overrides().values())}건")
            try:
                print(f"[i] 합칠 행: {len(merged_rows())}")
            except SystemExit as e:
                print(f"[i] {e}")
            return 0

        if args.init:
            created = ensure_tab()
            print(f"[i] 탭 {'생성' if created else '확인'} 완료 — {TAB}")
            rows = merged_rows()
            end = len(rows) + 1
            done, failed = ([] if args.dry_run else format_tab(end))
            print(f"[i] 서식 {len(done)}건 적용" + (f", 실패 {len(failed)}건: {failed}" if failed else ""))
            s = push(dry_run=args.dry_run)
            print(f"[i] 적재 {s['rows']}행 ({s['first']} ~ {s['last']})")
            print(f"[i] 수동판정 {len(load_overrides())}일치 보존")
            return 0

        if args.push_only:
            s = push(dry_run=args.dry_run)
            print(f"[i] 시트 쓰기 {s['rows']}행 ({s['first']} ~ {s['last']}) · 범위 {s['range']}")
            return 0

        # 기본: pull → push (--pull-only 면 pull 까지만)
        existing = read_tab()
        overrides = collect_overrides(existing)
        s = pull(overrides)
        print(f"[i] 수동판정 {s['overrides']}건({s['dates']}일) 반영 "
              f"— history {s['applied_history']}슬롯 / latest {s['applied_latest']}슬롯")
        if args.pull_only:
            return 0
        p = push(dry_run=args.dry_run, existing=existing)
        print(f"[i] 시트 쓰기 {p['rows']}행 ({p['first']} ~ {p['last']}) · 범위 {p['range']}"
              f" (병합 {p['merged']}행 · 기존 {p['kept']}행 보존)")
        return 0
    except GogError as e:
        print(f"[!] gog 호출 실패({e.code or 'error'}): {e}")
        return 3


if __name__ == "__main__":
    sys.exit(main())
