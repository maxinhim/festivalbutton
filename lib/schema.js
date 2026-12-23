// 데이터베이스 표와 함수. 앱이 처음 쓰일 때 자동으로 한 번 만들어집니다.
// 여러 번 실행해도 안전합니다.
export const SCHEMA_SQL = `
create table if not exists participants (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 60),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists rounds (
  id bigint generated always as identity primary key,
  participant_id bigint references participants (id) on delete set null,
  participant_name text not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  taps bigint not null default 0
);

create table if not exists event_state (
  id int primary key default 1 check (id = 1),
  active_participant_id bigint references participants (id) on delete set null,
  round_id bigint references rounds (id) on delete set null,
  started_at timestamptz,
  revealed boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into event_state (id) values (1) on conflict (id) do nothing;

create table if not exists taps (
  id bigint generated always as identity primary key,
  participant_id bigint not null references participants (id) on delete cascade,
  round_id bigint references rounds (id) on delete set null,
  count int not null check (count > 0),
  client_id uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists taps_participant_idx on taps (participant_id);
create index if not exists taps_round_idx on taps (round_id);

create table if not exists tap_clients (
  client_id uuid primary key,
  last_at timestamptz not null default now()
);

-- 관객이 보는 상태. 결과를 공개하기 전에는 숫자를 돌려주지 않습니다.
create or replace function public_state()
returns json
language sql
stable
as $fn$
  select json_build_object(
    'active', s.active_participant_id is not null,
    'participant', (select p.name from participants p where p.id = s.active_participant_id),
    'revealed', s.revealed,
    'results', case when s.revealed then (
      select coalesce(json_agg(json_build_object('id', r.id, 'name', r.name, 'taps', r.taps)
                               order by r.taps desc, r.sort_order, r.id), '[]'::json)
      from (
        select p.id, p.name, p.sort_order,
               coalesce((select sum(t.count) from taps t where t.participant_id = p.id), 0)::bigint as taps
        from participants p
      ) r
    ) else null end
  )
  from event_state s
  where s.id = 1;
$fn$;

-- 터치 묶음 받기: 한 번에 최대 40회, 휴대폰마다 초당 최대 25회까지만 인정합니다.
create or replace function submit_taps(p_client uuid, p_count int)
returns int
language plpgsql
as $fn$
declare
  s event_state;
  last_seen timestamptz;
  allowed int;
begin
  if p_client is null or p_count is null or p_count < 1 then
    return 0;
  end if;

  select * into s from event_state where id = 1;
  if s.active_participant_id is null or s.revealed then
    return 0;
  end if;

  select last_at into last_seen from tap_clients where client_id = p_client for update;

  if last_seen is null then
    allowed := least(p_count, 40);
    insert into tap_clients (client_id, last_at) values (p_client, now())
      on conflict (client_id) do update set last_at = excluded.last_at;
  else
    allowed := least(p_count, 40, floor(extract(epoch from (now() - last_seen)) * 25)::int);
    if allowed < 1 then
      return 0;
    end if;
    update tap_clients set last_at = now() where client_id = p_client;
  end if;

  insert into taps (participant_id, round_id, count, client_id)
    values (s.active_participant_id, s.round_id, allowed, p_client);
  return allowed;
end;
$fn$;

create or replace function admin_dashboard()
returns json
language plpgsql
as $fn$
declare
  s event_state;
begin
  select * into s from event_state where id = 1;
  return json_build_object(
    'state', row_to_json(s),
    'participants', coalesce((
      select json_agg(x order by x.sort_order, x.id)
      from (
        select p.id, p.name, p.sort_order,
               coalesce((select sum(t.count) from taps t where t.participant_id = p.id), 0)::bigint as taps
        from participants p
      ) x
    ), '[]'::json),
    'round_taps', coalesce((select sum(t.count) from taps t where s.round_id is not null and t.round_id = s.round_id), 0),
    'rounds', coalesce((
      select json_agg(r order by r.id)
      from (select id, participant_name, started_at, ended_at, taps from rounds where ended_at is not null) r
    ), '[]'::json),
    'now', now()
  );
end;
$fn$;

create or replace function admin_start(p_participant bigint)
returns void
language plpgsql
as $fn$
declare
  s event_state;
  pname text;
  rid bigint;
begin
  select * into s from event_state where id = 1 for update;
  if s.active_participant_id is not null then
    raise exception 'already_active';
  end if;
  if s.revealed then
    raise exception 'revealed';
  end if;
  select name into pname from participants where id = p_participant;
  if pname is null then
    raise exception 'no_participant';
  end if;
  insert into rounds (participant_id, participant_name) values (p_participant, pname) returning id into rid;
  update event_state
    set active_participant_id = p_participant, round_id = rid, started_at = now(), updated_at = now()
    where id = 1;
end;
$fn$;

create or replace function admin_stop()
returns void
language plpgsql
as $fn$
declare
  s event_state;
begin
  select * into s from event_state where id = 1 for update;
  if s.active_participant_id is null and s.round_id is null then
    return;
  end if;
  update event_state
    set active_participant_id = null, round_id = null, started_at = null, updated_at = now()
    where id = 1;
  if s.round_id is not null then
    update rounds
      set ended_at = now(),
          taps = coalesce((select sum(t.count) from taps t where t.round_id = s.round_id), 0)
      where id = s.round_id;
  end if;
end;
$fn$;

create or replace function admin_reveal(p_revealed boolean)
returns void
language plpgsql
as $fn$
declare
  s event_state;
begin
  select * into s from event_state where id = 1 for update;
  if p_revealed and s.active_participant_id is not null then
    raise exception 'active';
  end if;
  update event_state set revealed = coalesce(p_revealed, false), updated_at = now() where id = 1;
end;
$fn$;

create or replace function admin_reset()
returns void
language plpgsql
as $fn$
begin
  update event_state
    set active_participant_id = null, round_id = null, started_at = null, revealed = false, updated_at = now()
    where id = 1;
  delete from taps where true;
  delete from rounds where true;
  delete from tap_clients where true;
end;
$fn$;
`;
