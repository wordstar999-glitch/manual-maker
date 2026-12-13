import React, { useState, useEffect } from 'react';
import { loadManuals, putManual, removeManual, getDraft, putDraft, removeDraft } from './db';
import DrivePanel from './DrivePanel';
import FileTools from './FileTools';
import OrderScreen from './OrderScreen';
import TitleList from './TitleList';
import { useBack } from './back';
import HelpMenu from './HelpMenu';
import UpdateNotice from './UpdateNotice';
import { sortByCapture, captureTime } from './captureOrder';
import { takeSharedFiles } from './share';
import { SwipeArea, ZoomImage } from './gestures';
import { needsBackup, reconnectIfNeeded } from './drive';

// 작업 중인 사진의 번호표. 겹치면 선택·삭제가 어긋나므로 하나씩 올린다
let lastId = Date.now();
const newId = () => ++lastId;
const renumber = (work) => ({ ...work, images: work.images.map(img => ({ ...img, id: newId() })) });

// 초성 검색 함수
const getChosung = (str) => {
  const cho = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  let result = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i) - 44032;
    if (code > -1 && code < 11172) result += cho[Math.floor(code / 588)];
    else result += str.charAt(i);
  }
  return result;
};

const matchSearch = (text, search) => {
  const chosung = getChosung(text);
  return text.toLowerCase().includes(search.toLowerCase()) || 
         chosung.includes(search);
};

