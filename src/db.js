// 기기 안의 큰 저장 공간(IndexedDB). 사진은 원본 그대로 담는다.
let dbPromise;

const open = () => {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('manualMaker', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('manuals', { keyPath: 'id' });
        req.result.createObjectStore('kv');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
};

const run = async (store, mode, work) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
};

export const putManual = (manual) => run('manuals', 'readwrite', s => s.put(manual));
export const removeManual = (id) => run('manuals', 'readwrite', s => s.delete(id));
export const getDraft = () => run('kv', 'readonly', s => s.get('draft'));
export const putDraft = (draft) => run('kv', 'readwrite', s => s.put(draft, 'draft'));
export const removeDraft = () => run('kv', 'readwrite', s => s.delete('draft'));

// 예전 저장 공간(localStorage)의 매뉴얼을 한 번만 옮긴다. 옛 데이터는 지우지 않는다.
export const loadManuals = async () => {
  const migrated = await run('kv', 'readonly', s => s.get('migrated'));
  if (!migrated) {
    const old = JSON.parse(localStorage.getItem('manualData') || '[]');
    await run('manuals', 'readwrite', s => { old.forEach(m => s.put(m)); });
    await run('kv', 'readwrite', s => s.put(true, 'migrated'));
  }
  if (!await run('kv', 'readonly', s => s.get('migratedDeployed'))) {
    const old = await readDeployedDb();
    if (old.length) await run('manuals', 'readwrite', s => { old.forEach(m => s.put(m)); });
    await run('kv', 'readwrite', s => s.put(true, 'migratedDeployed'));
  }
  return run('manuals', 'readonly', s => s.getAll());
};

// 배포본(manual-maker2)이 쓰던 저장소 'ManualMakerDB'를 읽는다. 지우거나 고치지 않는다.
const readDeployedDb = () => new Promise((resolve, reject) => {
  const req = indexedDB.open('ManualMakerDB');
  // 원래 없던 저장소면 만들지 않고 빠져나온다
  req.onupgradeneeded = () => req.transaction.abort();
  req.onerror = (e) => {
    e.preventDefault();
    if (req.error?.name === 'AbortError') resolve([]);
    else reject(req.error);
  };
  req.onsuccess = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains('manuals')) {
      db.close();
      resolve([]);
      return;
    }
    const all = db.transaction('manuals').objectStore('manuals').getAll();
    all.onsuccess = () => { db.close(); resolve(all.result); };
    all.onerror = () => { db.close(); reject(all.error); };
  };
});
