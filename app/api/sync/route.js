import { db } from '@/lib/db';
import { json, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 관객 휴대폰이 주기적으로 부르는 곳: 모아 둔 터치를 보내고, 지금 상태를 받아 갑니다.
export async function POST(req) {
  let body = {};
  try {
    body = await req.json();
  } catch {}
  const client = UUID.test(String(body.client || '')) ? body.client : null;
  const count = Math.max(0, Math.min(40, Math.floor(Number(body.taps) || 0)));

  try {
    const result = await db(async (sql) => {
      let accepted = 0;
      if (client && count > 0) {
        const [r] = await sql`select submit_taps(${client}::uuid, ${count}::int) as a`;
        accepted = r.a;
      }
      const [s] = await sql`select public_state() as s`;
      return { ...s.s, accepted };
    });
    return json(result);
  } catch (e) {
    return fail(e);
  }
}
