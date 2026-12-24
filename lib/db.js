import postgres from 'postgres';
import { SCHEMA_SQL, SCHEMA_VERSION } from './schema';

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

// 서버가 처음 쓰일 때 데이터베이스 버전을 확인하고, 다르면 표와 함수를 새로 적용합니다.
let ready = null;
export function ensureSchema(sql = getSql()) {
  if (!sql) throw new NoDatabase();
  if (!ready) {
    ready = (async () => {
      try {
        const [row] = await sql`select value from app_meta where key = 'schema'`;
        if (row?.value === SCHEMA_VERSION) return true;
      } catch (e) {
        if (e?.code !== '42P01') throw e;
      }
      // 여러 서버가 동시에 적용하지 않도록 잠금을 겁니다.
      await sql.unsafe('select pg_advisory_xact_lock(73217);\n' + SCHEMA_SQL);
      return true;
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

export async function db(fn) {
  const sql = getSql();
  if (!sql) throw new NoDatabase();
  await ensureSchema(sql);
  return fn(sql);
}
