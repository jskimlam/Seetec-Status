/* 📥 회사 PPT 다운로드 — 롯데케미칼 보고서 양식(A4 가로 27.517cm × 19.05cm) .pptx 생성
 *
 * · 모든 슬라이드: 상단 가로선 + 빨강 마름모·남색 원·초록 사각형 3색 헤더, 맑은 고딕
 * · 중첩 텍스트박스 없음 — 글자는 모두 도형(text_frame)·표·차트 안에 직접 넣는다
 * · 차트는 PowerPoint에서 바로 수정되는 네이티브 차트(addChart)
 * · 통계는 app.js 의 window.SeetecStats.aggregate() 를 그대로 써서 화면과 숫자가 같다
 *   (Caution 은 운항 가능으로 보아 Open 에 포함 → Open + Closed = 평가 슬롯)
 */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const FONT = 'Malgun Gothic';          // 롯데케미칼 양식(맑은 고딕)
  const CM_W = 27.517, CM_H = 19.05;
  const L = 0.89, IN = 25.74;                // 좌측 여백 · 본문 폭
  const I = (cm) => cm / 2.54;               // cm → inch (PptxGenJS 단위)

  const C = {
    navy: '0F2C59', navy2: '16294A', navy3: '1F3F73', head: '2B3F5C',
    red: 'D9232E', red2: 'B3322C', green: '7AB833', green2: '1E7A5F',
    blue: '3E6DA6', ink: '1F2328', gray: '5B6673', gray2: '8A94A0',
    line: 'C8CFD8', line2: 'D9DFE8', box: 'F2F5F9', white: 'FFFFFF',
    open: '4C8C3F', closed: 'D9232E',
  };
  const CAUSE_COLOR = { wave: '1B365D', fog: '5B8DB8', wind: '7AB833', multi: 'D9232E', manual: '8A94A0' };

  /* ------------------------------------------------ 숫자·날짜 포맷 */
  const n0 = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : String(Math.round(Number(v))));
  const p1 = (a, b) => (b ? (a * 100 / b) : 0).toFixed(1);
  const m1 = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : Number(v).toFixed(1) + 'm');
  const ms1 = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? '—' : Number(v).toFixed(1));
  const visF = (v) => {
    if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
    const n = Number(v);
    return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'km' : n + 'm';
  };
  const dot = (iso) => String(iso || '').replace(/-/g, '.');
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  const wdOf = (iso) => WD[new Date(iso + 'T00:00:00+09:00').getDay()];

  /* ------------------------------------------------ PptxGenJS 지연 로드 */
  let libPromise = null;
  function loadLib() {
    if (window.PptxGenJS) return Promise.resolve();
    if (libPromise) return libPromise;
    libPromise = new Promise((res, rej) => {
      const sc = document.createElement('script');
      sc.src = 'assets/vendor/pptxgen.bundle.js?v=47';
      sc.async = true;
      sc.onload = () => (window.PptxGenJS ? res() : rej(new Error('PPT 라이브러리 초기화 실패')));
      sc.onerror = () => { libPromise = null; rej(new Error('PPT 라이브러리를 불러오지 못했습니다(네트워크).')); };
      document.head.appendChild(sc);
    });
    return libPromise;
  }

  /* ------------------------------------------------ 슬라이드 공통 틀 */
  function frame(pptx, p, page, total, docName, dateStr) {
    const s = pptx.addSlide();
    s.background = { color: C.white };

    // 상단 가로선 + 3색 도형 (롯데케미칼 보고서 양식)
    s.addShape(pptx.ShapeType.line, { x: I(0), y: I(1.14), w: I(26.04), h: 0, line: { color: '2C3E50', width: 0.75 } });
    s.addShape(pptx.ShapeType.diamond, { x: I(26.06), y: I(0.885), w: I(0.51), h: I(0.51), fill: { color: C.red }, line: { color: C.red, width: 0.25 } });
    s.addShape(pptx.ShapeType.ellipse, { x: I(26.62), y: I(0.96), w: I(0.36), h: I(0.36), fill: { color: C.navy }, line: { color: C.navy, width: 0.25 } });
    s.addShape(pptx.ShapeType.roundRect, { x: I(27.05), y: I(0.96), w: I(0.33), h: I(0.33), fill: { color: C.green }, line: { color: C.green, width: 0.25 }, rectRadius: 0.05 });

    // 섹션 밴드 (남색 도형 안에 글자)
    const bandW = Math.min(21, 0.95 + String(p.band).length * 0.30);
    s.addText(p.band, {
      shape: pptx.ShapeType.roundRect, rectRadius: 0.03,
      x: I(L), y: I(1.40), w: I(bandW), h: I(0.51),
      fill: { color: C.navy2 }, line: { color: C.navy2, width: 0.25 },
      fontFace: FONT, fontSize: 8.5, bold: true, color: C.white,
      align: 'left', valign: 'middle', margin: [0, 0, 0, 7],
    });

    // 제목·부제 — 도형 자체에 글자 (텍스트박스 없음)
    s.addText(p.title, {
      shape: pptx.ShapeType.rect, x: I(L), y: I(1.93), w: I(IN), h: I(0.92),
      fill: { color: C.white }, line: { color: C.white, width: 0.25 },
      fontFace: FONT, fontSize: p.titleSize || 19, bold: true, color: C.navy,
      align: 'left', valign: 'top', margin: 0,
    });
    if (p.sub) {
      s.addText(p.sub, {
        shape: pptx.ShapeType.rect, x: I(L), y: I(2.88), w: I(IN), h: I(0.60),
        fill: { color: C.white }, line: { color: C.white, width: 0.25 },
        fontFace: FONT, fontSize: 9.19, color: C.gray,
        align: 'left', valign: 'top', margin: 0,
      });
    }

    // 꼬리말
    s.addShape(pptx.ShapeType.line, { x: I(L), y: I(18.52), w: I(IN), h: 0, line: { color: C.line, width: 0.5 } });
    s.addText(`롯데케미칼  구매1팀  |  ${docName}`, {
      shape: pptx.ShapeType.rect, x: I(L), y: I(18.56), w: I(15.9), h: I(0.42),
      fill: { color: C.white }, line: { color: C.white, width: 0.25 },
      fontFace: FONT, fontSize: 7.2, color: C.gray, align: 'left', valign: 'top', margin: 0,
    });
    s.addText(`${dateStr}        ${page} / ${total}`, {
      shape: pptx.ShapeType.rect, x: I(16.84), y: I(18.56), w: I(9.79), h: I(0.42),
      fill: { color: C.white }, line: { color: C.white, width: 0.25 },
      fontFace: FONT, fontSize: 7.2, color: C.gray, align: 'right', valign: 'top', margin: 0,
    });
    return s;
  }

  /* 글자 도형 헬퍼 — 기본은 흰 배경·흰 테두리(보이지 않음) */
  function txt(s, text, o) {
    const opt = Object.assign({
      shape: o.shape || undefined,
      x: 0, y: 0, w: I(IN), h: I(0.5),
      fill: { color: C.white }, line: { color: C.white, width: 0.25 },
      fontFace: FONT, fontSize: 9, color: C.ink, align: 'left', valign: 'middle', margin: 0,
    }, o);
    if (!opt.shape) delete opt.shape;
    if (!opt.fill) delete opt.fill;
    if (!opt.line) delete opt.line;
    opt.x = I(opt.x); opt.y = I(opt.y); opt.w = I(opt.w); opt.h = I(opt.h);
    s.addText(text, opt);
  }

  /* 구분 바(남색 얇은 사각형) */
  function accent(s, pptx, x, y, w, h, color) {
    s.addShape(pptx.ShapeType.rect, { x: I(x), y: I(y), w: I(w), h: I(h), fill: { color }, line: { color, width: 0.25 } });
  }

  /* KPI 카드 — 좌측 색 띠 + 라벨/값/보조설명 (모두 한 도형 안) */
  function kpiCard(pptx, s, o) {
    const { x, y, w, h } = o;
    s.addShape(pptx.ShapeType.rect, {
      x: I(x), y: I(y), w: I(w), h: I(h),
      fill: { color: o.fill || C.box }, line: { color: C.line, width: 0.5 },
    });
    accent(s, pptx, x, y, 0.12, h, o.bar || C.navy);
    const runs = [
      { text: o.label, options: { fontFace: FONT, fontSize: 7.6, bold: true, color: o.labelColor || C.blue, breakLine: true } },
      { text: o.value, options: { fontFace: FONT, fontSize: o.valueSize || 15.5, bold: true, color: o.valueColor || C.navy } },
    ];
    if (o.unit) runs.push({ text: ' ' + o.unit, options: { fontFace: FONT, fontSize: 7.6, color: C.gray } });
    runs[runs.length - 1].options.breakLine = true;
    if (o.sub) runs.push({ text: o.sub, options: { fontFace: FONT, fontSize: 7.2, color: C.gray } });
    s.addText(runs, {
      shape: pptx.ShapeType.rect,
      x: I(x + 0.12), y: I(y), w: I(w - 0.12), h: I(h),
      fill: { color: o.fill || C.box }, line: { color: o.fill || C.box, width: 0.25 },
      align: 'left', valign: 'middle', margin: [5, 5, 5, 11],
    });
  }

  /* ------------------------------------------------ 표 헬퍼 */
  const th = (text, o) => ({
    text: String(text),
    options: Object.assign({
      fill: { color: C.head }, color: C.white, bold: true, align: 'center', valign: 'middle',
      fontFace: FONT, fontSize: 8.4, margin: [3, 3, 3, 3],
    }, o || {}),
  });
  const td = (text, o) => ({
    text: String(text),
    options: Object.assign({
      fill: { color: C.white }, color: C.ink, align: 'center', valign: 'middle',
      fontFace: FONT, fontSize: 8.4, margin: [3, 3, 3, 3],
    }, o || {}),
  });

  /* ------------------------------------------------ 데이터 준비 */
  function api() {
    if (!window.SeetecStats) throw new Error('통계 모듈을 찾지 못했습니다. 새로고침 후 다시 시도해 주세요.');
    return window.SeetecStats;
  }

  function daysOf(data, months, today) {
    const days = (data && data.days) || [];
    return days.filter(d => {
      if (!d || !d.date) return false;
      if (!months) return true;
      return months.includes(Number(d.date.slice(5, 7)));
    }).filter(d => d.date <= today);
  }

  function topCauses(st, n) {
    return api().causes
      .map(c => ({ name: c.name, key: c.key, n: st.causes[c.key] || 0 }))
      .filter(c => c.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, n);
  }

  /* ------------------------------------------------ 연도 구분(모델 추정 / 실측 아카이브 / 현재 / 예보) */
  function yearRole(y) {
    const a = window.SeetecStats;
    if (a && a.archKind) return a.archKind(y);
    return y >= 2026 ? 'current' : 'model';
  }
  function yearRoleLabel(y) {
    const r = yearRole(y);
    return r === 'model' ? '아카이브·추정' : r === 'measured' ? '아카이브' : r === 'forecast' ? '예보' : '현재';
  }
  /* 모델 보정 추정 연도(2023~2025) 묶음 표기 — 예: '2023~2025년' (숫자 배열·{year,role} 배열 둘 다 허용) */
  function modelSpan(years) {
    const ys = years.filter(y => {
      const yy = (y && typeof y === 'object') ? y.year : y;
      const role = (y && typeof y === 'object' && y.role) ? y.role : yearRole(yy);
      return role === 'model';
    }).map(y => (y && typeof y === 'object') ? y.year : y);
    if (!ys.length) return '';
    const a = ys[0], b = ys[ys.length - 1];
    return a === b ? `${a}년` : `${a}~${b}년`;
  }
  function sourceLine(year) {
    const r = yearRole(year);
    if (r === 'model') return '출처: 시트 없음 — Open-Meteo 해상모델 파고(2026년 시트 분포 보정 추정) · 기상 재분석 · 특보·도선 미반영. ';
    if (r === 'measured') return '출처: 「씨텍상황판」 시트 · 기상청 서해중부 남쪽 안쪽먼바다 예보 · Open-Meteo 해상모델(참고) · 기상특보·도선예보. ';
    if (year === 2026) return '출처: 「2026 씨텍상황판」 시트 · 기상청 서해중부 남쪽 안쪽먼바다 예보 · Open-Meteo 해상모델(참고). ';
    return '출처: 기상청 서해중부 남쪽 안쪽먼바다 예보 · Open-Meteo 해상모델(보완) · 기상특보·도선예보. ';
  }

  /* ------------------------------------------------ 1. 종합 요약 슬라이드 */
  function slideSummary(pptx, meta) {
    const { st, label, period, archiveNote, chartMonths, page, total, dateStr, docName } = meta;
    const p = {
      band: meta.band,
      title: `${label} 대산 씨텍 포트 클로징 통계`,
      sub: `${period} · 평가 ${st.days}일 / ${st.slots}슬롯 · Open ${st.open}슬롯(${p1(st.open, st.slots)}%) · Closed ${st.closed}슬롯(${p1(st.closed, st.slots)}%)`,
    };
    const s = frame(pptx, p, page, total, docName, dateStr);

    const tp = topCauses(st, 1)[0];
    const cards = [
      { label: '평가 슬롯', value: n0(st.slots), unit: '슬롯', sub: `${st.days}일 × 2(AM·PM)`, bar: C.navy },
      { label: 'Open 운항 가능', value: n0(st.open), unit: '슬롯', sub: `가동률 ${p1(st.open, st.slots)}% · 주의 판정 포함`, bar: C.open, valueColor: '2F6B2A' },
      { label: 'Closed 폐쇄', value: n0(st.closed), unit: '슬롯', sub: `전체의 ${p1(st.closed, st.slots)}%`, bar: C.closed, valueColor: C.red2 },
      { label: '폐쇄 일수', value: n0(st.closedDays), unit: '일', sub: '하루라도 Closed면 집계', bar: C.blue },
      { label: '해무·강풍 폐쇄', value: n0(st.nonWaveSlots), unit: '슬롯', sub: `해무 ${st.fogSlots} · 강풍 ${st.windSlots}`, bar: C.green2 },
      { label: '최다 폐쇄 원인', value: tp ? tp.name : '—', unit: tp ? `${tp.n}슬롯` : '', sub: tp ? `Closed의 ${p1(tp.n, st.closed)}%` : '폐쇄 없음', bar: C.navy3 },
    ];
    const gap = 0.14, cw = (IN - gap * (cards.length - 1)) / cards.length;
    cards.forEach((c, i) => kpiCard(pptx, s, {
      x: L + i * (cw + gap), y: 3.55, w: cw, h: 1.50,
      label: c.label, value: c.value, unit: c.unit, sub: c.sub, bar: c.bar,
      valueColor: c.valueColor, valueSize: String(c.value).length > 3 ? 12.5 : 15.5,
    }));

    // 월별 추이 — 네이티브 막대(Open / Closed 두 계열)
    txt(s, '[그림 1]  월별 Open / Closed 슬롯', {
      x: L, y: 5.18, w: 16, h: 0.40, fontFace: FONT, fontSize: 8.8, bold: true, color: C.navy, valign: 'middle',
    });
    txt(s, '막대 위 숫자 = 슬롯 수 · Open은 주의(Caution) 판정을 포함한 운항 가능 슬롯', {
      x: L + 8.2, y: 5.18, w: IN - 8.2, h: 0.40, fontFace: FONT, fontSize: 7.4, color: C.gray2, align: 'right', valign: 'middle',
    });

    const months = chartMonths.map(m => m.month);
    const openVals = chartMonths.map(m => m.open);
    const closedVals = chartMonths.map(m => m.closed);
    const yMax = niceMax(Math.max(1, ...openVals, ...closedVals));
    // 개월 수가 적으면 차트 폭을 줄여 막대가 지나치게 넓어지지 않게 한다
    const cats = chartMonths.length;
    const chartW = Math.min(IN, Math.max(12.6, 6.2 + cats * 2.6));
    const chartX = L + (IN - chartW) / 2;
    s.addChart(pptx.ChartType.bar, [
      { name: 'Open (운항 가능)', labels: months.map(m => `${m}월`), values: openVals },
      { name: 'Closed (폐쇄)', labels: months.map(m => `${m}월`), values: closedVals },
    ], {
      x: I(chartX), y: I(5.60), w: I(chartW), h: I(8.55),
      barDir: 'col', barGrouping: 'clustered',
      barGapWidthPct: Math.round(Math.min(230, (40 * 12) / Math.max(1, chartMonths.length))),
      chartColors: [C.open, C.closed],
      showLegend: true, legendPos: 't', legendFontFace: FONT, legendFontSize: 8.6, legendColor: C.ink,
      showValue: true, dataLabelFontFace: FONT, dataLabelFontSize: 7.6, dataLabelColor: C.ink, dataLabelPosition: 'outEnd',
      catAxisLabelFontFace: FONT, catAxisLabelFontSize: 8.4, catAxisLabelColor: C.gray,
      valAxisLabelFontFace: FONT, valAxisLabelFontSize: 7.6, valAxisLabelColor: C.gray,
      valAxisMaxVal: yMax, valAxisMinVal: 0, valAxisMajorUnit: Math.max(1, Math.round(yMax / 4)),
      valGridLine: { style: 'dash', color: 'DDE3EA', size: 0.5 },
      catGridLine: { style: 'none' },
      catAxisLineShow: true, valAxisLineShow: false,
      catAxisLineColor: C.line, showCatName: false, showSerName: false, showPercent: false,
      border: { pt: 0.5, color: C.line2 },
      plotArea: { fill: { color: C.white } },
    });

    // 종합 판단
    const busiest = st.months.slice().sort((a, b) => b.closed - a.closed)[0];
    const top2 = topCauses(st, 2);
    const judge = `${label} 평가 ${st.slots}슬롯 가운데 Open ${st.open}슬롯(${p1(st.open, st.slots)}%), Closed ${st.closed}슬롯(${p1(st.closed, st.slots)}%)입니다. `
      + (st.closed
        ? `폐쇄 원인은 ${top2.map(c => `${c.name} ${c.n}슬롯(${p1(c.n, st.closed)}%)`).join(' · ')} 순이며, `
        + (busiest && busiest.closed ? `폐쇄가 가장 많았던 달은 ${busiest.month}월(${busiest.closed}슬롯, ${p1(busiest.closed, busiest.slots)}%)입니다. ` : '')
        + `${st.days}일 중 ${st.closedDays}일에 하루 이상 폐쇄가 있었습니다.`
        : '기간 내 폐쇄(Closed) 판정이 없었습니다.');

    s.addShape(pptx.ShapeType.rect, { x: I(L), y: I(14.30), w: I(IN), h: I(1.72), fill: { color: C.navy2 }, line: { color: C.navy2, width: 0.25 } });
    s.addText([
      { text: '종합 판단', options: { fontFace: FONT, fontSize: 8.8, bold: true, color: 'B9CCE8', breakLine: true } },
      { text: judge, options: { fontFace: FONT, fontSize: 9.4, color: C.white } },
    ], {
      shape: pptx.ShapeType.rect, x: I(L), y: I(14.30), w: I(IN), h: I(1.72),
      fill: { color: C.navy2 }, line: { color: C.navy2, width: 0.25 },
      align: 'left', valign: 'middle', margin: [8, 12, 8, 14], lineSpacing: 14,
    });

    const note = '※ Open은 주의(Caution) 판정을 포함한 운항 가능 슬롯이며, Open + Closed = 평가 슬롯입니다. '
      + '판정 기준: 파고 2.5m(주의 2.0m)·최대풍속 14m/s·돌풍 18m/s·시정 1km. '
      + (archiveNote || sourceLine(meta.year));
    txt(s, note + '판정은 참고용이며 실제 접안·운항 결정은 씨텍 부두와 도선사 판단을 따릅니다.', {
      x: L, y: 16.20, w: IN, h: 2.10, fontSize: 7.6, color: C.gray, valign: 'top', lineSpacing: 10.5,
    });
  }

  /* ------------------------------------------------ 2. 원인별 비중 슬라이드 */
  function slideCauses(pptx, meta) {
    const { st, label, period, page, total, dateStr, docName } = meta;
    const p = {
      band: meta.band,
      title: 'Closed 원인 분석 — 파고 · 해무 · 강풍 · 복합 · 수동',
      sub: `${period} · 실제 폐쇄(Closed) 슬롯 ${st.closed}개 기준 (운항 가능 슬롯은 원인 집계에서 제외)`,
    };
    const s = frame(pptx, p, page, total, docName, dateStr);

    const causes = api().causes.map(c => ({ ...c, n: st.causes[c.key] || 0 }));

    txt(s, '[그림 2]  폐쇄 원인 구성비', { x: L, y: 3.50, w: 11.2, h: 0.40, fontSize: 8.8, bold: true, color: C.navy, valign: 'middle' });

    if (st.closed > 0) {
      s.addChart(pptx.ChartType.doughnut, [{
        name: 'Closed 원인',
        labels: causes.map(c => c.name),
        values: causes.map(c => c.n),
      }], {
        x: I(L), y: I(3.92), w: I(11.2), h: I(9.9),
        holeSize: 52,
        chartColors: causes.map(c => CAUSE_COLOR[c.key]),
        showLegend: true, legendPos: 'b', legendFontFace: FONT, legendFontSize: 8.4, legendColor: C.ink,
        showValue: false, showPercent: true, showCategoryName: false,
        dataLabelFontFace: FONT, dataLabelFontSize: 8.4, dataLabelColor: C.white, dataLabelPosition: 'ctr',
        border: { pt: 0.5, color: C.line2 },
      });
    } else {
      s.addShape(pptx.ShapeType.rect, { x: I(L), y: I(3.92), w: I(11.2), h: I(9.9), fill: { color: C.box }, line: { color: C.line, width: 0.5 } });
      txt(s, '기간 내 폐쇄(Closed) 판정이 없습니다.', { x: L, y: 8.2, w: 11.2, h: 1.0, align: 'center', fontSize: 10, color: C.gray });
    }

    // 원인별 요약표
    txt(s, '[표 1]  원인별 폐쇄 슬롯과 비중', { x: 12.35, y: 3.50, w: 14.28, h: 0.40, fontSize: 8.8, bold: true, color: C.navy, valign: 'middle' });
    const rows = [[
      th('원인', { align: 'center' }), th('판정 기준'), th('Closed'), th('비중'),
    ]];
    causes.forEach(c => {
      const n = c.n;
      rows.push([
        td(c.name, { bold: true, color: CAUSE_COLOR[c.key], align: 'center', fill: { color: C.white } }),
        td(c.desc, { align: 'left', fontSize: 8, color: C.gray }),
        td(n0(n), { bold: true }),
        td(st.closed ? p1(n, st.closed) + '%' : '—', { bold: true, color: n ? C.red2 : C.gray }),
      ]);
    });
    rows.push([
      td('합계', { bold: true, fill: { color: 'E8EDF4' }, align: 'center' }),
      td('Closed 슬롯 전체', { align: 'left', fontSize: 8, color: C.gray, fill: { color: 'E8EDF4' } }),
      td(n0(st.closed), { bold: true, fill: { color: 'E8EDF4' } }),
      td(st.closed ? '100.0%' : '—', { bold: true, fill: { color: 'E8EDF4' } }),
    ]);
    s.addTable(rows, {
      x: I(12.35), y: I(3.92), w: I(14.28),
      colW: [I(2.90), I(6.10), I(2.60), I(2.68)],
      rowH: [I(0.72)].concat(causes.map(() => I(0.72))).concat([I(0.72)]),
      fontFace: FONT, fontSize: 8.4, color: C.ink, valign: 'middle', align: 'center',
      border: { type: 'solid', color: C.line2, pt: 0.5 },
      fill: { color: C.white }, autoPage: false,
    });

    // 폐쇄 집중 경향
    const busiest = st.months.slice().sort((a, b) => b.closed - a.closed).filter(m => m.closed > 0).slice(0, 3);
    const boxY = 3.92 + 0.72 * (causes.length + 2) + 0.42;
    s.addShape(pptx.ShapeType.rect, { x: I(12.35), y: I(boxY), w: I(14.28), h: I(14.62 - boxY), fill: { color: C.box }, line: { color: C.line, width: 0.5 } });
    s.addText([
      { text: '폐쇄 집중 구간', options: { fontFace: FONT, fontSize: 8.6, bold: true, color: C.blue, breakLine: true } },
      { text: busiest.length
        ? busiest.map(m => `${m.month}월 ${m.closed}슬롯(${p1(m.closed, m.slots)}%)`).join('  ·  ')
        : '폐쇄 없음', options: { fontFace: FONT, fontSize: 9.2, bold: true, color: C.navy, breakLine: true } },
      { text: '파고성 폐쇄(2.5m 이상)는 겨울·봄철 서해중부 남쪽 안쪽먼바다에서 집중되고, 해무는 3~7월 새벽·오전 시간대에 몰리는 경향을 보입니다.', options: { fontFace: FONT, fontSize: 8.2, color: C.ink, breakLine: true } },
      { text: '복합은 파고와 강풍(또는 특보·도선 취소)이 겹친 슬롯으로, 단일 원인 대비 접안 중단 시간이 길게 나타납니다.', options: { fontFace: FONT, fontSize: 8.2, color: C.ink, breakLine: true } },
      { text: '수동은 시트 「종합판정」 M열에 수동 판정이 입력된 슬롯만 집계합니다.', options: { fontFace: FONT, fontSize: 8.2, color: C.ink } },
    ], {
      shape: pptx.ShapeType.rect, x: I(12.35), y: I(boxY), w: I(14.28), h: I(14.62 - boxY),
      fill: { color: C.box }, line: { color: C.box, width: 0.25 },
      align: 'left', valign: 'middle', margin: [10, 10, 8, 12], lineSpacing: 13,
    });

    // 주요 시사점
    const tp = topCauses(st, 3);
    const msg = st.closed
      ? `폐쇄 ${st.closed}슬롯 중 ${tp.map(c => `${c.name} ${c.n}슬롯(${p1(c.n, st.closed)}%)`).join(' · ')}로 분류됩니다. `
        + `해무·강풍에 의한 폐쇄는 ${st.nonWaveSlots}슬롯(${p1(st.nonWaveSlots, st.closed)}%)으로, 파고와 별개로 시정·풍속 기준 관리가 필요합니다.`
      : '기간 내 폐쇄가 없어 원인 분석 대상이 없습니다.';
    s.addShape(pptx.ShapeType.rect, { x: I(L), y: I(14.90), w: I(IN), h: I(1.60), fill: { color: C.navy2 }, line: { color: C.navy2, width: 0.25 } });
    s.addText([
      { text: '주요 시사점', options: { fontFace: FONT, fontSize: 8.8, bold: true, color: 'B9CCE8', breakLine: true } },
      { text: msg, options: { fontFace: FONT, fontSize: 9.2, color: C.white } },
    ], {
      shape: pptx.ShapeType.rect, x: I(L), y: I(14.90), w: I(IN), h: I(1.60),
      fill: { color: C.navy2 }, line: { color: C.navy2, width: 0.25 },
      align: 'left', valign: 'middle', margin: [8, 12, 8, 14], lineSpacing: 13.5,
    });

    txt(s, '※ 원인 분류: 파고·해무·강풍 중 한 가지만 해당하면 그 원인, 두 가지 이상 겹치면 복합, 시트 「종합판정」 M열 수동판정은 수동. 특보·도선만으로 닫힌 슬롯은 복합에 포함.', {
      x: L, y: 16.70, w: IN, h: 1.60, fontSize: 7.6, color: C.gray, valign: 'top', lineSpacing: 10.5,
    });
  }

  /* ------------------------------------------------ 3. 월별 상세 표 */
  function slideMonthly(pptx, meta) {
    const { st, label, period, page, total, dateStr, docName } = meta;
    const p = {
      band: meta.band,
      title: `${label} 월별 통계 — Open / Closed / 가동률`,
      sub: `${period} · 가동률 = Open ÷ 평가 슬롯 · 주요 원인은 Closed 슬롯 기준`,
    };
    const s = frame(pptx, p, page, total, docName, dateStr);

    const rows = [[
      th('월'), th('평가 슬롯'), th('Open (운항 가능)'), th('Closed (폐쇄)'), th('가동률(%)'), th('주요 Closing 원인'),
    ]];
    const months = meta.chartMonths;
    months.forEach(m => {
      const list = api().causes.map(c => ({ name: c.name, n: m.causes[c.key] || 0 }))
        .filter(x => x.n > 0).sort((a, b) => b.n - a.n);
      rows.push([
        td(`${m.month}월`, { bold: true, color: C.navy, fill: { color: C.box } }),
        td(n0(m.slots)),
        td(n0(m.open), { bold: true, color: '2F6B2A' }),
        td(n0(m.closed), { bold: true, color: m.closed ? C.red2 : C.gray }),
        td(p1(m.open, m.slots), { bold: true }),
        td(list.length ? list.slice(0, 3).map(x => `${x.name} ${x.n}`).join(' · ') : '—', { align: 'left', fontSize: 8.2, color: C.gray }),
      ]);
    });
    rows.push([
      td('합계', { bold: true, fill: { color: 'E8EDF4' }, align: 'left' }),
      td(n0(st.slots), { bold: true, fill: { color: 'E8EDF4' } }),
      td(n0(st.open), { bold: true, fill: { color: 'E8EDF4' }, color: '2F6B2A' }),
      td(n0(st.closed), { bold: true, fill: { color: 'E8EDF4' }, color: C.red2 }),
      td(p1(st.open, st.slots), { bold: true, fill: { color: 'E8EDF4' } }),
      td(topCauses(st, 3).map(c => `${c.name} ${c.n}`).join(' · ') || '—', { align: 'left', fontSize: 8.2, fill: { color: 'E8EDF4' }, color: C.gray }),
    ]);

    const nRows = months.length + 2;
    const rowH = Math.min(0.95, (17.20 - 3.92) / nRows);
    s.addTable(rows, {
      x: I(L), y: I(3.92), w: I(IN),
      colW: [I(2.40), I(3.30), I(4.00), I(3.60), I(3.20), I(9.24)],
      rowH: Array(nRows).fill(I(rowH)),
      fontFace: FONT, fontSize: 8.6, color: C.ink, valign: 'middle', align: 'center',
      border: { type: 'solid', color: C.line2, pt: 0.5 },
      fill: { color: C.white }, autoPage: false,
    });

    txt(s, `※ 하루라도 Closed 판정이 있으면 '폐쇄 일수'에 포함되며, 슬롯 집계는 오전(00–11시)·오후(12–23시) 2개 슬롯입니다. `
      + `평가일 ${st.days}일 · 폐쇄 ${st.closedDays}일 · 해무·강풍 폐쇄 ${st.nonWaveSlots}슬롯(해무 ${st.fogSlots} · 강풍 ${st.windSlots}).`, {
      x: L, y: 17.50, w: IN, h: 0.80, fontSize: 7.6, color: C.gray, valign: 'top', lineSpacing: 10.5,
    });
  }

  /* ------------------------------------------------ 4. 일별 상세 표 (월별 선택) */
  function slideDaily(pptx, meta, chunk, idx, chunkTotal) {
    const { label, period, page, total, dateStr, docName } = meta;
    const p = {
      band: meta.band || `03  일별 상세 (${idx}/${chunkTotal})`,
      title: `${label} 일별 판정 — 오전 / 오후`,
      sub: `${period} · ${meta.monthLine ? meta.monthLine + ' · ' : ''}오전(00–11시)·오후(12–23시) 판정 · Open은 주의 판정 포함`,
    };
    const s = frame(pptx, p, page, total, docName, dateStr);

    const rows = [[
      th('날짜'), th('오전'), th('오후'), th('최대 파고'), th('시정 / 이슬점차'), th('최대 풍속 / 돌풍'), th('판정 사유 (Closed)'),
    ]];
    chunk.forEach(d => {
      const slots = [d.am, d.pm].filter(x => x && x.status);
      const wave = Math.max(...slots.map(x => (x.wave && x.wave.high !== null && x.wave.high !== undefined) ? Number(x.wave.high) : -1));
      const visList = slots.map(x => (x.fog && x.fog.min_visibility !== null && x.fog.min_visibility !== undefined) ? Number(x.fog.min_visibility) : null).filter(v => v !== null);
      // 과거 구간은 시정 관측값이 없어 이슬점차로 해무를 추정한다 — 표에 근거를 함께 남긴다
      const spreadList = slots.map(x => (x.fog && x.fog.min_dewpoint_spread !== null && x.fog.min_dewpoint_spread !== undefined) ? Number(x.fog.min_dewpoint_spread) : null).filter(v => v !== null);
      const wind = Math.max(...slots.map(x => (x.wind && x.wind.max !== null && x.wind.max !== undefined) ? Number(x.wind.max) : -1));
      const gust = Math.max(...slots.map(x => (x.wind && x.wind.gust_max !== null && x.wind.gust_max !== undefined) ? Number(x.wind.gust_max) : -1));
      const reasons = [];
      slots.forEach(x => { if (x.status === 'Closed') (x.reasons || []).forEach(r => { if (!reasons.includes(r)) reasons.push(r); }); });
      const cell = (x) => td(x && x.status === 'Closed' ? 'Closed' : 'Open', {
        bold: true, color: x && x.status === 'Closed' ? C.red2 : '2F6B2A',
        fill: { color: x && x.status === 'Closed' ? 'FBEAEA' : C.white }, fontSize: 8.2,
      });
      rows.push([
        td(`${Number(d.date.slice(5, 7))}/${d.date.slice(8, 10)} (${wdOf(d.date)})`, { align: 'center', bold: true, color: C.navy, fill: { color: C.box } }),
        cell(d.am),
        cell(d.pm),
        td(wave >= 0 ? m1(wave) : '—', { bold: wave >= 2.5 }),
        td(visList.length ? visF(Math.min(...visList))
          : (spreadList.length ? `이슬점차 ${Math.min(...spreadList).toFixed(1)}℃` : '—'), { fontSize: 7.8 }),
        td(wind >= 0 ? `${ms1(wind)} / ${ms1(gust)}` : '—'),
        td(reasons.length ? reasons.join(' · ') : '—', { align: 'left', fontSize: 7.8, color: reasons.length ? C.gray : C.gray2 }),
      ]);
    });

    const nRows = chunk.length + 1;
    s.addTable(rows, {
      x: I(L), y: I(3.92), w: I(IN),
      colW: [I(3.30), I(2.10), I(2.10), I(2.80), I(2.90), I(3.40), I(9.14)],
      rowH: Array(nRows).fill(I(Math.min(0.68, (17.40 - 3.92) / nRows))),
      fontFace: FONT, fontSize: 8.2, color: C.ink, valign: 'middle', align: 'center',
      border: { type: 'solid', color: C.line2, pt: 0.5 },
      fill: { color: C.white }, autoPage: false,
    });

    txt(s, '※ 판정이 있는 날짜만 표시 · 최대 파고는 씨텍상황판 시트(없으면 기상청 예보·해상모델) · 과거 구간은 시정 관측값이 없어 이슬점차(℃)로 해무를 추정 · 풍속·돌풍은 Open-Meteo 10m 기준입니다.', {
      x: L, y: 17.55, w: IN, h: 0.75, fontSize: 7.4, color: C.gray, valign: 'top', lineSpacing: 10,
    });
  }

  /* ------------------------------------------------ 다년 비교 전용 슬라이드 */
  function slideMultiSummary(pptx, meta) {
    const { years, page, total, dateStr, docName } = meta;
    const y0 = years[0].year, y1 = years[years.length - 1].year;
    const mSpan = modelSpan(years);
    const p = {
      band: meta.band,
      title: `${y0}~${y1}년 대산 씨텍 포트 클로징 비교`,
      sub: `연도별 Closed 비율과 월별 추이 · 평가 슬롯 기준 · ${mSpan ? mSpan + '은 아카이브(파고 보정 추정)' : ''}`,
    };
    const s = frame(pptx, p, page, total, docName, dateStr);

    const gap = 0.14, cw = (IN - gap * (years.length - 1)) / years.length;
    years.forEach((y, i) => {
      const st = y.st;
      const role = y.role || yearRole(y.year);
      kpiCard(pptx, s, {
        x: L + i * (cw + gap), y: 3.55, w: cw, h: 1.55,
        label: `${y.year}년 (${yearRoleLabel(y.year)})`,
        value: `Closed ${p1(st.closed, st.slots)}%`, unit: '',
        sub: `Open ${st.open} · Closed ${st.closed} / ${st.slots}슬롯`,
        bar: role === 'model' ? C.blue : role === 'measured' ? C.navy3 : C.navy, valueSize: 13.5,
      });
    });

    txt(s, '[그림 1]  월별 Closed 비율 추이 (연도 비교)', {
      x: L, y: 5.25, w: 16, h: 0.40, fontSize: 8.8, bold: true, color: C.navy, valign: 'middle',
    });

    const series = years.map((y, i) => ({
      name: `${y.year}년`,
      labels: y.st.months.map(m => `${m.month}월`),
      values: y.st.months.map(m => Number(p1(m.closed, m.slots))),
    }));
    s.addChart(pptx.ChartType.line, series, {
      x: I(L), y: I(5.65), w: I(IN), h: I(8.45),
      chartColors: ['8A94A0', '5B8DB8', '7AB833', 'D9232E'],
      lineSize: 2.0, lineDataSymbol: 'circle', lineDataSymbolSize: 4,
      showLegend: true, legendPos: 't', legendFontFace: FONT, legendFontSize: 8.6, legendColor: C.ink,
      showValue: false, showSerName: false,
      catAxisLabelFontFace: FONT, catAxisLabelFontSize: 8.4, catAxisLabelColor: C.gray,
      valAxisLabelFontFace: FONT, valAxisLabelFontSize: 7.6, valAxisLabelColor: C.gray,
      valAxisMaxVal: 100, valAxisMinVal: 0, valAxisMajorUnit: 20,
      valGridLine: { style: 'dash', color: 'DDE3EA', size: 0.5 },
      catGridLine: { style: 'none' },
      catAxisLineShow: true, valAxisLineShow: false, catAxisLineColor: C.line,
      border: { pt: 0.5, color: C.line2 },
    });

    const first = years[0].st, last = years[years.length - 1].st;
    const msg = `${years[0].year}년 Closed ${p1(first.closed, first.slots)}% → ${years[years.length - 1].year}년 ${p1(last.closed, last.slots)}%로 `
      + `${p1(last.closed, last.slots) >= p1(first.closed, first.slots) ? '상승' : '하락'}했습니다. `
      + `${years.length}개년 합산 평가 ${n0(meta.totalSt.slots)}슬롯 중 Closed ${n0(meta.totalSt.closed)}슬롯(${p1(meta.totalSt.closed, meta.totalSt.slots)}%)이며, `
      + `가장 폐쇄가 많은 원인은 ${topCauses(meta.totalSt, 1).map(c => `${c.name} ${c.n}슬롯`)[0] || '—'}입니다.`;
    s.addShape(pptx.ShapeType.rect, { x: I(L), y: I(14.25), w: I(IN), h: I(1.70), fill: { color: C.navy2 }, line: { color: C.navy2, width: 0.25 } });
    s.addText([
      { text: '연도 비교 요지', options: { fontFace: FONT, fontSize: 8.8, bold: true, color: 'B9CCE8', breakLine: true } },
      { text: msg, options: { fontFace: FONT, fontSize: 9.2, color: C.white } },
    ], {
      shape: pptx.ShapeType.rect, x: I(L), y: I(14.25), w: I(IN), h: I(1.70),
      fill: { color: C.navy2 }, line: { color: C.navy2, width: 0.25 },
      align: 'left', valign: 'middle', margin: [8, 12, 8, 14], lineSpacing: 13.5,
    });

    txt(s, `※ ${mSpan ? mSpan + '은' : '2023~2025년은'} 「씨텍상황판」 시트가 없어 Open-Meteo 해상모델 파고를 2026년 시트 파고 분포에 분위 보정한 추정값이며, 기상특보·도선예보는 반영되지 않았습니다. `
      + `2026년 이후(2026년 아카이브 포함)는 시트·기상청 예보·해상모델 종합값입니다.`, {
      x: L, y: 16.15, w: IN, h: 2.20, fontSize: 7.6, color: C.gray, valign: 'top', lineSpacing: 10.5,
    });
  }

  function slideMultiCauses(pptx, meta) {
    const { years, page, total, dateStr, docName } = meta;
    const nY = years.length;
    const mSpan = modelSpan(years) || '2023~2025';
    const p = {
      band: meta.band,
      title: '연도별 Closed 원인 비교 — 파고 · 해무 · 강풍 · 복합 · 수동',
      sub: `${nY}개년 합산 폐쇄 ${meta.totalSt.closed}슬롯 기준`,
    };
    const s = frame(pptx, p, page, total, docName, dateStr);
    const causes = api().causes.map(c => ({ ...c, n: meta.totalSt.causes[c.key] || 0 }));

    txt(s, `[그림 2]  ${nY}개년 합산 원인 구성비`, { x: L, y: 3.50, w: 11.2, h: 0.40, fontSize: 8.8, bold: true, color: C.navy, valign: 'middle' });
    if (meta.totalSt.closed > 0) {
      s.addChart(pptx.ChartType.doughnut, [{
        name: 'Closed 원인', labels: causes.map(c => c.name), values: causes.map(c => c.n),
      }], {
        x: I(L), y: I(3.92), w: I(11.2), h: I(9.9),
        holeSize: 52, chartColors: causes.map(c => CAUSE_COLOR[c.key]),
        showLegend: true, legendPos: 'b', legendFontFace: FONT, legendFontSize: 8.4, legendColor: C.ink,
        showValue: false, showPercent: true,
        dataLabelFontFace: FONT, dataLabelFontSize: 8.4, dataLabelColor: C.white, dataLabelPosition: 'ctr',
        border: { pt: 0.5, color: C.line2 },
      });
    }

    txt(s, '[표 1]  연도별 원인별 Closed 슬롯', { x: 12.35, y: 3.50, w: 14.28, h: 0.40, fontSize: 8.8, bold: true, color: C.navy, valign: 'middle' });
    const head = [th('원인')].concat(years.map(y => th(`${y.year}`))).concat([th('합계')]);
    const rows = [head];
    causes.forEach(c => {
      const row = [td(c.name, { bold: true, color: CAUSE_COLOR[c.key], fill: { color: C.white } })];
      years.forEach(y => row.push(td(n0(y.st.causes[c.key]), { color: (y.st.causes[c.key] || 0) ? C.ink : C.gray2 })));
      row.push(td(n0(c.n), { bold: true }));
      rows.push(row);
    });
    const tot = [td('합계', { bold: true, fill: { color: 'E8EDF4' } })];
    years.forEach(y => tot.push(td(n0(y.st.closed), { bold: true, fill: { color: 'E8EDF4' } })));
    tot.push(td(n0(meta.totalSt.closed), { bold: true, fill: { color: 'E8EDF4' } }));
    rows.push(tot);

    const yearColW = (14.28 - 3.10 - 1.90) / Math.max(1, nY);   // 4개년=2.32cm, 5개년=1.856cm
    s.addTable(rows, {
      x: I(12.35), y: I(3.92), w: I(14.28),
      colW: [I(3.10)].concat(Array.from({ length: nY }, () => I(yearColW))).concat([I(1.90)]),
      rowH: Array(rows.length).fill(I(0.74)),
      fontFace: FONT, fontSize: 8.4, color: C.ink, valign: 'middle', align: 'center',
      border: { type: 'solid', color: C.line2, pt: 0.5 }, fill: { color: C.white }, autoPage: false,
    });

    const boxY = 3.92 + 0.74 * rows.length + 0.45;
    s.addShape(pptx.ShapeType.rect, { x: I(12.35), y: I(boxY), w: I(14.28), h: I(14.45 - boxY), fill: { color: C.box }, line: { color: C.line, width: 0.5 } });
    s.addText([
      { text: '해석 포인트', options: { fontFace: FONT, fontSize: 8.6, bold: true, color: C.blue, breakLine: true } },
      { text: '· 파고성 폐쇄는 연도별 편차가 크고(겨울철 한파·풍랑), 해무는 3~7월에 집중됩니다.', options: { fontFace: FONT, fontSize: 8.2, color: C.ink, breakLine: true } },
      { text: `· 모델 보정 아카이브(${mSpan})는 특보·도선 취소가 반영되지 않아 실제보다 Closed 가 적게 잡힐 수 있습니다.` , options: { fontFace: FONT, fontSize: 8.2, color: C.ink, breakLine: true } },
      { text: '· 복합은 파고+강풍(또는 특보·도선)이 겹친 슬롯입니다.', options: { fontFace: FONT, fontSize: 8.2, color: C.ink, breakLine: true } },
      { text: '· 수동은 시트 「종합판정」 M열 수동 판정이 입력된 슬롯만 집계합니다(현재 수동 판정 없음).', options: { fontFace: FONT, fontSize: 8.2, color: C.ink } },
    ], {
      shape: pptx.ShapeType.rect, x: I(12.35), y: I(boxY), w: I(14.28), h: I(14.45 - boxY),
      fill: { color: C.box }, line: { color: C.box, width: 0.25 },
      align: 'left', valign: 'middle', margin: [10, 10, 8, 12], lineSpacing: 13,
    });

    txt(s, '※ 원인 분류: 파고·해무·강풍 중 한 가지만 해당하면 그 원인, 두 가지 이상 겹치면 복합, 시트 「종합판정」 M열 수동판정은 수동.', {
      x: L, y: 14.90, w: IN, h: 0.80, fontSize: 7.6, color: C.gray, valign: 'top', lineSpacing: 10.5,
    });
  }

  function slideMultiTable(pptx, meta) {
    const { years, page, total, dateStr, docName } = meta;
    const p = {
      band: meta.band,
      title: '연도별 요약 — 평가 슬롯 · Open · Closed · 가동률',
      sub: '연도별 원료 수송선 접안 가능성 비교 (Open은 주의 판정 포함)',
    };
    const s = frame(pptx, p, page, total, docName, dateStr);

    const rows = [[
      th('연도'), th('구분'), th('평가일'), th('평가 슬롯'), th('Open'), th('Closed'), th('가동률(%)'), th('폐쇄 일수'), th('주요 Closing 원인'),
    ]];
    years.forEach(y => {
      const st = y.st;
      const role = y.role || yearRole(y.year);
      rows.push([
        td(`${y.year}년`, { bold: true, color: C.navy, fill: { color: C.box } }),
        td(yearRoleLabel(y.year), { fontSize: 7.8, color: role === 'model' ? C.blue : role === 'measured' ? C.navy3 : role === 'forecast' ? C.gray : C.green2 }),
        td(n0(st.days)),
        td(n0(st.slots)),
        td(n0(st.open), { bold: true, color: '2F6B2A' }),
        td(n0(st.closed), { bold: true, color: C.red2 }),
        td(p1(st.open, st.slots), { bold: true }),
        td(n0(st.closedDays)),
        td(topCauses(st, 3).map(c => `${c.name} ${c.n}`).join(' · ') || '—', { align: 'left', fontSize: 8.0, color: C.gray }),
      ]);
    });
    const t = meta.totalSt;
    rows.push([
      td('합계', { bold: true, fill: { color: 'E8EDF4' }, align: 'left' }), td('', { fill: { color: 'E8EDF4' } }),
      td(n0(t.days), { bold: true, fill: { color: 'E8EDF4' } }),
      td(n0(t.slots), { bold: true, fill: { color: 'E8EDF4' } }),
      td(n0(t.open), { bold: true, fill: { color: 'E8EDF4' }, color: '2F6B2A' }),
      td(n0(t.closed), { bold: true, fill: { color: 'E8EDF4' }, color: C.red2 }),
      td(p1(t.open, t.slots), { bold: true, fill: { color: 'E8EDF4' } }),
      td(n0(t.closedDays), { bold: true, fill: { color: 'E8EDF4' } }),
      td('', { fill: { color: 'E8EDF4' } }),
    ]);

    s.addTable(rows, {
      x: I(L), y: I(3.92), w: I(IN),
      colW: [I(2.40), I(2.30), I(2.20), I(2.70), I(2.20), I(2.40), I(2.60), I(2.40), I(6.54)],
      rowH: Array(rows.length).fill(I(0.88)),
      fontFace: FONT, fontSize: 8.6, color: C.ink, valign: 'middle', align: 'center',
      border: { type: 'solid', color: C.line2, pt: 0.5 }, fill: { color: C.white }, autoPage: false,
    });

    const boxY = 3.92 + 0.88 * rows.length + 0.55;
    s.addShape(pptx.ShapeType.rect, { x: I(L), y: I(boxY), w: I(IN), h: I(14.55 - boxY), fill: { color: C.box }, line: { color: C.line, width: 0.5 } });
    s.addText([
      { text: '데이터 기준', options: { fontFace: FONT, fontSize: 8.6, bold: true, color: C.blue, breakLine: true } },
      { text: '· 2026년 이후(실측 기반 · 아카이브 포함): 「씨텍상황판」 시트 파고 + 기상청 서해중부 남쪽 안쪽먼바다 예보 + 해무·바람(Open-Meteo) 종합 판정 · 특보·도선 반영.', options: { fontFace: FONT, fontSize: 8.2, color: C.ink, breakLine: true } },
      { text: `· ${modelSpan(years) || '2023~2025'}년: 시트가 없어 해상모델 파고를 2026년 분포로 보정한 추정값 · 특보·도선 미반영(과소 계상 가능).`, options: { fontFace: FONT, fontSize: 8.2, color: C.ink, breakLine: true } },
      { text: '· Caution(주의)은 운항 가능 판정으로 보아 Open에 포함했습니다. 판정은 참고용이며 실제 결정은 씨텍 부두·도선사 판단을 따릅니다.', options: { fontFace: FONT, fontSize: 8.2, color: C.ink, breakLine: true } },
      { text: '· 가동률(%) = Open 슬롯 ÷ 평가 슬롯. 폐쇄 일수는 하루라도 Closed 판정이 있으면 1일로 셉니다.', options: { fontFace: FONT, fontSize: 8.2, color: C.ink } },
    ], {
      shape: pptx.ShapeType.rect, x: I(L), y: I(boxY), w: I(IN), h: I(14.55 - boxY),
      fill: { color: C.box }, line: { color: C.box, width: 0.25 },
      align: 'left', valign: 'middle', margin: [10, 12, 8, 14], lineSpacing: 13,
    });

    txt(s, `※ ${years.length}개년 연속 비교는 데이터 기준이 다른 구간(실측 기반 2026년~ / 모델 보정 아카이브 ${modelSpan(years) || '2023~2025'}년)을 함께 보여줍니다. 추세 해석 시 이 차이를 감안해 주세요.`, {
      x: L, y: 15.00, w: IN, h: 1.20, fontSize: 7.6, color: C.gray, valign: 'top', lineSpacing: 10.5,
    });
  }

  function niceMax(v) {
    if (!(v > 0)) return 1;
    const steps = [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300];
    for (const s of steps) if (v * 1.08 <= s) return s;
    return Math.ceil((v * 1.1) / 50) * 50;
  }

  /* ------------------------------------------------ 문서 조립 */
  const PAGE_TITLE = {
    summary: '종합 요약', causes: '원인별 비중', monthly: '월별 상세', daily: '일별 상세',
    m_summary: '종합 요약 · 연도 비교', m_causes: '원인별 비중 · 연도 비교', m_table: '연도별 요약',
  };
  const PAGE_GROUP = {
    summary: 'g1', causes: 'g2', monthly: 'g3', daily: 'g3',
    m_summary: 'g1', m_causes: 'g2', m_table: 'g3',
  };

  function numberPages(pages) {
    const gnum = {};
    let gi = 0;
    pages.forEach(p => {
      const g = PAGE_GROUP[p.kind];
      if (!gnum[g]) gnum[g] = ++gi;
    });
    const total = pages.length;
    pages.forEach((p, i) => {
      p.page = i + 1;
      p.total = total;
      const n = gnum[PAGE_GROUP[p.kind]];
      p.band = p.kind === 'daily'
        ? `0${n}  일별 상세 (${p.idx}/${p.chunkTotal})`
        : `0${n}  ${PAGE_TITLE[p.kind]}`;
    });
    return pages;
  }

  function renderPages(pptx, pages, base) {
    pages.forEach(p => {
      const meta = Object.assign({}, base, { band: p.band, page: p.page, total: p.total });
      if (p.kind === 'summary') slideSummary(pptx, meta);
      else if (p.kind === 'causes') slideCauses(pptx, meta);
      else if (p.kind === 'monthly') slideMonthly(pptx, meta);
      else if (p.kind === 'daily') slideDaily(pptx, Object.assign({}, meta, { band: p.band }), p.chunk, p.idx, p.chunkTotal);
      else if (p.kind === 'm_summary') slideMultiSummary(pptx, Object.assign({}, meta, { years: p.years, totalSt: p.totalSt }));
      else if (p.kind === 'm_causes') slideMultiCauses(pptx, Object.assign({}, meta, { years: p.years, totalSt: p.totalSt }));
      else if (p.kind === 'm_table') slideMultiTable(pptx, Object.assign({}, meta, { years: p.years, totalSt: p.totalSt }));
    });
  }

  async function build(opts) {
    const A = api();
    const today = A.today();
    const dateStr = dot(today);

    await loadLib();
    const pptx = new window.PptxGenJS();
    pptx.defineLayout({ name: 'LOTTE_A4L', width: I(CM_W), height: I(CM_H) });
    pptx.layout = 'LOTTE_A4L';
    pptx.author = '롯데케미칼 구매1팀';
    pptx.company = '롯데케미칼';
    pptx.title = '대산 씨텍 포트 클로징 통계';
    pptx.subject = '대산항 씨텍 부두 포트 클로징(Open/Closed) 통계';

    const want = opts.slides || { s1: true, s2: true, s3: true };

    /* ---------- 다년간 비교 ---------- */
    if (opts.mode === 'multi') {
      const years = [];
      const allDays = [];
      for (const y of A.years()) {
        const days = daysOf(await A.loadYear(y), null, today);
        if (!days.length) continue;
        years.push({ year: y, archive: A.isArchive(y), role: yearRole(y), st: A.aggregate(days) });
        allDays.push(...days);
      }
      if (years.length < 2) throw new Error('비교할 연도 데이터가 2개 미만입니다.');
      const totalSt = A.aggregate(allDays);

      const pages = [];
      if (want.s1) pages.push({ kind: 'm_summary' });
      if (want.s2) pages.push({ kind: 'm_causes' });
      if (want.s3) pages.push({ kind: 'm_table' });
      pages.forEach(p => { p.years = years; p.totalSt = totalSt; });
      numberPages(pages);

      const base = {
        docName: `${years[0].year}~${years[years.length - 1].year}년 대산 씨텍 포트 클로징 비교`,
        dateStr, st: totalSt,
      };
      renderPages(pptx, pages, base);

      return {
        pptx,
        fileName: `대산_씨텍_포트클로징_다년비교_${years[0].year}-${years[years.length - 1].year}.pptx`,
        slides: pages.length,
        summary: `${years.length}개년 · ${totalSt.slots}슬롯`,
      };
    }

    /* ---------- 연간 전체 · 월별 선택 ---------- */
    const year = opts.year;
    const data = await A.loadYear(year);
    const monthsSel = opts.mode === 'months' ? (opts.months || []).slice().sort((a, b) => a - b) : null;
    const days = daysOf(data, monthsSel, today);
    if (!days.length) throw new Error('선택한 기간에 판정 데이터가 없습니다.');
    const st = A.aggregate(days);

    const period = `${dot(days[0].date)} ~ ${dot(days[days.length - 1].date)}`;
    const label = monthsSel ? `${year}년 ${monthsSel.join('·')}월` : `${year}년`;
    const docName = `${label} 대산 씨텍 포트 클로징 통계`;
    const yRole = yearRole(year);
    const archiveNote = yRole === 'model'
      ? '※ 이 보고서는 아카이브 구간으로, 「씨텍상황판」 시트가 없어 해상모델 파고를 2026년 시트 분포로 보정한 추정값입니다. 기상특보·도선예보는 반영되지 않았습니다. '
      : yRole === 'measured'
        ? `※ 이 보고서는 ${year}년 아카이브(실측 기반)로, 「씨텍상황판」 시트·기상청 해상예보·해상모델(보완)을 종합한 판정입니다. 기상특보·도선예보도 반영되었습니다. `
        : yRole === 'forecast'
          ? `※ ${year}년은 아직 연도가 시작되지 않아 현재 예보 범위(+7일) 자료만 있습니다. `
          : '';
    const chartMonths = monthsSel ? st.months.filter(m => monthsSel.includes(m.month) && m.slots) : st.months;

    const pages = [];
    if (want.s1) pages.push({ kind: 'summary' });
    if (want.s2) pages.push({ kind: 'causes' });
    if (want.s3 && !monthsSel) pages.push({ kind: 'monthly' });

    if (monthsSel && want.s3 && days.length > 0) {
      const rowsPerPage = 20;
      const dayRows = days.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
      for (let i = 0; i < dayRows.length; i += rowsPerPage) {
        pages.push({ kind: 'daily', chunk: dayRows.slice(i, i + rowsPerPage), idx: Math.floor(i / rowsPerPage) + 1 });
      }
      const dt = pages.filter(p => p.kind === 'daily').length;
      pages.filter(p => p.kind === 'daily').forEach(p => { p.chunkTotal = dt; });
    }
    numberPages(pages);

    const monthLine = monthsSel
      ? monthsSel.map(m => {
        const r = st.months[m - 1];
        return `${m}월 Closed ${r.closed}/${r.slots}슬롯(${p1(r.closed, r.slots)}%)`;
      }).join(' · ')
      : '';
    const base = { st, label, period, archiveNote, chartMonths, docName, dateStr, monthLine, year };
    renderPages(pptx, pages, base);

    return {
      pptx,
      fileName: monthsSel
        ? `대산_씨텍_포트클로징_${year}년${monthsSel.join('_')}월.pptx`
        : `대산_씨텍_포트클로징_통계_${year}년.pptx`,
      slides: pages.length,
      summary: `${label} · ${st.slots}슬롯`,
    };
  }


  /* ------------------------------------------------ UI */
  const UI = {
    mode: 'year',
    year: null,
    months: new Set(),
    slides: { s1: true, s2: true, s3: true },
    busy: false,
    open: false,
    token: 0,
  };

  function A() { return window.SeetecStats; }

  function monthLabel(m) { return `${m}월`; }

  function renderModes() {
    $$('[data-ppt-mode]').forEach(b => {
      const on = b.dataset.pptMode === UI.mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function renderYears() {
    const host = $('#pptYears');
    if (!host) return;
    const cur = A() ? A().currentYear() : 2026;
    const ys = A() ? A().years() : [2023, 2024, 2025, 2026];
    host.innerHTML = ys.map(y =>
      `<button type="button" class="chip y${y === UI.year ? ' on' : ''}" data-ppt-year="${y}">${y}</button>`).join('');
  }

  function renderMonths() {
    const host = $('#pptMonths');
    if (!host) return;
    host.innerHTML = Array.from({ length: 12 }, (_, i) => i + 1).map(m =>
      `<button type="button" class="chip fm${UI.months.has(m) ? ' on' : ''}" data-ppt-month="${m}">${m}월</button>`).join('');
  }

  function renderRows() {
    $('#pptYearRow').hidden = UI.mode === 'multi';
    $('#pptMonthRow').hidden = UI.mode !== 'months';
    $('#pptQuick').hidden = UI.mode !== 'months';
    const multiNote = $('#pptMultiNote');
    if (multiNote) multiNote.hidden = UI.mode !== 'multi';
  }

  function rangeLabel() {
    if (UI.mode === 'year') return `${UI.year}년 1월 ~ 12월 (연간 전체)`;
    if (UI.mode === 'multi') {
      const ys = A() ? A().years() : [2023, 2024, 2025, 2026];
      return `${ys[0]} ~ ${ys[ys.length - 1]}년 다년 비교`;
    }
    const ms = Array.from(UI.months).sort((a, b) => a - b);
    if (!ms.length) return '월을 하나 이상 선택하세요';
    const groups = [];
    let start = ms[0], prev = ms[0];
    for (let i = 1; i <= ms.length; i++) {
      if (ms[i] === prev + 1) { prev = ms[i]; continue; }
      groups.push(start === prev ? `${start}월` : `${start}~${prev}월`);
      start = prev = ms[i];
    }
    return `${UI.year}년 ${groups.join(' · ')}`;
  }

  async function updateNote() {
    const note = $('#pptNote');
    if (!note) return;
    const my = ++UI.token;
    note.textContent = rangeLabel() + ' · 집계 확인 중…';
    try {
      const a = A();
      const today = a.today();
      let days = [];
      if (UI.mode === 'multi') {
        for (const y of a.years()) days = days.concat(daysOf(await a.loadYear(y), null, today));
      } else {
        const months = UI.mode === 'months' ? Array.from(UI.months) : null;
        if (UI.mode === 'months' && !months.length) { note.textContent = '월을 하나 이상 선택하세요'; return; }
        days = daysOf(await a.loadYear(UI.year), months, today);
      }
      if (my !== UI.token) return;
      const st = a.aggregate(days);
      if (!st.slots) { note.textContent = rangeLabel() + ' · 판정 데이터가 없습니다'; return; }
      const roleWarn = UI.mode === 'multi' ? ''
        : a.archKind(UI.year) === 'model' ? ' · <span class="warn">아카이브(파고 보정 추정)</span>'
        : a.archKind(UI.year) === 'measured' ? ' · <span class="warn">아카이브(실측 기반)</span>'
        : a.archKind(UI.year) === 'forecast' ? ' · <span class="warn">예보</span>' : '';
      note.innerHTML = `${rangeLabel()} · 평가 <b>${st.days}일 / ${st.slots}슬롯</b> · `
        + `Open <b>${st.open}</b>(${p1(st.open, st.slots)}%) · Closed <b class="cl">${st.closed}</b>(${p1(st.closed, st.slots)}%)`
        + roleWarn;
    } catch (e) {
      if (my === UI.token) note.textContent = rangeLabel() + ' · ' + e.message;
    }
  }

  function openModal() {
    const w = $('#pptWrap');
    if (!w) return;
    if (!UI.year) UI.year = A() ? A().currentYear() : 2026;
    if (!UI.months.size) UI.months.add(new Date().getMonth() + 1);
    UI.open = true;
    w.hidden = false;
    document.body.classList.add('ppt-lock');
    renderModes(); renderYears(); renderMonths(); renderRows(); updateNote();
  }

  function closeModal() {
    const w = $('#pptWrap');
    if (!w) return;
    UI.open = false;
    w.hidden = true;
    document.body.classList.remove('ppt-lock');
  }

  async function go() {
    if (UI.busy) return;
    const btn = $('#pptGo'), status = $('#pptStatus');
    const months = Array.from(UI.months).sort((a, b) => a - b);
    if (UI.mode === 'months' && !months.length) {
      status.textContent = '월을 하나 이상 선택해 주세요.';
      status.className = 'ppt-status err';
      return;
    }
    if (!UI.slides.s1 && !UI.slides.s2 && !UI.slides.s3) {
      status.textContent = '포함할 슬라이드를 하나 이상 선택해 주세요.';
      status.className = 'ppt-status err';
      return;
    }
    UI.busy = true;
    btn.disabled = true;
    btn.classList.add('busy');
    status.className = 'ppt-status';
    status.textContent = 'PPTX 생성 중… (차트·표를 PowerPoint 네이티브 개체로 넣습니다)';
    try {
      const out = await build({
        mode: UI.mode,
        year: UI.year,
        months,
        slides: { ...UI.slides },
      });
      await out.pptx.writeFile({ fileName: out.fileName });
      status.className = 'ppt-status ok';
      status.innerHTML = `완료 · <b>${out.fileName}</b> (${out.slides}장, ${out.summary}) — 브라우저 다운로드 폴더를 확인하세요.`;
    } catch (e) {
      status.className = 'ppt-status err';
      status.textContent = '생성 실패: ' + (e && e.message ? e.message : e);
      console.error(e);
    } finally {
      UI.busy = false;
      btn.disabled = false;
      btn.classList.remove('busy');
    }
  }

  function wire() {
    const opener = $('#pptOpen');
    if (opener) opener.addEventListener('click', openModal);
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-ppt-close]')) closeModal();
      const mode = e.target.closest('[data-ppt-mode]');
      if (mode) {
        UI.mode = mode.dataset.pptMode;
        if (UI.mode === 'months' && !UI.months.size) UI.months.add(new Date().getMonth() + 1);
        renderModes(); renderRows(); updateNote();
        return;
      }
      const y = e.target.closest('[data-ppt-year]');
      if (y) { UI.year = Number(y.dataset.pptYear); renderYears(); updateNote(); return; }
      const m = e.target.closest('[data-ppt-month]');
      if (m) {
        const mm = Number(m.dataset.pptMonth);
        if (UI.months.has(mm)) UI.months.delete(mm); else UI.months.add(mm);
        renderMonths(); updateNote();
        return;
      }
      const q = e.target.closest('[data-ppt-quick]');
      if (q) {
        const k = q.dataset.pptQuick;
        const now = new Date().getMonth() + 1;
        const cur = A() ? A().currentYear() : 2026;
        UI.months.clear();
        if (k === 'this') UI.months.add(now);
        if (k === 'last3') [now - 2, now - 1, now].forEach(v => { if (v >= 1) UI.months.add(v); });
        if (k === 'h1') [1, 2, 3, 4, 5, 6].forEach(v => UI.months.add(v));
        if (k === 'h2') [7, 8, 9, 10, 11, 12].forEach(v => UI.months.add(v));
        if (k === 'all') [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].forEach(v => UI.months.add(v));
        if (k === 'none') UI.months.clear();
        renderMonths(); updateNote();
        return;
      }
      const sk = e.target.closest('[data-ppt-slide]');
      if (sk) return;
    });
    ['s1', 's2', 's3'].forEach(k => {
      const el = $('#ppt' + k.toUpperCase());
      if (el) el.addEventListener('change', () => { UI.slides[k] = el.checked; });
    });
    const goBtn = $('#pptGo');
    if (goBtn) goBtn.addEventListener('click', go);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && UI.open) closeModal();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();

  window.SeetecPPT = { build, open: openModal, close: closeModal };
})();
