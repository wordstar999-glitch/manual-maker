import React, { useState, useEffect } from 'react';
import { RELEASES } from './releases';
import { useBack } from './back';

const assetOf = (html) => html.match(/assets\/index-[\w-]+\.js/)?.[0];

// 서버의 화면이 지금 실행 중인 것과 다르면 새 버전
const hasNewVersion = async () => {
  const mine = assetOf(document.documentElement.innerHTML);
  if (!mine || !navigator.onLine) return false;
  const theirs = assetOf(await (await fetch(`/?chk=${Date.now()}`, { cache: 'no-store' })).text());
  return !!theirs && theirs !== mine;
};

const UpdateNotice = () => {
  const [ready, setReady] = useState(false);
  const [news, setNews] = useState(() => localStorage.getItem('seenNews') !== String(RELEASES[0].ver));
  const close = () => {
    localStorage.setItem('seenNews', String(RELEASES[0].ver));
    setNews(false);
  };
  useBack(news, close);

  // 앱을 열 때, 앱으로 돌아올 때, 30분마다 확인
  useEffect(() => {
    const check = () => {
      if (!document.hidden) hasNewVersion().then(found => found && setReady(true)).catch(() => {});
    };
    check();
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 30 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', check);
      clearInterval(timer);
    };
  }, []);

  return (
    <>
      {ready && (
        <div className="bg-blue-50 border border-blue-300 p-3 rounded-lg flex items-center gap-2">
          <div className="flex-1 font-semibold">새 버전이 있습니다</div>
          <button onClick={() => location.reload()} className="px-4 py-2 bg-blue-600 text-white rounded-lg">지금 적용</button>
        </div>
      )}
      {news && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-6">
          <div className="bg-white rounded-lg p-4 w-full max-w-sm space-y-3">
            <div className="font-bold text-lg">새 버전 안내</div>
            <ul className="list-disc pl-5 text-sm space-y-1">
              {RELEASES[0].notes.map(n => <li key={n}>{n}</li>)}
            </ul>
            <button onClick={close} className="w-full py-3 bg-blue-600 text-white rounded-lg font-bold">확인</button>
          </div>
        </div>
      )}
    </>
  );
};

export default UpdateNotice;
