// 两件事：
// 1) 给普通静态托管补 COI 头（线程版 Godot 需要跨源隔离，托管方一般不发这些头）；
// 2) 把拆成 4 段的 index.pck 拼回一个完整响应——GitHub 单文件上限 100 MB，372 MB 的包只能切片放。

const PACK_PARTS = ['index.pck.0', 'index.pck.1', 'index.pck.2', 'index.pck.3'];
const PACK_TOTAL = 390065264;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function assemblePack() {
  const stream = new ReadableStream({
    async start(controller) {
      for (const part of PACK_PARTS) {
        const response = await fetch(new URL(part, self.location).href, { cache: 'no-store' });
        if (!response.ok || response.body === null) {
          controller.error(new Error('pck 分片缺失：' + part));
          return;
        }
        const reader = response.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          controller.enqueue(value);
        }
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(PACK_TOTAL),
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin && url.pathname.endsWith('/index.pck')) {
    event.respondWith(assemblePack());
    return;
  }
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;

  event.respondWith(
    fetch(request).then((response) => {
      const headers = new Headers(response.headers);
      headers.set('Cross-Origin-Opener-Policy', 'same-origin');
      headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: headers,
      });
    }).catch(() => fetch(request))
  );
});
