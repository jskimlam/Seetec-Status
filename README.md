# 🌊 대산 씨텍 포트 클로징 판정 (SEETEC Status)

대산항 씨텍(SEETEC) 부두의 **종합 포트 클로징 판정 앱**입니다.
기존 `2026 씨텍상황판`은 파고(2.5m) 하나만 보고 Open/Closed를 정했지만, 이 앱은 **파고 + 해무(시정·이슬점차) + 풍속·돌풍 + 기상특보·도선예보**를 함께 묶어 오전/오후별로 `Open` / `Caution` / `Closed` 3단계로 판정합니다.

- 앱: <https://jskimlam.github.io/Seetec-Status/>
- 설치: 휴대폰(크롬·삼성 인터넷·iOS 사파리)에서 위 주소를 연 뒤 **홈 화면에 추가**하면 주소창 없는 standalone 앱으로 실행됩니다. 아이콘·이름은 `씨텍 판정`.
- 데이터: `data/latest.json` (오늘~+7일), `data/history.json` (2026-01-01~오늘 연간 재판정), `data/archive-2023.json` ~ `data/archive-2025.json` (과거 아카이브)
- 실시간 선박: 오른쪽(넓은 화면) 지도 카드의 **🚢 대산항** · **⚓ 여수 중흥부두** 탭 → MarineTraffic embed, ‘크게 보기’로 모달 확대. 모바일에서는 헤더의 **🚢 대산항 AIS** · **⚓ 여수 중흥부두 AIS** 버튼이 같은 모달을 엽니다.

### 화면 구성 (v28~)

- **폴드8 펼친 화면·데스크톱(560px 이상)**: 좌 50% 달력(연도·월 탭, 필터, 월간 통계, 하단 컴팩트 연간 리포트) · 우 50% 3단(**실시간 선박 지도(대산항/여수 중흥부두 탭, 약 250~270px) → 향후 7일 포트 클로징 예보 → 선택 날짜 상세 판정**) 순서. 첫 화면(세로 ~880px)에 헤더 + 오늘 요약 1줄 + 달력 1일~31일 + 선박 지도 + 7일 예보가 스크롤 없이 들어오도록 세로 여백을 압축했습니다. 7일 예보에서 날짜를 탭하면 그 날짜가 선택되고 아래 상세 패널로 부드럽게 이동합니다. 넓은 화면에서는 헤더의 AIS 버튼을 지도 카드 탭·‘크게 보기’로 대신합니다.
- **폴드8 커버화면·일반 모바일(560px 미만)**: 1열 달력 + 날짜 탭 하단 시트. 상단 크롬을 압축해(헤더 제목+🎨+새로고침 1줄 · 🚢 대산 / ⚓ 여수 버튼 1줄, 오늘 요약·7일 미니 스트립 컴팩트, 연도·월·필터·월간통계를 각각 한 줄 가로 스크롤) 390×844 첫 화면에 달력 1주차~5주차가 스크롤 없이 들어옵니다.
- **2단 분할 경계는 v30부터 560px**(이전 680px). 560~699px 구간은 50:50로 좁아진 달력·7일 예보의 배지·여백을 한 단계 더 압축해 가로 넘침이 없습니다.
- **테마 버튼(🎨)**: 미디엄 스틸그레이(기본) → 딥다크 → 소프트라이트 순환, `localStorage`에 저장.

## 판정 기준

| 단계 | 조건 |
|---|---|
| **Closed** | 파고 high ≥ 2.5m **또는** 최대 풍속 ≥ 14.0m/s **또는** 돌풍 ≥ 18.0m/s **또는** 짙은 해무(예보 시정 < 1km, 과거는 이슬점차 ≤ 1.0℃·습도 ≥ 95%·풍속 ≤ 3.5m/s가 3시간 이상 / WMO 45·48) **또는** 해상·안개 특보 발효, 도선 기상 취소 |
| **Caution** | Closed가 아니면서 파고 high ≥ 2.0m **또는** 풍속 ≥ 10.0m/s **또는** 돌풍 ≥ 14.0m/s **또는** 해무 주의(시정 1~2km, 이슬점차 ≤ 2.0℃·습도 ≥ 90% 3시간 이상) |
| **Open** | 위 조건 모두 미해당 |

슬롯은 **오전 00–11시 / 오후 12–23시(KST)** 이고, `wave_only_status`에 기존 방식(파고 2.5m) 판정을 함께 남겨 비교할 수 있습니다.

### 숫자 상태 색상 (v20~)

상세 패널(데스크톱 우측 + 모바일 시트) 타일과 상단 요약 바의 수치에 위 기준을 그대로 적용해 **초록 정상 / 주황 주의 / 빨강 위험(Closed)** 으로 색을 입힙니다. 오전·오후가 `값 / 값`으로 나란히 나오는 타일은 두 값을 각각 판정합니다.