const App = () => {
  const [manuals, setManuals] = useState([]);
  const [view, setView] = useState('list');
  const [tab, setTab] = useState('list');
  const [searchTerms, setSearchTerms] = useState(['', '', '']);
  const [selectedManual, setSelectedManual] = useState(null);
  const [workingData, setWorkingData] = useState(null);

  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState(null); // 지난번에 쓰다 만 것
  const [draftError, setDraftError] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // 저장 공간이 부족해도 크롬이 마음대로 지우지 않도록 요청 (거절될 수 있음)
    navigator.storage?.persist?.();
    loadManuals()
      .then(setManuals)
      .catch(() => alert('저장된 매뉴얼을 불러오지 못했어요. 창을 새로고침해 주세요.'))
      .finally(() => setLoading(false));
    getDraft().catch(() => null).then(async (d) => {
      if (d) setDraft(d);
      const shared = await takeSharedFiles().catch(() => []);
      if (!shared.length) return;
      if (!d) return addFiles(shared, null);
      if (confirm(`임시 저장한 작업(${d.images.length}장)에 공유한 ${shared.length}장을 이어 붙일까요?`)) {
        setDraft(null);
        addFiles(shared, renumber(d));
      } else {
        alert('공유한 사진은 넣지 않았어요. 임시 저장한 작업을 마친 뒤 다시 공유해 주세요.');
      }
    });
  }, []);

  // 작업 내용이 바뀔 때마다 임시 저장 (다음, 이전, 순서 변경, 사진 추가)
  useEffect(() => {
    if (!workingData) return;
    putDraft(workingData)
      .then(() => setDraftError(false))
      .catch(() => setDraftError(true));
  }, [workingData]);

  // 어느 단계에서 멈췄는지 임시 저장에 남긴다
  useEffect(() => {
    if (view !== 'order' && view !== 'input' && view !== 'titles') return;
    const step = view === 'order' ? 'order' : 'input';
    setWorkingData(prev => prev && prev.step !== step ? { ...prev, step } : prev);
  }, [view]);

  const closeWork = () => {
    setWorkingData(null);
    setDraft(null);
    removeDraft().catch(() => {});
    setView('list');
  };

  const [leaving, setLeaving] = useState(false);
  const cancelWork = () => {
    document.activeElement?.blur(); // 입력 중인 칸의 글을 먼저 반영
    setLeaving(true);
  };

  // 나가기: 묻지 않고 임시 저장한 뒤 목록으로. 입력 중인 글이 반영된 다음에 저장하도록 effect에서 한다
  useEffect(() => {
    if (!leaving) return;
    setLeaving(false);
    putDraft(workingData).then(() => {
      setDraft(workingData);
      setWorkingData(null);
      setTab('list');
      setView('list');
    }).catch(() => alert('임시 저장을 하지 못했어요. 창을 닫지 말고 계속 작성해 주세요.'));
  }, [leaving]);

  const confirmDropDraft = () =>
    !draft || confirm('쓰다 만 매뉴얼이 있어요. 버리고 새로 시작할까요?');

  const resumeDraft = () => {
    setWorkingData(renumber(draft)); // 예전에 겹친 번호표도 바로잡는다
    setDraft(null);
    // 제목·설명을 입력하던 작업은 그 사진부터 바로 연다
    const typing = draft.step
      ? draft.step === 'input'
      : draft.images.some(img => img.title || img.description);
    setView(typing ? 'titles' : 'order');
  };

  const discardDraft = () => {
    if (!confirm('쓰다 만 매뉴얼을 버릴까요? 갤러리의 사진은 남아요.')) return;
    setDraft(null);
    removeDraft().catch(() => {});
  };

  const handleImageSelect = (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;
    e.target.value = ''; // 같은 파일을 다시 고를 수 있게 비움
    if (!workingData) {
      if (!confirmDropDraft()) return;
      setDraft(null);
    }
    addFiles(files);
  };

  // base: 이어 붙일 작업 (없으면 지금 작업)
  const addFiles = (chosen, base) => {
    const files = sortByCapture(chosen);
    const imagePromises = files.map(file => {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (event) => {
          const img = new Image();
          img.onload = () => {
            resolve({
              id: newId(),
              data: event.target.result,
              date: new Date(captureTime(file)),
              title: '',
              description: ''
            });
          };
          img.src = event.target.result;
        };
        reader.readAsDataURL(file);
      });
    });

    Promise.all(imagePromises).then(images => {
      // 순서 조정 중이면 기존 사진 뒤에 붙이고, 아니면 새로 시작
      setWorkingData(prev => {
        const work = base || prev;
        return work
          ? { ...work, images: [...work.images, ...images] }
          : { images, currentIndex: 0, groupTitle: '' };
      });
      setView('order');
    });
  };

  const setGroupTitle = (groupTitle) => setWorkingData(prev => ({ ...prev, groupTitle }));

  const reorderImages = (fromIndex, toIndex) => {
    const newImages = [...workingData.images];
    const [moved] = newImages.splice(fromIndex, 1);
    newImages.splice(toIndex, 0, moved);
    setWorkingData({ ...workingData, images: newImages });
  };

  const saveCurrentItem = (title, description) => {
    // 함수형 갱신: 바로 뒤의 화면 이동이 입력값을 덮어쓰지 않게
    setWorkingData(prev => ({
      ...prev,
      images: prev.images.map((img, i) => i === prev.currentIndex ? { ...img, title, description } : img)
    }));
  };

  const nextStep = () => {
    if (workingData.currentIndex < workingData.images.length - 1) {
      setWorkingData(prev => ({ ...prev, currentIndex: prev.currentIndex + 1 }));
    } else {
      setView('finalTitle');
    }
  };

  const prevStep = () => {
    if (workingData.currentIndex > 0) {
      setWorkingData(prev => ({ ...prev, currentIndex: prev.currentIndex - 1 }));
    }
  };

  // 저장된 매뉴얼을 작업 데이터로 되돌려 같은 입력 화면에서 고친다
  const startEdit = (manual) => {
    if (!confirmDropDraft()) return;
    setDraft(null);
    setWorkingData({
      editId: manual.id,
      date: manual.date,
      groupTitle: manual.groupTitle,
      currentIndex: 0,
      images: manual.items.map(item => ({
        id: newId(),
        data: item.image,
        date: new Date(manual.date),
        title: item.title === String(item.order) ? '' : item.title,
        description: item.description
      }))
    });
    setSelectedManual(null);
    setView('order');
  };

  const toItems = (images) => images.map((img, idx) => ({
    order: idx + 1,
    title: img.title.trim() || String(idx + 1), // 안 적었으면 순번
    image: img.data,
    description: img.description
  }));

  // 고른 사진을 다른 매뉴얼로 저장하고, 남은 사진은 1번부터 다시 센다
  const splitOut = async (ids, groupTitle) => {
    const front = workingData.images.filter(img => ids.has(img.id));
    const count = front.length;
    const id = Date.now();
    const manual = { id, updatedAt: id, groupTitle, date: front[0].date.toISOString(), items: toItems(front) };
    // 저장된 매뉴얼을 편집하던 중이면 원래 것도 바로 남은 사진만으로 바꾼다
    const before = manuals.find(m => m.id === workingData.editId);
    const rest = workingData.images.filter(img => !ids.has(img.id));
    const original = before && { ...before, updatedAt: id, items: toItems(rest) };
    try {
      await putManual(manual);
    } catch {
      alert('저장하지 못했어요. 사진은 그대로 있어요. 기기의 남은 용량을 확인해 주세요.');
      return false;
    }
    if (original) {
      try {
        await putManual(original);
      } catch {
        await removeManual(manual.id).catch(() => {});
        alert('저장하지 못했어요. 사진은 그대로 있어요. 기기의 남은 용량을 확인해 주세요.');
        return false;
      }
    }
    setManuals(prev => [...prev.map(m => original && m.id === original.id ? original : m), manual]);
    setWorkingData(prev => ({ ...prev, images: prev.images.filter(img => !ids.has(img.id)), currentIndex: 0 }));
    alert(`'${groupTitle}'에 ${count}장을 저장했어요. 남은 사진은 1번부터 다시 매겼어요.` +
      (original ? `\n원래 매뉴얼 '${original.groupTitle}'도 ${rest.length}장으로 바뀌었어요.` : ''));
    return true;
  };

  const saveFinal = async (groupTitle) => {
    if (saving) return;
    // 저장 버튼을 누른 순간에 구글 로그인을 이어 둔다 (창이 차단되지 않게)
    const login = reconnectIfNeeded();
    const newManual = {
      id: workingData.editId ?? Date.now(),
      groupTitle: groupTitle.trim() || `매뉴얼 ${new Date().toLocaleDateString('ko-KR')}`,
      date: workingData.date ?? workingData.images[0].date.toISOString(),
      items: toItems(workingData.images)
    };
    newManual.updatedAt = Date.now();
    newManual.syncedAt = manuals.find(m => m.id === newManual.id)?.syncedAt;
    setSaving(true);
    try {
      await putManual(newManual);
    } catch {
      alert('저장하지 못했어요. 창을 닫지 말고, 기기의 남은 용량을 확인한 뒤 다시 저장해 주세요.');
      return;
    } finally {
      setSaving(false);
    }
    setManuals(prev => workingData.editId
      ? prev.map(m => m.id === newManual.id ? newManual : m)
      : [...prev, newManual]);
    await login;
    closeWork();
  };

  const deleteManual = async (id) => {
    if (!confirm('이 기기에서 삭제하시겠습니까? 드라이브 백업은 남아요.')) return;
    try {
      await removeManual(id);
    } catch {
      alert('삭제하지 못했어요. 다시 시도해 주세요.');
      return;
    }
    setManuals(prev => prev.filter(m => m.id !== id));
    setSelectedManual(null);
    setView('list');
  };

  const applyBackedUp = async (oldId, manual) => {
    await putManual(manual);
    // 다른 기기와 겹쳐 새 번호가 붙은 경우 옛 항목은 지운다
    if (oldId !== manual.id) await removeManual(oldId);
    setManuals(prev => prev.map(m => m.id === oldId ? manual : m));
  };

  const applyRestored = async (manual) => {
    await putManual(manual);
    setManuals(prev => [...prev.filter(m => m.id !== manual.id), manual]);
  };

  const filteredManuals = manuals.filter(m => {
    const activeTerms = searchTerms.filter(t => t.trim() !== '');
    if (activeTerms.length === 0) return true;
    return activeTerms.every(term => 
      matchSearch(m.groupTitle, term) ||
      m.items.some(item => matchSearch(item.title, term) || matchSearch(item.description, term))
    );
  });

  useBack(view === 'order', cancelWork);
  useBack(view === 'finalTitle', () => setView('titles'));
  useBack(view === 'titles', () => { document.activeElement?.blur(); setView('order'); });
  useBack(view === 'detail', () => { setSelectedManual(null); setView('list'); });
  useBack(view === 'list' && tab === 'settings', () => setTab('list'));

  const draftWarning = draftError && (
    <div className="bg-red-100 text-red-800 p-3 text-sm">
      임시 저장을 하지 못했어요. 창을 닫거나 새로고침하지 마세요.
    </div>
  );

  if (view === 'order') {
    return <>{draftWarning}<OrderScreen 
      images={workingData.images} 
      onReorder={reorderImages}
      onSetImages={(images) => setWorkingData(prev => ({ ...prev, images, currentIndex: 0 }))}
      onAdd={handleImageSelect}
      groupTitle={workingData.groupTitle}
      onGroupTitle={setGroupTitle}
      onNext={() => setView('titles')}
      onFinish={() => saveFinal(workingData.groupTitle || '')}
      onSplit={splitOut}
      onCancel={cancelWork}
    /></>;
  }

  if (view === 'titles') {
    return <>{draftWarning}<TitleList
      images={workingData.images}
      groupTitle={workingData.groupTitle}
      onGroupTitle={setGroupTitle}
      onTitle={(id, title) => setWorkingData(prev => ({ ...prev, images: prev.images.map(img => img.id === id ? { ...img, title } : img) }))}
      onDescription={(id, description) => setWorkingData(prev => ({ ...prev, images: prev.images.map(img => img.id === id ? { ...img, description } : img) }))}
      onDetail={(index) => { setWorkingData(prev => ({ ...prev, currentIndex: index })); setView('input'); }}
      onBackToOrder={() => setView('order')}
      onSave={() => saveFinal(workingData.groupTitle || '')}
      onCancel={cancelWork}
      saving={saving}
    /></>;
  }

  if (view === 'input') {
    return <>{draftWarning}<InputScreen
      key={workingData.images[workingData.currentIndex].id}
      onBackToOrder={() => setView('titles')}
      onFinish={() => setView('finalTitle')}
      image={workingData.images[workingData.currentIndex]}
      currentIndex={workingData.currentIndex}
      total={workingData.images.length}
      onSave={saveCurrentItem}
      onNext={nextStep}
      onPrev={prevStep}
      onCancel={(title, description) => { saveCurrentItem(title, description); cancelWork(); }}
    /></>;
  }

  if (view === 'finalTitle') {
    return <FinalTitleScreen 
      date={workingData.date ? new Date(workingData.date) : workingData.images[0].date}
      initialTitle={workingData.groupTitle}
      onSave={saveFinal}
      onCancel={() => setView('titles')}
    />;
  }

  if (view === 'detail' && selectedManual) {
    return <DetailScreen 
      manual={selectedManual}
      onBack={() => { setSelectedManual(null); setView('list'); }}
      onDelete={deleteManual}
      onEdit={startEdit}
    />;
  }

  return (
    <div className={`min-h-screen bg-gray-50 ${tab === 'list' ? 'pb-40' : 'pb-20'}`}>
      <div className="sticky top-0 bg-white shadow-sm z-10 px-3 py-2">
        <div className="flex items-center gap-2 mb-1">
          <HelpMenu />
          <h1 className="font-bold text-lg">{tab === 'list' ? '매뉴얼 메이커' : '설정'}</h1>
        </div>
      </div>

      <div className="p-3 space-y-2">
        <UpdateNotice />
        {loading && <div className="text-gray-500">불러오는 중...</div>}
        {!loading && (
          <DrivePanel manuals={manuals} loading={loading} compact={tab === 'list'} onBackedUp={applyBackedUp} onRestored={applyRestored} />
        )}

        {tab === 'list' ? <>
        {draft && (
          <div className="bg-yellow-50 border border-yellow-300 p-4 rounded-lg">
            <div className="font-semibold">자동으로 임시 저장한 매뉴얼이 있어요 (사진 {draft.images.length}장)</div>
            <div className="text-sm text-gray-600">[이어서 쓰기]를 누르면 계속할 수 있어요.</div>
            <div className="flex gap-2 mt-2">
              <button onClick={resumeDraft} className="px-4 py-2 bg-blue-600 text-white rounded-lg">이어서 쓰기</button>
              <button onClick={discardDraft} className="px-4 py-2 bg-gray-200 rounded-lg">버리기</button>
            </div>
          </div>
        )}
        {!loading && (
          <div className="text-xs text-gray-500">
            {searchTerms.some(t => t.trim()) ? `검색 결과 ${filteredManuals.length}개` : `매뉴얼 ${manuals.length}개`}
          </div>
        )}
        {!loading && manuals.length === 0 && (
          <div className="text-center text-gray-500 py-10">아래 ＋ 버튼으로 첫 매뉴얼을 만들어 보세요.</div>
        )}
        {filteredManuals.sort((a, b) => new Date(b.date) - new Date(a.date)).map(manual => (
          <div
            key={manual.id}
            onClick={() => { setSelectedManual(manual); setView('detail'); }}
            className="bg-white px-3 py-2 rounded-lg shadow cursor-pointer hover:bg-gray-50 flex items-center gap-2"
          >
            <div className="flex-1 min-w-0 truncate font-semibold">💼 {manual.groupTitle}</div>
            <div className="text-right text-xs leading-tight">
              <div className="text-gray-500">{new Date(manual.date).toLocaleDateString('ko-KR')}</div>
              <div className={needsBackup(manual) ? 'text-orange-600' : 'text-green-700'}>
                {needsBackup(manual) ? '백업 안 됨' : '백업됨'}
              </div>
            </div>
          </div>
        ))}
        </> : !loading && (
          <FileTools manuals={manuals} onImported={applyRestored} />
        )}
      </div>

      {/* 검색칸은 손이 닿기 쉬운 하단에 */}
      <div className="fixed bottom-0 inset-x-0 bg-white border-t">
        {tab === 'list' && <div className="flex gap-2 px-3 pt-2 pb-7 border-b">
        {[0, 1, 2].map(idx => (
          <div key={idx} className="relative flex-1 min-w-0">
            <input
              type="text"
              placeholder={`🔍 검색 ${idx + 1}`}
              className="w-full pl-2 pr-5 py-2 border rounded-lg text-xs"
              value={searchTerms[idx]}
              onChange={(e) => {
                const newTerms = [...searchTerms];
                newTerms[idx] = e.target.value;
                setSearchTerms(newTerms);
              }}
            />
            {searchTerms[idx] && (
              <button onClick={() => {
                const newTerms = [...searchTerms];
                newTerms[idx] = '';
                setSearchTerms(newTerms);
              }} className="absolute right-0 top-0 h-full px-2 text-gray-400">✕</button>
            )}
          </div>
        ))}
        </div>}
      <nav className="flex text-xs">
        <button onClick={() => setTab('list')} className={`flex-1 py-2 ${tab === 'list' ? 'text-blue-600 font-bold' : 'text-gray-500'}`}>
          <div className="text-xl">📋</div>목록
        </button>
        <label className="flex-1 py-2 text-center text-gray-500 cursor-pointer">
          <div className="mx-auto -mt-6 w-12 h-12 rounded-full bg-blue-600 text-white text-2xl flex items-center justify-center shadow-lg">+</div>
          새 매뉴얼
          <input type="file" accept="image/*" multiple onChange={handleImageSelect} className="hidden" />
        </label>
        <button onClick={() => setTab('settings')} className={`flex-1 py-2 ${tab === 'settings' ? 'text-blue-600 font-bold' : 'text-gray-500'}`}>
          <div className="text-xl">⚙️</div>설정
        </button>
      </nav>
      </div>
    </div>
  );
};

