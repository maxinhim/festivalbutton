// 관객 휴대폰이 시작 신호를 받은 뒤 보여 주는 카운트다운(밀리초). 신호를 받은 순간이 0 입니다.
export const COUNTDOWN = [
  { at: 0, text: '3' },
  { at: 1000, text: '2' },
  { at: 2000, text: '1' },
  { at: 3000, text: '시작!' },
];
export const TAP_START = 3800; // 이때부터 종료 신호가 올 때까지 버튼이 열립니다

// 서버 쪽 한도
export const TAPS_PER_SECOND = 20; // 시작 후 지난 시간 1초당 한 휴대폰이 인정받는 최대 횟수
export const LATE_SECONDS = 5; // 종료 직전에 누른 몫이 늦게 도착해도 받아 주는 여유

// 점수 집계: 한 사람(휴대폰)이 한 참가자에게 이만큼 이상 눌러야 평균에 들어갑니다.
export const MIN_TAPS_TO_COUNT = 10;
// 관객 휴대폰의 3·2·1 카운트다운 시간(초). 투표 시간에서 빼고 초당 점수를 계산합니다.
export const COUNTDOWN_SECONDS = 3.8;
