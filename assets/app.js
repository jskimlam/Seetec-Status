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
  const WAVE_SRC = { '시트': '씨텍상황판', '기상청': '기상청 해상예보', '해상모델': '해상모델(참고)' };
  const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  const MONTH_FILTERS = [
    ['all', '전체'], ['closed', 'Closed'], ['caution', 'Caution'],
    ['fog', '해무 영향'], ['wind', '강풍 영향'], ['diff', '파고 단독과 차이'],
  ];

  const S = { month: null, filter: 'all', sel: null };
  let LATEST = null, HISTORY = null, IDX = {};
  const MQ = () => window.matchMedia('(max-width: 980px)').matches;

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
  const peak = (...vals) => {
    const v = vals.filter(x => x !== null && x !== undefined && !Number.isNaN(x));
    return v.length ? Math.max(...v) : null;
  };
  const lowest = (...vals) => {
    const v = vals.filter(x => x !== null && x !== undefined && !Number.isNaN(x));
    return v.length ? Math.min(...v) : null;
  };
  const sum = (...vals) => vals.reduce((a, b) => a + (b || 0), 0);

  function dlabel(iso) {
    const t = todayISO();
    const diff = Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${t}T00:00:00Z`)) / 86400000);
    if (diff === 0) return '오늘';
    if (diff === 1) return '내일';
    if (diff === 2) return '모레';
    if (diff === -1) return '어제';
    return `${wd(iso)}요일`;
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
    st.innerHTML = `<b>${esc(LATEST.generated_kst)} 갱신</b><span>하루 3회 · 05:35 / 11:35 / 17:35 KST</span>`;
  }

  /* ------------------------------------------------ 상단 요약 바 */
  function renderOverview() {
    const t = todayISO();
    const day = IDX[t];
    const host = $('#overview');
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
          <span class="ov-pill ${sa.cls}"><i class="pd"></i>AM ${sa.label}</span>
          <span class="ov-pill ${sp.cls}"><i class="pd"></i>PM ${sp.label}</span>
        </div>
      </div>
      <div class="ov-metrics">
        <span class="om"><i>파고</i><b>${meter(waveHi)}</b></span>
        <span class="om"><i>풍속</i><b>${ms(windHi)}<em>m/s</em></b></span>
        <span class="om"><i>돌풍</i><b>${ms(gustHi)}<em>m/s</em></b></span>
        <span class="om"><i>시정</i><b>${vis(visLo)}</b></span>
        <span class="om"><i>해무</i><b>${fogH}<em>h</em></b></span>
      </div>
      <div class="ov-note${advCls}" title="${esc((adv.text || '').slice(0, 300))}">
        ${advTxt} · ${pilotTxt}${kmaNote ? ` · ${esc(kmaNote)}` : ''} · ${esc((LATEST.generated_kst || '').slice(11, 16))} 기준
      </div>
      <div class="ov-days">${strip}</div>`;
  }

  /* ------------------------------------------------ controls */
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
      return `<button type="button" role="tab" aria-selected="${S.month === m}"
        class="chip m${S.month === m ? ' on' : ''}${has ? '' : ' nodata'}" data-month="${m}">
        ${m === monthNow ? '<i class="cmd"></i>' : ''}${m}월</button>`;
    }).join('');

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
      <span>올해 종합 <b class="c-closed">${tot.closed_days}일</b> vs 파고단독 <b class="c-wave">${tot.wave_closed_days}일</b></span>
      ${S.filter !== 'all' ? `<span class="ms-f">필터 ${matched}일</span>` : ''}`
      : `${S.month}월 자료가 아직 없습니다.`;
  }

  /* ------------------------------------------------ calendar */
  function slotPill(label, s) {
    if (!s || !s.status) return '<div class="pill none"></div>';
    const m = stat(s.status);
    const cls = m.cls;
    const rs = s.reasons || [];
    const tags = rs.slice(0, 2).map(r => `<span class="ptag">${r}</span>`).join('')
      + (rs.length > 2 ? `<span class="ptag more">+${rs.length - 2}</span>` : '');
    const slotKo = label === 'AM' ? '오전' : '오후';
    const title = `${slotKo} ${m.label}${rs.length ? ' · ' + rs.join('·') : ''}`;
    const wv = s.wave && s.wave.high != null
      ? `<span class="pw">${Number(s.wave.high).toFixed(1)}<i class="pu">m</i></span>` : '';
    return `<div class="pill ${cls}" title="${esc(title)}">
      <span class="pl"><i class="pd"></i>${label}</span>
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
    const y = Number(todayISO().slice(0, 4));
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
          <button type="button" data-nav="today" aria-label="오늘로">오늘</button>
          <button type="button" data-nav="1" aria-label="다음 날짜">›</button>
        </div>
      </div>`;

    if (!day) {
      return `<div class="dp">${head}
        <div class="dp-empty">이 날짜의 판정 자료가 없습니다.
          <div class="tiny">${iso > t ? '예보 범위(+7일)를 벗어난 날짜입니다.' : '연간 재판정 범위(2026-01-01~) 밖의 날짜입니다.'}</div>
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
        <div class="dp-slot-st">${m.label}</div>
        <div class="dp-slot-r">${tags}</div>
      </div>`;
    };

    const tile = (k, v) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div></div>`;
    const both = (fn) => `${fn(a)}<span class="sl">/</span>${fn(p)}`;

    const kmaA = a.kma_wave, kmaP = p.kma_wave;
    const rows = [
      ['파고 단독 판정', a.wave_only_status || '—', p.wave_only_status || '—'],
      ['시트 판정 (기존)', a.sheet_status || '—', p.sheet_status || '—'],
      ['기상청 예보 파고', kmaA ? `${num(kmaA.low)}~${num(kmaA.high)}m` : '—',
        kmaP ? `${num(kmaP.low)}~${num(kmaP.high)}m` : '—'],
      ['기상청 예보 풍속', kmaA ? `${kmaA.wind_min ?? '—'}~${kmaA.wind_max ?? '—'}m/s` : '—',
        kmaP ? `${kmaP.wind_min ?? '—'}~${kmaP.wind_max ?? '—'}m/s` : '—'],
      ['특보 / 도선', `${(a.advisory && a.advisory.closed) ? '특보' : '—'} / ${(a.pilot && a.pilot.cancelled) ? '취소' : '—'}`,
        `${(p.advisory && p.advisory.closed) ? '특보' : '—'} / ${(p.pilot && p.pilot.cancelled) ? '취소' : '—'}`],
    ];

    const src = (s) => (s.wave && s.wave.source) ? WAVE_SRC[s.wave.source] || '' : '';

    return `<div class="dp">${head}
      <div class="dp-slots">${slotCard(a, '오전 00–11시')}${slotCard(p, '오후 12–23시')}</div>
      <div class="dp-tiles">
        ${tile('파고 최고 <span style="color:#64748b">' + esc(src(a) || src(p)) + '</span>',
          both(s => meter(s.wave && s.wave.high)))}
        ${tile('최대 풍속 (m/s)', both(s => ms(s.wind && s.wind.max)))}
        ${tile('최대 돌풍 (m/s)', both(s => ms(s.wind && s.wind.gust_max)))}
        ${tile('최저 시정', both(s => vis(s.fog && s.fog.min_visibility)))}
        ${tile('최저 이슬점차 (℃)', both(s => num(s.fog && s.fog.min_dewpoint_spread)))}
        ${tile('해무 지속 (h)', both(s => (s.fog && s.fog.fog_hours) || 0))}
      </div>
      <table class="dt">
        <thead><tr><th>항목</th><th>오전</th><th>오후</th></tr></thead>
        <tbody>
          ${rows.map(r => `<tr><th>${r[0]}</th><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}
        </tbody>
      </table>
      <div class="dp-foot">
        Closed 기준 · 파고 2.5m · 풍속 14m/s · 돌풍 18m/s · 시정 1km 미만<br>
        ${iso < t
          ? '과거 시정은 관측자료가 없어 이슬점차·습도·안개코드로 추정했습니다.'
          : '예보 구간은 시정·풍속 예보를 그대로 반영합니다.'}
      </div>
    </div>`;
  }

  function renderPanel(iso) {
    $('#detailPanel').innerHTML = detailHTML(iso || S.sel || todayISO());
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

  /* ------------------------------------------------ selection */
  function select(iso, opts = {}) {
    S.sel = iso;
    const m = Number(iso.slice(5, 7));
    if (m !== S.month) { S.month = m; renderControls(); }
    renderCalendar();
    if (MQ()) openSheet(iso);
    else renderPanel(iso);
    if (opts.scroll && MQ()) {
      $('.layout').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function navDate(v) {
    if (v === 'today') { select(todayISO()); return; }
    const base = S.sel || todayISO();
    const d = new Date(`${base}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + Number(v));
    select(d.toISOString().slice(0, 10));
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
    $('#yearSummary').innerHTML = `2026년 연간 리포트
      <span>종합 Closed ${t.closed_days}일 · 파고 단독 ${t.wave_closed_days}일 · 차이 ${t.diff_days}일</span>`;
  }

  function renderFooter() {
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

  /* ------------------------------------------------ events */
  function wire() {
    const refresh = $('#refresh');
    if (refresh) refresh.addEventListener('click', boot);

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
      if (!MQ() && S.sel) renderPanel(S.sel);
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

    document.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-nav]');
      if (nav) { navDate(nav.dataset.nav); return; }
      if (e.target.closest('[data-sheet-close]')) closeSheet();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSheet();
    });

    let raf = 0;
    window.addEventListener('resize', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!MQ()) { closeSheet(); if (S.sel) renderPanel(S.sel); }
      });
    });
  }

  /* ------------------------------------------------ boot */
  async function boot() {
    try {
      const [l, h] = await Promise.all([getJSON('data/latest.json'), getJSON('data/history.json')]);
      LATEST = l; HISTORY = h;
      IDX = {};
      [...(HISTORY.days || []), ...(LATEST.days || [])].forEach(d => { IDX[d.date] = d; });
      const t = LATEST.today || todayISO();
      S.month = Number(t.slice(5, 7));
      S.sel = t;
      renderHeader();
      renderOverview();
      renderControls();
      renderCalendar();
      renderPanel(t);
      renderYear();
      renderFooter();
      document.body.classList.add('ready');
    } catch (e) {
      $('#overview').innerHTML = `<div class="err">데이터를 불러오지 못했습니다. (${esc(e.message)})<br>
        잠시 후 새로고침하거나 <a href="data/latest.json">data/latest.json</a>을 직접 확인하세요.</div>`;
      console.error(e);
    }
  }

  wire();
  boot();
})();
