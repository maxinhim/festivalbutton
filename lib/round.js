// 관객 휴대폰이 한 무대 동안 거치는 시간표(밀리초). 신호를 받은 순간이 0 입니다.
export const COUNTDOWN = [
  { at: 0, text: '3' },
  { at: 1000, text: '2' },
  { at: 2000, text: '1' },
  { at: 3000, text: '시작!' },
];
export const TAP_START = 3800; // 이때부터 버튼이 열립니다
export const TAP_MS = 10000; // 10초
export const STOP_MS = 2200; // "그만!" 을 보여 주는 시간
export const MAX_TAPS = 200; // 서버와 같은 한도

// 시작 후 이 시간 안에 신호를 받은 휴대폰은 3·2·1 과 10초를 모두 씁니다.
export const JOIN_SECONDS = 45;
// 시작 후 이 시간이 지나면 집계를 마감합니다. (45초 + 카운트다운 4초 + 10초 + 늦게 도착하는 몫을 위한 여유 31초)
export const CLOSE_SECONDS = 90;
