// 새 버전이 바로 보이도록 인터넷을 먼저 쓰고, 끊겼을 때만 저장해 둔 화면을 쓴다
const CACHE_NAME = 'manual-maker-v2';
const SHARE_CACHE = 'manual-maker-share';

// 갤러리에서 공유한 사진을 잠시 담아 두고 앱 화면으로 보낸다
const receiveShare = async (request) => {
  const form = await request.formData();
  await caches.delete(SHARE_CACHE);
  const cache = await caches.open(SHARE_CACHE);
  const files = form.getAll('photos');
  for (let i = 0; i < files.length; i++) {
    await cache.put(`/shared/${i}`, new Response(files[i], {
      headers: {
        'Content-Type': files[i].type,
        'X-Name': encodeURIComponent(files[i].name),
        'X-Modified': String(files[i].lastModified)
      }
    }));
  }
  return Response.redirect('/?shared=1', 303);
};

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME && k !== SHARE_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method === 'POST' && new URL(request.url).pathname === '/share') {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
