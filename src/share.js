// 갤러리에서 '공유'로 받은 사진을 꺼낸다 (public/sw.js가 담아 둔 것). 한 번 꺼내면 지운다
let pending;

const take = async () => {
  if (!new URLSearchParams(location.search).has('shared')) return [];
  history.replaceState(history.state, '', location.pathname);
  const cache = await caches.open('manual-maker-share');
  const keys = await cache.keys();
  keys.sort((a, b) => Number(a.url.split('/').pop()) - Number(b.url.split('/').pop()));
  const files = [];
  for (const key of keys) {
    const res = await cache.match(key);
    files.push(new File([await res.blob()], decodeURIComponent(res.headers.get('X-Name')), {
      type: res.headers.get('Content-Type'),
      lastModified: Number(res.headers.get('X-Modified'))
    }));
  }
  await caches.delete('manual-maker-share');
  return files;
};

// 화면이 두 번 그려져도(개발 모드) 사진은 한 번만 전달한다
export const takeSharedFiles = () => {
  if (pending) return Promise.resolve([]);
  pending = take();
  return pending;
};