const InputScreen = ({ image, currentIndex, total, onSave, onNext, onPrev, onCancel, onBackToOrder, onFinish }) => {
  const [title, setTitle] = useState(image.title || '');
  const [description, setDescription] = useState(image.description || '');

  const handleNext = () => {
    onSave(title, description);
    onNext();
  };

  const handlePrev = () => {
    onSave(title, description);
    onPrev();
  };

  useBack(true, () => {
    if (currentIndex > 0) return handlePrev();
    onSave(title, description);
    onBackToOrder();
  });

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="flex justify-between items-center mb-4">
        <button onClick={() => onCancel(title, description)} className="text-blue-600">← 나가기</button>
        <div className="font-bold">{currentIndex + 1}/{total}</div>
        <button onClick={() => { onSave(title, description); onBackToOrder(); }} className="text-blue-600">제목 목록</button>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">제목</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="제목 입력"
            className="w-full px-4 py-2 border rounded-lg"
          />
        </div>

        <div>
          <ZoomImage src={image.data} onNext={handleNext} onPrev={currentIndex > 0 ? handlePrev : undefined} className="rounded-lg" imgClassName="w-full landscape:h-[70vh] landscape:object-contain" />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">설명</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="설명 입력"
            rows={5}
            className="w-full px-4 py-2 border rounded-lg"
          />
        </div>

        <div className="flex gap-2">
          {currentIndex > 0 && (
            <button onClick={handlePrev} className="flex-1 py-3 bg-gray-200 rounded-lg">
              ← 이전
            </button>
          )}
          <button onClick={handleNext} className="flex-1 py-3 bg-blue-600 text-white rounded-lg">
            다음 →
          </button>
        </div>

        <button
          onClick={() => { onSave(title, description); onFinish(); }}
          className="w-full py-3 bg-white border border-blue-600 text-blue-600 font-bold rounded-lg"
        >
          여기까지 하고 저장
        </button>
        <div className="text-xs text-gray-500 text-center">제목을 비워 두면 순번이 붙어요.</div>

        <SwipeArea onNext={handleNext} onPrev={currentIndex > 0 ? handlePrev : undefined} className="h-48" />
      </div>
    </div>
  );
};

