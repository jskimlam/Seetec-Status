/* 대산 씨텍 포트 클로징 판정 앱 */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const STATUS = {
    Open:    { cls: 'open',    label: 'Open',    ko: '정상' },
    Caution: { cls: 'caution', label: 'Caution', ko: '주의' },
    Closed:  { cls: 'closed',  label: 'Closed',  ko: '폐쇄' },
  };
  const REASON_CLS = { '파고': 'wave', '강풍': 'wind', '해무': 'fog', '특보': 'fog', '도선': 'wind' };
  const WAVE_SRC = { '시트': '씨텍상황판', '기상청': '기상청 해상예보', '해상모델': '해상모델(참고)' };
  const WEEK_KO = ['일', '월', '화', '수', '목', '금', '토'];

  const S = { month: null, filter: 'all', sel: null };
  let LATEST = null, HISTORY = null, MONTH_INDEX = {};

  /* ------------------------------------------------ helpers */
  const num = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v))
    ? '—' : Number(v).toFixed(d);
  const meter = (v) => (v === null || v === undefined) ? '—' : `${Number(v).toFixed(1)}m`;
  const ms = (v) => (v === null || v === undefined) ? '—' : `${Number(v).toFixed(1)}`;
  const vis = (v) => (v === null || v === undefined) ? '—'
    : (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}km` : `${v}m`);
  const badge = (st, big) => {
    const m = STATUS[st] || { cls: 'none', label: '발표 전' };
    return `<span class="badge ${m.cls}${big ? ' badge-lg' : ''}"><i class="dot"></i>${m.label}</span>`;
  };
  const reasons = (list) => (list && list.length
    ? list.map(r => `<span class="reason ${REASON_CLS[r] || ''}">${r}</span>`).join('')
    : '<span class="tiny">판정 사유 없음</span>');
  const dayName = (iso) => WEEK_KO[new Date(`${iso}T00:00:00+09:00`).getDay()];
  const mmdd = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
  const todayISO = () => LATEST ? LATEST.today : new Date().toISOString().slice(0, 10);
  const dlabel = (iso, today) => {
    const diff = Math.round((new Date(`${iso}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000);
    if (diff === 0) return '오늘';
    if (diff === 1) return '내일';
    if (diff === 2) return '모레';
    if (diff === -1) return '어제';
    return `${WEEK_KO[new Date(`${iso}T00:00:00Z`).getUTCDay()]}요일`;
  };
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  async function getJSON(url) {
    const res = await fetch(`${url}?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`${url} ${res.status}`);
    return res.json();
  }

  /* ------------------------------------------------ render: header */
  function renderHeader() {
    const st = $('#stamp');
    if (!LATEST) { st.innerHTML = ''; return; }
    const kst = LATEST.generated_kst || '';
    st.innerHTML = `<b>${esc(kst)} 기준</b><span class="tiny">자동 갱신 (하루 3회 · 05:35 / 11:35 / 17:35)</span>`;
  }

  /* ------------------------------------------------ render: today */
  function slotMetrics(s, dateISO) {
    const w = s.wave || {};
    const kma = s.kma_wave;
    const fog = s.fog || {};
    const wind = s.wind || {};
    const waveCell = w.high == null
      ? `<div class="metric"><div class="k">파고</div><div class="v">${(dateISO && dateISO < todayISO()) ? '자료 없음' : '발표 전'}</div></div>`
      : `<div class="metric"><div class="k">파고 최고${w.source ? ` · ${WAVE_SRC[w.source] || ''}` : ''}</div><div class="v">${meter(w.high)}</div></div>`;
    return `
      <div class="metrics">
        ${waveCell}
        <div class="metric"><div class="k">최대 풍속</div><div class="v">${ms(wind.max)}<span>m/s</span></div></div>
        <div class="metric"><div class="k">최대 돌풍</div><div class="v">${ms(wind.gust_max)}<span>m/s</span></div></div>
        <div class="metric"><div class="k">최저 시정</div><div class="v">${vis(fog.min_visibility)}</div></div>
        <div class="metric"><div class="k">이슬점차 / 습도</div><div class="v">${num(fog.min_dewpoint_spread)}<span>℃ · ${fog.max_humidity == null ? '—' : fog.max_humidity + '%'}</span></div></div>
        <div class="metric"><div class="k">해무 지속 (이슬점차 기준)</div><div class="v">${fog.fog_hours || 0}<span>시간</span></div></div>
      </div>
      ${kma ? `<div class="tiny" style="margin-top:8px">기상청 해상예보 파고 ${num(kma.low)}~${num(kma.high)}m · 풍속 ${kma.wind_min ?? '—'}~${kma.wind_max ?? '—'}m/s</div>` : ''}
      <div class="reasons">${reasons(s.reasons)}</div>`;
  }

  function whyLines(s, slotLabel) {
    const w = s.wave || {}, wind = s.wind || {}, fog = s.fog || {};
    const out = [];
    (s.reasons || []).forEach(r => {
      if (r === '파고') {
        out.push(`${slotLabel} 파고 ${num(w.low)}~${meter(w.high)} — 기준 2.5m(Closed) / 2.0m(Caution)`);
      } else if (r === '강풍') {
        out.push(`${slotLabel} 풍속 ${ms(wind.max)}m/s · 돌풍 ${ms(wind.gust_max)}m/s — 기준 14/18m/s(Closed) · 10/14m/s(Caution)`);
      } else if (r === '해무') {
        out.push(`${slotLabel} 해무 — ${fog.basis || '시정 저하'} (시정 ${vis(fog.min_visibility)} · 이슬점차 ${num(fog.min_dewpoint_spread)}℃)`);
      } else {
        out.push(`${slotLabel} ${r}`);
      }
    });
    return out;
  }

  function renderToday() {
    const today = LATEST.today;
    const cur = LATEST.current_slot;
    const day = LATEST.days.find(d => d.date === today) || LATEST.days[LATEST.days.length - 1];
    const host = $('#today');
    if (!day) { host.innerHTML = '<div class="err">오늘 자료가 없습니다.</div>'; return; }

    const am = day.am, pm = day.pm;
    const pick = (s, slot) => `
      <div class="card slot ${cur === slot ? 'current' : ''}">
        <div class="slot-hd">
          <div class="slot-name">${slot} <span class="tiny">${slot === '오전' ? '00–11시' : '12–23시'}</span></div>
          ${cur === slot ? '<span class="tag-now">현재</span>' : ''}
        </div>
        ${badge(s.status, true)}
        ${slotMetrics(s, day.date)}
      </div>`;

    host.innerHTML = `
      <div class="card today-head">
        <div class="date">${today.replace(/-/g, '.')} (${dayName(today)}) · 대산항 씨텍 부두</div>
        <div class="big">${esc(STATUS[am.status]?.ko || '')} / ${esc(STATUS[pm.status]?.ko || '')}</div>
        <div class="now">오전 <b style="color:var(--txt)">${am.status}</b> · 오후 <b style="color:var(--txt)">${pm.status}</b>
          ${am.wave.high != null ? ` · 파고 최고 <b style="color:var(--txt)">${meter(Math.max(am.wave.high, pm.wave.high ?? 0))}</b>` : ''}
        </div>
        <div class="today-badge">
          ${badge(am.status === 'Closed' || pm.status === 'Closed' ? 'Closed'
            : (am.status === 'Caution' || pm.status === 'Caution' ? 'Caution' : 'Open'), true)}
        </div>
        <div class="why">
          <div class="why-k">판정 근거</div>
          ${(() => {
            const lines = [...whyLines(am, '오전'), ...whyLines(pm, '오후')];
            return lines.length
              ? `<ul>${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`
              : '<div class="muted" style="font-size:12px">임계값을 넘는 요소가 없습니다.</div>';
          })()}
        </div>
      </div>
      ${pick(am, '오전')}
      ${pick(pm, '오후')}`;

    /* 공지: 특보 / 도선 / 기상청 발표 */
    const adv = LATEST.advisory || {};
    const pilot = LATEST.pilot || {};
    const notes = [];
    if (adv.hard) notes.push(`<b>기상특보 발효</b> — ${esc(adv.text.slice(0, 90))}`);
    else if (adv.active) notes.push(`기상특보(주의보·경보) 확인 — ${esc(adv.text.slice(0, 80))}`);
    else notes.push(`<b>기상특보</b> 발효 없음 (기상청 통보문 종합문 기준${adv.mention ? ' · 풍랑 유의 언급' : ''})`);
    if ((pilot.seetec_rows || []).length) {
      notes.push(`<b>도선예보</b> 씨텍 선석 ${pilot.seetec_rows.length}건${pilot.weather_cancel ? ' · 기상 사유 취소 있음' : ''}`);
    } else {
      notes.push('<b>도선예보</b> 현재 씨텍 선석(MDH) 예보 없음');
    }
    if (LATEST.kma_issued) notes.push(`기상청 해상예보 <b>${esc(LATEST.kma_issued.slice(5, 16).replace('T', ' '))}</b> 발표분 반영`);
    $('#notice').innerHTML = `<div class="notice">🌊 <div>${notes.join('<br>')}</div></div>`;
  }

  /* ------------------------------------------------ render: 7-day forecast */
  function renderForecast() {
    const today = LATEST.today;
    const days = LATEST.days.filter(d => d.date >= today).slice(0, 8);
    $('#forecast').innerHTML = days.map(d => {
      const cells = [['am', '오전'], ['pm', '오후']].map(([k, label]) => {
        const s = d[k];
        const w = s.wave || {};
        const fog = s.fog || {};
        const pct = w.high == null ? 0 : Math.min(100, (w.high / 4) * 100);
        const color = s.status === 'Closed' ? 'var(--closed)' : s.status === 'Caution' ? 'var(--caution)' : 'var(--open)';
        const why = (s.reasons || []).map(r => `<span class="rw ${REASON_CLS[r] || ''}">${r}</span>`).join('');
        return `<div class="fc-slot">
            <div class="h"><span>${label}</span></div>
            ${badge(s.status)}
            <div class="m"><span>파고</span><b>${w.high == null ? '—' : meter(w.high)}</b></div>
            <div class="m"><span>풍속</span><b>${ms(s.wind.max)}</b></div>
            <div class="bar"><i style="width:${pct}%;background:${color}"></i></div>
            <div class="fc-why">${why}</div>
          </div>`;
      }).join('');
      return `<div class="card fc ${d.date === today ? 'is-today' : ''}" data-date="${d.date}">
          <div class="fc-date"><span><b>${mmdd(d.date)}</b> ${dayName(d.date)}</span><span>${dlabel(d.date, today)}</span></div>
          <div class="fc-slots">${cells}</div>
        </div>`;
    }).join('');
    $('#forecast').querySelectorAll('.fc').forEach(el => {
      el.addEventListener('click', () => {
        const iso = el.dataset.date;
        S.sel = iso; S.month = Number(iso.slice(5, 7));
        renderReport();
        $('#report').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  /* ------------------------------------------------ render: yearly report */
  function stats(t) {
    return `
      <div class="stat accent-closed"><div class="k">종합 Closed</div><div class="v">${t.closed_days}<span style="font-size:12px;font-weight:700">일</span></div><div class="s">${t.closed_slots}슬롯 (파고·해무·강풍)</div></div>
      <div class="stat"><div class="k">파고 단독 Closed</div><div class="v" style="color:#93c5fd">${t.wave_closed_days}<span style="font-size:12px;font-weight:700">일</span></div><div class="s">${t.wave_closed_slots}슬롯 (2.5m 기준)</div></div>
      <div class="stat accent-caution"><div class="k">종합 Caution</div><div class="v">${t.caution_days}<span style="font-size:12px;font-weight:700">일</span></div><div class="s">${t.caution_slots}슬롯</div></div>
      <div class="stat accent-fog"><div class="k">해무로 추가 포착</div><div class="v">${t.fog_extra_days}<span style="font-size:12px;font-weight:700">일</span></div><div class="s">해무 판정 ${t.fog_slots}슬롯</div></div>
      <div class="stat accent-wind"><div class="k">강풍으로 추가 포착</div><div class="v">${t.wind_extra_days}<span style="font-size:12px;font-weight:700">일</span></div><div class="s">강풍 판정 ${t.wind_slots}슬롯</div></div>
      <div class="stat accent-diff"><div class="k">파고 단독과 차이</div><div class="v">${t.diff_days}<span style="font-size:12px;font-weight:700">일</span></div><div class="s">${t.diff_slots}슬롯</div></div>`;
  }

  function matchFilter(day, f) {
    if (f === 'all') return true;
    const slots = [day.am, day.pm];
    if (f === 'closed') return slots.some(s => s.status === 'Closed');
    if (f === 'caution') return slots.some(s => s.status === 'Caution');
    if (f === 'fog') return slots.some(s => (s.reasons || []).includes('해무'));
    if (f === 'wind') return slots.some(s => (s.reasons || []).includes('강풍'));
    if (f === 'diff') return slots.some(s => s.wave_only_status && s.status !== s.wave_only_status);
    return true;
  }

  function buildCalendar(month) {
    const y = Number(todayISO().slice(0, 4));
    const first = new Date(Date.UTC(y, month - 1, 1));
    const daysInMonth = new Date(Date.UTC(y, month, 0)).getUTCDate();
    const lead = (first.getUTCDay() + 6) % 7; // 월요일 시작
    const today = todayISO();
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<div class="cell empty"></div>');
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${y}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const day = MONTH_INDEX[iso];
      const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
      const dcls = dow === 0 ? 'sun' : dow === 6 ? 'sat' : '';
      if (!day) {
        cells.push(`<div class="cell ${iso === today ? 'today' : ''}${iso > today ? ' future' : ''}" data-date="${iso}" title="${iso} · 판정 범위 밖">
          <div class="d"><span class="${dcls}">${d}</span></div>
          <div class="slots"><div class="half none">—</div><div class="half none">—</div></div></div>`);
        continue;
      }
      const parts = [['am', '오전'], ['pm', '오후']].map(([k]) => {
        const s = day[k];
        const cls = STATUS[s.status] ? STATUS[s.status].cls : 'none';
        return `<div class="half ${cls}" title="${iso} ${k === 'am' ? '오전' : '오후'} ${s.status}">${s.status === 'Open' ? 'O' : s.status === 'Caution' ? 'C' : s.status === 'Closed' ? 'X' : '–'}</div>`;
      }).join('');
      const rlist = [...(day.am.reasons || []), ...(day.pm.reasons || [])];
      const dots = ['해무', '강풍', '특보'].filter(r => rlist.includes(r))
        .map(r => `<i class="mdot ${r === '해무' ? 'fog' : r === '강풍' ? 'wind' : 'adv'}" title="${r}"></i>`).join('');
      const wv = [day.am.wave?.high, day.pm.wave?.high].filter(v => v != null);
      const dim = (S.filter !== 'all' && !matchFilter(day, S.filter)) ? ' dim' : '';
      const sel = S.sel === iso ? ' sel' : '';
      const isToday = iso === today ? ' today' : '';
      const isFuture = iso > today ? ' future' : '';
      cells.push(`<div class="cell${dim}${sel}${isToday}${isFuture}" data-date="${iso}"
          title="${iso} ${day.am.status}/${day.pm.status}">
          <div class="d"><span class="${dcls}">${d}</span><span class="mini">${dots}</span></div>
          <div class="slots">${parts}</div>
          ${wv.length ? `<div class="wv">${Math.max(...wv).toFixed(1)}m</div>` : ''}
        </div>`);
    }
    return `
      <div class="cal-wd">${['월', '화', '수', '목', '금', '토', '일'].map(d => `<div>${d}</div>`).join('')}</div>
      <div class="cal-grid">${cells.join('')}</div>`;
  }

  function detailFor(iso) {
    return (HISTORY?.days || []).find(d => d.date === iso)
      || (LATEST?.days || []).find(d => d.date === iso) || null;
  }

  function renderDetail() {
    const iso = S.sel || todayISO();
    const day = detailFor(iso);
    const host = $('#detail');
    if (!day) {
      host.innerHTML = `<div class="card detail"><div class="detail-hd"><h3>${iso} (${dayName(iso)})</h3></div>
        <div class="muted" style="font-size:12.5px">이 날짜의 판정 자료가 아직 없습니다.</div></div>`;
      return;
    }
    const a = day.am, p = day.pm;
    const row = (label, fn) => `<tr><th>${label}</th><td class="num">${fn(a)}</td><td class="num">${fn(p)}</td></tr>`;
    const kmaRow = (a.kma_wave || p.kma_wave)
      ? row('기상청 해상예보 파고', s => s.kma_wave ? `${num(s.kma_wave.low)}~${num(s.kma_wave.high)}m` : '—')
      : '';
    const kmaWind = (a.kma_wave || p.kma_wave)
      ? row('기상청 예보 풍속', s => s.kma_wave ? `${s.kma_wave.wind_min ?? '—'}~${s.kma_wave.wind_max ?? '—'}m/s` : '—')
      : '';
    const diffFlag = (s) => (s.wave_only_status && s.status !== s.wave_only_status)
      ? '<span class="diffmark">차이</span>' : '';
    host.innerHTML = `
      <div class="card detail">
        <div class="detail-hd">
          <h3>${iso.replace(/-/g, '.')} (${dayName(iso)}) 상세</h3>
          ${badge(a.status)}<span class="tiny">오전</span>
          ${badge(p.status)}<span class="tiny">오후</span>
          <span class="tiny" style="margin-left:auto">${iso < todayISO() ? '과거 날짜의 시정은 관측자료가 없어 이슬점차·습도·안개코드로 추정합니다.' : '예보 구간은 시정·풍속 예보를 그대로 반영합니다.'}</span>
        </div>
        <table class="dt">
          <thead><tr><th>항목</th><th>오전 (00–11시)</th><th>오후 (12–23시)</th></tr></thead>
          <tbody>
            <tr><th>종합 판정</th><td>${badge(a.status)}${diffFlag(a)}</td><td>${badge(p.status)}${diffFlag(p)}</td></tr>
            <tr><th>판정 사유</th><td>${reasons(a.reasons)}</td><td>${reasons(p.reasons)}</td></tr>
            <tr><th>파고 (최고)</th><td class="num">${a.wave.high == null ? (iso < todayISO() ? '자료 없음' : '발표 전') : `${num(a.wave.low)}~${meter(a.wave.high)}`}<span class="tiny"> ${WAVE_SRC[a.wave.source] || ''}</span></td>
                <td class="num">${p.wave.high == null ? (iso < todayISO() ? '자료 없음' : '발표 전') : `${num(p.wave.low)}~${meter(p.wave.high)}`}<span class="tiny"> ${WAVE_SRC[p.wave.source] || ''}</span></td></tr>
            ${kmaRow}${kmaWind}
            ${row('최대 풍속', s => `${ms(s.wind.max)}m/s`)}
            ${row('최대 돌풍', s => `${ms(s.wind.gust_max)}m/s`)}
            ${row('최저 시정', s => vis(s.fog.min_visibility))}
            ${row('최저 이슬점차', s => s.fog.min_dewpoint_spread == null ? '—' : `${num(s.fog.min_dewpoint_spread)}℃`)}
            ${row('최대 습도', s => s.fog.max_humidity == null ? '—' : `${s.fog.max_humidity}%`)}
            ${row('해무 지속(이슬점차 기준)', s => `${s.fog.fog_hours || 0}시간`)}
            ${row('시트 판정 (기존)', s => s.sheet_status || '—')}
            ${row('파고 단독 판정', s => s.wave_only_status || '—')}
            ${row('특보 / 도선', s => `${s.advisory?.closed ? '특보' : '–'} / ${s.pilot?.cancelled ? '취소' : '–'}`)}
          </tbody>
        </table>
      </div>`;
  }

  function renderReport() {
    const today = todayISO();
    const y = Number(today.slice(0, 4));
    const t = HISTORY.summary.totals;
    $('#stats').innerHTML = stats(t);

    const monthNow = Number(today.slice(5, 7));
    if (!S.month) S.month = monthNow;

    $('#months').innerHTML = Array.from({ length: 12 }, (_, i) => i + 1).map(m => {
      const mm = HISTORY.summary.months[m - 1];
      const has = mm && (mm.closed_slots + mm.caution_slots + mm.open_slots) > 0;
      return `<button class="chip ${S.month === m ? 'on' : ''}" data-month="${m}" ${has ? '' : 'style="opacity:.45"'}>${m}월</button>`;
    }).join('');
    $('#months').querySelectorAll('[data-month]').forEach(b => {
      b.addEventListener('click', () => {
        const m = Number(b.dataset.month);
        S.month = m;
        const keys = Object.keys(MONTH_INDEX).filter(k => Number(k.slice(5, 7)) === m).sort();
        const past = keys.filter(k => k <= today);
        const fallback = keys.includes(today) ? today : (past.length ? past[past.length - 1] : (keys[keys.length - 1] || null));
        if (!keys.includes(S.sel)) S.sel = fallback;
        renderReport();
      });
    });

    $('#filters').innerHTML = [
      ['all', '전체'], ['closed', 'Closed'], ['caution', 'Caution'],
      ['fog', '해무 영향'], ['wind', '강풍 영향'], ['diff', '파고 단독과 차이'],
    ].map(([k, label]) => `<button class="chip f ${S.filter === k ? 'on' : ''}" data-filter="${k}">${label}</button>`).join('');
    $('#filters').querySelectorAll('[data-filter]').forEach(b => {
      b.addEventListener('click', () => { S.filter = b.dataset.filter; renderReport(); });
    });

    const mm = HISTORY.summary.months[S.month - 1];
    const daysInMonth = Object.keys(MONTH_INDEX).filter(k => Number(k.slice(5, 7)) === S.month);
    const matched = daysInMonth.filter(k => matchFilter(MONTH_INDEX[k], S.filter)).length;
    $('#monthstat').innerHTML = mm
      ? `${S.month}월 · Closed <b style="color:var(--closed)">${mm.closed_days}일</b>(${mm.closed_slots}슬롯)
         · Caution <b style="color:var(--caution)">${mm.caution_days}일</b>(${mm.caution_slots}슬롯)
         · 해무 추가 <b style="color:#7dd3fc">${mm.fog_extra_days}일</b>
         · 강풍 추가 <b style="color:#c4b5fd">${mm.wind_extra_days}일</b>
         ${S.filter !== 'all' ? ` · <b style="color:#fff">필터 해당 ${matched}일</b>` : ''}
         <span class="tiny">(자료 ${daysInMonth.length}일)</span>`
      : `${S.month}월 자료가 아직 없습니다.`;

    const cal = $('#calendar');
    cal.innerHTML = buildCalendar(S.month);
    cal.querySelectorAll('.cell[data-date]').forEach(el => {
      el.addEventListener('click', () => { S.sel = el.dataset.date; renderReport(); });
    });

    renderDetail();
  }

  function indexDays() {
    MONTH_INDEX = {};
    [...(HISTORY?.days || []), ...(LATEST?.days || [])].forEach(d => { MONTH_INDEX[d.date] = d; });
  }

  /* ------------------------------------------------ render: footer */
  function renderFooter() {
    const inp = LATEST.inputs || {};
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

  /* ------------------------------------------------ boot */
  async function boot() {
    try {
      const [l, h] = await Promise.all([getJSON('data/latest.json'), getJSON('data/history.json')]);
      LATEST = l; HISTORY = h;
      indexDays();
      renderHeader();
      renderToday();
      renderForecast();
      renderReport();
      renderFooter();
      document.body.classList.add('ready');
    } catch (e) {
      $('#today').innerHTML = `<div class="err">데이터를 불러오지 못했습니다. (${esc(e.message)})<br>
        잠시 후 새로고침하거나 <a href="data/latest.json">data/latest.json</a>을 직접 확인하세요.</div>`;
      console.error(e);
    }
  }

  $('#refresh')?.addEventListener('click', boot);
  boot();
})();
