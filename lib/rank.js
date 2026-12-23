// 터치 수가 같으면 같은 순위를 줍니다.
export function withRanks(list) {
  const sorted = [...list].sort((a, b) => Number(b.taps) - Number(a.taps));
  let rank = 0;
  let prev = null;
  return sorted.map((p, i) => {
    const taps = Number(p.taps);
    if (taps !== prev) {
      rank = i + 1;
      prev = taps;
    }
    return { ...p, taps, rank };
  });
}

export const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');

export const mmss = (sec) => {
  const s = Math.max(0, Math.floor(sec));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};

export const errorText = (error) => {
  const m = error?.message || '';
  if (m.includes('not_admin')) return '관리자 권한이 없는 계정이에요.';
  if (m.includes('already_active')) return '이미 투표가 진행 중이에요. 먼저 중단해 주세요.';
  if (m.includes('revealed')) return '결과를 공개하는 중에는 투표를 시작할 수 없어요. 공개를 취소해 주세요.';
  if (m.includes('active')) return '투표를 멈춘 뒤에 공개할 수 있어요.';
  if (m.includes('no_participant')) return '참가자를 찾을 수 없어요.';
  return '처리하지 못했어요: ' + m;
};
