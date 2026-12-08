#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""2023~2025 대산 씨텍 포트 클로징 판정 아카이브 생성

2023-01-01 ~ 2025-12-31 을 하루 2슬롯(오전 00–11시 / 오후 12–23시 KST)으로 판정해
연도별 JSON(data/archive-YYYY.json)을 만든다. 스키마는 data/history.json 과 같다.

원천·규칙
  · 기상·바람·해무 : 2026년과 동일한 Open-Meteo Archive API + scripts/update_status.py 의
                    judge_slot() 판정 규칙을 그대로 재사용한다.
                    (비 오는 시간 precipitation>=0.5mm 은 해무 판정에서 제외)
  · 파고          : 2023~2025년은 「2026 씨텍상황판」 시트가 없으므로 Open-Meteo Marine API
                    (wave_height) 를 쓴다. 모델 파고는 시트 파고보다 계통적으로 낮아(2026년
                    실측 대조: 중앙값 0.28m vs 1.5m) 그대로 쓰면 Closed 판정이 거의 사라진다.
                    그래서 2026년 (시트 파고, 같은 슬롯 Marine API 파고) 683쌍으로
                    분위 보정(quantile mapping) 전이함수를 만들어, 2023~2025년 모델 파고를
                    "2026년 시트 파고 분포의 같은 분위수 값"으로 치환한다.
                    → wave.source = "보정모델", 상위 메타에 wave_source = "모델 보정 추정"

사용
  python3 scripts/build_archive.py                    # 2023~2025 + 검증
  python3 scripts/build_archive.py --years 2025       # 특정 연도만
  python3 scripts/build_archive.py --calibration-only # 보정 지표만 출력
