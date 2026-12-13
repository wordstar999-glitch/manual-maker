import { useEffect, useRef } from 'react';

// 폰의 '뒤로' 버튼: 앱을 빠져나가지 않고 가장 위에 열린 화면을 하나 닫는다
const layers = []; // 열린 화면마다 하나, 마지막이 맨 위
let depth = 0; // 우리가 방문 기록에 넣은 칸 수

const sync = () => {
  while (depth < layers.length) {
    depth += 1;
    history.pushState({ layer: depth }, '');
  }
};

window.addEventListener('popstate', (e) => {
  depth = e.state?.layer ?? 0;
  const top = layers[layers.length - 1];
  if (!top) {
    // 화면 버튼으로 이미 닫아 남은 칸은 그냥 지나간다
    if (depth >= 0) history.back();
    return;
  }
  top.current();
  setTimeout(sync, 50);
});
// 브라우저는 손으로 누른 뒤에 넣은 기록만 인정하므로 누를 때마다 맞춘다
window.addEventListener('pointerup', () => setTimeout(sync, 50), true);

export const useBack = (active, onBack) => {
  const handler = useRef(onBack);
  handler.current = onBack;
  useEffect(() => {
    if (!active) return;
    layers.push(handler);
    sync();
    return () => { layers.splice(layers.indexOf(handler), 1); };
  }, [active]);
};
