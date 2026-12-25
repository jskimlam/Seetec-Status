#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
대산항 씨텍(SEETEC) 부두 종합 포트 클로징 판정 파이프라인

파고(씨텍상황판 시트 + 기상청 해상예보 + Open-Meteo Marine)와
해무(시정·이슬점차·습도), 바람(풍속·돌풍), 기상특보·도선예보를 묶어
오전(00~11시) / 오후(12~23시) 슬롯별로 Open / Caution / Closed 를 판정한다.

산출물
  data/history.json : <현재 연도(KST)>-01-01 ~ 오늘 (연간 재판정 이력)
  data/latest.json  : 어제 ~ 오늘+7일 (현재·단기 예보 + 요약 통계 — 해를 넘기면 이듬해 1월 초까지 포함)
  data/archive-YYYY.json : 연도가 바뀌면 직전 연도의 history.json 을 그대로 보존(자동 아카이브)

연도 기준
  YEAR 를 하드코딩하지 않고 실행 시점의 KST 연도(now_kst().date().year)를 쓴다.
  1월 1일 첫 실행에서 직전 해 history.json 을 data/archive-YYYY.json 으로 남긴 뒤
  새 연도의 history.json 을 1월 1일부터 다시 쓴다. (GitHub Actions 에서도 그대로 동작)

사용
  python3 scripts/update_status.py            # 전체 갱신
  python3 scripts/update_status.py --offline  # 네트워크 없이 로컬 파일만(테스트)
  python3 scripts/update_status.py --sync-sheet  # 갱신 후 구글 시트 `종합판정` 탭과 동기화(로컬·gog 필요)

