import postgres from 'postgres';
import { SCHEMA_SQL } from './schema';

// Vercel 에서 Neon 을 연결하면 DATABASE_URL 이 자동으로 들어옵니다.
const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;

export class NoDatabase extends Error {}

function getSql() {
  if (!url) return null;
  if (!globalThis.__sakkotSql) {
    // prepare:false 는 Neon 의 연결 풀(PgBouncer)과 함께 쓰기 위한 설정입니다.
    globalThis.__sakkotSql = postgres(url, { max: 5, prepare: false, idle_timeout: 20, connect_timeout: 10 });
  }
  return globalThis.__sakkotSql;
}

let ready = null;
export function ensureSchema(sql = getSql()) {
  if (!sql) throw new NoDatabase();
  if (!ready) {
    // 여러 서버가 동시에 만들지 않도록 잠금을 겁니다.
    ready = sql.unsafe('select pg_advisory_xact_lock(73217);\n' + SCHEMA_SQL).then(
      () => true,
      (e) => {
        ready = null;
        throw e;
      }
    );
  }
  return ready;
}

// 표나 함수가 아직 없으면 만들고 한 번 더 시도합니다.
export async function db(fn) {
  const sql = getSql();
  if (!sql) throw new NoDatabase();
  try {
    return await fn(sql);
  } catch (e) {
    if (e?.code === '42P01' || e?.code === '42883') {
      await ensureSchema(sql);
      return fn(sql);
    }
    throw e;
  }
}