"""

from __future__ import annotations

import argparse
import bisect
import json
import math
import os
import sys
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import update_status as us  # noqa: E402  (수집·판정 규칙 재사용)

KST = timezone(timedelta(hours=9))
YEARS_DEFAULT = (2023, 2024, 2025)
SENTINEL_TODAY = date(2100, 1, 1)   # 아카이브는 전 구간 '과거' → 예보 시정 분기 미사용
WAVE_MIN, WAVE_MAX = 0.4, 5.5       # 보정 파고 표시 범위(m)


# ---------------------------------------------------------------- 수집
def _cache_path(cache_dir: str | None, name: str) -> str | None:
    if not cache_dir:
        return None
    os.makedirs(cache_dir, exist_ok=True)
    return os.path.join(cache_dir, name)


def fetch_weather(year: int, cache_dir: str | None = None) -> list[dict]:
    """연도 전체 시간별 기상(재분석). 2026년과 같은 변수·단위."""
    path = _cache_path(cache_dir, f"archive-weather-{year}.json")
    payload = None
    if path and os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            payload = json.load(f)
    if payload is None:
        r = us.get(us.OPENMETEO_ARCHIVE, params={
            "latitude": us.LAT, "longitude": us.LON, "timezone": "Asia/Seoul",
            "start_date": f"{year}-01-01", "end_date": f"{year}-12-31",
            "hourly": us.HOURLY_VARS, "wind_speed_unit": "ms",
        }, timeout=120, retries=4)
        payload = r.json()
        if path:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(payload, f)
    rows = us._owm_payload(payload)
    if not rows:
        raise RuntimeError(f"{year} 기상 아카이브 응답에 시간자료가 없습니다")
    return rows


def fetch_marine(start: str, end: str, cache_dir: str | None = None) -> dict:
    """{(date, '오전'|'오후'): {'low','high','hours'}} — 2026년 load_marine 과 같은 버킷 규칙."""
    path = _cache_path(cache_dir, f"marine-{start}_{end}.json")
    payload = None
    if path and os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            payload = json.load(f)
    if payload is None:
        r = us.get(us.OPENMETEO_MARINE, params={
            "latitude": us.MARINE_LAT, "longitude": us.MARINE_LON, "timezone": "Asia/Seoul",
            "hourly": "wave_height", "start_date": start, "end_date": end,
        }, timeout=120, retries=4)
        payload = r.json()
        if path:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(payload, f)

    h = payload.get("hourly") or {}
    buckets: dict[tuple[str, str], list[float]] = {}
    for i, t in enumerate(h.get("time") or []):
        arr = h.get("wave_height") or []
        wh = us.fnum(arr[i]) if i < len(arr) else None
        if wh is None:
            continue
        try:
            dt = datetime.fromisoformat(t)
        except ValueError:
            continue
        slot = "오전" if dt.hour < 12 else "오후"
        buckets.setdefault((dt.date().isoformat(), slot), []).append(wh)
    out = {}
    for key, vals in buckets.items():
        if vals:
            out[key] = {"low": round(min(vals), 2), "high": round(max(vals), 2),
                        "hours": len(vals)}
    return out


# ---------------------------------------------------------------- 보정(분위 대응)
def build_calibration(hist_path: str, marine_2026: dict) -> dict:
    """2026년 (시트 파고, Marine API 슬롯 최고파고) 쌍으로 전이함수를 만든다."""
    with open(hist_path, encoding="utf-8") as f:
        hist = json.load(f)
    pairs = []
    for day in hist.get("days", []):
        for key in ("am", "pm"):
            w = ((day.get(key) or {}).get("wave") or {})
            if w.get("source") != "시트" or w.get("high") is None:
                continue
            mv = marine_2026.get((day["date"], "오전" if key == "am" else "오후"))
            if not mv or mv.get("high") is None:
                continue
            pairs.append((float(mv["high"]), float(w["high"])))
    if len(pairs) < 50:
        raise RuntimeError(f"보정 표본이 부족합니다({len(pairs)}쌍)")

    pairs.sort()
    xs = [p[0] for p in pairs]          # 모델 파고 (오름차순)
    ys = [p[1] for p in pairs]          # 같은 순위의 시트 파고
    n = len(pairs)
    mx = [p[0] for p in pairs]
    sy = [p[1] for p in pairs]

    def mean(v):
        return sum(v) / len(v) if v else None

    mean_x, mean_y = mean(mx), mean(sy)
    cov = sum((a - mean_x) * (b - mean_y) for a, b in zip(mx, sy))
    var_x = sum((a - mean_x) ** 2 for a in mx)
    var_y = sum((b - mean_y) ** 2 for b in sy)
    corr = cov / math.sqrt(var_x * var_y) if var_x and var_y else None
    slope = cov / var_x if var_x else None
    intercept = mean_y - slope * mean_x if slope is not None else None

    def cls(v):
        return 2 if v >= us.TH["closed"]["wave_high"] else 1 if v >= us.TH["caution"]["wave_high"] else 0

    pred = [map_wave(x, xs, ys) for x in mx]
    exact = sum(1 for a, b in zip(pred, sy) if cls(a) == cls(b)) / n
    pred_closed = sum(1 for a in pred if cls(a) == 2)
    true_closed = sum(1 for b in sy if cls(b) == 2)
    recalls = [1 if (cls(a) == 2 and cls(b) == 2) else 0 for a, b in zip(pred, sy)]
    closed_recall = (sum(recalls) / true_closed) if true_closed else None
    rmse = math.sqrt(sum((a - b) ** 2 for a, b in zip(pred, sy)) / n)
    ratios = sorted(b / a for a, b in zip(mx, sy) if a > 0)
    ratio_median = ratios[len(ratios) // 2] if ratios else None

    def q(v, p):
        if v is None:
            return None
        k = (len(v) - 1) * p
        lo, hi = math.floor(k), math.ceil(k)
        return round(v[lo] + (v[hi] - v[lo]) * (k - lo), 2)

    knots = []
    for p in (0, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 1.0):
        knots.append({"p": p, "model": q(mx, p), "sheet": q(sy, p)})

    return {
        "method": "quantile_mapping",
        "sample_slots": n,
        "period": f"{hist.get('start')} ~ {hist.get('end')}",
        "pair": "2026년 「씨텍상황판」 시트 파고 high ↔ 같은 슬롯 Open-Meteo Marine wave_height 최고",
        "metrics": {
            "corr": round(corr, 3) if corr is not None else None,
            "rmse": round(rmse, 3),
            "class_agreement": round(exact, 3),
            "closed_slots_pred": pred_closed,
            "closed_slots_true": true_closed,
            "closed_recall": round(closed_recall, 3) if closed_recall is not None else None,
            "linear_fit": {"slope": round(slope, 3), "intercept": round(intercept, 3)},
            "ratio_median": round(ratio_median, 2) if ratio_median is not None else None,
        },
        "knots": knots,
        "_x": xs, "_y": ys,
    }


def map_wave(x: float | None, xs: list[float], ys: list[float]) -> float | None:
    """모델 파고 → 2026년 시트 파고 분포의 같은 분위수 값(0.1m 단위)."""
    if x is None or not xs:
        return None
    lo, hi = bisect.bisect_left(xs, x), bisect.bisect_right(xs, x)
    rank = (lo + hi) / 2 - 0.5
    rank = min(max(rank, 0.0), len(ys) - 1)
    i = int(math.floor(rank))
    j = min(i + 1, len(ys) - 1)
    v = ys[i] + (ys[j] - ys[i]) * (rank - i)
    return round(min(max(v, WAVE_MIN), WAVE_MAX), 1)


# ---------------------------------------------------------------- 판정
def judge_year(year: int, hours: list[dict], marine: dict, xs: list[float],
               ys: list[float]) -> list[dict]:
    buckets = us.slot_hours(hours)
    days = []
    d = date(year, 1, 1)
    end = date(year, 12, 31)
    while d <= end:
        ds = us.iso(d)
        day = {"date": ds, "weekday": us.WEEKDAYS[d.weekday()], "month": d.month, "archive": True}
        for slot, key in (("오전", "am"), ("오후", "pm")):
            hrows = buckets.get((ds, slot), [])
            mv = marine.get((ds, slot))
            wave = ({"low": map_wave(mv["low"], xs, ys), "high": map_wave(mv["high"], xs, ys)}
                    if mv else None)
            s = us.judge_slot(
                ds, slot, hrows,
                wave=None, kma_slot=None, marine=wave,
                sheet_status=None, advisory={}, pilot={}, today=SENTINEL_TODAY,
            )
            if s["wave"].get("high") is None:
                s["wave"]["source"] = None
            else:
                s["wave"]["source"] = "보정모델"
            # 추정 근거를 남긴다: 보정 전 모델 원값
            s["wave"]["model_raw"] = ({"low": mv["low"], "high": mv["high"]} if mv else None)
            s["kma_wave"] = None
            day[key] = s
        days.append(day)
        d += timedelta(days=1)
    return days


def verify_year(year: int, days: list[dict]) -> dict:
    expect = (date(year, 12, 31) - date(year, 1, 1)).days + 1
    problems = []
    if len(days) != expect:
        problems.append(f"일수 {len(days)} != {expect}")
    seen = set()
    for day in days:
        seen.add(day["date"])
        for key in ("am", "pm"):
            s = day.get(key)
            if not s:
                problems.append(f"{day['date']} {key} 슬롯 없음")
                continue
            if s["wave"].get("high") is None:
                problems.append(f"{day['date']} {key} 파고 결측")
            if s["wind"].get("max") is None:
                problems.append(f"{day['date']} {key} 풍속 결측")
            if s["wind"].get("gust_max") is None:
                problems.append(f"{day['date']} {key} 돌풍 결측")
            if s["fog"].get("min_dewpoint_spread") is None:
                problems.append(f"{day['date']} {key} 이슬점차 결측")
            if not s.get("hours"):
                problems.append(f"{day['date']} {key} 시간자료 없음")
    return {"year": year, "days": len(days), "expected_days": expect,
            "missing": len(problems), "problems": problems[:20]}


# ---------------------------------------------------------------- main
def main() -> int:
    this_year = date.today().year
    ap = argparse.ArgumentParser()
    ap.add_argument("--years", nargs="+", type=int, default=list(YEARS_DEFAULT))
    ap.add_argument("--out", default="data")
    ap.add_argument("--history", default="data/history.json")
    ap.add_argument("--calibration-only", action="store_true")
    ap.add_argument("--cache-dir", default=os.environ.get("SEETEC_ARCHIVE_CACHE", ".cache"))
    args = ap.parse_args()

    now = datetime.now(KST)
    print(f"[i] 기준 시각 {now:%Y-%m-%d %H:%M} KST")

    cal_year = max(args.years) + 1 if args.years else this_year
    cal_year = min(cal_year, this_year)          # 시트가 있는 해(2026)
    cal_end = min(date(cal_year, 12, 31), date.today())
    marine_cal = fetch_marine(f"{cal_year}-01-01", cal_end.isoformat(), args.cache_dir)
    cal = build_calibration(args.history, marine_cal)
    xs, ys = cal.pop("_x"), cal.pop("_y")
    m = cal["metrics"]
    print(f"[i] 보정 표본 {cal['sample_slots']}슬롯 ({cal['period']}) "
          f"corr {m['corr']} · RMSE {m['rmse']}m · 판정일치 {m['class_agreement']:.1%}")
    print(f"    Closed 슬롯 추정 {m['closed_slots_pred']} vs 시트 {m['closed_slots_true']} "
          f"(재현율 {m['closed_recall']:.1%}) · 선형 {m['linear_fit']} · 비율중앙 {m['ratio_median']}")
    if args.calibration_only:
        print(json.dumps(cal, ensure_ascii=False, indent=2))
        return 0

    os.makedirs(args.out, exist_ok=True)
    report = []
    for year in args.years:
        print(f"[i] {year} 수집 중 …")
        hours = fetch_weather(year, args.cache_dir)
        marine = fetch_marine(f"{year}-01-01", f"{year}-12-31", args.cache_dir)
        days = judge_year(year, hours, marine, xs, ys)
        summary = us.build_summary(days, date(year, 12, 31))
        doc = {
            "year": year,
            "start": f"{year}-01-01",
            "end": f"{year}-12-31",
            "generated_at": now.isoformat(timespec="seconds"),
            "archive": True,
            "wave_source": "모델 보정 추정",
            "wave_note": ("2023~2025년은 「씨텍상황판」 시트가 없어 Open-Meteo Marine 파고를 "
                          "2026년 시트 파고 분포에 분위 보정한 추정값입니다. 기상·해무·바람은 "
                          "Open-Meteo 재분석값이며 특보·도선예보는 반영되지 않았습니다."),
            "calibration": cal,
            "thresholds": us.TH,
            "summary": summary,
            "days": days,
        }
        path = os.path.join(args.out, f"archive-{year}.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
        t = summary["totals"]
        v = verify_year(year, days)
        report.append(v)
        print(f"    → {path} {len(days)}일 · Closed {t['closed_days']}일/{t['closed_slots']}슬롯 "
              f"(파고 단독 {t['wave_closed_days']}일) · Caution {t['caution_days']}일 "
              f"· 해무 추가 {t['fog_extra_days']}일 · 강풍 추가 {t['wind_extra_days']}일 "
              f"· 결측 {v['missing']}건")

    total_days = sum(r["days"] for r in report)
    total_missing = sum(r["missing"] for r in report)
    print(f"[i] 검증: {len(report)}개 연도 {total_days}일 / 결측 {total_missing}건")
    for r in report:
        if r["problems"]:
            print(f"    ! {r['year']} 문제 {r['missing']}건 예: {r['problems'][:5]}")
    return 0 if total_missing == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
