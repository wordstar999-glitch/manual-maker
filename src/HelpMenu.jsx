import React, { useState, useEffect, useRef } from 'react';
import { useBack } from './back';
import { RELEASES } from './releases';

// 좌측 상단 삼선 메뉴. 펼침 항목은 하나만 열린다
const SECTIONS = [
  ['사진 가져오기', [
    '캡처·촬영한 순서(오래된 것부터)로 들어옵니다.',
    '갤러리에서 사진을 고르고 공유 → Manual 로도 보낼 수 있습니다(안드로이드, 앱 설치 필요).',
  ]],
  ['저장', [
    '골라내기의 ✂ 버튼은 앞부분을 다른 이름으로 저장합니다.',
    '중간 부분은 첫 장과 끝 장의 ○ → 사이 모두 고르기 → 다른 이름으로 저장.',
    '제목을 비우고 저장하면 순번이 붙습니다.',
    '← 나가기를 누르면 자동으로 임시 저장됩니다. 목록의 이어서 쓰기로 다시 엽니다.',
  ]],
  ['화면 조작', [
    '왼쪽·위로 밀면 다음, 오른쪽·아래로 밀면 이전.',
    '사진을 두 번 두드리거나 두 손가락으로 벌리면 확대.',
    '저장한 매뉴얼은 제목 칸(⋯)을 누르면 뒤로·편집·삭제가 나옵니다.',
    '크게 보기에서 한 번 두드리면 번호와 설명, 폰의 뒤로 버튼을 누르면 가로 고정·닫기 버튼이 나타납니다.',
    '가로 고정을 누르면 폰을 세워 들어도 가로 화면으로 보입니다.',
    '도움말에서 두 손가락을 위아래로 벌리면 줄 간격이 넓어집니다.',
  ]],
  ['백업', [
    '설정에서 구글 드라이브를 연결하면 매뉴얼메이커 폴더에 자동 백업됩니다. 다른 기기에서는 불러오기를 누릅니다.',
    '드라이브 없이 백업하려면 설정 → 고급 설정.',
  ]],
];

// 두 손가락을 위아래로 벌리거나 오므리면 줄 간격만 바뀐다 (사주 앱·올노트와 같은 방식)
const usePinchLine = (open) => {
  const ref = useRef(null);
  const [line, setLine] = useState(() => Number(localStorage.getItem('helpLine')) || 1.5);
  const [badge, setBadge] = useState(false);
  const lineRef = useRef(line);

  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    let from = null;
    let timer;
    const gap = (e, key) => Math.abs(e.touches[0][key] - e.touches[1][key]);
    const start = (e) => {
      if (e.touches.length === 2) from = { y: gap(e, 'clientY'), x: gap(e, 'clientX'), line: lineRef.current, on: false };
    };
    const move = (e) => {
      if (!from || e.touches.length !== 2) return;
      e.preventDefault(); // 화면 전체가 커지지 않게
      const delta = gap(e, 'clientY') - from.y;
      if (!from.on) {
        // 가로 움직임이 더 크면 무시
        if (Math.abs(delta) < 20 || Math.abs(delta) <= Math.abs(gap(e, 'clientX') - from.x)) return;
        from.on = true;
      }
      lineRef.current = Math.min(2.2, Math.max(1, from.line + delta / (window.innerHeight * 0.5) * 1.2));
      setLine(lineRef.current);
      clearTimeout(timer);
      setBadge(true);
    };
    const end = () => {
      if (!from) return;
      from = null;
      localStorage.setItem('helpLine', lineRef.current.toFixed(2));
      timer = setTimeout(() => setBadge(false), 1000);
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      clearTimeout(timer);
      setBadge(false);
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [open]);

  return [ref, line, badge];
};

const HelpMenu = () => {
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState(null);
  useBack(open, () => setOpen(false));
  const [panel, line, badge] = usePinchLine(open);
  const pad = { paddingTop: `${line * 0.67}rem`, paddingBottom: `${line * 0.67}rem`, lineHeight: line };

  return (
    <>
      <button onClick={() => setOpen(true)} className="px-2 -ml-2 text-2xl leading-none" aria-label="메뉴">☰</button>
      {open && (
        <div className="fixed inset-0 z-50 bg-black/40" onClick={() => setOpen(false)}>
          <div ref={panel} className="h-full w-4/5 max-w-sm bg-white overflow-y-auto overflow-x-hidden" style={{ touchAction: 'pan-y' }} onClick={e => e.stopPropagation()}>
            {badge && <div className="fixed top-3 left-1/4 z-10 bg-black/80 text-white text-xs px-3 py-1 rounded-full pointer-events-none">줄간격 {line.toFixed(1)}</div>}
            <div className="flex justify-between items-center p-4">
              <div className="font-bold text-lg">도움말</div>
              <button onClick={() => setOpen(false)} className="px-2 text-gray-500" aria-label="닫기">✕</button>
            </div>
            {SECTIONS.map(([title, lines]) => (
              <div key={title} className="border-t">
                <button onClick={() => setSection(section === title ? null : title)} className="w-full flex justify-between px-4 font-semibold text-left" style={pad}>
                  <span>{title}</span><span className="text-gray-400">{section === title ? '▲' : '▼'}</span>
                </button>
                {section === title && (
                  <div className="px-4 pb-4 space-y-2 text-sm text-gray-700">
                    {lines.map(text => <p key={text} style={{ lineHeight: line }}>{text}</p>)}
                  </div>
                )}
              </div>
            ))}
            <div className="border-t">
              <button onClick={() => setSection(section === '새 소식' ? null : '새 소식')} className="w-full flex justify-between px-4 font-semibold text-left" style={pad}>
                <span>새 소식</span><span className="text-gray-400">{section === '새 소식' ? '▲' : '▼'}</span>
              </button>
              {section === '새 소식' && (
                <div className="px-4 pb-4 space-y-2 text-sm text-gray-700">
                  {RELEASES.map(r => (
                    <div key={r.ver}>
                      <div className="font-semibold">{r.date}</div>
                      {r.notes.map(n => <p key={n} style={{ lineHeight: line }}>· {n}</p>)}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="border-t p-4 text-xs text-gray-500">버전 {__BUILD__}</div>
          </div>
        </div>
      )}
    </>
  );
};

export default HelpMenu;
