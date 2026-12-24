import { db } from '@/lib/db';
import { isAdmin } from '@/lib/auth';
import { json, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

const cleanName = (v) => String(v || '').trim().slice(0, 60);

export async function POST(req) {
  if (!isAdmin(req)) return json({ error: 'login' }, 401);
  let body = {};
  try {
    body = await req.json();
  } catch {}
  const id = Number(body.id);

  try {
    await db(async (sql) => {
      switch (body.action) {
        case 'start':
          await sql`select admin_start(${id}::bigint)`;
          break;
        case 'stop':
          await sql`select admin_stop()`;
          break;
        case 'reveal':
          await sql`select admin_reveal(${!!body.revealed}::boolean)`;
          break;
        case 'reset':
          await sql`select admin_reset()`;
          break;
        case 'add': {
          const name = cleanName(body.name);
          if (!name) throw Object.assign(new Error('bad_name'), { code: '23514' });
          await sql`insert into participants (name, sort_order)
                    values (${name}, (select coalesce(max(sort_order), 0) + 1 from participants))`;
          break;
        }
        case 'rename': {
          const name = cleanName(body.name);
          if (!name) throw Object.assign(new Error('bad_name'), { code: '23514' });
          await sql`update participants set name = ${name} where id = ${id}`;
          break;
        }
        case 'delete':
          await sql`delete from participants
                    where id = ${id}
                      and not exists (
                        select 1 from event_state
                        where id = 1 and active_participant_id = ${id} and closes_at > now()
                      )`;
          break;
        default:
          throw Object.assign(new Error('unknown action'), { status: 400 });
      }
    });
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
