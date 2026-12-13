import React, { useState, useEffect } from 'react';
import { ZoomImage } from './gestures';
import { useBack } from './back';
import { DraftInput } from './TitleList';

// ① 골라내기(전체 보기, 삭제) → ② 순서 바꾸기
const OrderScreen = ({ images, onSetImages, onReorder, onAdd, onNext, onFinish, onSplit, onCancel, groupTitle, onGroupTitle }) => {
  const [mode, setMode] = useState('pick');
  const [selected, setSelected] = useState(() => new Set());
  const [history, setHistory] = useState([]); // 삭제 되돌리기
  const [viewIndex, setViewIndex] = useState(null);
  const [bars, setBars] = useState(true); // 크게 볼 때 두드리면 버튼을 숨김
  const [dragIndex, setDragIndex] = useState(null);
  const [picker, setPicker] = useState(null); // 번호를 버튼으로 고르는 창 { title, max, current, onPick }

  const remove = (ids) => {
    const rest = images.filter(img => !ids.has(img.id));
    if (!rest.length) {
      alert('사진을 모두 지울 수는 없어요. 그만두려면 ← 나가기를 누르세요.');
      return;
    }
    setHistory([...history, images]);
    setSelected(new Set([...selected].filter(id => !ids.has(id))));
    if (viewIndex !== null) setViewIndex(Math.min(viewIndex, rest.length - 1));
    onSetImages(rest);
  };

  const undo = () => {
    onSetImages(history[history.length - 1]);
    setHistory(history.slice(0, -1));
  };

  const toggle = (id) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  };

  const split = () => setPicker({
    title: '1번부터 몇 번까지 따로 저장할까요?',
    max: images.length - 1,
    onPick: (count) => saveApart(new Set(images.slice(0, count).map(img => img.id)), `1~${count}번`),
  });

  const saveApart = async (ids, label) => {
    if (ids.size >= images.length) {
      alert('모두 고르면 나눌 수 없어요. 전체는 ‘저장’을 누르세요.');
      return;
    }
    const name = prompt(`${label}을 저장할 이름`);
    if (!name?.trim()) return;
    if (await onSplit(ids, name.trim())) {
      setSelected(new Set());
      setHistory([]); // 되돌리면 따로 저장한 사진이 겹치므로 비운다
      window.scrollTo(0, 0);
    }
  };

  // 고른 여러 장을 지금 순서 그대로 한꺼번에 옮기기
  const moveSelected = () => {
    const moving = images.filter(img => selected.has(img.id));
    const rest = images.filter(img => !selected.has(img.id));
    setPicker({
      title: `고른 ${moving.length}장을 몇 번부터 놓을까요?`,
      max: rest.length + 1,
      onPick: (to) => {
        onSetImages([...rest.slice(0, to - 1), ...moving, ...rest.slice(to - 1)]);
        setSelected(new Set());
      },
    });
  };

  // 고른 사진을 한 칸씩 올리거나 내리고, 화면이 그 사진을 따라간다
  const [follow, setFollow] = useState(0);
  const stepSelected = (dir) => {
    const next = [...images];
    const order = next.map((_, i) => i);
    if (dir > 0) order.reverse();
    for (const i of order) {
      const to = i + dir;
      if (to < 0 || to >= next.length) continue;
      if (selected.has(next[i].id) && !selected.has(next[to].id)) [next[i], next[to]] = [next[to], next[i]];
    }
    onSetImages(next);
    setFollow(f => f + 1);
  };
  useEffect(() => {
    if (follow) document.querySelector('[data-picked]')?.scrollIntoView({ block: 'center' });
  }, [follow]);

  // 번호를 눌러 한 번에 옮기기
  const moveTo = (idx) => {
    if (selected.size > 1 && selected.has(images[idx].id)) return moveSelected();
    setPicker({
      title: `${idx + 1}번 사진을 몇 번으로 옮길까요?`,
      max: images.length,
      current: idx + 1,
      onPick: (to) => {
        if (to - 1 !== idx) onReorder(idx, to - 1);
        setViewIndex(v => v === null ? null : to - 1); // 크게 보던 중이면 옮긴 사진을 계속 본다
      },
    });
  };

  // 고른 것 중 처음과 끝 사이
  const picked = images.map((img, idx) => selected.has(img.id) ? idx : -1).filter(i => i >= 0);
  const first = picked[0];
  const last = picked[picked.length - 1];
  const hasGap = picked.length > 1 && last - first + 1 > picked.length;
  const fillRange = () => setSelected(new Set(images.slice(first, last + 1).map(img => img.id)));

  const viewing = viewIndex !== null && images[viewIndex];
  useBack(viewIndex !== null, () => setViewIndex(null));
  useBack(picker !== null, () => setPicker(null));
  const choose = (n) => {
    setPicker(null);
    picker.onPick(n);
  };
  // 크게 볼 때 가로 화면으로 잠그기 (설치한 앱에서 동작)
  // TODO(verify:V17) 폰에서 가로 보기와 옮기기 버튼 배치 확인
  const [wideView, setWideView] = useState(false);
  // 순서 옮기기: 선택한 화면과 바로 옆 화면 두 장만 크게 보며 ▲▼로 옮긴다
  const [placing, setPlacing] = useState(null); // { id: 옮기는 사진, dir: 마지막으로 누른 방향 }
  const movingIdx = placing ? images.findIndex(img => img.id === placing.id) : -1;
  // 위로 옮길 때는 [앞 화면][선택], 아래로 옮길 때는 [선택][뒤 화면]. 끝에 닿으면 있는 쪽을 보여준다
  const showAfter = movingIdx === 0 || (placing?.dir > 0 && movingIdx < images.length - 1);
  const pair = movingIdx < 0 ? [] : showAfter ? [movingIdx, movingIdx + 1] : [movingIdx - 1, movingIdx];
  const openPlace = (idx) => {
    if (images.length < 2) return setViewIndex(idx);
    setPlacing({ id: images[idx].id, dir: -1 });
  };
  const step = (dir) => {
    const to = movingIdx + dir;
    if (to < 0 || to >= images.length) return;
    onReorder(movingIdx, to);
    setPlacing({ ...placing, dir });
  };
  const closePlace = () => {
    const id = placing.id;
    setPlacing(null);
    setTimeout(() => document.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'center' }), 100);
  };
  useBack(placing !== null, closePlace);
  const isOpen = viewIndex !== null || placing !== null;
  useEffect(() => {
    if (!isOpen || !wideView) return;
    Promise.resolve(screen.orientation?.lock?.('landscape-primary')).catch(() => {});
    return () => { try { screen.orientation?.unlock?.(); } catch { /* 지원하지 않는 기기 */ } };
  }, [isOpen, wideView]);
  const showNext = () => setViewIndex(Math.min(images.length - 1, viewIndex + 1));
  const showPrev = () => setViewIndex(Math.max(0, viewIndex - 1));
  const toolClass = 'flex-1 py-2 rounded-lg border border-blue-600 text-blue-600 bg-white';
  const tabClass = (name) =>
    `flex-1 py-2 rounded-lg ${mode === name ? 'bg-blue-600 text-white font-bold' : 'bg-gray-200'}`;

  return (
    <div className="min-h-screen bg-gray-50 pb-6">
      <div className="sticky top-0 z-10 bg-white shadow-sm px-3 py-2 space-y-2">
        <div className="flex justify-between items-center">
          <button onClick={onCancel} className="text-blue-600">← 나가기</button>
          <div className="font-bold">사진 {images.length}장</div>
          <button onClick={onFinish} className="px-4 py-1 bg-blue-600 text-white rounded-lg font-bold">저장</button>
        </div>
        <div className="flex gap-2 text-sm">
          <button onClick={() => setMode('pick')} className={tabClass('pick')}>① 골라내기</button>
          <button onClick={() => setMode('sort')} className={tabClass('sort')}>② 순서 바꾸기</button>
        </div>
        <div className="flex gap-2 text-sm">
          <button onClick={onNext} className={`${toolClass} font-bold`}>항목별 수정</button>
          <label className={`${toolClass} text-center cursor-pointer`}>
            + 사진 추가
            <input type="file" accept="image/*" multiple onChange={onAdd} className="hidden" />
          </label>
          {images.length > 1 && <button onClick={split} className={toolClass}>✂ 앞부분 저장</button>}
        </div>
        {mode === 'sort' && selected.size > 0 && selected.size < images.length && (
          <div className="flex gap-2">
            <button onClick={() => stepSelected(-1)} className="flex-1 py-3 rounded-lg bg-blue-600 text-white font-bold">▲ 위로</button>
            <button onClick={() => stepSelected(1)} className="flex-1 py-3 rounded-lg bg-blue-600 text-white font-bold">▼ 아래로</button>
          </div>
        )}
        {selected.size > 0 && (
          <div className="flex gap-2 text-sm">
            {selected.size < images.length && <button onClick={moveSelected} className={toolClass}>고른 {selected.size}장 옮기기</button>}
            <button onClick={() => saveApart(selected, `고른 ${selected.size}장`)} className={toolClass}>따로 저장</button>
            <button
              onClick={() => confirm(`고른 ${selected.size}장을 뺄까요?`) && remove(selected)}
              className="flex-1 py-2 rounded-lg bg-red-600 text-white font-bold"
            >삭제</button>
          </div>
        )}
        {(hasGap || history.length > 0 || mode === 'sort') && (
          <div className="flex gap-2 text-sm">
            {hasGap && <button onClick={fillRange} className={toolClass}>{first + 1}~{last + 1}번 모두 고르기</button>}
            {mode === 'sort' && <button onClick={() => onSetImages([...images].reverse())} className={toolClass}>⇅ 순서 뒤집기</button>}
            {history.length > 0 && <button onClick={undo} className={toolClass}>↩ 삭제 되돌리기</button>}
          </div>
        )}
      </div>

      <div className="px-3 pt-3">
        <label className="block text-sm font-medium mb-1">전체 제목</label>
        <DraftInput value={groupTitle} onCommit={onGroupTitle} placeholder="비워 두면 오늘 날짜로 저장" className="w-full px-3 py-2 border rounded-lg" />
      </div>

      {mode === 'pick' ? (
        <>
          <div className="px-3 pt-2 text-xs text-gray-500">사진을 누르면 크게 보여요. 지울 사진은 ○를 눌러 고르세요.</div>
          <div className="grid grid-cols-3 md:grid-cols-6 gap-2 p-3">
            {images.map((img, idx) => (
              <div key={img.id} className={`relative rounded-lg bg-white shadow overflow-hidden ${selected.has(img.id) ? 'ring-4 ring-red-500' : ''}`}>
                <img
                  src={img.data}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onClick={() => setViewIndex(idx)}
                  className="w-full aspect-square object-contain"
                />
                <span className="absolute bottom-1 left-1 bg-black/70 text-white text-xs rounded px-1.5">{idx + 1}</span>
                <button
                  onClick={() => toggle(img.id)}
                  aria-label={`${idx + 1}번 사진 선택`}
                  className={`absolute top-1 right-1 w-9 h-9 rounded-full border-2 border-white shadow ${selected.has(img.id) ? 'bg-red-600 text-white' : 'bg-black/40 text-transparent'}`}
                >✓</button>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-2 p-3">
          <div className="text-xs text-gray-500">○로 고른 뒤 위의 ▲▼를 계속 누르면 그 사진이 따라 움직여요. 사진을 누르면 옆 화면을 보면서 ▲▼로 옮길 수 있어요.</div>
          {images.map((img, idx) => (
            <div
              key={img.id}
              draggable
              onDragStart={() => setDragIndex(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null) {
                  onReorder(dragIndex, idx);
                  setDragIndex(null);
                }
              }}
              data-id={img.id}
              data-picked={selected.has(img.id) ? '' : undefined}
              className={`p-2 rounded-lg shadow flex items-center gap-3 cursor-move ${selected.has(img.id) ? 'bg-blue-100 ring-2 ring-blue-600' : 'bg-white'}`}
            >
              <button onClick={() => moveTo(idx)} aria-label={`${idx + 1}번 사진 옮길 번호 입력`} className="font-bold text-lg w-12 h-12 shrink-0 rounded-lg border-2 border-blue-600 text-blue-600">{idx + 1}</button>
              <img src={img.data} alt="" loading="lazy" decoding="async" onClick={() => openPlace(idx)} className="w-24 h-24 object-contain rounded bg-gray-100" />
              <button
                onClick={() => toggle(img.id)}
                aria-label={`${idx + 1}번 사진 선택`}
                className={`ml-auto w-9 h-9 shrink-0 rounded-full border-2 ${selected.has(img.id) ? 'bg-red-600 border-red-600 text-white' : 'border-gray-400 text-transparent'}`}
              >✓</button>
              <div className="flex flex-col gap-1">
                <button onClick={() => idx > 0 && onReorder(idx, idx - 1)} aria-label="위로" className={`w-12 h-9 rounded bg-gray-100 ${idx === 0 ? 'text-gray-300' : ''}`}>▲</button>
                <button onClick={() => idx < images.length - 1 && onReorder(idx, idx + 1)} aria-label="아래로" className={`w-12 h-9 rounded bg-gray-100 ${idx === images.length - 1 ? 'text-gray-300' : ''}`}>▼</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {picker && (
        <div className="fixed inset-0 z-30 bg-black/50 flex items-end" onClick={() => setPicker(null)}>
          <div className="w-full max-h-[80vh] bg-white rounded-t-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center p-3 border-b">
              <div className="font-bold">{picker.title}</div>
              <button onClick={() => setPicker(null)} className="px-3 py-2 bg-gray-200 rounded-lg shrink-0">취소</button>
            </div>
            <div className="grid grid-cols-5 md:grid-cols-10 gap-2 p-3 overflow-y-auto">
              {Array.from({ length: picker.max }, (_, i) => i + 1).map(n => (
                <button
                  key={n}
                  disabled={n === picker.current}
                  onClick={() => choose(n)}
                  className={`py-3 text-lg rounded-lg ${n === picker.current ? 'bg-blue-600 text-white' : 'bg-gray-100'}`}
                >{n}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {movingIdx >= 0 && (
        <div className="fixed inset-0 z-20 bg-black text-white flex">
          <div className="flex-1 min-w-0 min-h-0 flex gap-1">
            {pair.map(idx => (
              <div key={images[idx].id} className={`flex-1 min-w-0 min-h-0 flex flex-col border-4 ${idx === movingIdx ? 'border-blue-500' : 'border-transparent'}`}>
                <ZoomImage vertical src={images[idx].data} onNext={() => {}} onPrev={() => {}} className="flex-1 min-h-0" imgClassName="w-full h-full object-contain" />
                <div className={`text-center text-sm py-0.5 ${idx === movingIdx ? 'bg-blue-600 font-bold' : ''}`}>{idx + 1}번{idx === movingIdx ? ' (선택)' : ''}</div>
              </div>
            ))}
          </div>
          <div className="w-14 shrink-0 flex flex-col items-center justify-center gap-3 py-2">
            <button onClick={closePlace} aria-label="닫기" className="w-12 h-10 bg-white text-black rounded-lg">✕</button>
            <button onClick={() => step(-1)} disabled={movingIdx === 0} aria-label="위로 옮기기" className="w-12 h-14 bg-blue-600 rounded-lg text-xl disabled:opacity-40">▲</button>
            <button onClick={() => step(1)} disabled={movingIdx === images.length - 1} aria-label="아래로 옮기기" className="w-12 h-14 bg-blue-600 rounded-lg text-xl disabled:opacity-40">▼</button>
            <button onClick={() => setWideView(!wideView)} className="w-12 py-1 border border-white rounded-lg text-xs">{wideView ? '세로' : '가로'}</button>
          </div>
        </div>
      )}

      {viewing && (
        <div className="fixed inset-0 z-20 bg-black flex flex-col">
          {bars && <div className="flex justify-between items-center p-3 text-white">
            <span>{viewIndex + 1} / {images.length}</span>
            <button onClick={() => setViewIndex(null)} className="bg-white text-black px-4 py-2 rounded-lg">✕ 닫기</button>
          </div>}
          <ZoomImage key={viewing.id} vertical onTap={() => setBars(b => !b)} src={viewing.data} onNext={showNext} onPrev={showPrev} className="flex-1 min-h-0" imgClassName="w-full h-full object-contain" />
          {bars && <><div className="flex gap-2 p-3">
            <button onClick={showPrev} className="flex-1 py-3 bg-gray-200 rounded-lg">← 이전</button>
            <button onClick={() => remove(new Set([viewing.id]))} className="flex-1 py-3 bg-red-600 text-white rounded-lg font-bold">삭제</button>
            <button onClick={showNext} className="flex-1 py-3 bg-gray-200 rounded-lg">다음 →</button>
          </div>
          {history.length > 0 && (
            <button onClick={undo} className="mx-3 mb-3 py-2 text-white border border-white rounded-lg">↩ 삭제 되돌리기</button>
          )}
          </>}
        </div>
      )}
    </div>
  );
};

export default OrderScreen;
