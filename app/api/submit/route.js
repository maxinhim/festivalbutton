import { db } from '@/lib/db';
import { json, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 휴대폰이 자기 10초 동안 누른 횟수(누적값)를 보냅니다. 여러 번 보내도 한 번만 셉니다.
export async function POST(req) {
  let body = {};
  try {
    body = await req.json();
  } catch {}
  const client = String(body.client || '');
  const round = Number(body.round);
  const count = Math.max(0, Math.floor(Number(body.count) || 0));
  if (!UUID.test(client) || !Number.isSafeInteger(round) || round <= 0) return json({ error: 'bad_request' }, 400);

  try {
    const accepted = await db(async (sql) => {
      const [r] = await sql`select submit_round(${client}::uuid, ${round}::bigint, ${Math.min(count, 100000)}::int) as a`;
      return r.a;
    });
    return json({ accepted: Math.max(0, accepted), closed: accepted < 0 });
  } catch (e) {
    return fail(e);
  }
}
