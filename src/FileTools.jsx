import React, { useState, useEffect } from 'react';
import { useBack } from './back';

// 설치 안내 이벤트는 화면이 뜨기 전에 올 수 있어 미리 받아 둔다
let installPrompt = null;
const listeners = new Set();
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  listeners.forEach(update => update(e));
});

// 파일 백업·복구(배포본과 같은 JSON 형식)와 앱 설치
const FileTools = ({ manuals, onImported }) => {
  const [prompt, setPrompt] = useState(installPrompt);
  const [open, setOpen] = useState(false);
  useBack(open, () => setOpen(false));

  useEffect(() => {
    listeners.add(setPrompt);
    return () => listeners.delete(setPrompt);
  }, []);

  const install = async () => {
    prompt.prompt();
    await prompt.userChoice;
    installPrompt = null;
    setPrompt(null);
  };

  const exportFile = () => {
    const data = manuals.map(({ syncedAt, ...m }) => m);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `manual-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const importFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data) || !data.every(m => m.id && Array.isArray(m.items))) {
        alert('매뉴얼 백업 파일이 아니에요.');
        return;
      }
      const same = data.filter(m => manuals.some(x => x.id === m.id)).length;
      if (same && !confirm(`이미 있는 매뉴얼 ${same}개를 파일의 내용으로 바꿀까요?`)) return;
      for (const { syncedAt, ...manual } of data) await onImported(manual);
      alert(`${data.length}개를 복구했어요.`);
    } catch {
      alert('복구하지 못했어요. 파일과 남은 용량을 확인해 주세요.');
    }
  };

  // 자주 쓰지 않는 파일 백업·복구는 한 단계 안쪽 화면에 둔다
  if (!open) {
    return (
      <div className="space-y-2 text-sm">
        {prompt && (
          <button onClick={install} className="w-full py-2 bg-white border border-blue-600 text-blue-600 rounded-lg">
            홈 화면에 앱 설치
          </button>
        )}
        <button onClick={() => setOpen(true)} className="w-full flex justify-between bg-white rounded-lg shadow p-3">
          <span>고급 설정</span><span className="text-gray-400">›</span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-20 bg-gray-50 overflow-auto p-3 space-y-3 text-sm">
      <button onClick={() => setOpen(false)} className="text-blue-600">← 설정으로</button>
      <div className="bg-white rounded-lg shadow p-3 space-y-2">
        <div className="font-semibold">파일 백업·복구</div>
        <div className="text-gray-500">드라이브를 쓸 수 없을 때만 사용하세요.</div>
        <div className="flex gap-2">
          <button onClick={exportFile} className="flex-1 py-2 bg-gray-200 rounded-lg">파일로 백업</button>
          <label className="flex-1 py-2 bg-gray-200 rounded-lg text-center cursor-pointer">
            파일에서 복구
            <input type="file" accept=".json,application/json" onChange={importFile} className="hidden" />
          </label>
        </div>
      </div>
    </div>
  );
};

export default FileTools;
