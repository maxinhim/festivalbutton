import { db } from '@/lib/db';
import { json, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 관객 휴대폰이 주기적으로 부르는 곳.
// 투표 중이면 이번 무대에서 지금까지 누른 횟수(누적값)를 함께 보내고, 언제나 지금 상태를 돌려받습니다.
export async function POST(req) {
  let body = {};
  try {
    body = await req.json();
  } catch {}
  const client = String(body.client || '');
  const round = Number(body.round);
  const count = Math.max(0, Math.min(100000, Math.floor(Number(body.count) || 0)));
  const withTaps = UUID.test(client) && Number.isSafeInteger(round) && round > 0;

  try {
    const result = await db(async (sql) => {
      let accepted = null;
      if (withTaps) {
        const [r] = await sql`select submit_round(${client}::uuid, ${round}::bigint, ${count}::int) as a`;
        accepted = r.a;
      }
      const [s] = await sql`select public_state() as s`;
      return { ...s.s, accepted, closed: accepted !== null && accepted < 0 };
    });
    return json(result);
  } catch (e) {
    return fail(e);
  }
}
