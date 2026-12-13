import React, { useState, useEffect } from 'react';
import { loadGoogle, isConnected, connect, backup, restore, needsBackup, usagePercent } from './drive';

let running = false;

const DrivePanel = ({ manuals, loading, compact, onBackedUp, onRestored }) => {
  const [connected, setConnected] = useState(isConnected());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [percent, setPercent] = useState(null);
  const waiting = manuals.filter(needsBackup).length;

  useEffect(() => { loadGoogle(); }, []);

  const work = async (job) => {
    if (running) return;
    running = true;
    setBusy(true);
    try {
      setPercent(await usagePercent());
      await job();
    } catch (e) {
      setMessage(e.message || '드라이브 연결에 실패했어요.');
    } finally {
      setConnected(isConnected());
      running = false;
      setBusy(false);
    }
  };

  const runBackup = () => work(async () => {
    setMessage('백업 중... 창을 닫지 마세요.');
    const count = await backup(manuals, onBackedUp);
    setMessage(count ? `${count}개를 백업했어요.` : '모두 백업되어 있어요.');
  });

  const runRestore = () => work(async () => {
    setMessage('불러오는 중...');
    const count = await restore(manuals, onRestored);
    setMessage(count ? `${count}개를 불러왔어요.` : '새로 불러올 것이 없어요.');
  });

  // 연결되어 있으면 앱을 열 때와 저장한 뒤에 자동으로 백업
  useEffect(() => {
    if (loading || !isConnected()) return;
    if (waiting) runBackup();
    else usagePercent().then(setPercent).catch(() => {});
  }, [loading]);

  const login = async () => {
    try {
      await connect();
    } catch (e) {
      setMessage(e.message);
      return;
    }
    setConnected(true);
    runBackup();
  };

  return (
    <div className="space-y-2">
      {percent >= 80 && (
        <div className={`p-3 rounded-lg text-sm ${percent >= 95 ? 'bg-red-600 text-white font-bold' : 'bg-orange-100 text-orange-900'}`}>
          드라이브 용량이 {percent}% 찼어요. Gmail, 구글 포토도 영향을 받을 수 있으니 정리해 주세요.
        </div>
      )}
      {!compact && (
      <div className="bg-white rounded-lg shadow p-3 space-y-2">
        <div className="font-semibold text-sm">구글 드라이브</div>
        {connected ? (
          <div className="flex gap-2 text-sm">
            <button disabled={busy} onClick={runBackup} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg">
              ☁ 백업{waiting > 0 && ` (${waiting})`}
            </button>
            <button disabled={busy} onClick={runRestore} className="px-3 py-1.5 bg-gray-200 rounded-lg">
              ☁ 불러오기
            </button>
          </div>
        ) : (
          <button onClick={login} className="block px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg">
            구글 드라이브 연결{waiting > 0 && ` (백업 안 됨 ${waiting}개)`}
          </button>
        )}
        {message && <div className="text-sm text-gray-600">{message}</div>}
      </div>
      )}
    </div>
  );
};

export default DrivePanel;
