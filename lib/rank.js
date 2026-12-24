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

export const errorText = (code) => {
  switch (code) {
    case 'already_active':
      return '이미 투표가 진행 중이에요. 먼저 종료해 주세요.';
    case 'revealed':
      return '결과를 공개하는 중에는 투표를 시작할 수 없어요. 공개를 취소해 주세요.';
    case 'active':
      return '투표를 종료한 뒤에 공개할 수 있어요.';
    case 'settling':
      return '마지막 응원이 모이는 중이에요. 몇 초 뒤에 다시 눌러 주세요.';
    case 'no_participant':
      return '참가자를 찾을 수 없어요.';
    case 'bad_name':
      return '이름은 1~60자로 적어 주세요.';
    case 'login':
      return '로그인이 풀렸어요. 다시 로그인해 주세요.';
    case 'no_db':
      return '데이터베이스가 연결되지 않았어요. README 의 Neon 연결 순서를 확인해 주세요.';
    default:
      return '처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
  }
};
