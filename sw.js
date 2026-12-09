/* 대산 씨텍 포트 클로징 판정 — 경량 서비스 워커
 *
 * 목적: 홈 화면에 추가했을 때 주소창 없는 standalone 앱으로 실행되도록
 *       설치 조건(manifest + 192/512 아이콘 + fetch 핸들러)을 채운다.
 *
 * 전략: 화면(index.html) · 데이터(data/*.json) · CSS/JS는 모두 network-first.
 *       ① 네트워크가 4초 안에 응답하면 그 최신 응답을 그대로 쓰고 캐시를 갱신
 *       ② 실패·지연일 때만 직전 캐시로 폴백 (구버전 캐시 고착 방지)
 *       외부 도메인(MarineTraffic 지도 iframe 등)은 건드리지 않고 그대로 통과.
 */
const VERSION = 'v44';
const CACHE = 'seetec-status-' + VERSION;
const OFFLINE_TIMEOUT = 4000;

const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/style.css?v=44',
  './assets/app.js?v=44',
  './assets/ppt-export.js?v=44',
  './assets/vendor/pptxgen.bundle.js?v=44',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

const OFFLINE_HTML = '<!doctype html><html lang="ko"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1"><title>씨텍 판정 · 오프라인</title>' +
  '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#2c3a4f;color:#eaf2fa;' +
  'font:15px/1.6 system-ui,sans-serif;text-align:center;padding:24px}b{display:block;font-size:17px;margin-bottom:8px}</style>' +
  '</head><body><div><b>지금은 오프라인입니다</b>연결이 돌아오면 자동으로 최신 판정을 불러옵니다.</div></body></html>';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 일부 파일이 없어도 설치는 계속 진행
    await Promise.all(CORE.map((url) =>
      cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith('seetec-status-') && k !== CACHE)
          .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

/* 데이터 JSON은 호출할 때마다 ?v=타임스탬프가 붙으므로 쿼리를 떼고 캐시한다. */
function keyFor(request) {
  const url = new URL(request.url);
  if (url.pathname.indexOf('/data/') !== -1) {
    return new Request(url.origin + url.pathname, { method: 'GET' });
  }
  return request;
}

function timeoutAfter(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

async function networkFirst(request, fallbackPath) {
  const cache = await caches.open(CACHE);
  const key = keyFor(request);
  const network = fetch(request);

  // 늦게 도착한 응답도 캐시에는 반영
  network.then((res) => {
    if (res && res.ok) cache.put(key, res.clone()).catch(() => {});
  }).catch(() => {});

  try {
    const res = await Promise.race([network, timeoutAfter(OFFLINE_TIMEOUT)]);
    if (res && res.ok) return res;
    throw new Error('HTTP ' + (res ? res.status : 'n/a'));
  } catch (err) {
    const hit = (await cache.match(key, { ignoreSearch: true })) ||
                (fallbackPath ? await cache.match(fallbackPath, { ignoreSearch: true }) : null);
    if (hit) return hit;
    if (request.mode === 'navigate') {
      return new Response(OFFLINE_HTML, {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;      // 외부 지도·폰트 등은 통과
  if (url.pathname.endsWith('/sw.js')) return;          // 워커 스크립트는 항상 네트워크

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, './index.html'));
    return;
  }

  event.respondWith(networkFirst(request, null));
});
