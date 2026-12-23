import { createHmac, timingSafeEqual } from 'crypto';

export const COOKIE = 'sakkot_admin';
const password = () => process.env.ADMIN_PASSWORD || '';

export const hasPassword = () => password().length > 0;

// 비밀번호로 만든 서명 값을 쿠키에 넣습니다. 비밀번호를 바꾸면 기존 로그인은 모두 풀립니다.
export const adminToken = () => createHmac('sha256', password()).update('sakkot-admin-v1').digest('hex');

const digest = (v) => createHmac('sha256', 'sakkot-compare').update(String(v)).digest();

export function passwordMatches(input) {
  if (!hasPassword()) return false;
  return timingSafeEqual(digest(input), digest(password()));
}

export function isAdmin(req) {
  if (!hasPassword()) return false;
  const value = req.cookies.get(COOKIE)?.value;
  if (!value) return false;
  return timingSafeEqual(digest(value), digest(adminToken()));
}
