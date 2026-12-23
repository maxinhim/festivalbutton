import { db } from '@/lib/db';
import { isAdmin, hasPassword } from '@/lib/auth';
import { json, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  if (!hasPassword()) return json({ error: 'no_password' }, 503);
  if (!isAdmin(req)) return json({ error: 'login' }, 401);
  try {
    const data = await db(async (sql) => {
      const [r] = await sql`select admin_dashboard() as d`;
      return r.d;
    });
    return json(data);
  } catch (e) {
    return fail(e);
  }
}