| 항목 | 빨강 | 주황 | 초록 |
|---|---|---|---|
| 파고 (m) | ≥ 2.5 | ≥ 2.0 | < 2.0 |
| 최대 풍속 (m/s) | ≥ 14.0 | ≥ 10.0 | < 10.0 |
| 최대 돌풍 (m/s) | ≥ 18.0 | ≥ 14.0 | < 14.0 |
| 최저 시정 | < 1.0km | < 2.0km | ≥ 2.0km |
| 최저 이슬점차·해무 지속 | 판정 사유 `해무` + Closed (또는 이슬점차 ≤ 1.0℃·3시간 이상) | 판정 사유 `해무` + Caution (또는 이슬점차 ≤ 2.0℃·3시간 이상) | 그 외 |

기상청 예보 파고·풍속(하단 비교표)도 같은 기준으로 상한값을 판정해 색을 입히고, 결측(`—`)은 중립 회색입니다.

## 연도 선택 (2023 / 2024 / 2025 / 2026)

달력 위 연도 탭으로 2023~2025 아카이브를 봅니다. 기본은 2026(`data/history.json`)만 불러오고, 아카이브 연도를 처음 누를 때만 해당 JSON을 `fetch`해 캐시합니다. 아카이브 모드에서는 상단에 `아카이브 모드 · 기상청 시트 없음(해상 모델 보정 파고 + 재분석 기상 기준)` 배지가 뜹니다.

### 2023~2025 파고 보정 (분위 보정, quantile mapping)

2023~2025년은 `2026 씨텍상황판` 시트가 없어 **Open-Meteo Marine API**(`wave_height`, 37.05/126.35)를 씁니다. 모델 파고는 시트 파고보다 계통적으로 낮아(2026년 683슬롯 대조: 중앙값 0.28m vs 1.5m) 원값을 그대로 쓰면 Closed 판정이 거의 사라집니다. 그래서 2026년 (시트 high ↔ 같은 슬롯 Marine API high) 쌍으로 분위 전이함수를 만들어, 2023~2025 모델 파고를 **2026년 시트 파고 분포의 같은 분위수 값**으로 치환합니다.

- 2026년 대조 성능: 상관 0.753 · RMSE 0.593m · 판정 일치 73.8% · Closed 슬롯 101 vs 시트 123
- 표기: 각 슬롯 `wave.source = "보정모델"`(UI `해상모델 보정(추정)`), 원값은 `wave.model_raw`, 보정 계수·분위 knot 은 각 JSON의 `calibration`
- 기상·바람·해무는 2026년과 **동일한** Open-Meteo Archive API·판정 규칙(`judge_slot` 재사용)이고, **특보·도선예보는 반영되지 않습니다**.

```bash
python3 scripts/build_archive.py                      # 2023~2025 생성 + 결측 검증
python3 scripts/build_archive.py --calibration-only   # 보정 지표만 출력
```

## PWA (홈 화면에 추가 · standalone)

홈 화면에 추가했을 때 브라우저 주소창 없이 앱처럼 뜨도록 `manifest.webmanifest` + 서비스 워커(`sw.js`)로 구성했습니다(v36~).

- **manifest**: 이름 `대산 씨텍 포트 클로징 판정`, 짧은 이름 `씨텍 판정`, `start_url`·`scope` `./`, `display: standalone`, `theme_color`·`background_color` `#2c3a4f`, 192·512 아이콘(`purpose: any maskable`).
- **아이콘**(`icons/`): `icon-192.png` · `icon-512.png` · `apple-touch-icon.png`(180) · `favicon-32.png` — 스틸 블루그레이 배경에 컨테이너선과 파도를 그린 정사각 아이콘. `python3 scripts/make_icons.py`로 다시 만들 수 있습니다(Pillow 필요).
- **서비스 워커**: 앱 셸을 설치 시 미리 캐시하되, 화면(`index.html`)·데이터(`data/*.json`)·CSS/JS는 **network-first**(4초 안에 응답이 없거나 실패할 때만 캐시 폴백)라 새 판정 데이터가 캐시에 가려지지 않습니다. 외부 MarineTraffic iframe은 가로채지 않습니다.
- 설치 후에는 iOS 상태바(`black-translucent`) 아래로 헤더가 들어가지 않도록 `env(safe-area-inset-top)` 여백을 둡니다.
- 코드를 고칠 때는 `index.html`의 `?v=`(CSS·JS)와 `sw.js`의 `VERSION`·`CORE`를 함께 올립니다.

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
> 아카이브(`data/archive-*.json`)는 과거 고정 데이터라 자동 갱신 대상이 아닙니다(`git add data/` 로 함께 보존).

## 종합판정 시트 연동 (자동 ↔ 수동 양방향)

`2026 씨텍상황판` 스프레드시트(`1wRwpyXuzoCSYqsI6mq47RHG4t68SwMmI5HldKAcXZzE`)에 **`종합판정`** 탭을 두고 앱과 양방향으로 맞춥니다. 기존 `시트1`은 그대로 둡니다(이 앱은 `시트1`도 읽기만 합니다).

