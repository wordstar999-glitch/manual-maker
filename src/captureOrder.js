// 고른 사진을 캡처·촬영한 순서(오래된 것부터)로 정렬한다.
// TODO(verify:V8) 폰 선택창이 파일 이름과 날짜를 원본대로 넘겨주는지 실기기 확인

// 파일 이름 속 날짜·시각 (Screenshot_20261213_180512, 스크린샷 2026-12-13 180512 등)
const STAMP = /(20\d\d)[-_. ]?(\d\d)[-_. ]?(\d\d)[-_. ]*(?:at )?(\d\d)[-_.: ]?(\d\d)[-_.: ]?(\d\d)/;

export const captureTime = (file) => {
  const m = file.name.match(STAMP);
  if (!m) return file.lastModified;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  return new Date(y, mo - 1, d, h, mi, s).getTime();
};

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

export const sortByCapture = (files) => {
  // 이름이 번호뿐이면(폰의 사진 선택창) 번호가 만들어진 순서다
  if (files.every(f => /^\d+\.\w+$/.test(f.name))) return [...files].sort(byName);
  return [...files].sort((a, b) => captureTime(a) - captureTime(b) || byName(a, b));
};