수동판정
data/manual.json 의 수동판정(`종합판정` 탭 M·N열)을 마지막에 덮어쓴다.
파일이 없거나 gog 가 없는 환경(GitHub Actions)에서도 그대로 동작한다.
"""

from __future__ import annotations

import argparse
import io
import json
import math
import os
import re
import sys
import time
from datetime import date, datetime, timedelta, timezone

import requests

try:  # PDF 파싱은 선택적(없으면 해상예보 보완만 생략)
    from pypdf import PdfReader
except Exception:  # pragma: no cover
    PdfReader = None

KST = timezone(timedelta(hours=9))
FORECAST_DAYS = 7  # 오늘 + 7일

# ---------------------------------------------------------------- 데이터 원천
SHEET_URL = (
    "https://script.google.com/macros/s/"
    "AKfycbzLD2zu_d5fGBfruTV8IYS6FeGbI9x2t5ONinY4UvUJOqL2f8K4_7FVL5LokHp3N7b6/exec"
)
KMA_PDF_URL = "https://www.weather.go.kr/repositary/xml/fct/rpt_wid_day_{ymd}{hh}00_133.pdf"
OPENMETEO_ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
OPENMETEO_FORECAST = "https://api.open-meteo.com/v1/forecast"
OPENMETEO_MARINE = "https://marine-api.open-meteo.com/v1/marine"
PILOT_URL = "http://www.ds-pilot.co.kr/forecast/status"

LAT, LON = 37.01, 126.42          # 대산항 인근 육상/해상 격자
MARINE_LAT, MARINE_LON = 37.05, 126.35
HOURLY_VARS = (
    "weather_code,temperature_2m,dew_point_2m,relative_humidity_2m,"
    "wind_speed_10m,wind_gusts_10m,precipitation"
)

SEETEC_PIER_PREFIX = "MDH"        # 씨텍 선석 MDH-21 ~ MDH-26

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
    )
}

# ---------------------------------------------------------------- 판정 기준
TH = {
    "closed": {
        "wave_high": 2.5,      # m
        "wind": 14.0,          # m/s
        "gust": 18.0,          # m/s
        "vis": 1000,           # m 미만
        "fog_spread": 1.0,     # ℃ 이하
        "fog_rh": 95,          # %
        "fog_calm": 3.5,       # m/s 이하
        "fog_hours": 3,        # 시간 이상 지속
        "fog_code_hours": 1,   # WMO 45/48 시간
    },
    "caution": {
        "wave_high": 2.0,
        "wind": 10.0,
        "gust": 14.0,
        "vis": 2000,           # 1000 ~ 2000m 미만
        "fog_spread": 2.0,
        "fog_rh": 90,
        "fog_hours": 3,
    },
}

WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"]
SLOTS = ("오전", "오후")
MANUAL_STATUSES = ("Open", "Caution", "Closed")
MANUAL_FILE = "manual.json"        # 구글 시트 `종합판정` M·N열에서 가져온 수동판정(gog 불필요)


# ---------------------------------------------------------------- 유틸
def now_kst() -> datetime:
    return datetime.now(KST)


def current_year(now: datetime | None = None) -> int:
    """KST 기준 현재 연도 — 해가 바뀌면 자동으로 다음 해가 된다(하드코딩 없음)."""
    return (now or now_kst()).astimezone(KST).date().year


def iso(d: date) -> str:
    return d.isoformat()


def fnum(v, nd=1):
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return round(f, nd)


def get(url, *, params=None, timeout=45, retries=3, sleep=2.0, binary=False, headers=None):
    last = None
    for i in range(retries):
        try:
            r = requests.get(
                url, params=params, timeout=timeout, headers=headers or HEADERS,
                allow_redirects=True,
            )
            if r.status_code == 200:
                return r.content if binary else r
            body = ""
            try:
                body = " ".join((r.text or "")[:300].split())
            except Exception:  # noqa: BLE001
                pass
            last = f"HTTP {r.status_code} {body}".strip()
        except Exception as e:  # noqa: BLE001
            last = f"{type(e).__name__}: {e}"
        if i < retries - 1:
            time.sleep(sleep * (i + 1))
    raise RuntimeError(f"{url} 요청 실패 ({last})")


def source_state(ok: bool, note: str = "", **extra) -> dict:
    d = {"ok": ok, "note": note}
    d.update({k: v for k, v in extra.items() if v is not None})
    return d


# ---------------------------------------------------------------- 1) 파고: 씨텍상황판 시트
def load_sheet(state: dict, offline_file: str | None = None, year: int | None = None) -> dict:
    """{(date, '오전'|'오후'): {'low','high','status'}} — 읽기 전용.

    GAS(SHEET_URL)는 지금 `시트1`(2026년)만 돌려준다 → 연도가 바뀌어도 오류 없이 {} 에서
    시작해 기상청·해상모델 보완으로 판정이 이어진다. `year` 를 주면 그 해 행이 몇 개
    왔는지 note 에 남겨 상태 확인에 쓴다.
    """
    rows = []
    try:
        if offline_file and os.path.exists(offline_file):
            with open(offline_file, encoding="utf-8") as f:
                payload = json.load(f)
        else:
            r = get(SHEET_URL, timeout=40, retries=3)
            payload = r.json()
        rows = payload.get("data", payload) if isinstance(payload, dict) else payload
        if not isinstance(rows, list):
            raise ValueError("예상과 다른 응답 형식")
        state.update(source_state(True, f"{len(rows)}행 수신", rows=len(rows)))
    except Exception as e:  # noqa: BLE001
        state.update(source_state(False, f"시트 조회 실패: {e}"))
        return {}

    out = {}
    for row in rows:
        try:
            d = str(row.get("date", "")).strip()
            slot = str(row.get("time", "")).strip()
            if not d or slot not in SLOTS:
                continue
            low = fnum(row.get("low"))
            high = fnum(row.get("high"))
            out[(d, slot)] = {
                "low": low,
                "high": high,
                "status": str(row.get("status", "")).strip() or None,
            }
        except Exception:  # noqa: BLE001
            continue
    if year is not None:
        n_year = sum(1 for (ds, _) in out if ds.startswith(f"{year}-"))
        base = str(state.get("note") or "").strip()
        state["note"] = (f"{base} · {year}년 {n_year}행" if base else f"{year}년 {n_year}행")
    return out


# ---------------------------------------------------------------- 2) 파고: 기상청 해상예보(단기예보 통보문)
def parse_kma_pdf(pdf_bytes: bytes, base_day: date) -> dict:
    """서해중부 남쪽 안쪽먼바다 오늘~글피 오전/오후 파고·풍속 범위."""
    if PdfReader is None:
        raise RuntimeError("pypdf 없음")
    reader = PdfReader(io.BytesIO(pdf_bytes))
    text = "\n".join((p.extract_text() or "") for p in reader.pages)

    issued = None
    m = re.search(r"(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(\d{1,2})시\s*(\d{1,2})분\s*발표", text)
    if m:
        issued = datetime(
            int(m.group(1)), int(m.group(2)), int(m.group(3)),
            int(m.group(4)), int(m.group(5)), tzinfo=KST,
        )

    summary = ""
    msum = re.search(r"날씨종합\s*\n?(.{0,400})", text, re.S)
    if msum:
        summary = " ".join(msum.group(1).split())[:300]

    start = text.find("남쪽\n안쪽먼바다")
    if start < 0:
        raise RuntimeError("해상예보 구역(남쪽 안쪽먼바다) 미검출")
    end = text.find("남쪽\n바깥먼바다", start)
    block = text[start: end if end > 0 else start + 4000]
    flat = " ".join(block.split())
    pairs = re.findall(r"(\d+(?:\.\d+)?)\s*~\s*(\d+(?:\.\d+)?)", flat)
    if len(pairs) < 16:
        raise RuntimeError(f"해상예보 파싱 부족({len(pairs)}쌍)")

    pairs = pairs[:16]
    out = {}
    for i in range(8):
        d = base_day + timedelta(days=i // 2)
        slot = SLOTS[i % 2]
        wmin, wmax = fnum(pairs[i * 2][0]), fnum(pairs[i * 2][1])
        wl, wh = fnum(pairs[i * 2 + 1][0]), fnum(pairs[i * 2 + 1][1])
        out.setdefault(iso(d), {})[slot] = {
            "wind_min": wmin, "wind_max": wmax,
            "wave_low": wl, "wave_high": wh,
        }
    return {"issued": issued, "summary": summary, "slots": out}


def load_kma(now: datetime, state: dict, offline_file: str | None = None) -> dict:
    """가장 최근 발표 회차(05/11/17시) 통보문 → 씨텍 인근 해역 파고·풍속."""
    if offline_file and os.path.exists(offline_file):
        with open(offline_file, "rb") as f:
            data = f.read()
        try:
            res = parse_kma_pdf(data, now.date())
            state.update(source_state(True, "로컬 파일", issued=iso(res["issued"].date()) if res["issued"] else None))
            return res
        except Exception as e:  # noqa: BLE001
            state.update(source_state(False, f"로컬 PDF 파싱 실패: {e}"))
            return {}

    # 현재 시각보다 같거나 앞선 발표 회차부터 거꾸로 시도
    hours = [h for h in (17, 11, 5) if h <= now.hour] or [17]
    candidates = []
    for h in hours:
        candidates.append((now.date(), h))
    prev = now.date() - timedelta(days=1)
    candidates.extend([(prev, 17), (prev, 11), (now.date(), 23)])

    last_err = ""
    for d, h in candidates:
        url = KMA_PDF_URL.format(ymd=d.strftime("%Y%m%d"), hh=f"{h:02d}")
        try:
            r = get(url, timeout=40, retries=1, binary=True)
            res = parse_kma_pdf(r, d)
            state.update(source_state(
                True, f"{d.isoformat()} {h:02d}시 발표",
                issued=iso(res["issued"].date()) if res["issued"] else None,
            ))
            return res
        except Exception as e:  # noqa: BLE001
            last_err = f"{d.isoformat()} {h:02d}시: {e}"
            continue
    state.update(source_state(False, f"기상청 통보문 수집 실패({last_err})"))
    return {}


# ---------------------------------------------------------------- 3) 해무·바람: Open-Meteo
def _owm_payload(payload: dict) -> list[dict]:
    h = payload.get("hourly") or {}
    times = h.get("time") or []
    out = []
    for i, t in enumerate(times):
        def px(k, nd=None):
            arr = h.get(k) or []
            if i >= len(arr):
                return None
            return fnum(arr[i], nd) if nd is not None else arr[i]

        try:
            dt = datetime.fromisoformat(t)
        except ValueError:
            continue
        out.append({
            "dt": dt,
            "date": dt.date().isoformat(),
            "hour": dt.hour,
            "code": px("weather_code"),
            "t": px("temperature_2m", 1),
            "td": px("dew_point_2m", 1),
            "rh": px("relative_humidity_2m", 0),
            "wind": px("wind_speed_10m", 1),
            "gust": px("wind_gusts_10m", 1),
            "vis": px("visibility", 0),
            "precip": px("precipitation", 1),
        })
    return out


def load_openmeteo(now: datetime, state: dict) -> list[dict]:
    today = now.date()
    start = date(today.year, 1, 1)
    hours: dict[tuple[str, int], dict] = {}

    # (a) 예보 API: 최근 과거 + 향후 (시정 포함)
    try:
        r = get(OPENMETEO_FORECAST, params={
            "latitude": LAT, "longitude": LON, "timezone": "Asia/Seoul",
            "hourly": HOURLY_VARS + ",visibility",
            "wind_speed_unit": "ms",
            "past_days": 3, "forecast_days": FORECAST_DAYS + 1,
        }, timeout=50)
        rows = _owm_payload(r.json())
        for row in rows:
            hours[(row["date"], row["hour"])] = row
        state["forecast"] = source_state(
            True, f"{len(rows)}시간(최근 3일 과거 ~ +{FORECAST_DAYS}일)")
    except Exception as e:  # noqa: BLE001
        state["forecast"] = source_state(False, f"예보 API 실패: {e}")

    # (b) 아카이브 API: 1월 1일 ~ (가능한 최근일)
    end = today - timedelta(days=1)
    for attempt in range(4):
        if end < start:
            break
        try:
            r = get(OPENMETEO_ARCHIVE, params={
                "latitude": LAT, "longitude": LON, "timezone": "Asia/Seoul",
                "start_date": iso(start), "end_date": iso(end),
                "hourly": HOURLY_VARS, "wind_speed_unit": "ms",
            }, timeout=70)
            rows = _owm_payload(r.json())
            added = 0
            for row in rows:
                key = (row["date"], row["hour"])
                if key not in hours or row["date"] < (today - timedelta(days=2)).isoformat():
                    hours[key] = row
                added += 1
            state["archive"] = source_state(
                True, f"{iso(start)} ~ {iso(end)} ({added}시간)")
            break
        except Exception as e:  # noqa: BLE001
            msg = str(e)
            m = re.search(r"to (\d{4}-\d{2}-\d{2})", msg)
            if m:
                try:
                    allowed = date.fromisoformat(m.group(1))
                    if allowed < end:
                        end = allowed
                        continue
                except ValueError:
                    pass
            state["archive"] = source_state(False, f"아카이브 API 실패: {e}")
            break

    return sorted(hours.values(), key=lambda r: (r["date"], r["hour"]))


def load_marine(now: datetime, state: dict) -> dict:
    """{(date, slot): {'low','high'}} — 보조 파고(너울 포함 총파고)."""
    try:
        r = get(OPENMETEO_MARINE, params={
            "latitude": MARINE_LAT, "longitude": MARINE_LON, "timezone": "Asia/Seoul",
            "hourly": "wave_height,wind_wave_height,swell_wave_height",
            "past_days": 1, "forecast_days": FORECAST_DAYS + 1,
        }, timeout=50)
        h = r.json().get("hourly") or {}
        buckets: dict[tuple[str, str], list[float]] = {}
        for i, t in enumerate(h.get("time") or []):
            try:
                dt = datetime.fromisoformat(t)
            except ValueError:
                continue
            wh = (h.get("wave_height") or [None] * (i + 1))[i]
            wh = fnum(wh)
            if wh is None:
                continue
            slot = "오전" if dt.hour < 12 else "오후"
            buckets.setdefault((dt.date().isoformat(), slot), []).append(wh)
        out = {}
        for key, vals in buckets.items():
            if vals:
                out[key] = {"low": round(min(vals), 1), "high": round(max(vals), 1)}
        state.update(source_state(True, f"{len(out)}슬롯(보조)"))
        return out
    except Exception as e:  # noqa: BLE001
        state.update(source_state(False, f"Marine API 실패: {e}"))
        return {}


# ---------------------------------------------------------------- 4) 도선예보(대산항도선사회)
def load_pilot(state: dict) -> dict:
    """씨텍 선석(MDH-21~26) 도선예보 행과 기상 사유 취소 여부."""
    try:
        r = get(PILOT_URL, timeout=30)
        html = r.text if hasattr(r, "text") else r.decode("utf-8", "replace")
        m = re.search(r"var\s+mydata\s*=\s*(\[.*?\]);\s*\n", html, re.S)
        if not m:
            raise RuntimeError("예보 데이터(mydata) 미검출")
        rows = json.loads(m.group(1))
    except Exception as e:  # noqa: BLE001
        state.update(source_state(False, f"도선예보 조회 실패: {e}"))
        return {"rows": [], "seetec_rows": [], "weather_cancel": False}

    seetec, cancels = [], []
    for row in rows:
        pts = f"{row.get('CD_POINTS', '')} {row.get('CD_POINTE', '')}"
        if SEETEC_PIER_PREFIX not in pts:
            continue
        text = " ".join(str(row.get(k, "")) for k in
                        ("FG_STATUS", "NM_TEXT", "NM_TEXT_FORECAST"))
        item = {
            "date": row.get("DT_SHIP"),
            "time": row.get("TM_SHIP"),
            "from": row.get("CD_POINTS"),
            "to": row.get("CD_POINTE"),
            "ship": row.get("NM_CALLSIGN"),
            "status": row.get("FG_STATUS"),
            "note": (row.get("NM_TEXT") or row.get("NM_TEXT_FORECAST") or "").strip(),
        }
        seetec.append(item)
        if "취소" in text:
            item["cancelled"] = True
            cancels.append(item)

    weather_words = ("기상", "풍랑", "안개", "해무", "강풍", "태풍")
    weather_cancel = any(
        any(w in f"{c.get('note','')} {c.get('status','')}" for w in weather_words)
        for c in cancels
    )
    note = (
        f"씨텍(MDH) 예보 {len(seetec)}건"
        + (f", 취소 {len(cancels)}건" if cancels else "")
        if rows else "씨텍(MDH) 예보 없음"
    )
    state.update(source_state(True, note, rows=len(rows)))
    return {
        "rows": rows,
        "seetec_rows": seetec,
        "cancels": cancels,
        "weather_cancel": weather_cancel,
    }


# ---------------------------------------------------------------- 5) 기상특보
def load_advisory(kma: dict, state: dict) -> dict:
    """기상청 통보문 '날씨종합' 문구에서 해상 특보/풍랑 유의 여부를 읽는다.

    weather.go.kr 특보(종합) 화면은 자바스크립트로만 그려져 서버 수집이 되지 않아,
    자동 수집 가능한 통보문 문구와 도선 취소를 근거로 삼고 한계를 함께 남긴다.
    """
    summary = (kma or {}).get("summary", "") or ""
    text = " ".join(summary.split())
    active = False   # 특보 발효(주의보/경보)
    hard = False     # 포트 클로징 근거로 쓰는 강한 신호
    mention = False  # 통보문에 풍랑/안개 '유의' 정도만 언급된 경우(참고용)
    if text:
        if re.search(r"(풍랑|강풍|해무|안개)\s*(주의보|경보)", text):
            active, hard = True, True
        elif re.search(r"(풍랑|강풍|해무|안개)[^.]{0,20}유의", text):
            mention = True
    state.update(source_state(
        bool(text),
        ("통보문 종합문 기준: " + (text[:120] if text else "문구 없음")),
        active=active,
    ))
    return {"active": active, "hard": hard, "mention": mention, "text": text[:200]}


# ---------------------------------------------------------------- 6) 슬롯 판정
def slot_hours(hours: list[dict]) -> dict[tuple[str, str], list[dict]]:
    buckets: dict[tuple[str, str], list[dict]] = {}
    for row in hours:
        slot = "오전" if row["hour"] < 12 else "오후"
        buckets.setdefault((row["date"], slot), []).append(row)
    return buckets


def judge_slot(d: str, slot: str, hrows: list[dict], *, wave: dict | None,
               kma_slot: dict | None, marine: dict | None, sheet_status: str | None,
               advisory: dict, pilot: dict, today: date) -> dict:
    c, w = TH["closed"], TH["caution"]

    # --- 파고
    wave_src, wave_low, wave_high = None, None, None
    if wave and wave.get("high") is not None:
        wave_low, wave_high = wave.get("low"), wave.get("high")
        wave_src = "시트"
    elif kma_slot and kma_slot.get("wave_high") is not None:
        wave_low, wave_high = kma_slot.get("wave_low"), kma_slot.get("wave_high")
        wave_src = "기상청"
    elif marine and marine.get("high") is not None:
        wave_low, wave_high = marine.get("low"), marine.get("high")
        wave_src = "해상모델"

    # --- 바람
    winds = [r["wind"] for r in hrows if r.get("wind") is not None]
    gusts = [r["gust"] for r in hrows if r.get("gust") is not None]
    wind_max = max(winds) if winds else None
    gust_max = max(gusts) if gusts else None
    kma_wind_max = kma_slot.get("wind_max") if kma_slot else None

    # --- 해무
    date_obj = date.fromisoformat(d)
    vis_vals = [r["vis"] for r in hrows if r.get("vis") is not None]
    min_vis = min(vis_vals) if vis_vals else None
    spreads = [
        round(r["t"] - r["td"], 1)
        for r in hrows
        if r.get("t") is not None and r.get("td") is not None
    ]
    min_spread = min(spreads) if spreads else None
    rhs = [r["rh"] for r in hrows if r.get("rh") is not None]
    max_rh = max(rhs) if rhs else None
    code_fog_hours = sum(1 for r in hrows if r.get("code") in (45, 48))

    def dry(r) -> bool:  # 비가 오는 시간은 안개로 보지 않는다(습도 100%는 강수 때문)
        return r.get("precip") is None or r["precip"] < 0.5

    fog_closed_hours = sum(
        1 for r in hrows
        if dry(r) and r.get("t") is not None and r.get("td") is not None
        and (r["t"] - r["td"]) <= c["fog_spread"]
        and (r.get("rh") or 0) >= c["fog_rh"]
        and (r.get("wind") or 99) <= c["fog_calm"]
    )
    fog_caution_hours = sum(
        1 for r in hrows
        if dry(r) and r.get("t") is not None and r.get("td") is not None
        and (r["t"] - r["td"]) <= w["fog_spread"]
        and (r.get("rh") or 0) >= w["fog_rh"]
    )

    fog_closed = False
    fog_caution = False
    fog_basis = None
    if date_obj >= today and min_vis is not None and min_vis < c["vis"]:
        fog_closed, fog_basis = True, f"시정 {int(min_vis)}m"
    if not fog_closed and code_fog_hours >= c["fog_code_hours"]:
        fog_closed, fog_basis = True, f"안개코드 {code_fog_hours}시간"
    if not fog_closed and fog_closed_hours >= c["fog_hours"]:
        fog_closed, fog_basis = True, f"이슬점차 조건 {fog_closed_hours}시간"
    if not fog_closed:
        if (date_obj >= today and min_vis is not None
                and c["vis"] <= min_vis < w["vis"]):
            fog_caution, fog_basis = True, f"시정 {int(min_vis)}m"
        elif fog_caution_hours >= w["fog_hours"]:
            fog_caution, fog_basis = True, f"이슬점차 조건 {fog_caution_hours}시간"

    # --- 특보·도선
    adv_closed = bool(advisory.get("hard"))
    pilot_closed = bool(pilot.get("weather_cancel"))

    # --- 종합 판정
    closed_reasons, caution_reasons = [], []
    if wave_high is not None and wave_high >= c["wave_high"]:
        closed_reasons.append("파고")
    elif wave_high is not None and wave_high >= w["wave_high"]:
        caution_reasons.append("파고")

    if ((wind_max is not None and wind_max >= c["wind"])
            or (gust_max is not None and gust_max >= c["gust"])):
        closed_reasons.append("강풍")
    elif ((wind_max is not None and wind_max >= w["wind"])
          or (gust_max is not None and gust_max >= w["gust"])
          or (kma_wind_max is not None and kma_wind_max >= w["wind"])):
        caution_reasons.append("강풍")

    if fog_closed:
        closed_reasons.append("해무")
    elif fog_caution:
        caution_reasons.append("해무")

    if adv_closed:
        closed_reasons.append("특보")

    if pilot_closed:
        closed_reasons.append("도선")

    if closed_reasons:
        status, reasons = "Closed", closed_reasons
    elif caution_reasons:
        status, reasons = "Caution", caution_reasons
    else:
        status, reasons = "Open", []

    if wave_high is None:
        wave_only = None
    elif wave_high >= c["wave_high"]:
        wave_only = "Closed"
    elif wave_high >= w["wave_high"]:
        wave_only = "Caution"
    else:
        wave_only = "Open"

    return {
        "slot": slot,
        "status": status,
        "reasons": reasons,
        "wave_only_status": wave_only,
        "sheet_status": sheet_status,
        "wave": {
            "low": wave_low, "high": wave_high, "source": wave_src,
        },
        "kma_wave": (
            {"low": kma_slot.get("wave_low"), "high": kma_slot.get("wave_high"),
             "wind_min": kma_slot.get("wind_min"), "wind_max": kma_slot.get("wind_max")}
            if kma_slot else None
        ),
        "wind": {"max": fnum(wind_max), "gust_max": fnum(gust_max)},
        "fog": {
            "min_visibility": int(min_vis) if min_vis is not None else None,
            "min_dewpoint_spread": min_spread,
            "max_humidity": int(max_rh) if max_rh is not None else None,
            "fog_hours": fog_caution_hours,
            "code_fog_hours": code_fog_hours,
            "closed": fog_closed,
            "basis": fog_basis,
        },
        "advisory": {"closed": adv_closed, "active": bool(advisory.get("active"))},
        "pilot": {"cancelled": pilot_closed},
        "hours": len(hrows),
    }


# ---------------------------------------------------------------- 7) 통계
def build_summary(days: list[dict], until: date) -> dict:
    """월별·연간 요약(파고 단독 vs 종합 비교 포함)."""
    months = {m: {
        "month": m, "closed_slots": 0, "caution_slots": 0, "open_slots": 0,
        "wave_closed_slots": 0, "wave_caution_slots": 0,
        "fog_slots": 0, "wind_slots": 0, "diff_slots": 0,
        "_closed_days": set(), "_wave_closed_days": set(), "_caution_days": set(),
        "_fog_extra_days": set(), "_wind_extra_days": set(), "_diff_days": set(),
    } for m in range(1, 13)}

    tot = {
        "closed_slots": 0, "caution_slots": 0, "open_slots": 0,
        "wave_closed_slots": 0, "wave_caution_slots": 0,
        "fog_slots": 0, "wind_slots": 0, "diff_slots": 0,
        "_closed_days": set(), "_wave_closed_days": set(), "_caution_days": set(),
        "_fog_extra_days": set(), "_wind_extra_days": set(), "_diff_days": set(),
    }
    count = 0
    for day in days:
        d = date.fromisoformat(day["date"])
        if d > until:
            continue
        count += 1
        for slot_key in ("am", "pm"):
            s = day.get(slot_key)
            if not s:
                continue
            st, wst, reasons = s["status"], s["wave_only_status"], s["reasons"]
            for bucket in (tot, months[d.month]):
                bucket["closed_slots"] += 1 if st == "Closed" else 0
                bucket["caution_slots"] += 1 if st == "Caution" else 0
                bucket["open_slots"] += 1 if st == "Open" else 0
                bucket["wave_closed_slots"] += 1 if wst == "Closed" else 0
                bucket["wave_caution_slots"] += 1 if wst == "Caution" else 0
                bucket["fog_slots"] += 1 if "해무" in reasons else 0
                bucket["wind_slots"] += 1 if "강풍" in reasons else 0
                bucket["diff_slots"] += 1 if st != wst else 0
            if st == "Closed":
                tot["_closed_days"].add(day["date"])
                months[d.month]["_closed_days"].add(day["date"])
            if wst == "Closed":
                tot["_wave_closed_days"].add(day["date"])
                months[d.month]["_wave_closed_days"].add(day["date"])
            if st == "Caution":
                tot["_caution_days"].add(day["date"])
                months[d.month]["_caution_days"].add(day["date"])
            if "해무" in reasons and wst != "Closed":
                tot["_fog_extra_days"].add(day["date"])
                months[d.month]["_fog_extra_days"].add(day["date"])
            if "강풍" in reasons and wst != "Closed":
                tot["_wind_extra_days"].add(day["date"])
                months[d.month]["_wind_extra_days"].add(day["date"])
            if st != wst:
                tot["_diff_days"].add(day["date"])
                months[d.month]["_diff_days"].add(day["date"])

    def flatten(b: dict) -> dict:
        out = {k: v for k, v in b.items() if not k.startswith("_")}
        out["closed_days"] = len(b["_closed_days"])
        out["wave_closed_days"] = len(b["_wave_closed_days"])
        out["caution_days"] = len(b["_caution_days"])
        out["fog_extra_days"] = len(b["_fog_extra_days"])
        out["wind_extra_days"] = len(b["_wind_extra_days"])
        out["diff_days"] = len(b["_diff_days"])
        return out

    return {
        "days_counted": count,
        "totals": flatten(tot),
        "months": [flatten(months[m]) for m in range(1, 13)],
    }


# ---------------------------------------------------------------- 8) 수동판정(시트 종합판정 M·N열)
def load_manual(out_dir: str) -> dict:
    """data/manual.json — {date: {'오전': {'status','note'}, '오후': {...}}}"""
    path = os.path.join(out_dir, MANUAL_FILE)
    try:
        with open(path, encoding="utf-8") as f:
            payload = json.load(f)
    except FileNotFoundError:
        return {}
    except Exception as e:  # noqa: BLE001
        print(f"[!] {path} 읽기 실패: {e}")
        return {}
    ov = payload.get("overrides") if isinstance(payload, dict) else None
    return ov if isinstance(ov, dict) else {}


def apply_manual(days: list[dict], overrides: dict) -> int:
    """수동판정을 슬롯에 덮어쓴다. 자동판정은 auto_status/auto_reasons 로 보존.

    최종 `status` 는 수동판정을 쓰므로 요약·달력·필터가 모두 최종 판정을 따른다.
    수동메모만 있고 판정이 비어 있으면 메모만 붙인다(자동판정 유지).
    """
    if not overrides:
        return 0
    applied = 0
    for day in days:
        per = overrides.get(day.get("date") or "")
        if not isinstance(per, dict):
            continue
        for slot, key in (("오전", "am"), ("오후", "pm")):
            ov = per.get(slot)
            if not isinstance(ov, dict):
                continue
            slot_data = day.get(key)
            if not slot_data:
                continue
            status = str(ov.get("status") or "").strip()
            status = next((s for s in MANUAL_STATUSES if s.lower() == status.lower()), None)
            note = str(ov.get("note") or "").strip()
            if not status and not note:
                continue
            slot_data.setdefault("auto_status", slot_data.get("status"))
            slot_data.setdefault("auto_reasons", list(slot_data.get("reasons") or []))
            if status:
                slot_data["manual_status"] = status
                slot_data["manual"] = True
                slot_data["status"] = status
                slot_data["overridden"] = status != slot_data.get("auto_status")
            if note:
                slot_data["manual_note"] = note
            applied += 1
    return applied


# ---------------------------------------------------------------- 9) 연도 전환 아카이브
def archive_previous_year(out_dir: str, now: datetime) -> str | None:
    """연도가 바뀌면 직전 연도 history.json 을 data/archive-YYYY.json 으로 보존한다.

    - 현재 history.json 의 year 가 now 의 연도보다 작을 때만 동작한다(2027-01-01 이후 첫 실행).
    - 직전 history.json 이 그 해 마지막 날까지 못 갔으면 직전 latest.json 의 연말 꼬리로 채운다.
    - archive-YYYY.json 이 이미 있으면 다시 쓰지 않는다(멱등 — GitHub Actions 매 실행 안전).
    - 반환: 새로 아카이브를 만든 파일 경로(없으면 None).
    """
    hpath = os.path.join(out_dir, "history.json")
    if not os.path.exists(hpath):
        return None
    try:
        with open(hpath, encoding="utf-8") as f:
            hist = json.load(f)
    except Exception as e:  # noqa: BLE001
        print(f"[!] 기존 history.json 읽기 실패 — 아카이브를 건너뜁니다: {e}")
        return None

    year = int(hist.get("year") or (hist.get("start") or "0000")[:4] or 0)
    cur_year = now.astimezone(KST).date().year
    if not year or year >= cur_year:
        return None

    apath = os.path.join(out_dir, f"archive-{year}.json")
    if os.path.exists(apath):
        return None

    days: dict[str, dict] = {}
    for d in hist.get("days") or []:
        ds = str(d.get("date") or "")
        if ds.startswith(f"{year}-"):
            days[ds] = d

    # 직전 latest.json 의 연말 꼬리(예: 12-30~12-31)로 빠진 날짜를 채운다.
    lpath = os.path.join(out_dir, "latest.json")
    if os.path.exists(lpath):
        try:
            with open(lpath, encoding="utf-8") as f:
                latest_prev = json.load(f)
            for d in latest_prev.get("days") or []:
                ds = str(d.get("date") or "")
                if ds.startswith(f"{year}-") and ds not in days:
                    days[ds] = d
        except Exception as e:  # noqa: BLE001
            print(f"[!] 직전 latest.json 읽기 실패(연말 꼬리 보충 생략): {e}")

    ordered = [days[k] for k in sorted(days)]
    if not ordered:
        return None

    last_day = date(year, 12, 31)
    archive = {
        "year": year,
        "start": f"{year}-01-01",
        "end": last_day.isoformat(),
        "generated_at": hist.get("generated_at") or now.isoformat(timespec="seconds"),
        "archived_at": now.isoformat(timespec="seconds"),
        "archive": True,
        "wave_source": "실측 기반(씨텍상황판 시트·기상청 해상예보·해상모델 종합)",
        "wave_note": (
            f"{year}년은 「씨텍상황판」 시트 파고를 우선 쓰고, 시트에 없는 날짜는 "
            "기상청 단기예보(서해중부 남쪽 안쪽먼바다)와 Open-Meteo 해상모델로 보완해 "
            "판정한 실제 이력입니다. 기상특보·도선예보도 함께 반영했습니다."
        ),
        "thresholds": TH,
        "summary": build_summary(ordered, last_day),
        "days": ordered,
    }
    os.makedirs(out_dir, exist_ok=True)
    with open(apath, "w", encoding="utf-8") as f:
        json.dump(archive, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[i] {year}년 이력 {len(ordered)}일을 archive-{year}.json 으로 보존")
    return apath


# ---------------------------------------------------------------- main
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data", help="출력 폴더")
    ap.add_argument("--offline", action="store_true", help="로컬 파일만 사용")
    ap.add_argument("--sheet-file", default="downloads/seetec_getdata.json")
    ap.add_argument("--kma-file", default="downloads/kma_latest.pdf")
    ap.add_argument("--sync-sheet", action="store_true",
                    help="갱신 후 구글 시트 `종합판정` 탭과 양방향 동기화(gog 필요·로컬용)")
    args = ap.parse_args()

    now = now_kst()
    today = now.date()
    year = current_year(now)
    print(f"[i] 기준 시각 {now:%Y-%m-%d %H:%M} KST · 기준 연도 {year}")

    states: dict = {}
    sheet = load_sheet(states.setdefault("sheet", {}),
                       offline_file=args.sheet_file or None, year=year)
    kma = load_kma(now, states.setdefault("kma", {}),
                   offline_file=args.kma_file if args.offline else None) if PdfReader else {}
    hours = load_openmeteo(now, states)
    marine = load_marine(now, states.setdefault("marine", {}))
    pilot = load_pilot(states.setdefault("pilot", {}))
    advisory = load_advisory(kma, states.setdefault("advisory", {}))

    print(f"[i] 시트 {len(sheet)}슬롯 / 기상청 해상예보 {len(kma.get('slots', {}))}일 "
          f"/ 시간자료 {len(hours)}개 / 보조파고 {len(marine)}슬롯")

    buckets = slot_hours(hours)
    start = date(year, 1, 1)
    end = today + timedelta(days=FORECAST_DAYS)

    days = []
    d = start
    while d <= end:
        ds = iso(d)
        day = {"date": ds, "weekday": WEEKDAYS[d.weekday()], "month": d.month}
        for slot, key in (("오전", "am"), ("오후", "pm")):
            hrows = buckets.get((ds, slot), [])
            sheet_row = sheet.get((ds, slot))
            day[key] = judge_slot(
                ds, slot, hrows,
                wave=sheet_row,
                kma_slot=(kma.get("slots", {}).get(ds) or {}).get(slot),
                marine=marine.get((ds, slot)),
                sheet_status=(sheet_row or {}).get("status"),
                advisory=advisory, pilot=pilot, today=today,
            )
        days.append(day)
        d += timedelta(days=1)

    manual = load_manual(args.out)
    manual_applied = apply_manual(days, manual)
    if manual:
        print(f"[i] 수동판정 {len(manual)}일치 적용 — {manual_applied}슬롯")

    summary = build_summary(days, today)

    history = {
        "year": year,
        "start": iso(start),
        "end": iso(today),
        "generated_at": now.isoformat(timespec="seconds"),
        "thresholds": TH,
        "summary": summary,
        "days": [x for x in days if x["date"] <= iso(today)],
    }
    latest_days = [x for x in days if iso(today - timedelta(days=1)) <= x["date"]]
    current_slot = "오전" if now.hour < 12 else "오후"
    today_day = next((x for x in days if x["date"] == iso(today)), None)

    latest = {
        "generated_at": now.isoformat(timespec="seconds"),
        "generated_kst": now.strftime("%Y-%m-%d %H:%M"),
        "today": iso(today),
        "current_slot": current_slot,
        "year": year,
        "forecast_days": FORECAST_DAYS,
        "thresholds": TH,
        "inputs": {
            "sheet": states.get("sheet"),
            "kma": states.get("kma"),
            "archive": states.get("archive"),
            "forecast": states.get("forecast"),
            "marine": states.get("marine"),
            "pilot": states.get("pilot"),
            "advisory": states.get("advisory"),
        },
        "advisory": advisory,
        "pilot": {
            "seetec_rows": pilot.get("seetec_rows", [])[:20],
            "weather_cancel": pilot.get("weather_cancel", False),
        },
        "kma_issued": (kma.get("issued").isoformat(timespec="minutes")
                       if kma.get("issued") else None),
        "kma_summary": (kma.get("summary") or "")[:300],
        "current": (today_day or {}).get(
            "am" if current_slot == "오전" else "pm"),
        "current_date": iso(today),
        "summary": summary["totals"],
        "days": latest_days,
    }

    os.makedirs(args.out, exist_ok=True)
    # 해가 바뀌었으면 직전 연도 history.json 을 archive-YYYY.json 으로 먼저 보존한다.
    archived = archive_previous_year(args.out, now)
    with open(os.path.join(args.out, "history.json"), "w", encoding="utf-8") as f:
        json.dump(history, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(args.out, "latest.json"), "w", encoding="utf-8") as f:
        json.dump(latest, f, ensure_ascii=False, separators=(",", ":"))

    # 콘솔 요약
    t = summary["totals"]
    print(f"[i] 이력 {len(history['days'])}일 ( {history['start']} ~ {history['end']} )")
    print(f"    Closed {t['closed_slots']}슬롯/{t['closed_days']}일 "
          f"(파고 단독 {t['wave_closed_slots']}슬롯/{t['wave_closed_days']}일) "
          f"/ Caution {t['caution_slots']}슬롯/{t['caution_days']}일")
    print(f"    해무 포착 {t['fog_slots']}슬롯({t['fog_extra_days']}일 추가) "
          f"/ 강풍 {t['wind_slots']}슬롯({t['wind_extra_days']}일 추가) "
          f"/ 판정차이 {t['diff_days']}일")
    for k, v in states.items():
        print(f"    - {k}: {'OK' if v.get('ok') else 'FAIL'} {v.get('note','')}")

    if args.sync_sheet:
        # gog(구글 계정)가 없는 환경에서는 조용히 넘어간다 — JSON 갱신은 이미 끝났다.
        try:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            import sync_sheet  # noqa: F401  (지연 import: requests·gog 없는 환경 보호)
            rc = sync_sheet.main([])
            print(f"[i] 시트 동기화 종료(rc={rc})")
        except Exception as e:  # noqa: BLE001
            print(f"[!] 시트 동기화 건너뜀: {type(e).__name__}: {e}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
