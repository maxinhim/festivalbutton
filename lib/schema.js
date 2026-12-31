// 데이터베이스 표와 함수. 버전이 바뀌면 서버가 처음 쓰일 때 자동으로 한 번 적용됩니다.
// 여러 번 실행해도 안전합니다.
import { TAPS_PER_SECOND, LATE_SECONDS, MIN_TAPS_TO_COUNT, COUNTDOWN_SECONDS } from './round';

export const SCHEMA_VERSION = '4';


export const SCHEMA_SQL = `
create table if not exists app_meta (
  key text primary key,
  value text
);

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
alter table rounds add column if not exists closes_at timestamptz;

create table if not exists event_state (
  id int primary key default 1 check (id = 1),
  active_participant_id bigint references participants (id) on delete set null,
  round_id bigint references rounds (id) on delete set null,
  started_at timestamptz,
  revealed boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table event_state add column if not exists closes_at timestamptz;
insert into event_state (id) values (1) on conflict (id) do nothing;

-- 무대마다 휴대폰 한 대당 한 줄. 같은 값을 여러 번 보내도 가장 큰 값 하나만 남습니다.
create table if not exists round_entries (
  round_id bigint not null references rounds (id) on delete cascade,
  client_id uuid not null,
  participant_id bigint references participants (id) on delete cascade,
  count int not null check (count >= 0),
  updated_at timestamptz not null default now(),
  primary key (round_id, client_id)
);
create index if not exists round_entries_participant_idx on round_entries (participant_id);

-- 예전 방식(연속 연타)에서 쓰던 함수
drop function if exists submit_taps(uuid, int);

-- 참가자별 점수: "초당" + "인원 수당" 평균
--   반영 인원 = 그 참가자에게 모든 무대 합쳐 ${MIN_TAPS_TO_COUNT}번 이상 누른 휴대폰 수
--   투표 시간(초) = 그 참가자 무대들의 (투표 시작 ~ 종료) 시간 합에서 카운트다운 ${COUNTDOWN_SECONDS}초씩 뺀 값
--   점수 = 반영 인원이 누른 횟수 합 / 투표 시간(초) / 반영 인원
create or replace function participant_scores()
returns table (id bigint, name text, sort_order int, taps bigint, counted_taps bigint, people int, seconds numeric, score numeric)
language sql
stable
as $fn$
  with per_person as (
    select e.participant_id, e.client_id, sum(e.count)::bigint as c
    from round_entries e
    group by e.participant_id, e.client_id
  ),
  agg as (
    select participant_id,
           sum(c)::bigint as taps,
           coalesce(sum(c) filter (where c >= ${MIN_TAPS_TO_COUNT}), 0)::bigint as counted_taps,
           count(*) filter (where c >= ${MIN_TAPS_TO_COUNT})::int as people
    from per_person
    group by participant_id
  ),
  secs as (
    select r.participant_id,
           sum(greatest(1, extract(epoch from (least(coalesce(r.closes_at, now()), now()) - r.started_at)) - ${COUNTDOWN_SECONDS}))::numeric as seconds
    from rounds r
    where r.participant_id is not null
    group by r.participant_id
  )
  select p.id, p.name, p.sort_order,
         coalesce(a.taps, 0), coalesce(a.counted_taps, 0), coalesce(a.people, 0),
         round(coalesce(t.seconds, 0), 1),
         case when coalesce(a.people, 0) > 0 and coalesce(t.seconds, 0) > 0
              then round(a.counted_taps / t.seconds / a.people, 2) else 0 end
  from participants p
  left join agg a on a.participant_id = p.id
  left join secs t on t.participant_id = p.id;
$fn$;

-- 관객이 보는 상태. 결과를 공개하기 전에는 숫자를 돌려주지 않습니다.
create or replace function public_state()
returns json
language sql
stable
as $fn$
  select json_build_object(
    'round', case when s.round_id is not null and (s.closes_at is null or s.closes_at > now()) then json_build_object(
      'id', s.round_id,
      'participant', (select p.name from participants p where p.id = s.active_participant_id),
      'started_at', s.started_at
    ) else null end,
    'revealed', s.revealed,
    'results', case when s.revealed then (
      select coalesce(json_agg(json_build_object('id', r.id, 'name', r.name, 'score', r.score, 'people', r.people)
                               order by r.score desc, r.sort_order, r.id), '[]'::json)
      from participant_scores() r
    ) else null end,
    'now', now()
  )
  from event_state s
  where s.id = 1;
$fn$;

-- 휴대폰이 이번 무대에서 지금까지 누른 횟수(누적값)를 보냅니다.
-- 늦게 도착하거나 여러 번 보내도 가장 큰 값 하나만 남습니다.
-- 한 휴대폰은 시작 후 지난 시간 1초당 ${TAPS_PER_SECOND}회까지만 인정받습니다.
-- 돌려주는 값: 인정한 횟수, 종료 뒤라면 -1
create or replace function submit_round(p_client uuid, p_round bigint, p_count int)
returns int
language plpgsql
as $fn$
declare
  r rounds;
  c int;
begin
  if p_client is null or p_round is null or p_count is null or p_count < 0 then
    return 0;
  end if;
  select * into r from rounds where id = p_round;
  if not found or (r.closes_at is not null and now() > r.closes_at + interval '${LATE_SECONDS} seconds') then
    return -1;
  end if;
  c := least(p_count, (ceil(greatest(1, extract(epoch from (now() - r.started_at)))) * ${TAPS_PER_SECOND})::int);
  insert into round_entries (round_id, client_id, participant_id, count)
    values (p_round, p_client, r.participant_id, c)
    on conflict (round_id, client_id)
    do update set count = greatest(round_entries.count, excluded.count), updated_at = now();
  return c;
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
    'open', s.round_id is not null and (s.closes_at is null or s.closes_at > now()),
    'participants', coalesce((
      select json_agg(x order by x.sort_order, x.id) from participant_scores() x
    ), '[]'::json),
    'round_taps', coalesce((select sum(e.count) from round_entries e where e.round_id = s.round_id), 0),
    'round_devices', (select count(*) from round_entries e where e.round_id = s.round_id),
    'rounds', coalesce((
      select json_agg(r order by r.id)
      from (
        select rd.id, rd.participant_name, rd.started_at,
               coalesce((select sum(e.count) from round_entries e where e.round_id = rd.id), 0)::bigint as taps,
               (select count(*) from round_entries e where e.round_id = rd.id) as devices
        from rounds rd
        where rd.closes_at is not null and rd.closes_at <= now()
      ) r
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
  if s.round_id is not null and (s.closes_at is null or s.closes_at > now()) then
    raise exception 'already_active';
  end if;
  if s.revealed then
    raise exception 'revealed';
  end if;
  select name into pname from participants where id = p_participant;
  if pname is null then
    raise exception 'no_participant';
  end if;
  insert into rounds (participant_id, participant_name, started_at, closes_at)
    values (p_participant, pname, now(), null)
    returning id into rid;
  update event_state
    set active_participant_id = p_participant, round_id = rid, started_at = now(),
        closes_at = null, updated_at = now()
    where id = 1;
end;
$fn$;

-- 투표를 종료합니다. 종료 직전에 누른 몫이 몇 초 늦게 도착하는 것까지는 받습니다.
create or replace function admin_stop()
returns void
language plpgsql
as $fn$
declare
  s event_state;
begin
  select * into s from event_state where id = 1 for update;
  if s.round_id is null or (s.closes_at is not null and s.closes_at <= now()) then
    return;
  end if;
  update rounds set closes_at = now(), ended_at = now() where id = s.round_id;
  update event_state set closes_at = now(), updated_at = now() where id = 1;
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
  if p_revealed and s.round_id is not null and (s.closes_at is null or s.closes_at > now()) then
    raise exception 'active';
  end if;
  if p_revealed and s.round_id is not null and s.closes_at > now() - interval '${LATE_SECONDS} seconds' then
    raise exception 'settling';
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
    set active_participant_id = null, round_id = null, started_at = null, closes_at = null,
        revealed = false, updated_at = now()
    where id = 1;
  delete from round_entries where true;
  delete from rounds where true;
  if to_regclass('taps') is not null then
    execute 'delete from taps where true';
  end if;
  if to_regclass('tap_clients') is not null then
    execute 'delete from tap_clients where true';
  end if;
end;
$fn$;

insert into app_meta (key, value) values ('schema', '${SCHEMA_VERSION}')
  on conflict (key) do update set value = excluded.value;
`;
