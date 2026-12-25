/* 대산 씨텍 포트 클로징 판정 — 달력 중심 UI */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);

  const STATUS = {
    Open:    { cls: 'open',    label: 'Open',    ko: '정상' },
    Caution: { cls: 'caution', label: 'Caution', ko: '주의' },
    Closed:  { cls: 'closed',  label: 'Closed',  ko: '폐쇄' },
  };
  const REASON_CLS = { '파고': 'wave', '강풍': 'wind', '해무': 'fog', '특보': 'adv', '도선': 'pilot' };
  const REASON_ICON = { '파고': '🌊', '해무': '🌫️', '강풍': '💨', '특보': '⚠️', '도선': '⚓' };
  const WAVE_SRC = {
    '시트': '씨텍상황판', '기상청': '기상청 해상예보', '해상모델': '해상모델(참고)',
    '보정모델': '해상모델 보정(추정)',
  };
  /* 2023~2025 = 시트 없음(해상모델 보정 추정 아카이브) · 2026 이후 = 실측 기반(시트·기상청·해상모델 종합) */
  const MODEL_ARCHIVE_YEARS = [2023, 2024, 2025];
  let YEARS = [2023, 2024, 2025, 2026];              // boot에서 기준 연도+1까지 확장(2026→2027 포함)
  const AIS = {
    daesan: {
      name: '대산항 AIS',
      sub: '대산항 · 씨텍 부두 인근 실시간 선박 (37.0175, 126.3542)',
      src: 'https://www.marinetraffic.com/en/ais/embed/zoom:13/centery:37.0175/centerx:126.3542/shownames:true/maptype:4/',
      ext: 'https://www.marinetraffic.com/en/ais/home/centerx:126.3542/centery:37.0175/zoom:13',
    },
    yeosu: {
      name: '여수 중흥부두 AIS',
      sub: '여수 중흥부두 · 이일켐 탱크 터미널 인근 (34.8407, 127.6740)',
      src: 'https://www.marinetraffic.com/en/ais/embed/zoom:14/centery:34.8407/centerx:127.6740/shownames:true/maptype:4/',
      ext: 'https://www.marinetraffic.com/en/ais/home/centerx:127.6740/centery:34.8407/zoom:14',
    },
  };
  const THEMES = [
    { key: 'steel', name: '스틸', color: '#2c3a4f' },
    { key: 'dark',  name: '딥다크', color: '#141d2b' },
    { key: 'light', name: '라이트', color: '#e9eef5' },
  ];
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  const MONTH_FILTERS = [
    ['all', '전체'], ['closed', 'Closed'], ['caution', 'Caution'],
    ['fog', '해무 영향'], ['wind', '강풍 영향'], ['diff', '파고 단독과 차이'],
  ];

  const S = { year: new Date().getFullYear(), month: null, filter: 'all', sel: null, view: 'cal' };
  let LATEST = null, HISTORY = null, IDX = {};
  let HISTORY_MAIN = null;                 // 현재 연도 이력(data/history.json) — 아카이브 전환에도 보존
  const ARCH = {};                          // 연도별 아카이브 캐시
  const MQ = () => window.matchMedia('(max-width: 559px)').matches;
  const thisYear = () => Number((LATEST && LATEST.year) || new Date().getFullYear());
  /* 연도 종류 — current(올해) · forecast(다음 해 예보 범위만) · measured(실측 기반 아카이브, 예 2026)
     · model(시트 없이 해상모델 보정 추정, 2023~2025) */
  function archKind(y = S.year) {
    if (y === thisYear()) return 'current';
    if (y > thisYear()) return 'forecast';
    return MODEL_ARCHIVE_YEARS.includes(y) ? 'model' : 'measured';
  }
  const isArchive = () => { const k = archKind(); return k === 'model' || k === 'measured'; };
  const isModelArchive = (y = S.year) => archKind(y) === 'model';

  /* ------------------------------------------------ helpers */
  const num = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v)) ? '—' : Number(v).toFixed(d);
  const meter = (v) => (v === null || v === undefined) ? '—' : `${Number(v).toFixed(1)}m`;
  const ms = (v) => (v === null || v === undefined) ? '—' : Number(v).toFixed(1);
  const vis = (v) => (v === null || v === undefined) ? '—'
    : (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}km` : `${v}m`);
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const mmdd = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
  const dot = (iso) => iso.replace(/-/g, '.');
  const wd = (iso) => WEEK[new Date(`${iso}T00:00:00+09:00`).getDay()];
  const todayISO = () => (LATEST && LATEST.today) || new Date().toISOString().slice(0, 10);
  const stat = (st) => STATUS[st] || { cls: 'none', label: '—', ko: '자료 없음' };
  /* 시트 `종합판정` 탭 M열(수동판정)이 적용된 슬롯 — 작은 '수' 표시 */
  const manualDot = (s) => (s && s.manual)
    ? `<i class="mtag" title="수동 판정(시트 종합판정 M열)${s.auto_status ? ' · 자동 ' + s.auto_status : ''}">수</i>`
    : '';
  const peak = (...vals) => {
    const v = vals.filter(x => x !== null && x !== undefined && !Number.isNaN(x));
    return v.length ? Math.max(...v) : null;
  };
  const lowest = (...vals) => {
    const v = vals.filter(x => x !== null && x !== undefined && !Number.isNaN(x));
    return v.length ? Math.min(...v) : null;
  };
  const sum = (...vals) => vals.reduce((a, b) => a + (b || 0), 0);

  /* ------------------------------------------------ 판정 기준치별 숫자 상태 색상 */
  const NV = { red: 'nv-red', amber: 'nv-amber', green: 'nv-green', none: 'nv-none' };
  const NV_RANK = { 'nv-green': 1, 'nv-amber': 2, 'nv-red': 3 };
  const hasNum = (v) => v !== null && v !== undefined && !Number.isNaN(Number(v));
  const nvHigh = (v, red, amber) => !hasNum(v) ? NV.none
    : (Number(v) >= red ? NV.red : Number(v) >= amber ? NV.amber : NV.green);
  const nvLow = (v, red, amber) => !hasNum(v) ? NV.none
    : (Number(v) < red ? NV.red : Number(v) < amber ? NV.amber : NV.green);
  const nvWave = (v) => nvHigh(v, 2.5, 2.0);                 // m
  const nvWind = (v) => nvHigh(v, 14.0, 10.0);               // m/s
  const nvGust = (v) => nvHigh(v, 18.0, 14.0);               // m/s
  const nvVis = (m) => hasNum(m) ? nvLow(Number(m) / 1000, 1.0, 2.0) : NV.none;  // 입력 m · 기준 km
  /* 해무: 판정 사유에 '해무'가 있으면 슬롯 상태(Closed 빨강 / Caution 주황),
     아니면 이슬점차 1.0℃·2.0℃ + 지속 3시간 기준으로 일관되게 판정한다. */
  function nvFog(slot) {
    if (!slot) return NV.none;
    const f = slot.fog || {};
    const sp = f.min_dewpoint_spread, h = Number(f.fog_hours || 0);
    const fogReason = (slot.reasons || []).includes('해무');
    if (fogReason && slot.status === 'Closed') return NV.red;
    if (fogReason && slot.status === 'Caution') return NV.amber;
    if (h >= 3 && hasNum(sp) && Number(sp) <= 1.0) return NV.red;
    if (h >= 3 && hasNum(sp) && Number(sp) <= 2.0) return NV.amber;
    return (hasNum(sp) || h > 0) ? NV.green : NV.none;
  }
  const worseNV = (...cls) => cls.reduce((a, c) => ((NV_RANK[c] || 0) > (NV_RANK[a] || 0) ? c : a), NV.none);
  const NV_TIP = {
    wave: '파고 · 2.5m 이상 위험(Closed) / 2.0m 이상 주의',
    wind: '최대 풍속 · 14m/s 이상 위험(Closed) / 10m/s 이상 주의',
    gust: '최대 돌풍 · 18m/s 이상 위험(Closed) / 14m/s 이상 주의',
    vis: '최저 시정 · 1km 미만 위험(Closed) / 2km 미만 주의',
    fog: '해무 · 판정 사유(Closed 빨강 / Caution 주황) · 이슬점차 1.0℃·2.0℃ + 3시간 이상',
  };
  const nv = (cls, text, tip) => `<span class="nv ${cls}"${tip ? ` title="${esc(tip)}"` : ''}>${text}</span>`;

  function dlabel(iso) {
    const t = todayISO();
    const diff = Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${t}T00:00:00Z`)) / 86400000);
    if (diff === 0) return '오늘';
    if (diff === 1) return '내일';
    if (diff === 2) return '모레';
    if (diff === -1) return '어제';
    return `${wd(iso)}요일`;
  }

  /* ------------------------------------------------ 테마 (스틸그레이 ↔ 딥다크 ↔ 라이트) */
  function currentTheme() {
    const t = document.documentElement.getAttribute('data-theme');
    return THEMES.some(x => x.key === t) ? t : 'steel';
  }

  function applyTheme(key) {
    const th = THEMES.find(x => x.key === key) || THEMES[0];
    document.documentElement.setAttribute('data-theme', th.key);
    try { localStorage.setItem('seetec-theme', th.key); } catch (e) { /* 사생활 보호 모드 등 */ }
    const nm = $('#themeName');
    if (nm) nm.textContent = th.name;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', th.color);
    const b = $('#theme');
    if (b) b.title = `색상 테마: ${th.name} · 누르면 다음 테마`;
  }

  function cycleTheme() {
    const i = THEMES.findIndex(x => x.key === currentTheme());
    applyTheme(THEMES[(i + 1) % THEMES.length].key);
  }

  async function getJSON(url) {
    const res = await fetch(`${url}?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`${url} ${res.status}`);
    return res.json();
  }

  /* ------------------------------------------------ header */
  function renderHeader() {
    const st = $('#stamp');
    if (!LATEST) { st.innerHTML = ''; return; }
    const kind = archKind();
    if (kind === 'forecast' && HISTORY) {
      st.innerHTML = `<b>${HISTORY.year}년 예보</b><span>현재 예보 범위(+7일)만 표시 · ${esc(LATEST.generated_kst || '')} 기준</span>`;
      return;
    }
    if (isArchive() && HISTORY && HISTORY.generated_at) {
      const tag = kind === 'model' ? '아카이브' : '아카이브(실측)';
      st.innerHTML = `<b>${HISTORY.year} ${tag}</b><span>data/archive-${HISTORY.year}.json · ${esc((HISTORY.generated_at || '').slice(0, 10))} 생성</span>`;
      return;
    }
    st.innerHTML = `<b>${esc(LATEST.generated_kst)} 갱신</b><span>하루 3회 · 05:35 / 11:35 / 17:35 KST</span>`;
  }

  /* ------------------------------------------------ 아카이브 배지 */
  function renderArchiveBadge() {
    const el = $('#archBadge');
    if (!el) return;
    if (archKind() === 'current' || !HISTORY) { el.hidden = true; el.innerHTML = ''; return; }
    const kind = archKind();
    const t = (HISTORY.summary && HISTORY.summary.totals) || {};
    el.hidden = false;
    if (kind === 'forecast') {
      el.innerHTML = `<b>${HISTORY.year}년 예보 · ${esc(HISTORY.forecast_days ?? 0)}일치</b>
        <span>아직 연도가 시작되지 않아 현재 예보 범위(+7일)만 있습니다</span>
        <em>Closed ${t.closed_days ?? '—'}일 · Caution ${t.caution_days ?? '—'}일 · ${esc((HISTORY.start || '').slice(5))} – ${esc((HISTORY.end || '').slice(5))} · ${esc((LATEST.generated_kst || '').slice(0, 16))} 기준</em>`;
      return;
    }
    if (kind === 'measured') {
      el.innerHTML = `<b>아카이브 · ${HISTORY.year}년 (실측 기반)</b>
        <span>씨텍상황판 시트 · 기상청 해상예보 · 해상모델(보완) · 기상특보·도선 반영 종합 판정</span>
        <em>Closed ${t.closed_days ?? '—'}일 · 파고 단독 ${t.wave_closed_days ?? '—'}일 · 해무 추가 ${t.fog_extra_days ?? '—'}일 · 강풍 추가 ${t.wind_extra_days ?? '—'}일</em>`;
      return;
    }
    el.innerHTML = `<b>아카이브 모드 · ${HISTORY.year}년</b>
      <span>기상청 시트 없음(해상 모델 보정 파고 + 재분석 기상 기준)</span>
      <em>Closed ${t.closed_days ?? '—'}일 · 파고 단독 ${t.wave_closed_days ?? '—'}일 · 해무 추가 ${t.fog_extra_days ?? '—'}일 · 특보·도선 미반영</em>`;
  }

  /* ------------------------------------------------ 상단 요약 바 */
  function renderOverview() {
    const t = todayISO();
    const day = IDX[t];
    const host = $('#overview');

    /* 아카이브·예보 연도: 오늘 대신 연간(또는 예보 구간) 요약 — 달력은 바로 아래에서 그린다 */
    const kindOv = archKind();
    if (kindOv !== 'current' && HISTORY && HISTORY.summary) {
      const tot = HISTORY.summary.totals || {};
      if (kindOv === 'forecast' && !(HISTORY.days || []).length) {
        host.innerHTML = '<div class="ov-empty">아직 예보 범위(+7일)에 이 연도 자료가 없습니다.</div>';
        return;
      }
      const headLabel = kindOv === 'forecast' ? '예보' : '아카이브';
      const note = kindOv === 'model'
        ? '해상 모델 보정 파고(추정) · 재분석 기상 · 검증용 아카이브'
        : kindOv === 'measured'
          ? '씨텍상황판 시트 · 기상청 해상예보 · 해상모델 종합(실측 기반) · 보관용 아카이브'
          : `현재 예보 범위(+7일)만 표시 · ${esc((LATEST.generated_kst || '').slice(0, 16))} 기준`;
      host.innerHTML = `
        <div class="ov-today">
          <div class="ov-date">${headLabel} <b>${HISTORY.year}</b> <span>${esc((HISTORY.start || '').slice(5))} – ${esc((HISTORY.end || '').slice(5))}</span></div>
          <div class="ov-pills">
            <span class="ov-pill closed"><i class="pd"></i>Closed ${tot.closed_days ?? '—'}일</span>
            <span class="ov-pill caution"><i class="pd"></i>Caution ${tot.caution_days ?? '—'}일</span>
          </div>
        </div>
        <div class="ov-metrics">
          <span class="om"><i>파고 단독</i><b>${tot.wave_closed_days ?? '—'}<em>일</em></b></span>
          <span class="om"><i>해무 추가</i><b>${tot.fog_extra_days ?? '—'}<em>일</em></b></span>
          <span class="om"><i>강풍 추가</i><b>${tot.wind_extra_days ?? '—'}<em>일</em></b></span>
          <span class="om"><i>파고단독과 차이</i><b>${tot.diff_days ?? '—'}<em>일</em></b></span>
        </div>
        <div class="ov-note">${note}</div>
        <div class="ov-days"></div>`;
      return;
    }

    if (!day) {
      host.innerHTML = '<div class="ov-empty">오늘 자료가 없습니다.</div>';
      return;
    }
    const a = day.am || {}, p = day.pm || {};
    const sa = stat(a.status), sp = stat(p.status);
    const waveHi = peak(a.wave && a.wave.high, p.wave && p.wave.high);
    const windHi = peak(a.wind && a.wind.max, p.wind && p.wind.max);
    const gustHi = peak(a.wind && a.wind.gust_max, p.wind && p.wind.gust_max);
    const visLo = lowest(a.fog && a.fog.min_visibility, p.fog && p.fog.min_visibility);
    const fogH = sum(a.fog && a.fog.fog_hours, p.fog && p.fog.fog_hours);
    const waveNV = nvWave(waveHi), windNV = nvWind(windHi), gustNV = nvGust(gustHi);
    const visNV = nvVis(visLo), fogNV = worseNV(nvFog(a), nvFog(p));

    const adv = LATEST.advisory || {};
    const pilot = LATEST.pilot || {};
    let advTxt = '특보 없음', advCls = '';
    if (adv.hard) { advTxt = '기상특보 발효'; advCls = ' warn'; }
    else if (adv.active) { advTxt = '기상특보 확인'; advCls = ' warn'; }
    const pilotTxt = pilot.weather_cancel ? '도선 기상취소'
      : ((pilot.seetec_rows || []).length ? `도선예보 ${pilot.seetec_rows.length}건` : '도선예보 없음');
    const kmaNote = (LATEST.inputs && LATEST.inputs.kma && LATEST.inputs.kma.note) || '';

    const strip = (LATEST.days || []).filter(d => d.date >= t).slice(0, 7).map(d => {
      const ca = stat(d.am && d.am.status).cls;
      const cp = stat(d.pm && d.pm.status).cls;
      return `<button type="button" class="ov-day${d.date === t ? ' on' : ''}" data-date="${d.date}"
        title="${dot(d.date)} 오전 ${(d.am && d.am.status) || '—'} · 오후 ${(d.pm && d.pm.status) || '—'}">
        <span class="od">${Number(d.date.slice(8, 10))}</span>
        <i class="ob ${ca}"></i><i class="ob ${cp}"></i></button>`;
    }).join('');

    host.innerHTML = `
      <div class="ov-today">
        <div class="ov-date">오늘 <b>${mmdd(t)}</b> <span>${wd(t)}</span></div>
        <div class="ov-pills">
          <span class="ov-pill ${sa.cls}"><i class="pd"></i>AM ${sa.label}${a.manual ? ' 수동' : ''}</span>
          <span class="ov-pill ${sp.cls}"><i class="pd"></i>PM ${sp.label}${p.manual ? ' 수동' : ''}</span>
        </div>
      </div>
      <div class="ov-metrics">
        <span class="om"><i>파고</i><b class="nv ${waveNV}" title="${NV_TIP.wave}">${meter(waveHi)}</b></span>
        <span class="om"><i>풍속</i><b class="nv ${windNV}" title="${NV_TIP.wind}">${ms(windHi)}<em>m/s</em></b></span>
        <span class="om"><i>돌풍</i><b class="nv ${gustNV}" title="${NV_TIP.gust}">${ms(gustHi)}<em>m/s</em></b></span>
        <span class="om"><i>시정</i><b class="nv ${visNV}" title="${NV_TIP.vis}">${vis(visLo)}</b></span>
        <span class="om"><i>해무</i><b class="nv ${fogNV}" title="${NV_TIP.fog}">${fogH}<em>h</em></b></span>
      </div>
      <div class="ov-note${advCls}" title="${esc((adv.text || '').slice(0, 300))}">
        ${advTxt} · ${pilotTxt}${kmaNote ? ` · ${esc(kmaNote)}` : ''} · ${esc((LATEST.generated_kst || '').slice(11, 16))} 기준
      </div>
      <div class="ov-days">${strip}</div>`;
  }

  /* 가로 스크롤 칩 줄(모바일)에서 선택된 칩이 가운데 보이게 — 12월처럼 끝에 있는 달도 바로 확인 */
  function markScroll(host) {
    if (!host) return;
    const max = host.scrollWidth - host.clientWidth;
    host.classList.toggle('x-more-l', max > 1 && host.scrollLeft > 1);
    host.classList.toggle('x-more-r', max > 1 && host.scrollLeft < max - 1);
  }

  function centerChip(host) {
    if (!host) return;
    const on = host.querySelector('.chip.on');
    if (!on) return;
    if (host.scrollWidth <= host.clientWidth + 1) { host.scrollLeft = 0; markScroll(host); return; }
    const r = on.getBoundingClientRect(), pr = host.getBoundingClientRect();
    const target = host.scrollLeft + (r.left - pr.left) - (pr.width - r.width) / 2;
    host.scrollLeft = Math.max(0, Math.min(host.scrollWidth - host.clientWidth, target));
    markScroll(host);
  }

  /* ------------------------------------------------ controls */
  function renderYears() {
    const host = $('#years');
    if (!host) return;
    const chips = YEARS.map(y => `<button type="button" role="tab" aria-selected="${S.year === y}"
      class="chip y${S.year === y ? ' on' : ''}${MODEL_ARCHIVE_YEARS.includes(y) ? ' arch' : ''}" data-year="${y}">${y}</button>`).join('');
    host.innerHTML = chips;
    const statsYears = $('#statsYears');
    if (statsYears) statsYears.innerHTML = chips;      // 연간 통계 탭에서도 같은 연도 전환
    const hint = $('#yearHint');
    if (hint) {
      const kind = archKind();
      if (kind === 'model') hint.innerHTML = '<span class="yh-arch">아카이브</span> 시트 없음 · 해상모델 보정 파고';
      else if (kind === 'measured') hint.innerHTML = '<span class="yh-arch">아카이브</span> 실측 기반 · 시트·기상청 종합';
      else if (kind === 'forecast') hint.innerHTML = '<span class="yh-arch">예보</span> 현재 예보 범위(+7일)만';
      else hint.innerHTML = '<span class="yh-live">현재</span> 시트 · 기상청 · 해상모델';
    }
  }

  function monthKeys(m) {
    return Object.keys(IDX).filter(k => Number(k.slice(5, 7)) === m).sort();
  }

  function defaultSel(m) {
    const t = todayISO();
    const keys = monthKeys(m);
    if (!keys.length) return null;
    if (keys.includes(t)) return t;
    const past = keys.filter(k => k <= t);
    return past.length ? past[past.length - 1] : keys[0];
  }

  function matchFilter(day, f) {
    if (!day || f === 'all') return true;
    const slots = [day.am, day.pm].filter(Boolean);
    if (f === 'closed') return slots.some(s => s.status === 'Closed');
    if (f === 'caution') return slots.some(s => s.status === 'Caution');
    if (f === 'fog') return slots.some(s => (s.reasons || []).includes('해무'));
    if (f === 'wind') return slots.some(s => (s.reasons || []).includes('강풍'));
    if (f === 'diff') return slots.some(s => s.wave_only_status && s.status !== s.wave_only_status);
    return true;
  }

  function renderControls() {
    const t = todayISO();
    const monthNow = Number(t.slice(5, 7));
    if (!S.month) S.month = monthNow;
    const summary = (HISTORY && HISTORY.summary) || {};
    const months = summary.months || [];

    $('#months').innerHTML = Array.from({ length: 12 }, (_, i) => i + 1).map(m => {
      const mm = months[m - 1];
      const has = mm && (mm.closed_slots + mm.caution_slots + mm.open_slots) > 0;
      const mark = (S.year === thisYear() && m === monthNow) ? '<i class="cmd"></i>' : '';
      return `<button type="button" role="tab" aria-selected="${S.month === m}"
        class="chip m${S.month === m ? ' on' : ''}${has ? '' : ' nodata'}" data-month="${m}">
        ${mark}${m}월</button>`;
    }).join('');
    centerChip($('#months'));

    $('#filters').innerHTML = MONTH_FILTERS.map(([k, label]) =>
      `<button type="button" class="chip f${S.filter === k ? ' on' : ''}" data-filter="${k}"
        aria-pressed="${S.filter === k}">${label}</button>`).join('');

    const mm = months[S.month - 1];
    const tot = summary.totals || {};
    const keys = monthKeys(S.month);
    const matched = S.filter === 'all' ? keys.length : keys.filter(k => matchFilter(IDX[k], S.filter)).length;

    $('#monthstat').innerHTML = mm ? `
      <b class="ms-m">${S.month}월</b>
      <span>Closed <b class="c-closed">${mm.closed_days}일</b></span>
      <span>Caution <b class="c-caution">${mm.caution_days}일</b></span>
      <span>해무 추가 <b class="c-fog">${mm.fog_extra_days}일</b></span>
      <span>강풍 추가 <b class="c-wind">${mm.wind_extra_days}일</b></span>
      <span class="bar">|</span>
      <span>${archKind() === 'current' ? '올해 종합' : archKind() === 'forecast' ? '예보 구간' : '연간 종합'} <b class="c-closed">${tot.closed_days}일</b> vs 파고단독 <b class="c-wave">${tot.wave_closed_days}일</b></span>
      ${S.filter !== 'all' ? `<span class="ms-f">필터 ${matched}일</span>` : ''}`
      : `${S.month}월 자료가 아직 없습니다.`;
    markScroll($('#filters'));
    markScroll($('#monthstat'));
  }

  /* ------------------------------------------------ calendar */
  function slotPill(label, s) {
    if (!s || !s.status) return '<div class="pill none"></div>';
    const m = stat(s.status);
    const cls = m.cls;
    const rs = s.reasons || [];
    const ico = (r) => `<span class="ri" title="${r}">${REASON_ICON[r] || '•'}</span>`;
    const tags = rs.length <= 2
      ? rs.map(ico).join('')
      : ico(rs[0]) + `<span class="rmore" title="${rs.slice(1).join('·')}">+${rs.length - 1}</span>`;
    const slotKo = label === 'AM' ? '오전' : '오후';
    const title = `${slotKo} ${m.label}${s.manual ? ' (수동)' : ''}${rs.length ? ' · ' + rs.join('·') : ''}`;
    const wv = s.wave && s.wave.high != null
      ? `<span class="pw">${Number(s.wave.high).toFixed(1)}<i class="pu">m</i></span>` : '';
    return `<div class="pill ${cls}" title="${esc(title)}">
      <span class="pl"><i class="pd"></i>${label}${manualDot(s)}</span>
      <span class="pr">${tags}</span>${wv}</div>`;
  }

  function cellHTML(iso, day) {
    const t = todayISO();
    const d = Number(iso.slice(8, 10));
    const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
    const dcls = dow === 0 ? 'sun' : dow === 6 ? 'sat' : '';
    const cls = ['cell'];
    if (iso === t) cls.push('today');
    if (iso === S.sel) cls.push('sel');
    if (iso > t) cls.push('future');
    if (!day) cls.push('nodata');
    if (S.filter !== 'all' && day && !matchFilter(day, S.filter)) cls.push('dim');

    const wv = day ? peak(day.am && day.am.wave && day.am.wave.high, day.pm && day.pm.wave && day.pm.wave.high) : null;
    const fc = (day && iso > t) ? '<span class="fcb">예보</span>' : '';
    const label = day
      ? `${dot(iso)} 오전 ${(day.am && day.am.status) || '—'} · 오후 ${(day.pm && day.pm.status) || '—'}`
      : `${dot(iso)} 판정 자료 없음`;

    return `<div class="${cls.join(' ')}" data-date="${iso}" role="button" tabindex="0" aria-label="${esc(label)}">
      <div class="ctop">
        <span class="dn${dcls ? ' ' + dcls : ''}">${d}</span>
        <span class="cmeta">${fc}${wv != null ? `<span class="wv">${meter(wv)}</span>` : ''}</span>
      </div>
      <div class="pills">
        ${slotPill('AM', day && day.am)}
        ${slotPill('PM', day && day.pm)}
      </div>
    </div>`;
  }

  function buildCalendar(month) {
    const y = S.year;
    const daysInMonth = new Date(Date.UTC(y, month, 0)).getUTCDate();
    const lead = new Date(Date.UTC(y, month - 1, 1)).getUTCDay(); // 일요일 시작
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<div class="cell empty"></div>');
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${y}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push(cellHTML(iso, IDX[iso] || null));
    }
    const wdRow = WEEK.map((w, i) => `<div class="${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</div>`).join('');
    return `<div class="cal-wd">${wdRow}</div><div class="cal-grid">${cells.join('')}</div>`;
  }

  function renderCalendar() {
    $('#calendar').innerHTML = buildCalendar(S.month || Number(todayISO().slice(5, 7)));
  }

  /* ------------------------------------------------ detail */
  function detailHTML(iso) {
    const t = todayISO();
    const day = IDX[iso];
    const head = `
      <div class="dp-hd">
        <div>
          <div class="dp-date">${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일 <span>(${wd(iso)})</span></div>
          <div class="dp-sub">${dlabel(iso)}${iso === t ? ' · 대산항 씨텍 부두' : ''}</div>
        </div>
        <div class="dp-nav">
          <button type="button" data-nav="-1" aria-label="이전 날짜">‹</button>
          ${archKind() !== 'current'
            ? '<button type="button" data-nav="end" aria-label="연말로">연말</button>'
            : '<button type="button" data-nav="today" aria-label="오늘로">오늘</button>'}
          <button type="button" data-nav="1" aria-label="다음 날짜">›</button>
        </div>
      </div>`;

    if (!day) {
      const inRange = HISTORY && HISTORY.start && HISTORY.end
        ? (iso >= HISTORY.start && iso <= HISTORY.end)
        : false;
      return `<div class="dp">${head}
        <div class="dp-empty">이 날짜의 판정 자료가 없습니다.
          <div class="tiny">${iso > t ? '예보 범위(+7일)를 벗어난 날짜입니다.'
            : inRange ? '이 날짜는 원천 자료가 비어 있습니다.'
            : `판정 범위(${esc((HISTORY && HISTORY.start) || '')}~${esc((HISTORY && HISTORY.end) || '')}) 밖의 날짜입니다.`}</div>
        </div></div>`;
    }

    const a = day.am || {}, p = day.pm || {};
    const slotCard = (s, label) => {
      const m = stat(s.status);
      const tags = (s.reasons || []).length
        ? s.reasons.map(r => `<span class="reason ${REASON_CLS[r] || ''}">${r}</span>`).join('')
        : '<span class="tiny">임계값 미달</span>';
      return `<div class="dp-slot ${m.cls}">
        <div class="dp-slot-k">${label}</div>
        <div class="dp-slot-st">${m.label}${s.manual ? '<i class="mtag">수동</i>' : ''}</div>
        <div class="dp-slot-r">${tags}</div>
        ${s.manual ? `<div class="dp-slot-man">수동 판정${s.auto_status ? ` · 자동 ${s.auto_status}` : ''}</div>` : ''}
        ${s.manual_note ? `<div class="dp-slot-memo">${esc(s.manual_note)}</div>` : ''}
      </div>`;
    };

    const tile = (k, v) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div></div>`;
    const both = (fn, lv, tip) => {
      const one = (s) => nv(lv(s), fn(s), tip);
      return `${one(a)}<span class="sl">/</span>${one(p)}`;
    };

    const kmaA = a.kma_wave, kmaP = p.kma_wave;
    const kmaWave = (k) => k ? nv(nvWave(k.high), `${num(k.low)}~${num(k.high)}m`, NV_TIP.wave) : '—';
    const kmaWind = (k) => k ? nv(nvWind(k.wind_max), `${k.wind_min ?? '—'}~${k.wind_max ?? '—'}m/s`, NV_TIP.wind) : '—';
    const rows = [
      ...((a.manual || p.manual)
        ? [['자동판정', a.auto_status || a.status || '—', p.auto_status || p.status || '—']]
        : []),
      ['파고 단독 판정', a.wave_only_status || '—', p.wave_only_status || '—'],
      ['시트 판정 (기존)', a.sheet_status || '—', p.sheet_status || '—'],
      ['기상청 예보 파고', kmaWave(kmaA), kmaWave(kmaP)],
      ['기상청 예보 풍속', kmaWind(kmaA), kmaWind(kmaP)],
      ['특보 / 도선', `${(a.advisory && a.advisory.closed) ? '특보' : '—'} / ${(a.pilot && a.pilot.cancelled) ? '취소' : '—'}`,
        `${(p.advisory && p.advisory.closed) ? '특보' : '—'} / ${(p.pilot && p.pilot.cancelled) ? '취소' : '—'}`],
    ];

    const src = (s) => (s.wave && s.wave.source) ? WAVE_SRC[s.wave.source] || '' : '';

    return `<div class="dp">${head}
      <div class="dp-slots">${slotCard(a, '오전 00–11시')}${slotCard(p, '오후 12–23시')}</div>
      <div class="dp-tiles">
        ${tile('파고 최고 <span style="color:#64748b">' + esc(src(a) || src(p)) + '</span>',
          both(s => meter(s.wave && s.wave.high), s => nvWave(s.wave && s.wave.high), NV_TIP.wave))}
        ${tile('최대 풍속 (m/s)', both(s => ms(s.wind && s.wind.max), s => nvWind(s.wind && s.wind.max), NV_TIP.wind))}
        ${tile('최대 돌풍 (m/s)', both(s => ms(s.wind && s.wind.gust_max), s => nvGust(s.wind && s.wind.gust_max), NV_TIP.gust))}
        ${tile('최저 시정', both(s => vis(s.fog && s.fog.min_visibility), s => nvVis(s.fog && s.fog.min_visibility), NV_TIP.vis))}
        ${tile('최저 이슬점차 (℃)', both(s => num(s.fog && s.fog.min_dewpoint_spread), s => nvFog(s), NV_TIP.fog))}
        ${tile('해무 지속 (h)', both(s => (s.fog && s.fog.fog_hours) || 0, s => nvFog(s), NV_TIP.fog))}
      </div>
      <table class="dt">
        <thead><tr><th>항목</th><th>오전</th><th>오후</th></tr></thead>
        <tbody>
          ${rows.map(r => `<tr><th>${r[0]}</th><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}
        </tbody>
      </table>
      <div class="dp-foot">
        Closed 기준 · 파고 2.5m · 풍속 14m/s · 돌풍 18m/s · 시정 1km 미만<br>
        <span class="dp-nvkey">숫자 색 <b class="nv-green">초록</b> 정상 · <b class="nv-amber">주황</b> 주의 · <b class="nv-red">빨강</b> 위험(Closed)</span><br>
        ${(() => {
          const k = archKind();
          if (k === 'model') return `아카이브(${HISTORY.year}) · 파고는 해상모델 보정 <b>추정</b>값 · 재분석 기상 · 특보·도선 미반영`;
          if (k === 'measured') return `아카이브(${HISTORY.year}) · 실측 기반(씨텍상황판 시트·기상청 해상예보·해상모델 종합) · 특보·도선 반영`;
          return iso < t
            ? '과거 시정은 관측자료가 없어 이슬점차·습도·안개코드로 추정했습니다.'
            : '예보 구간은 시정·풍속 예보를 그대로 반영합니다.';
        })()}
      </div>
    </div>`;
  }

  function renderPanel(iso) {
    $('#detailPanel').innerHTML = detailHTML(iso || S.sel || todayISO());
  }

  /* ------------------------------------------------ 향후 7일 포트 클로징 예보 */
  function renderForecast() {
    const card = $('#fcCard'), host = $('#fcGrid'), sub = $('#fcSub');
    if (!card || !host) return;
    const t = todayISO();
    const kind = archKind();
    let days = [];
    if (kind === 'current' && LATEST && LATEST.days) {
      days = LATEST.days.filter(d => d.date >= t).slice(0, 7);
    } else if (kind === 'forecast' && LATEST && LATEST.days) {
      days = LATEST.days.filter(d => d.date.startsWith(`${S.year}-`));   // 다음 해 예보만
    }
    if (!days.length) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    if (sub) {
      sub.textContent = days.length > 1
        ? `${mmdd(days[0].date)} ~ ${mmdd(days[days.length - 1].date)} · 탭해서 선택`
        : `${mmdd(days[0].date)} · 탭해서 선택`;
    }
    host.innerHTML = days.map(d => {
      const dow = new Date(`${d.date}T00:00:00Z`).getUTCDay();
      const sa = stat(d.am && d.am.status), sp = stat(d.pm && d.pm.status);
      const wv = peak(d.am && d.am.wave && d.am.wave.high, d.pm && d.pm.wave && d.pm.wave.high);
      const wdCls = dow === 0 ? ' sun' : dow === 6 ? ' sat' : '';
      return `<button type="button" class="fc-day${d.date === S.sel ? ' on' : ''}${d.date === t ? ' today' : ''}"
        data-date="${d.date}"
        title="${dot(d.date)} 오전 ${(d.am && d.am.status) || '—'} · 오후 ${(d.pm && d.pm.status) || '—'}"
        aria-label="${dot(d.date)} ${wd(d.date)}요일 오전 ${sa.label} 오후 ${sp.label}">
        <span class="fc-wd${wdCls}">${wd(d.date)}</span>
        <span class="fc-d">${Number(d.date.slice(8, 10))}</span>
        <span class="fc-s ${sa.cls}">AM</span>
        <span class="fc-s ${sp.cls}">PM</span>
        ${wv != null ? `<span class="fc-wv">${Number(wv).toFixed(1)}m</span>` : ''}
      </button>`;
    }).join('');
  }

  /* ------------------------------------------------ sheet */
  function openSheet(iso) {
    const wrap = $('#sheetWrap');
    $('#sheetBody').innerHTML = detailHTML(iso);
    wrap.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => wrap.classList.add('open'));
  }

  function closeSheet() {
    const wrap = $('#sheetWrap');
    if (!wrap || wrap.hidden) return;
    wrap.classList.remove('open');
    document.body.style.overflow = '';
    setTimeout(() => { wrap.hidden = true; }, 170);
  }

  /* ------------------------------------------------ AIS 모달 */
  let aisTimer = 0;

  function openAis(key) {
    const cfg = AIS[key];
    if (!cfg) return;
    const wrap = $('#aisWrap');
    if (!wrap) return;

    $('#aisTitle').textContent = cfg.name;
    $('#aisSub').textContent = cfg.sub;
    $('#aisExt').href = cfg.ext;

    const frame = $('#aisFrame');
    const load = $('#aisLoad');
    load.hidden = false;
    load.innerHTML = '<span class="spin"></span>해상 선박 지도를 불러오는 중…';
    frame.hidden = false;

    wrap.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => wrap.classList.add('open'));

    // 포커스를 모달 안(닫기 버튼)에 두어 ESC가 페이지(iframe 밖)로 전달되게 한다
    const focusClose = () => {
      const x = $('.ais-x', wrap);
      if (x) x.focus({ preventScroll: true });
    };
    focusClose();

    if (frame.dataset.src !== cfg.src) {
      frame.dataset.src = cfg.src;
      frame.dataset.loaded = '';
      frame.addEventListener('load', () => {
        frame.dataset.loaded = '1';
        load.hidden = true;
        // 지도 스크립트가 iframe으로 포커스를 가져가면 ESC가 페이지에 닿지 못한다 → 잠시 뒤 되돌린다
        if (document.activeElement === frame) focusClose();
        setTimeout(() => { if (document.activeElement === frame) focusClose(); }, 400);
        setTimeout(() => { if (document.activeElement === frame) focusClose(); }, 1500);
      }, { once: true });
      frame.src = cfg.src;                       // lazy-load: 처음 열 때만 로드
      clearTimeout(aisTimer);
      aisTimer = setTimeout(() => {
        if (!frame.dataset.loaded) {
          load.innerHTML = '지도 응답이 늦어지고 있습니다. 화면이 비어 있으면 ‘새 탭에서 열기’를 눌러 주세요.';
        }
      }, 12000);
    } else if (frame.dataset.loaded) {
      load.hidden = true;
    }
  }

  function closeAis() {
    const wrap = $('#aisWrap');
    if (!wrap || wrap.hidden) return;
    clearTimeout(aisTimer);
    wrap.classList.remove('open');
    const sheet = $('#sheetWrap');
    if (!sheet || sheet.hidden) document.body.style.overflow = '';
    setTimeout(() => { wrap.hidden = true; }, 180);
  }

  /* ------------------------------------------------ 우측 임베드 선박 지도 (탭 전환·지연 로드) */
  const AIS_EMB = { key: 'daesan', loaded: {} };

  function setAisTab(key, opts = {}) {
    if (!AIS[key]) return;
    AIS_EMB.key = key;
    document.querySelectorAll('[data-ais-tab]').forEach(b => {
      const on = b.dataset.aisTab === key;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const sub = $('#aisEmbedSub');
    if (sub) sub.textContent = key === 'daesan' ? '대산항 · 씨텍 부두 인근' : '여수 중흥부두 · 이일켐 인근';
    if (!opts.silent) loadAisEmbed();
  }

  function loadAisEmbed() {
    const card = $('#aisCard'), frame = $('#aisEmbedFrame'), load = $('#aisEmbedLoad');
    if (!card || !frame || card.hidden) return;
    const key = AIS_EMB.key, cfg = AIS[key];
    if (!cfg) return;
    if (frame.dataset.key === key && AIS_EMB.loaded[key]) {
      if (load) load.hidden = true;
      return;
    }
    frame.dataset.key = key;
    frame.hidden = false;
    frame.title = `MarineTraffic 실시간 선박 지도(${key === 'daesan' ? '대산항' : '여수 중흥부두'})`;
    if (load) {
      load.hidden = false;
      load.innerHTML = '<span class="spin"></span>선박 지도를 불러오는 중…';
    }
    frame.addEventListener('load', () => {
      if (frame.dataset.key !== key) return;   // 탭을 빨리 바꾼 경우 이전 로드 이벤트는 무시
      AIS_EMB.loaded[key] = true;
      if (load) load.hidden = true;
    }, { once: true });
    frame.src = cfg.src;                        // 화면에 보일 때만 처음 로드
  }

  function watchAisEmbed() {
    const card = $('#aisCard');
    if (!card) return;
    if (!('IntersectionObserver' in window)) { loadAisEmbed(); return; }
    const io = new IntersectionObserver((ents) => {
      if (ents.some(e => e.isIntersecting)) { loadAisEmbed(); io.disconnect(); }
    }, { rootMargin: '240px' });
    io.observe(card);
  }

  /* ------------------------------------------------ selection */
  function select(iso, opts = {}) {
    S.sel = iso;
    const m = Number(iso.slice(5, 7));
    if (m !== S.month) { S.month = m; renderControls(); }
    renderCalendar();
    renderForecast();
    if (MQ()) openSheet(iso);
    else renderPanel(iso);
    if (opts.scroll && MQ()) {
      $('.layout').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function navDate(v) {
    if (v === 'today') { select(todayISO()); return; }
    if (v === 'end' && HISTORY && HISTORY.end) { select(HISTORY.end); return; }
    const base = S.sel || todayISO();
    const d = new Date(`${base}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + Number(v));
    const iso = d.toISOString().slice(0, 10);
    const first = (HISTORY && HISTORY.start) || null;
    const last = (archKind() === 'current' && LATEST && LATEST.days && LATEST.days.length)
      ? LATEST.days[LATEST.days.length - 1].date
      : (HISTORY && HISTORY.end) || null;
    if (first && iso < first) return;
    if (last && iso > last) return;
    select(iso);
  }

  /* ------------------------------------------------ yearly / footer */
  function renderYear() {
    if (!HISTORY || !HISTORY.summary) return;
    const t = HISTORY.summary.totals;
    $('#stats').innerHTML = `
      <div class="stat accent-closed"><div class="k">종합 Closed</div><div class="v">${t.closed_days}<i>일</i></div><div class="s">${t.closed_slots}슬롯 (파고·해무·강풍)</div></div>
      <div class="stat accent-wave"><div class="k">파고 단독 Closed</div><div class="v">${t.wave_closed_days}<i>일</i></div><div class="s">${t.wave_closed_slots}슬롯 (2.5m 기준)</div></div>
      <div class="stat accent-caution"><div class="k">종합 Caution</div><div class="v">${t.caution_days}<i>일</i></div><div class="s">${t.caution_slots}슬롯</div></div>
      <div class="stat accent-fog"><div class="k">해무로 추가 포착</div><div class="v">${t.fog_extra_days}<i>일</i></div><div class="s">해무 판정 ${t.fog_slots}슬롯</div></div>
      <div class="stat accent-wind"><div class="k">강풍으로 추가 포착</div><div class="v">${t.wind_extra_days}<i>일</i></div><div class="s">강풍 판정 ${t.wind_slots}슬롯</div></div>
      <div class="stat accent-diff"><div class="k">파고 단독과 차이</div><div class="v">${t.diff_days}<i>일</i></div><div class="s">${t.diff_slots}슬롯</div></div>`;
    $('#yearSummary').innerHTML = `${HISTORY.year}년 연간 리포트
      <span>종합 Closed ${t.closed_days}일 · 파고 단독 ${t.wave_closed_days}일 · 차이 ${t.diff_days}일</span>`;
    const range = $('#yearRange');
    if (range) {
      const k = archKind();
      if (k === 'model') range.innerHTML = `${esc(HISTORY.start)} ~ ${esc(HISTORY.end)} · 파고 단독(2.5m, 보정 추정) 판정과 종합 판정 비교 · 특보·도선 미반영`;
      else if (k === 'measured') range.innerHTML = `${esc(HISTORY.start)} ~ ${esc(HISTORY.end)} · 파고 단독(2.5m) 판정과 종합 판정 비교 · 실측 기반(시트·기상청 종합)`;
      else if (k === 'forecast') range.innerHTML = `${esc(HISTORY.start)} ~ ${esc(HISTORY.end)} · 예보 구간만 집계(연도 발표 전)`;
      else range.innerHTML = `${esc(HISTORY.start)} ~ 오늘 · 파고 단독(2.5m) 판정과 종합 판정 비교`;
    }
  }

  function renderFooter() {
    const kindF = archKind();
    if (kindF === 'model' && HISTORY) {
      $('#srcline').innerHTML = [
        '<span class="bad">씨텍상황판 시트 없음</span>',
        '<span>기상 재분석 ✓</span>',
        '<span>해상모델 보정 ✓</span>',
        '<span class="bad">특보·도선 미반영</span>',
      ].join('') + `<span>기준 ${esc((HISTORY.generated_at || '').slice(0, 16).replace('T', ' '))} 생성</span>`;
      return;
    }
    if (kindF === 'measured' && HISTORY) {
      $('#srcline').innerHTML = [
        '<span>씨텍상황판 시트·기상청·해상모델 종합 ✓</span>',
        '<span>특보·도선 반영 ✓</span>',
        `<span>실측 기반 아카이브 ${HISTORY.year}</span>`,
      ].join('') + `<span>기준 ${esc((HISTORY.generated_at || '').slice(0, 16).replace('T', ' '))} 생성</span>`;
      return;
    }
    const inp = (LATEST && LATEST.inputs) || {};
    const line = (k, label) => {
      const s = inp[k];
      if (!s) return '';
      return `<span class="${s.ok ? '' : 'bad'}" title="${esc(s.note || '')}">${label}${s.ok ? ' ✓' : ' ✕'}</span>`;
    };
    $('#srcline').innerHTML = [
      line('sheet', '씨텍상황판 시트'), line('kma', '기상청 해상예보'),
      line('archive', '기상 아카이브'), line('forecast', '기상 예보'),
      line('marine', '해상모델'), line('pilot', '도선예보'), line('advisory', '특보'),
    ].join('') + `<span>기준 ${esc(LATEST.generated_kst)} KST</span>`;
  }

  /* ------------------------------------------------ 📊 연간 통계 */
  const ST = { mode: 'bars' };                    // 'bars' | 'line'
  const CAUSES = [
    { key: 'wave',   name: '파고', icon: '🌊', desc: '파고만 임계값 초과' },
    { key: 'fog',    name: '해무', icon: '🌫️', desc: '해무(시정·이슬점차)만 해당' },
    { key: 'wind',   name: '강풍', icon: '💨', desc: '풍속·돌풍만 해당' },
    { key: 'multi',  name: '복합', icon: '🔀', desc: '두 가지 이상 겹침' },
    { key: 'manual', name: '수동', icon: '✍️', desc: '시트 종합판정 M열 수동판정' },
  ];
  const PHYS = { '파고': 'wave', '해무': 'fog', '강풍': 'wind' };
  let lastLineW = 0;

  /* 슬롯 하나의 Closing 원인 → 파고 / 해무 / 강풍 / 복합 / 수동 (Closed 슬롯만) */
  function causeKey(slot) {
    if (!slot || slot.status !== 'Closed') return null;
    if (slot.manual) return 'manual';
    const hit = Object.create(null);
    (slot.reasons || []).forEach(r => { if (PHYS[r]) hit[PHYS[r]] = 1; });
    const keys = Object.keys(hit);
    if (keys.length === 1) return keys[0];
    return 'multi';            // 두 가지 이상 겹침 · 특보·도선만으로 닫힌 경우도 복합
  }

  /* 통계 기준 날짜 — 오늘 이후 예보일은 집계에서 뺀다(아카이브는 전 구간) */
  function statsDays() {
    const t = todayISO();
    const all = Object.keys(IDX).sort().map(k => IDX[k]).filter(Boolean);
    if (archKind() === 'forecast') return all;   // 다음 해 예보 전용 연도 — 예보일을 그대로 집계
    return all.filter(d => d.date <= t);
  }

  /* 통계 집계 — 📊 연간 통계와 회사 PPT(.pptx) 내보내기가 함께 쓴다.
     Caution(주의)은 '운항 가능' 판정이므로 Open에 포함한다 → Open + Closed = 평가 슬롯 */
  function aggregateDays(days) {
    const zero = () => ({ wave: 0, fog: 0, wind: 0, multi: 0, manual: 0 });
    const months = Array.from({ length: 12 }, (_, i) => ({
      month: i + 1, days: 0, slots: 0, open: 0, closed: 0, causes: zero(),
    }));
    const causes = zero();
    let dN = 0, slots = 0, open = 0, closed = 0, closedDays = 0;
    let fogSlots = 0, windSlots = 0, waveSlots = 0, nonWaveSlots = 0;

    (days || []).forEach(d => {
      if (!d || !d.date) return;
      const row = months[Number(d.date.slice(5, 7)) - 1];
      if (!row) return;
      let has = false, anyClosed = false;
      ['am', 'pm'].forEach(k => {
        const s = d[k];
        if (!s || !s.status) return;
        has = true; row.slots++; slots++;
        if (s.status === 'Closed') { row.closed++; closed++; anyClosed = true; }
        else { row.open++; open++; }                     // Open · Caution → 운항 가능
        if (s.status !== 'Closed') return;               // 원인 집계는 실제 닫힌 슬롯만
        const rs = s.reasons || [];
        if (rs.includes('해무')) fogSlots++;
        if (rs.includes('강풍')) windSlots++;
        if (rs.includes('파고')) waveSlots++;
        if (rs.includes('해무') || rs.includes('강풍')) nonWaveSlots++;
        const ck = causeKey(s);
        if (ck) { row.causes[ck]++; causes[ck]++; }
      });
      if (!has) return;
      dN++; row.days++;
      if (anyClosed) closedDays++;
    });

    return {
      days: dN, slots, open, closed, closedDays,
      fogSlots, windSlots, waveSlots, nonWaveSlots, causes, months,
    };
  }

  const computeStats = () => aggregateDays(statsDays());
  const rateOf = (a, b) => (b ? (a * 100) / b : 0);

  const niceMax = (v) => {
    if (!(v > 0)) return 1;
    const steps = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300];
    for (const s of steps) if (v * 1.08 <= s) return s;
    return Math.ceil((v * 1.1) / 50) * 50;
  };

  /* 월별 막대 — Open(운항 가능) / Closed 2계열 + 슬롯 수 라벨 */
  function stBarChart(st) {
    const mx = Math.max(1, ...st.months.map(r => Math.max(r.open, r.closed)));
    const top = niceMax(mx);
    const yax = [1, 0.75, 0.5, 0.25, 0]
      .map(f => `<span style="bottom:${f * 100}%">${Math.round(top * f)}</span>`).join('');
    const cols = st.months.map(r => {
      if (!r.slots) {
        return '<div class="st-col"><div class="st-bar zero" style="height:0" title="' + r.month + '월 자료 없음"></div></div>';
      }
      const bar = (cls, v, name) => {
        const h = v ? Math.max(3, (v / top) * 100) : 0;
        return `<div class="st-bar ${cls}${v ? '' : ' zero'}" style="height:${h}%"`
          + ` title="${r.month}월 ${name} ${v}슬롯"><i class="st-num">${v}</i></div>`;
      };
      return `<div class="st-col">${bar('open', r.open, 'Open')}${bar('closed', r.closed, 'Closed')}</div>`;
    }).join('');
    const mlabs = st.months.map(r => `<span>${r.month}</span>`).join('');

    return `<div class="st-chart-bars">
        <div class="st-yax"><div class="st-yax-in">${yax}</div></div>
        <div class="st-scroll"><div class="st-inner">
          <div class="st-plotwrap"><div class="st-grid"></div><div class="st-cols">${cols}</div></div>
          <div class="st-mlabs">${mlabs}</div>
        </div></div>
      </div>
      <div class="st-legend">
        <span><i class="open"></i>Open 운항 가능</span><span><i class="closed"></i>Closed 폐쇄</span>
        <span style="color:var(--txt-3);font-weight:700">막대 위 숫자 = 슬롯 수 · Open은 주의(Caution) 판정 포함</span>
      </div>`;
  }

  /* 부드러운 곡선 path (가로 방향 접선) */
  function smoothPath(pts) {
    if (!pts.length) return '';
    if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], cx = (b[0] - a[0]) / 2;
      d += ` C${a[0] + cx},${a[1]} ${b[0] - cx},${b[1]} ${b[0]},${b[1]}`;
    }
    return d;
  }

  /* Closing 추세선 — 월별 Closed 비율(%) + Closed 건수 */
  function stLineChart(st) {
    const host = $('#stChart');
    const cw = (host && host.clientWidth) || 720;
    const W = Math.max(600, Math.round(cw));
    lastLineW = cw;
    const H = 300, padL = 34, padR = 40, padT = 30, padB = 34;
    const iw = W - padL - padR, ih = H - padT - padB, base = padT + ih;
    const cntMax = niceMax(Math.max(0, ...st.months.map(r => r.closed)));
    const X = (i) => padL + (iw * i) / 11;
    const yR = (p) => padT + ih * (1 - p / 100);
    const yC = (c) => padT + ih * (1 - c / cntMax);

    const P = st.months.map((r, i) => {
      const rate = r.slots ? (r.closed * 100) / r.slots : 0;
      return { r, rate, x: X(i), yr: yR(rate), yc: yC(r.closed) };
    });

    const segs = [];
    let cur = [];
    P.forEach(p => {
      if (p.r.slots) cur.push(p);
      else if (cur.length) { segs.push(cur); cur = []; }
    });
    if (cur.length) segs.push(cur);

    let grid = '';
    [0, 25, 50, 75, 100].forEach(f => {
      const y = yR(f);
      grid += `<line class="st-gl" x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}"/>`;
      grid += `<text class="st-ax" x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${Math.round(f)}%</text>`;
      grid += `<text class="st-ax2" x="${W - padR + 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="start">${Math.round(cntMax * f / 100)}</text>`;
    });

    let paths = '', marks = '';
    segs.forEach(sg => {
      if (sg.length > 1) {
        const rp = smoothPath(sg.map(p => [p.x, p.yr]));
        paths += `<path class="st-area" d="${rp} L${sg[sg.length - 1].x},${base} L${sg[0].x},${base} Z" fill="url(#stGrad)"/>`;
        paths += `<path class="st-line" d="${rp}"/>`;
        paths += `<path class="st-line-cnt" d="${smoothPath(sg.map(p => [p.x, p.yc]))}"/>`;
      }
    });
    P.forEach(p => {
      if (!p.r.slots) return;
      marks += `<circle class="st-pt" cx="${p.x}" cy="${p.yr.toFixed(1)}" r="3.4">`
        + `<title>${p.r.month}월 Closed 비율 ${p.rate.toFixed(1)}%</title></circle>`;
      marks += `<circle class="st-pt-cnt" cx="${p.x}" cy="${p.yc.toFixed(1)}" r="2.7">`
        + `<title>${p.r.month}월 Closed ${p.r.closed}슬롯</title></circle>`;
      marks += `<text class="st-lb-r" x="${p.x}" y="${(p.yr - 9).toFixed(1)}" text-anchor="middle">${Math.round(p.rate)}%</text>`;
      // 건수 라벨은 점이 비율선보다 위면 위, 아니면 아래 — 비율 라벨과 최소 24px 띄어 겹침을 막는다
      const ly = Math.max(11, p.yc < p.yr ? Math.min(p.yc - 8, p.yr - 24) : Math.max(p.yc + 14, p.yr + 24));
      marks += `<text class="st-lb-c" x="${p.x}" y="${ly.toFixed(1)}" text-anchor="middle">${p.r.closed}</text>`;
    });
    const xl = P.map(p => `<text class="st-xlab" x="${p.x}" y="${H - 12}" text-anchor="middle">${p.r.month}</text>`).join('');

    return `<div class="st-linescroll">
        <svg class="st-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img"
          aria-label="월별 Closed 비율과 Closed 건수 추세선">
          <defs><linearGradient id="stGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style="stop-color:var(--closed);stop-opacity:.30"/>
            <stop offset="1" style="stop-color:var(--closed);stop-opacity:.02"/>
          </linearGradient></defs>
          ${grid}${paths}${marks}${xl}
        </svg>
      </div>
      <div class="st-line-legend">
        <span><b></b>Closed 비율(%) <em>· 왼쪽 축</em></span>
        <span><b class="dash"></b>Closed 건수 <em>· 오른쪽 축</em></span>
      </div>`;
  }

  function stDrawChart(st) {
    const host = $('#stChart'), sub = $('#stChartSub');
    if (!host) return;
    host.innerHTML = ST.mode === 'line' ? stLineChart(st) : stBarChart(st);
    if (sub) {
      sub.textContent = ST.mode === 'line'
        ? '실선 = 월별 Closed 비율(%) · 점선 = Closed 건수 · 숫자는 각 월 값'
        : 'Open(운항 가능) · Closed 슬롯 건수 · 막대 위 숫자 = 슬롯 수';
    }
  }

  /* 원인별 비중 — 실제 닫힌 슬롯(Closed)만 스택 바 + 원인별 막대 */
  function stCausesHTML(st) {
    const total = CAUSES.reduce((a, c) => a + st.causes[c.key], 0);
    const max = Math.max(1, ...CAUSES.map(c => st.causes[c.key]));
    const stack = total
      ? CAUSES.filter(c => st.causes[c.key] > 0).map(c =>
        `<i class="cz-${c.key}" style="flex:${st.causes[c.key]}" title="${c.name} ${st.causes[c.key]}슬롯 (${(st.causes[c.key] * 100 / total).toFixed(1)}%)"></i>`).join('')
      : '<i style="flex:1;background:rgba(var(--tint),.16)"></i>';

    const rows = CAUSES.map(c => {
      const n = st.causes[c.key];
      const p = total ? (n * 100 / total) : 0;
      return `<li class="st-cause">
        <div class="st-cause-top">
          <span class="st-ci">${c.icon}</span>
          <span class="st-cn">${c.name}</span>
          <span class="st-cm">${c.desc}</span>
          <span class="st-cv">${n}<em>슬롯</em></span>
          <span class="st-cp cz-${c.key}">${p.toFixed(1)}%</span>
        </div>
        <div class="st-cbar"><i class="cz-${c.key}" style="width:${(n / max * 100).toFixed(1)}%"></i></div>
      </li>`;
    }).join('');

    return `<div class="st-stack" role="img" aria-label="원인별 비중 스택 바">${stack}</div>
      <ul class="st-cause-list">${rows}</ul>
      <div class="st-note">
        원인 분류 · 파고·해무·강풍 중 <b>한 가지만</b> 해당하면 그 원인, <b>두 가지 이상</b> 겹치면 복합,
        시트 <code>종합판정</code> M열 <b>수동판정</b>은 수동으로 묶었습니다. 특보·도선만으로 닫힌 슬롯은 복합에 포함됩니다.
        비중은 <b>실제 폐쇄(Closed) 슬롯 ${total}개</b> 기준입니다.
      </div>`;
  }

  /* 월별 상세 표 — 월 | Open | Closed | 가동률 | 주요 Closing 원인 */
  function monthCause(row) {
    const list = CAUSES.map(c => ({ name: c.name, n: row.causes[c.key] }))
      .filter(x => x.n > 0).sort((a, b) => b.n - a.n);
    if (!list.length) return { text: '—', title: '' };
    return {
      text: list.slice(0, 2).map(x => `${x.name} ${x.n}`).join(' · '),
      title: list.map(x => `${x.name} ${x.n}슬롯`).join(' · '),
    };
  }

  function stTableHTML(st) {
    const body = st.months.map(r => {
      const mc = monthCause(r);
      if (!r.slots) {
        return `<tr><th scope="row">${r.month}월</th><td class="none" colspan="4">자료 없음</td></tr>`;
      }
      return `<tr><th scope="row">${r.month}월</th>
        <td class="open">${r.open}</td><td class="closed">${r.closed}</td>
        <td class="rate">${rateOf(r.open, r.slots).toFixed(1)}%</td>
        <td class="cause" title="${esc(mc.title)}">${esc(mc.text)}</td></tr>`;
    }).join('');
    const mc = monthCause({ causes: st.causes });
    return `<div class="st-tbl-wrap"><table class="st-tbl">
        <thead><tr><th scope="col">월</th><th scope="col">Open</th>
          <th scope="col">Closed</th><th scope="col">가동률(%)</th><th scope="col">주요 Closing 원인</th></tr></thead>
        <tbody>${body}</tbody>
        <tfoot><tr><th scope="row">합계</th>
          <td>${st.open}</td><td>${st.closed}</td>
          <td>${rateOf(st.open, st.slots).toFixed(1)}%</td>
          <td class="cause" style="text-align:left" title="${esc(mc.title)}">${esc(mc.text)}</td></tr></tfoot>
      </table></div>`;
  }

  function renderStats() {
    if (!$('#statsView')) return;
    if (!HISTORY) return;
    const st = computeStats();
    const y = S.year;
    const tt = $('#stTitle'), sub = $('#stSub');
    if (tt) tt.textContent = `${y}년 연간 통계`;
    if (sub) {
      const k = archKind();
      const endLabel = k === 'current' ? '오늘' : esc(HISTORY.end || '');
      const note = k === 'model' ? '아카이브(파고 보정 추정 · 특보·도선 미반영)'
        : k === 'measured' ? '아카이브(실측 기반 · 시트·기상청·해상모델 종합 · 특보·도선 반영)'
        : k === 'forecast' ? '예보 구간(현재 예보 범위 +7일) 기준 · 발표 전'
        : '시트 · 기상청 · 해상모델 종합';
      sub.innerHTML = `${esc(HISTORY.start || '')} ~ ${endLabel} · `
        + `평가 ${st.days}일 · ${st.slots}슬롯 · Open ${rateOf(st.open, st.slots).toFixed(1)}% / Closed ${rateOf(st.closed, st.slots).toFixed(1)}% · `
        + note;
    }
    const pct = (n) => rateOf(n, st.slots).toFixed(1) + '%';
    const kpis = $('#stKpis');
    if (kpis) {
      kpis.innerHTML = `
        <div class="kpi"><div class="k">평가 슬롯</div><div class="v">${st.slots}<em>슬롯</em></div><div class="s">${st.days}일 × 2 (AM·PM)</div></div>
        <div class="kpi open"><div class="k">Open 운항 가능</div><div class="v">${st.open}<em>슬롯</em></div><div class="s">가동률 ${pct(st.open)}</div></div>
        <div class="kpi closed"><div class="k">Closed 폐쇄</div><div class="v">${st.closed}<em>슬롯</em></div><div class="s">전체의 ${pct(st.closed)}</div></div>
        <div class="kpi"><div class="k">폐쇄 일수</div><div class="v">${st.closedDays}<em>일</em></div><div class="s">하루라도 Closed면 집계</div></div>
        <div class="kpi fog"><div class="k">해무·강풍 폐쇄</div><div class="v">${st.nonWaveSlots}<em>슬롯</em></div><div class="s">해무 ${st.fogSlots} · 강풍 ${st.windSlots}</div></div>`;
    }
    stDrawChart(st);
    const cs = $('#stCauses');
    if (cs) cs.innerHTML = stCausesHTML(st);
    const csub = $('#stCauseSub');
    if (csub) {
      csub.textContent = `실제 폐쇄(Closed) 슬롯 ${st.closed}개 기준 · 한 원인은 그 원인, 겹치면 복합`;
    }
    const tb = $('#stTable');
    if (tb) tb.innerHTML = stTableHTML(st);
  }

  function setView(v) {
    S.view = v === 'stats' ? 'stats' : 'cal';
    const cal = $('#calView'), stats = $('#statsView');
    if (cal) cal.hidden = S.view !== 'cal';
    if (stats) stats.hidden = S.view !== 'stats';
    document.querySelectorAll('[data-view]').forEach(b => {
      const on = b.dataset.view === S.view;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    closeSheet();
    if (S.view === 'stats') renderStats();
    else loadAisEmbed();
    window.scrollTo(0, 0);
  }

  /* ------------------------------------------------ events */
  function wire() {
    const refresh = $('#refresh');
    if (refresh) refresh.addEventListener('click', boot);

    const themeBtn = $('#theme');
    if (themeBtn) themeBtn.addEventListener('click', cycleTheme);

    document.querySelectorAll('[data-ais-tab]').forEach(b => {
      b.addEventListener('click', () => setAisTab(b.dataset.aisTab));
    });
    const aisBig = $('#aisBig');
    if (aisBig) aisBig.addEventListener('click', () => openAis(AIS_EMB.key));

    const yearsEl = $('#years');
    if (yearsEl) yearsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-year]');
      if (!b) return;
      setYear(Number(b.dataset.year));
    });

    const statsYearsEl = $('#statsYears');
    if (statsYearsEl) statsYearsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-year]');
      if (!b) return;
      setYear(Number(b.dataset.year));
    });

    const viewbar = $('#viewbar');
    if (viewbar) viewbar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-view]');
      if (!b) return;
      setView(b.dataset.view);
    });

    const statsView = $('#statsView');
    if (statsView) statsView.addEventListener('click', (e) => {
      const b = e.target.closest('[data-chart]');
      if (!b) return;
      ST.mode = b.dataset.chart === 'line' ? 'line' : 'bars';
      statsView.querySelectorAll('[data-chart]').forEach(x => {
        const on = x.dataset.chart === ST.mode;
        x.classList.toggle('on', on);
        x.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      stDrawChart(computeStats());
    });

    document.querySelectorAll('[data-ais]').forEach(b => {
      b.addEventListener('click', () => openAis(b.dataset.ais));
    });

    $('#months').addEventListener('click', (e) => {
      const b = e.target.closest('[data-month]');
      if (!b) return;
      const m = Number(b.dataset.month);
      if (m === S.month) return;
      S.month = m;
      const def = defaultSel(m);
      if (def) S.sel = def;
      renderControls();
      renderCalendar();
      renderForecast();
      if (!MQ() && S.sel) renderPanel(S.sel);
    });

    ['months', 'filters', 'monthstat'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('scroll', () => markScroll(el), { passive: true });
    });

    $('#filters').addEventListener('click', (e) => {
      const b = e.target.closest('[data-filter]');
      if (!b) return;
      S.filter = b.dataset.filter;
      renderControls();
      renderCalendar();
    });

    $('#calendar').addEventListener('click', (e) => {
      const c = e.target.closest('.cell[data-date]');
      if (!c) return;
      select(c.dataset.date);
    });
    $('#calendar').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const c = e.target.closest('.cell[data-date]');
      if (!c) return;
      e.preventDefault();
      select(c.dataset.date);
    });

    $('#overview').addEventListener('click', (e) => {
      const b = e.target.closest('[data-date]');
      if (!b) return;
      select(b.dataset.date, { scroll: true });
    });

    const fcGrid = $('#fcGrid');
    if (fcGrid) fcGrid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-date]');
      if (!b) return;
      select(b.dataset.date);
      // 넓은 화면: 7일 예보 아래의 선택 날짜 상세로 부드럽게 이동
      if (!MQ()) {
        const dp = $('#detailPanel');
        if (dp) dp.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    document.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-nav]');
      if (nav) { navDate(nav.dataset.nav); return; }
      if (e.target.closest('[data-sheet-close]')) closeSheet();
      if (e.target.closest('[data-ais-close]')) closeAis();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { closeAis(); closeSheet(); }
    });

    let raf = 0;
    window.addEventListener('resize', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        centerChip($('#months'));
        markScroll($('#filters'));
        markScroll($('#monthstat'));
        if (!MQ()) { closeSheet(); if (S.sel) renderPanel(S.sel); }
        // 추세선 SVG는 화면 폭에 맞춰 다시 그린다(폭이 24px 이상 달라졌을 때만)
        if (S.view === 'stats' && ST.mode === 'line') {
          const box = $('#stChart');
          if (box && Math.abs(box.clientWidth - lastLineW) > 24) renderStats();
        }
      });
    });
  }

  /* ------------------------------------------------ 연도 전환 · boot */
  function refreshYearList() {
    const cur = thisYear();
    const list = [2023, 2024, 2025, 2026];
    for (let y = 2027; y <= cur + 1; y++) list.push(y);     // 올해+1(다음 해 예보)까지
    YEARS = list.filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
  }

  function rebuildIDX() {
    IDX = {};
    const yp = `${S.year}-`;
    const days = [...((HISTORY && HISTORY.days) || [])];
    if (archKind() === 'current' && LATEST && LATEST.days) days.push(...LATEST.days);
    days.forEach(d => { if (d && String(d.date || '').startsWith(yp)) IDX[d.date] = d; });
  }

  /* HISTORY.summary 와 같은 모양(월별·연간)을 화면에서 계산 — 아카이브가 아직 없는 다음 해 예보용.
     집계 규칙은 update_status.py 의 build_summary 와 같다. */
  function summarizeDays(days) {
    const mk = () => ({ closed_slots: 0, caution_slots: 0, open_slots: 0,
      wave_closed_slots: 0, wave_caution_slots: 0, fog_slots: 0, wind_slots: 0, diff_slots: 0,
      _cd: new Set(), _wd: new Set(), _caut: new Set(), _fog: new Set(), _wind: new Set(), _diff: new Set() });
    const tot = mk();
    const months = Array.from({ length: 12 }, () => mk());
    let counted = 0;
    (days || []).forEach(day => {
      const m = Number(String(day.date || '').slice(5, 7));
      const bucket = months[m - 1];
      if (!bucket) return;
      counted++;
      ['am', 'pm'].forEach(k => {
        const s = day[k];
        if (!s) return;
        const st = s.status, wst = s.wave_only_status, rs = s.reasons || [];
        [tot, bucket].forEach(b => {
          if (st === 'Closed') b.closed_slots++;
          else if (st === 'Caution') b.caution_slots++;
          else if (st === 'Open') b.open_slots++;
          if (wst === 'Closed') b.wave_closed_slots++;
          if (wst === 'Caution') b.wave_caution_slots++;
          if (rs.includes('해무')) b.fog_slots++;
          if (rs.includes('강풍')) b.wind_slots++;
          if (st !== wst) b.diff_slots++;
        });
        if (st === 'Closed') { tot._cd.add(day.date); bucket._cd.add(day.date); }
        if (wst === 'Closed') { tot._wd.add(day.date); bucket._wd.add(day.date); }
        if (st === 'Caution') { tot._caut.add(day.date); bucket._caut.add(day.date); }
        if (rs.includes('해무') && wst !== 'Closed') { tot._fog.add(day.date); bucket._fog.add(day.date); }
        if (rs.includes('강풍') && wst !== 'Closed') { tot._wind.add(day.date); bucket._wind.add(day.date); }
        if (st !== wst) { tot._diff.add(day.date); bucket._diff.add(day.date); }
      });
    });
    const flat = (b) => ({
      closed_slots: b.closed_slots, caution_slots: b.caution_slots, open_slots: b.open_slots,
      wave_closed_slots: b.wave_closed_slots, wave_caution_slots: b.wave_caution_slots,
      fog_slots: b.fog_slots, wind_slots: b.wind_slots, diff_slots: b.diff_slots,
      closed_days: b._cd.size, wave_closed_days: b._wd.size, caution_days: b._caut.size,
      fog_extra_days: b._fog.size, wind_extra_days: b._wind.size, diff_days: b._diff.size,
    });
    return { days_counted: counted, totals: flat(tot),
      months: months.map((b, i) => Object.assign({ month: i + 1 }, flat(b))) };
  }

  /* 아직 연도가 시작되지 않았을 때(예: 2026-12-25의 2027년) latest.json 예보로 그 해 연도 뷰를 만든다. */
  function buildForecastYear(y) {
    const days = ((LATEST && LATEST.days) || []).filter(d => String(d.date || '').startsWith(`${y}-`));
    return {
      year: y,
      start: days.length ? days[0].date : `${y}-01-01`,
      end: days.length ? days[days.length - 1].date : `${y}-12-31`,
      generated_at: LATEST ? LATEST.generated_at : null,
      forecast: true,
      forecast_days: days.length,
      thresholds: LATEST ? LATEST.thresholds : null,
      summary: summarizeDays(days),
      days,
    };
  }

  function renderAll() {
    renderHeader();
    renderOverview();
    renderYears();
    renderControls();
    renderCalendar();
    renderForecast();
    if (S.sel) renderPanel(S.sel);
    renderYear();
    renderFooter();
    renderArchiveBadge();
    if (S.view === 'stats') renderStats();
    // 레이아웃(스크롤바) 확정 후 선택 월 칩이 한 줄 스크롤 안에 보이게 다시 맞춤
    requestAnimationFrame(() => {
      centerChip($('#months'));
      markScroll($('#filters'));
      markScroll($('#monthstat'));
    });
  }

  async function setYear(y) {
    if (y === S.year) return;
    if (!ARCH[y] && y !== thisYear()) {
      const prev = S.year;
      S.year = y;
      renderYears();
      const cal = $('#calendar');
      if (cal) cal.innerHTML = '<div class="cal-load"><span class="spin"></span>'
        + `${y}년 ${y > thisYear() ? '예보' : '아카이브'}를 불러오는 중…</div>`;
      try {
        await loadYearData(y);
      } catch (e) {
        S.year = prev;
        renderAll();
        const ms = $('#monthstat');
        if (ms) ms.innerHTML = `<span class="err-inline">${y}년 아카이브를 불러오지 못했습니다. (${esc(e.message)})</span>`;
        console.error(e);
        return;
      }
    }
    S.year = y;
    HISTORY = ARCH[y] || HISTORY_MAIN;
    rebuildIDX();
    S.filter = 'all';
    if (archKind() === 'forecast') {
      const mk = Object.keys(IDX).sort()[0];          // 다음 해: 자료가 있는 첫 달(보통 1월)
      S.month = mk ? Number(mk.slice(5, 7)) : 1;
    } else {
      S.month = Number(todayISO().slice(5, 7));
    }
    const def = defaultSel(S.month);
    S.sel = def || null;
    closeSheet();
    renderAll();
    if (!S.sel) {
      const dp = $('#detailPanel');
      if (dp) dp.innerHTML = '<div class="dp"><div class="dp-empty">이 연도에 표시할 날짜가 없습니다.\n'
        + '<div class="tiny">아직 예보 범위(+7일)에 이 연도 날짜가 없습니다.</div></div></div>';
    }
  }

  async function boot() {
    try {
      const [l, h] = await Promise.all([getJSON('data/latest.json'), getJSON('data/history.json')]);
      LATEST = l;
      HISTORY_MAIN = h;
      refreshYearList();
      Object.keys(ARCH).forEach(k => { if (Number(k) > thisYear()) delete ARCH[k]; });   // 다음 해 예보 캐시는 새로고침 때 다시 만든다
      S.year = thisYear();
      ARCH[S.year] = h;
      HISTORY = h;
      rebuildIDX();
      const t = LATEST.today || todayISO();
      S.month = Number(t.slice(5, 7));
      S.sel = t;
      renderAll();
      setAisTab('daesan', { silent: true });
      watchAisEmbed();
      document.body.classList.add('ready');
    } catch (e) {
      $('#overview').innerHTML = `<div class="err">데이터를 불러오지 못했습니다. (${esc(e.message)})<br>
        잠시 후 새로고침하거나 <a href="data/latest.json">data/latest.json</a>을 직접 확인하세요.</div>`;
      console.error(e);
    }
  }

  /* ------------------------------------------------ 외부(회사 PPT 내보내기)용 API */
  async function loadYearData(y) {
    if (y === thisYear()) return HISTORY_MAIN || await getJSON('data/history.json');
    if (ARCH[y]) return ARCH[y];
    if (y > thisYear()) {                       // 다음 해 — 아직 아카이브가 없으면 latest 예보로 구성
      ARCH[y] = buildForecastYear(y);
      return ARCH[y];
    }
    const d = await getJSON(`data/archive-${y}.json`);
    ARCH[y] = d;
    return d;
  }

  window.SeetecStats = {
    years: () => YEARS.slice(),
    currentYear: () => thisYear(),
    archKind: (y) => archKind(y),
    isArchive: (y) => { const k = archKind(y); return k === 'measured' || k === 'model'; },
    isModelArchive: (y) => archKind(y) === 'model',
    isForecast: (y) => archKind(y) === 'forecast',
    today: () => todayISO(),
    loadYear: loadYearData,
    aggregate: aggregateDays,
    causeKey,
    causes: CAUSES.map(c => ({ key: c.key, name: c.name, icon: c.icon, desc: c.desc })),
    fmt: { num, meter, ms, vis },
  };

  wire();
  applyTheme(currentTheme());
  boot();
})();