| 열 | 내용 | 쓰는 주체 |
|---|---|---|
| A 날짜 · B 구분 | `YYYY-MM-DD` / `오전`·`오후` | 앱(자동) |
| C~I | 최저·최고파고, 최대풍속·돌풍, 최저시정, 이슬점차, 해무시간 | 앱(자동) |
| J 특보/도선 | `특보`, `도선` (없으면 빈칸) | 앱(자동) |
| K 자동판정 · L 판정사유 | 앱의 자동 판정(`Open`/`Caution`/`Closed`)과 사유 | 앱(자동) |
| **M 수동판정** | 드롭다운 `Open`/`Caution`/`Closed` — **진수 님이 직접** | 사람 |
| **N 수동메모** | 사유 메모 | 사람 |
| O 최종판정 | `=IF(M<>"",M,K)` | 수식 |

- 사람이 만지는 곳은 **M·N열뿐**입니다. 동기화 스크립트는 A~L과 O만 갱신하고 M·N은 절대 덮어쓰지 않습니다.
- M열에 값이 있으면 앱의 최종 판정이 그 값으로 바뀌고, 원래 자동판정은 `auto_status`로 보존되어 앱에 **`수동`** 배지와 `자동 Closed` 같은 비교, N열 메모가 함께 표시됩니다.
- 수동판정은 `data/manual.json`에 저장됩니다. GitHub Actions는 gog 없이 이 파일만 읽어 매 갱신마다 다시 적용하므로, 시트를 고친 뒤 한 번 동기화해 두면 이후 자동 갱신에서도 수동판정이 유지됩니다.

```bash
python3 scripts/update_status.py --sync-sheet   # 오늘 판정 갱신 + 시트 읽기/쓰기 한 번에 (로컬)
python3 scripts/sync_sheet.py                   # 수동판정 읽기 → 앱 반영 → 자동판정 쓰기
python3 scripts/sync_sheet.py --pull-only       # 시트 → 앱만
python3 scripts/sync_sheet.py --push-only       # 앱 → 시트만 (A:L, O)
python3 scripts/sync_sheet.py --init            # (최초 1회) 탭 생성 + 헤더·서식·드롭다운 + 전체 적재
python3 scripts/sync_sheet.py --status          # 행 수·수동판정 건수 확인
```

- `--init`이 만드는 서식: 1행 고정·A~B열 고정, 헤더 진한 남색 굵은 흰 글씨, 열 너비 자동, M열 드롭다운(비우면 자동판정 사용 안내), K·M·O열 상태별 색(Closed 빨강 / Caution 주황 / Open 초록).
- Sheets 읽기 할당량(429)이 막히면 `sync_sheet.py`는 자동으로 `gog drive download --format xlsx`(할당량 미사용)로 탭을 읽어 넘어갑니다.
- gog(구글 계정 연결)가 없는 환경(GitHub Actions)에서는 `update_status.py`가 `data/manual.json`만으로 동작합니다. 시트 쓰기는 로컬에서 실행할 때만 일어납니다.

## 구성

```
index.html                 웹 앱 (GitHub Pages)
manifest.webmanifest       PWA 매니페스트 (standalone 설치)
sw.js                      서비스 워커 (network-first · 오프라인 폴백)
icons/                     앱 아이콘 192·512·애플터치 180·파비콘 32
scripts/make_icons.py      아이콘 생성 스크립트 (Pillow)
assets/style.css           스타일
assets/app.js              화면 렌더링 (오늘 판정 · 7일 예보 카드 · 상세 · 연간 리포트 · 연도 탭 · AIS 임베드/모달 · 테마)
scripts/update_status.py   수집·판정 파이프라인 (--sync-sheet 로 시트 연동)
scripts/sync_sheet.py      종합판정 탭 ↔ 앱 수동판정 양방향 동기화 (gog)
data/manual.json           시트 M·N열에서 가져온 수동판정·메모 (Actions에서도 재적용)
scripts/build_archive.py   2023~2025 아카이브 생성(분위 보정 파고)
docs/update-workflow.yml   GitHub Actions 워크플로(.github/workflows/로 옮겨 등록)
data/latest.json           오늘~+7일 판정 + 요약
data/history.json          2026 연간 재판정 이력 + 월별 요약
data/archive-YYYY.json     2023~2025 아카이브 판정 이력 (보정 추정 파고)
```

## 주의

- 판정은 참고용입니다. 실제 접안·운항 결정은 씨텍 부두와 도선사 판단을 따릅니다.
- 과거 구간의 해무는 시정 관측자료가 없어 이슬점차·습도·풍속으로 추정한 값입니다(비가 오는 시간은 제외).
- 2023~2025 파고는 **모델 보정 추정값**입니다. 2026년 시트 분포에 맞춘 것이므로 개별 날짜의 실제 파고와 다를 수 있고, 특보·도선 취소도 반영되지 않았습니다.
- MarineTraffic 지도는 외부 iframe으로, 삽입이 차단되는 환경에서는 모달의 ‘새 탭에서 열기’를 사용합니다.
- `2026 씨텍상황판`의 `시트1`·다른 탭과 `jskimlam/seetec-port-status` 리포지토리는 **읽기 전용**입니다. 이 앱이 쓰는 곳은 새로 만든 `종합판정` 탭의 A~L·O열뿐이고, **M 수동판정·N 수동메모는 사람만 고칩니다**.
