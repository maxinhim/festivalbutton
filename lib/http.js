import { NextResponse } from 'next/server';
import { NoDatabase } from './db';

const headers = { 'Cache-Control': 'no-store' };

export const json = (data, status = 200) => NextResponse.json(data, { status, headers });

const KNOWN = ['already_active', 'revealed', 'no_participant', 'settling', 'active'];

export function fail(e) {
  if (e instanceof NoDatabase) return json({ error: 'no_db' }, 503);
  const known = KNOWN.find((k) => String(e?.message || '').includes(k));
  if (known) return json({ error: known }, 400);
  if (e?.code === '23514') return json({ error: 'bad_name' }, 400);
  console.error(e);
  return json({ error: 'server' }, 500);
}
