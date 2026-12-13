import React, { useState, useEffect } from 'react';

// 글자를 칠 때마다 임시 저장하면 사진이 많을 때 느리므로, 잠깐 멈추거나 칸을 벗어날 때 반영한다
export const DraftInput = ({ value, onCommit, as: Field = 'input', ...props }) => {
  const [text, setText] = useState(value || '');
  const commit = () => text !== (value || '') && onCommit(text);
  useEffect(() => {
    const timer = setTimeout(commit, 800);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <Field
      type={Field === 'input' ? 'text' : undefined}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      {...props}
    />
  );
};

// 항목별 제목과 설명을 한 화면에서 입력
const TitleList = ({ images, groupTitle, onGroupTitle, onTitle, onDescription, onDetail, onBackToOrder, onSave, onCancel, saving }) => (
  <div className="min-h-screen bg-gray-50 pb-24">
    <div className="sticky top-0 z-10 bg-white shadow-sm px-3 py-2 flex justify-between items-center">
      <button onClick={onCancel} className="text-blue-600">← 나가기</button>
      <div className="font-bold">항목별 수정 {images.length}장</div>
      <button onClick={onBackToOrder} className="text-blue-600">사진 정리</button>
    </div>

    <div className="p-3 space-y-2">
      <label className="block text-sm font-medium">전체 제목</label>
      <DraftInput value={groupTitle} onCommit={onGroupTitle} placeholder="비워 두면 오늘 날짜로 저장" className="w-full px-3 py-2 border-2 border-blue-600 rounded-lg font-bold" />
      <div className="text-xs text-gray-500">제목을 비워 두면 순번이 붙어요. 사진을 누르면 크게 보면서 적을 수 있어요.</div>

      {images.map((img, idx) => (
        <div key={img.id} className="bg-white p-2 rounded-lg shadow flex items-start gap-2">
          <span className="font-bold w-8 text-center shrink-0">{idx + 1}</span>
          <img src={img.data} alt="" loading="lazy" decoding="async" onClick={() => onDetail(idx)} className="w-20 h-20 object-contain rounded bg-gray-100 shrink-0" />
          <div className="flex-1 min-w-0">
            <DraftInput value={img.title} onCommit={(title) => onTitle(img.id, title)} placeholder={`${idx + 1}번 제목`} aria-label={`${idx + 1}번 제목`} enterKeyHint="next" className="w-full px-3 py-2 border rounded-lg" />
            <DraftInput as="textarea" rows={2} value={img.description} onCommit={(description) => onDescription(img.id, description)} placeholder={`${idx + 1}번 설명`} aria-label={`${idx + 1}번 설명`} className="w-full px-3 py-2 border rounded-lg text-sm mt-1" />
          </div>
        </div>
      ))}
    </div>

    <div className="fixed bottom-0 inset-x-0 bg-white border-t p-3">
      <button onClick={onSave} disabled={saving} className="w-full py-3 bg-blue-600 text-white rounded-lg font-bold">저장</button>
    </div>
  </div>
);

export default TitleList;