const FinalTitleScreen = ({ date, initialTitle, onSave, onCancel }) => {
  const [groupTitle, setGroupTitle] = useState(initialTitle || '');

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="flex justify-between items-center mb-4">
        <button onClick={onCancel} className="text-blue-600">← 뒤로</button>
        <div></div>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">전체 제목</label>
          <input
            type="text"
            value={groupTitle}
            onChange={(e) => setGroupTitle(e.target.value)}
            placeholder="비워 두면 오늘 날짜로 저장"
            className="w-full px-4 py-2 border rounded-lg"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">날짜</label>
          <div className="w-full px-4 py-2 border rounded-lg bg-gray-100">
            📅 {date.toLocaleString('ko-KR')}
          </div>
          <div className="text-xs text-gray-500 mt-1">(이미지 EXIF 기준)</div>
        </div>

        <button
          onClick={() => onSave(groupTitle)}
          className="w-full py-3 bg-blue-600 text-white rounded-lg font-bold"
        >
          저장
        </button>
      </div>
    </div>
  );
};

const DetailScreen = ({ manual, onBack, onDelete, onEdit }) => {
  const [zoom, setZoom] = useState(null); // 크게 보는 사진 번호
  // 크게 볼 때 '가로 고정'·'닫기'는 폰의 뒤로 버튼을 눌러야 나온다. 나온 상태에서 한 번 더 누르면 닫힌다
  // TODO(verify:V15) 실제 폰에서 뒤로 두 번이 앱을 벗어나지 않고 사진만 닫는지 확인
  const [controls, setControls] = useState(false);
  useBack(zoom !== null, () => controls ? setZoom(null) : setControls(true));
  const [menu, setMenu] = useState(false); // 뒤로·편집·삭제는 평소에 숨김
  const [bars, setBars] = useState(false); // 번호·설명 표시 (화면을 두드리면 바뀜)
  const viewing = zoom !== null;
  // 가로 고정: 폰을 세워 들고 있으면 화면을 90도 돌려 보여준다
  const [wide, setWide] = useState(() => localStorage.getItem('viewWide') === '1');
  const [portrait, setPortrait] = useState(() => matchMedia('(orientation: portrait)').matches);
  useEffect(() => {
    const query = matchMedia('(orientation: portrait)');
    const change = () => setPortrait(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  // 가능한 폰에서는 화면 방향 자체를 가로로 잠가 돌려도 흔들리지 않게 하고, 안 되면 90도 돌려 보여준다
  const touch = matchMedia('(pointer: coarse)').matches;
  const [lockFailed, setLockFailed] = useState(false);
  const rotated = wide && portrait && (!touch || !screen.orientation?.lock || lockFailed);
  const toggleWide = () => {
    localStorage.setItem('viewWide', wide ? '0' : '1');
    setWide(!wide);
  };
  useEffect(() => {
    setBars(false); // 처음에는 사진만
    setControls(false);
  }, [viewing]);
  // 가로 고정: 설치한 앱은 전체화면(manifest)이라 방향만 잠그면 된다. 브라우저 탭에서는 실패해 90도 돌려 보여준다
  // 전체화면 요청(requestFullscreen)은 Chrome 안내문이 뜨므로 쓰지 않는다
  const unlock = () => { try { screen.orientation?.unlock?.(); } catch { /* 잠금을 지원하지 않는 기기 */ } };
  useEffect(() => {
    if (!touch || !viewing || !wide) return;
    setLockFailed(false);
    Promise.resolve(screen.orientation?.lock?.('landscape-primary')).catch(() => setLockFailed(true));
    return unlock;
  }, [viewing, wide]);

  return (
    <div className="min-h-screen bg-gray-50">
      {menu && <div className="sticky top-0 bg-white shadow-sm p-4 flex justify-between items-center">
        <button onClick={onBack} className="text-blue-600">← 뒤로</button>
        <div className="space-x-2">
          <button onClick={() => onEdit(manual)} className="text-blue-600">편집</button>
          <button onClick={() => onDelete(manual.id)} className="text-red-600">삭제</button>
        </div>
      </div>}

      <div className="p-4">
        <div onClick={() => setMenu(m => !m)} className="bg-blue-50 p-3 rounded-lg mb-4 cursor-pointer relative">
          <span className="absolute top-2 right-3 text-gray-400" aria-label="메뉴">⋯</span>
          <div className="text-sm text-gray-600">
            📅 {new Date(manual.date).toLocaleString('ko-KR')}
          </div>
          <div className="font-bold text-lg">💼 {manual.groupTitle}</div>
        </div>

        <div className="space-y-4">
          {manual.items.map(item => (
            <div key={item.order} className="bg-white p-4 rounded-lg shadow">
              <div className="font-semibold mb-2">{item.order}. {item.title !== String(item.order) && item.title}</div>
              <img
                src={item.image}
                alt={item.title}
                onClick={() => setZoom(manual.items.indexOf(item))}
                className="w-full rounded-lg mb-2 cursor-zoom-in"
              />
              <div className="text-gray-700 whitespace-pre-wrap">{item.description}</div>
            </div>
          ))}
        </div>
      </div>

      {zoom !== null && (
        <div
          className={`fixed z-20 bg-black flex flex-col ${rotated ? '' : 'inset-0'}`}
          style={rotated ? { top: 0, left: '100vw', width: '100dvh', height: '100vw', transform: 'rotate(90deg)', transformOrigin: 'top left' } : undefined}
        >
          {(bars || controls) && (
            <div className="flex justify-between items-center p-3 text-white">
              <span>{zoom + 1} / {manual.items.length}</span>
              {controls && <div className="flex gap-2">
                <button onClick={toggleWide} className={`px-4 py-2 rounded-lg ${wide ? 'bg-blue-600' : 'border border-white'}`}>
                  {wide ? '가로 고정 해제' : '가로 고정'}
                </button>
                <button onClick={() => setZoom(null)} className="bg-white text-black px-4 py-2 rounded-lg">✕ 닫기</button>
              </div>}
            </div>
          )}
          <ZoomImage
            key={zoom}
            vertical
            rotated={rotated}
            onTap={() => {
              if (controls) { setControls(false); setBars(false); } else setBars(b => !b);
            }}
            src={manual.items[zoom].image}
            onNext={() => setZoom(Math.min(manual.items.length - 1, zoom + 1))}
            onPrev={() => setZoom(Math.max(0, zoom - 1))}
            className="flex-1 min-h-0"
            imgClassName="w-full h-full object-contain"
          />
          {bars && (
            <div className="p-3 text-white max-h-40 overflow-y-auto">
              <div className="font-semibold">{manual.items[zoom].order}. {manual.items[zoom].title !== String(manual.items[zoom].order) && manual.items[zoom].title}</div>
              <div className="text-sm whitespace-pre-wrap">{manual.items[zoom].description}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default App;
