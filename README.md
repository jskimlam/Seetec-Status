# 🌊 대산 씨텍 포트 클로징 판정 (SEETEC Status)

대산항 씨텍(SEETEC) 부두의 **종합 포트 클로징 판정 앱**입니다.
기존 `2026 씨텍상황판`은 파고(2.5m) 하나만 보고 Open/Closed를 정했지만, 이 앱은 **파고 + 해무(시정·이슬점차) + 풍속·돌풍 + 기상특보·도선예보**를 함께 묶어 오전/오후별로 `Open` / `Caution` / `Closed` 3단계로 판정합니다.

- 앱: <https://jskimlam.github.io/Seetec-Status/>
- 데이터: `data/latest.json` (오늘~+7일), `data/history.json` (2026-01-01~오늘 연간 재판정)

## 판정 기준

| 단계 | 조건 |
|---|---|
| **Closed** | 파고 high ≥ 2.5m **또는** 최대 풍속 ≥ 14.0m/s **또는** 돌풍 ≥ 18.0m/s **또는** 짙은 해무(예보 시정 < 1km, 과거는 이슬점차 ≤ 1.0℃·습도 ≥ 95%·풍속 ≤ 3.5m/s가 3시간 이상 / WMO 45·48) **또는** 해상·안개 특보 발효, 도선 기상 취소 |
| **Caution** | Closed가 아니면서 파고 high ≥ 2.0m **또는** 풍속 ≥ 10.0m/s **또는** 돌풍 ≥ 14.0m/s **또는** 해무 주의(시정 1~2km, 이슬점차 ≤ 2.0℃·습도 ≥ 90% 3시간 이상) |
| **Open** | 위 조건 모두 미해당 |

슬롯은 **오전 00–11시 / 오후 12–23시(KST)** 이고, `wave_only_status`에 기존 방식(파고 2.5m) 판정을 함께 남겨 비교할 수 있습니다.

## 데이터 파이프라인

`scripts/update_status.py` (Python 3, requests·pypdf)

1. **파고** — `2026 씨텍상황판` 구글 시트 GAS `getData`(읽기 전용) → 값이 없으면 기상청 단기예보 통보문(대전지방기상청, 서해중부 북쪽 안쪽먼바다) → 그래도 없으면 Open-Meteo Marine 참고치.
2. **해무·바람** — Open-Meteo Archive(1/1~최근) + Forecast(최근 3일 과거~+7일, 시정 포함) 시간별 자료.
3. **특보** — 기상청 통보문 종합문의 특보 문구(날씨누리 특보(종합) 화면은 자바스크립트 렌더링이라 서버 수집 불가).
4. **도선** — 대산항도선사회 도선예보현황에서 씨텍 선석(`MDH-21`~`MDH-26`) 취소 여부.

```bash
pip install requests pypdf
python3 scripts/update_status.py --out data
```

## 자동 갱신

`docs/update-workflow.yml`이 Actions 워크플로 정의입니다. GitHub Actions가 **매일 3회(KST 05:35 / 11:35 / 17:35)** 실행해 `data/`를 갱신·커밋하고, GitHub Pages(`main` 브랜치 `/`)가 앱을 서빙합니다.

> 앱(Pickle)의 GitHub 연결에 `workflows` 권한이 없어 워크플로 파일은 자동으로 만들 수 없습니다.
> GitHub 웹에서 `.github/workflows/update.yml` 경로로 새 파일을 만들어 `docs/update-workflow.yml` 내용을 붙여 넣으면 그 시점부터 자동 갱신이 시작됩니다.
> 그 전까지는 `python3 scripts/update_status.py --out data` 를 수동(또는 다른 자동화로) 실행하면 됩니다.

## 구성

```
index.html                웹 앱 (GitHub Pages)
assets/style.css          스타일
assets/app.js             화면 렌더링 (오늘 판정 · 7일 예보 · 연간 리포트)
scripts/update_status.py  수집·판정 파이프라인
docs/update-workflow.yml GitHub Actions 워크플로(.github/workflows/로 옮겨 등록)
data/latest.json          오늘~+7일 판정 + 요약
data/history.json         연간 재판정 이력 + 월별 요약
```

## 주의

- 판정은 참고용입니다. 실제 접안·운항 결정은 씨텍 부두와 도선사 판단을 따릅니다.
- 과거 구간의 해무는 시정 관측자료가 없어 이슬점차·습도·풍속으로 추정한 값입니다(비가 오는 시간은 제외).
- 기존 `2026 씨텍상황판` 시트와 `jskimlam/seetec-port-status` 리포지토리는 **읽기 전용**으로만 참조하며 수정하지 않습니다.
