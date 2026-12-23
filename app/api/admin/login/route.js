import { ensureSchema } from '@/lib/db';
import { COOKIE, adminToken, hasPassword, passwordMatches } from '@/lib/auth';
import { json, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  if (!hasPassword()) return json({ error: 'no_password' }, 503);
  let body = {};
  try {
    body = await req.json();
  } catch {}
  if (!passwordMatches(body.password || '')) {
    await new Promise((r) => setTimeout(r, 700));
    return json({ error: 'wrong_password' }, 401);
  }
  try {
    await ensureSchema();
  } catch (e) {
    return fail(e);
  }
  const res = json({ ok: true });
  res.cookies.set(COOKIE, adminToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  return res;
}
