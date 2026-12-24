import { db } from '@/lib/db';
import { json, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

// 관객 휴대폰이 기다리는 동안 3초마다 부르는 곳: 지금 상태만 돌려줍니다.
export async function POST() {
  try {
    const state = await db(async (sql) => {
      const [s] = await sql`select public_state() as s`;
      return s.s;
    });
    return json(state);
  } catch (e) {
    return fail(e);
  }
}
