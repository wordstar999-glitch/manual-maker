// 구글 드라이브 백업. 앱이 만든 파일만 볼 수 있는 권한(drive.file)을 쓴다.
// 클라이언트 ID는 다른 앱들과 함께 쓰는 공개 값이다.
const CLIENT_ID = '278543681646-h2s3f1fibftpo7fv6ug125ts8bdkml0v.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_NAME = '매뉴얼메이커';
const TOKEN_KEY = 'driveToken';

let tokenClient;
let pending;

// 로그인 창이 차단되지 않도록 구글 스크립트를 미리 불러 둔다
export const loadGoogle = () => {
  if (document.getElementById('gsi')) return;
  const script = document.createElement('script');
  script.id = 'gsi';
  script.src = 'https://accounts.google.com/gsi/client';
  script.async = true;
  script.onerror = () => script.remove();
  document.head.appendChild(script);
};

const savedToken = () => {
  const saved = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
  return saved && saved.expires > Date.now() ? saved.token : null;
};

export const isConnected = () => !!savedToken();

export const connect = () => new Promise((resolve, reject) => {
  if (!window.google?.accounts) {
    loadGoogle();
    reject(new Error('구글 연결 준비 중이에요. 잠시 뒤 다시 눌러 주세요.'));
    return;
  }
  pending = { resolve, reject };
  tokenClient ??= window.google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: SCOPE,
    // 같은 클라이언트를 쓰는 다른 앱에 허용했던 권한(유튜브 등)이 섞이지 않게
    include_granted_scopes: false,
    callback: (res) => {
      if (res.error) return pending.reject(new Error('구글 로그인이 취소되었어요.'));
      localStorage.setItem('driveUsed', '1');
      localStorage.setItem(TOKEN_KEY, JSON.stringify({
        token: res.access_token,
        expires: Date.now() + (res.expires_in - 60) * 1000
      }));
      pending.resolve();
    },
    error_callback: () => pending.reject(new Error('구글 로그인 창이 닫혔거나 차단되었어요.'))
  });
  // 이미 허용한 적이 있으면 동의 화면 없이 잠깐 창만 열렸다 닫힌다
  tokenClient.requestAccessToken(localStorage.getItem('driveUsed') ? { prompt: '' } : {});
});

// 한 번 연결했던 사용자는 로그인이 만료되었으면 다시 잇는다. 실패해도 넘어간다
export const reconnectIfNeeded = () =>
  localStorage.getItem('driveUsed') && !isConnected() && navigator.onLine
    ? connect().catch(() => {})
    : Promise.resolve();

const request = async (url, options = {}) => {
  const token = savedToken();
  if (!token) throw new Error('구글에 다시 로그인해 주세요.');
  const res = await fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } });
  if (res.ok) return res;
  if (res.status === 401) {
    localStorage.removeItem(TOKEN_KEY);
    throw new Error('구글에 다시 로그인해 주세요.');
  }
  const body = await res.text();
  if (body.includes('storageQuotaExceeded')) throw new Error('드라이브 용량이 부족해 백업하지 못했어요.');
  throw new Error(`드라이브 연결에 실패했어요. (${res.status})`);
};

const list = async (q) => {
  const files = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      q,
      fields: 'nextPageToken,files(id,name,appProperties)',
      pageSize: '100',
      pageToken
    });
    const data = await (await request(`${API}/files?${params}`)).json();
    files.push(...data.files);
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return files;
};

// 폴더는 이름이 아니라 표식으로 찾는다 (다른 위치로 옮기거나 이름을 바꿔도 된다)
const folderId = async () => {
  const found = await list("mimeType='application/vnd.google-apps.folder' and trashed=false and appProperties has { key='app' and value='manual-maker' }");
  if (found.length) return found[0].id;
  const res = await request(`${API}/files`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      appProperties: { app: 'manual-maker' }
    })
  });
  return (await res.json()).id;
};

const remoteFiles = async (folder) => list(`'${folder}' in parents and trashed=false`);

const versionOf = (manual) => manual.updatedAt ?? manual.id;

const upload = async (folder, manual, fileId) => {
  const metadata = {
    name: `${(manual.groupTitle || '제목 없음').replace(/[\\/]/g, '_')} (${manual.id}).json`,
    appProperties: { manualId: String(manual.id), updatedAt: String(versionOf(manual)) },
    ...(fileId ? {} : { parents: [folder] })
  };
  const { syncedAt, ...data } = manual;
  const start = await request(`${UPLOAD}/files${fileId ? `/${fileId}` : ''}?uploadType=resumable`, {
    method: fileId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata)
  });
  await request(start.headers.get('Location'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
};

export const needsBackup = (manual) => manual.syncedAt !== versionOf(manual);

// 아직 백업 안 된 것을 올린다. 다른 기기에서 고친 파일은 덮어쓰지 않고 새 파일로 올린다.
export const backup = async (manuals, onDone) => {
  const targets = manuals.filter(needsBackup);
  if (!targets.length) return 0;
  const folder = await folderId();
  const files = await remoteFiles(folder);
  for (const manual of targets) {
    const file = files.find(f => f.appProperties?.manualId === String(manual.id));
    const remote = file && Number(file.appProperties.updatedAt);
    let result = manual;
    if (file && remote !== versionOf(manual) && remote !== manual.syncedAt) {
      result = { ...manual, id: Date.now(), groupTitle: `${manual.groupTitle} (이 기기에서 수정)` };
      await upload(folder, result);
    } else {
      await upload(folder, manual, file?.id);
    }
    await onDone(manual.id, { ...result, syncedAt: versionOf(result) });
  }
  return targets.length;
};

// 드라이브에만 있는 것과 더 바뀐 것을 가져온다. 양쪽 다 고쳤으면 둘 다 남긴다.
export const restore = async (manuals, onLoad) => {
  const files = await remoteFiles(await folderId());
  let count = 0;
  for (const file of files) {
    const id = Number(file.appProperties?.manualId);
    if (!id) continue;
    const remote = Number(file.appProperties.updatedAt);
    const local = manuals.find(m => m.id === id);
    if (local && (remote === versionOf(local) || remote === local.syncedAt)) continue;
    const data = await (await request(`${API}/files/${file.id}?alt=media`)).json();
    // 이 기기에서도 고쳤으면, 기기 것은 새 번호의 사본으로 남긴다
    if (local && needsBackup(local)) {
      const copyId = Date.now() + count;
      const { syncedAt, ...mine } = local;
      await onLoad({ ...mine, id: copyId, updatedAt: copyId, groupTitle: `${local.groupTitle} (이 기기에서 수정)` });
    }
    await onLoad({ ...data, id, updatedAt: remote, syncedAt: remote });
    count++;
  }
  return count;
};

// 드라이브 사용률(%). 무제한 계정이면 null
export const usagePercent = async () => {
  const { storageQuota } = await (await request(`${API}/about?fields=storageQuota`)).json();
  if (!storageQuota.limit) return null;
  return Math.floor(Number(storageQuota.usage) / Number(storageQuota.limit) * 100);
};
