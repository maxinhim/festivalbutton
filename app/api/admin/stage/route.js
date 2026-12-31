import { db } from '@/lib/db';
import { isAdmin, hasPassword } from '@/lib/auth';
import { json, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

// 무대 전광판 화면용: 지금 무대 이름과 이번 무대에 모인 터치 수.
// 숫자는 버블을 띄우는 데만 쓰고 화면에는 보이지 않지만, 숫자가 새지 않도록 관리자 로그인이 있어야 읽을 수 있습니다.
export async function GET(req) {
  if (!hasPassword()) return json({ error: 'no_password' }, 503);
  if (!isAdmin(req)) return json({ error: 'login' }, 401);
  try {
    const data = await db(async (sql) => {
      const [r] = await sql`
        select json_build_object(
          'round_id', s.round_id,
          'open', s.round_id is not null and (s.closes_at is null or s.closes_at > now()),
          'participant', (select p.name from participants p where p.id = s.active_participant_id),
          'round_taps', coalesce((select sum(e.count) from round_entries e where e.round_id = s.round_id), 0),
          'revealed', s.revealed,
          'results', case when s.revealed then (
            select coalesce(json_agg(json_build_object('id', r.id, 'name', r.name, 'score', r.score, 'people', r.people)
                                     order by r.score desc, r.sort_order, r.id), '[]'::json)
            from participant_scores() r
          ) else null end
        ) as d
        from event_state s
        where s.id = 1`;
      return r.d;
    });
    return json(data);
  } catch (e) {
    return fail(e);
  }
}
