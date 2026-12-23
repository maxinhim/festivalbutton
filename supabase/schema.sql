-- 슈퍼스타 사꽃 연타 투표: Supabase 스키마
-- Supabase 대시보드 > SQL Editor 에 전체를 붙여 넣고 한 번 실행하세요.
-- 여러 번 실행해도 안전하도록 작성했습니다.

-- 1. 표 ---------------------------------------------------------------

-- 관리자 목록 (Supabase Auth 사용자 중 관리자만 여기에 넣습니다)
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 참가자
create table if not exists public.participants (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 60),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- 무대별 기록 (투표를 시작할 때 한 줄 생기고, 멈출 때 마감됩니다)
create table if not exists public.rounds (
  id bigint generated always as identity primary key,
  participant_id bigint references public.participants (id) on delete set null,
  participant_name text not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  taps bigint not null default 0
);

-- 현재 상태 (항상 한 줄). 관객도 읽을 수 있지만 숫자는 들어 있지 않습니다.
create table if not exists public.event_state (
  id int primary key default 1 check (id = 1),
  active_participant_id bigint references public.participants (id) on delete set null,
  round_id bigint references public.rounds (id) on delete set null,
  started_at timestamptz,
  revealed boolean not null default false,
  version bigint not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.event_state (id) values (1) on conflict (id) do nothing;

-- 터치 묶음. 휴대폰이 0.6초마다 모아서 보낸 횟수가 한 줄씩 쌓입니다.
create table if not exists public.taps (
  id bigint generated always as identity primary key,
  participant_id bigint not null references public.participants (id) on delete cascade,
  round_id bigint references public.rounds (id) on delete set null,
  count int not null check (count > 0),
  client_id uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists taps_participant_idx on public.taps (participant_id);
create index if not exists taps_round_idx on public.taps (round_id);

-- 휴대폰별 마지막 전송 시각 (속도 제한용)
create table if not exists public.tap_clients (
  client_id uuid primary key,
  last_at timestamptz not null default now()
);

-- 2. 권한 확인 함수 -----------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- 3. 행 수준 보안(RLS) --------------------------------------------------

alter table public.admins enable row level security;
alter table public.participants enable row level security;
alter table public.rounds enable row level security;
alter table public.event_state enable row level security;
alter table public.taps enable row level security;
alter table public.tap_clients enable row level security;

drop policy if exists "admins read self" on public.admins;
create policy "admins read self" on public.admins
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "participants admin all" on public.participants;
create policy "participants admin all" on public.participants
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "rounds admin read" on public.rounds;
create policy "rounds admin read" on public.rounds
  for select to authenticated using (public.is_admin());

-- 관객 화면이 실시간 알림을 받을 수 있도록 상태 한 줄만 공개합니다.
drop policy if exists "state readable" on public.event_state;
create policy "state readable" on public.event_state
  for select to anon, authenticated using (true);

-- taps, tap_clients 는 정책이 없으므로 아래 함수로만 접근할 수 있습니다.

-- 4. 참가자 이름이 바뀌면 관객 화면도 새로 읽도록 신호 보내기 ----------

create or replace function public.bump_state()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.event_state set version = version + 1, updated_at = now() where id = 1;
  return null;
end;
$$;

drop trigger if exists participants_bump on public.participants;
create trigger participants_bump
  after insert or delete or update of name on public.participants
  for each statement execute function public.bump_state();

-- 5. 관객용 함수 --------------------------------------------------------

-- 지금 상태. 결과를 공개하기 전에는 숫자를 돌려주지 않습니다.
create or replace function public.public_state()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'active', s.active_participant_id is not null,
    'participant', (select p.name from public.participants p where p.id = s.active_participant_id),
    'revealed', s.revealed,
    'version', s.version,
    'results', case when s.revealed then (
      select coalesce(json_agg(json_build_object('id', r.id, 'name', r.name, 'taps', r.taps)
                               order by r.taps desc, r.sort_order, r.id), '[]'::json)
      from (
        select p.id, p.name, p.sort_order,
               coalesce((select sum(t.count) from public.taps t where t.participant_id = p.id), 0)::bigint as taps
        from public.participants p
      ) r
    ) else null end
  )
  from public.event_state s
  where s.id = 1;
$$;

-- 터치 묶음 받기. 연타 남용을 막기 위해
--   한 번에 최대 40회, 휴대폰마다 초당 최대 25회까지만 인정합니다.
create or replace function public.submit_taps(p_client uuid, p_count int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.event_state;
  last_seen timestamptz;
  allowed int;
begin
  if p_client is null or p_count is null or p_count < 1 then
    return 0;
  end if;

  select * into s from public.event_state where id = 1;
  if s.active_participant_id is null or s.revealed then
    return 0;
  end if;

  select last_at into last_seen from public.tap_clients where client_id = p_client for update;

  if last_seen is null then
    allowed := least(p_count, 40);
    insert into public.tap_clients (client_id, last_at) values (p_client, now())
      on conflict (client_id) do update set last_at = excluded.last_at;
  else
    allowed := least(p_count, 40, floor(extract(epoch from (now() - last_seen)) * 25)::int);
    if allowed < 1 then
      return 0;
    end if;
    update public.tap_clients set last_at = now() where client_id = p_client;
  end if;

  insert into public.taps (participant_id, round_id, count, client_id)
    values (s.active_participant_id, s.round_id, allowed, p_client);
  return allowed;
end;
$$;

-- 6. 관리자용 함수 ------------------------------------------------------

create or replace function public.require_admin()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;
end;
$$;

create or replace function public.admin_dashboard()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.event_state;
begin
  perform public.require_admin();
  select * into s from public.event_state where id = 1;
  return json_build_object(
    'state', row_to_json(s),
    'participants', coalesce((
      select json_agg(x order by x.sort_order, x.id)
      from (
        select p.id, p.name, p.sort_order,
               coalesce((select sum(t.count) from public.taps t where t.participant_id = p.id), 0)::bigint as taps
        from public.participants p
      ) x
    ), '[]'::json),
    'round_taps', coalesce((select sum(t.count) from public.taps t where s.round_id is not null and t.round_id = s.round_id), 0),
    'rounds', coalesce((
      select json_agg(r order by r.id)
      from (select id, participant_name, started_at, ended_at, taps from public.rounds where ended_at is not null) r
    ), '[]'::json),
    'now', now()
  );
end;
$$;

create or replace function public.admin_start(p_participant bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.event_state;
  pname text;
  rid bigint;
begin
  perform public.require_admin();
  select * into s from public.event_state where id = 1 for update;
  if s.active_participant_id is not null then
    raise exception 'already_active';
  end if;
  if s.revealed then
    raise exception 'revealed';
  end if;
  select name into pname from public.participants where id = p_participant;
  if pname is null then
    raise exception 'no_participant';
  end if;
  insert into public.rounds (participant_id, participant_name) values (p_participant, pname) returning id into rid;
  update public.event_state
    set active_participant_id = p_participant, round_id = rid, started_at = now(),
        version = version + 1, updated_at = now()
    where id = 1;
end;
$$;

create or replace function public.admin_stop()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.event_state;
begin
  perform public.require_admin();
  select * into s from public.event_state where id = 1 for update;
  if s.active_participant_id is null and s.round_id is null then
    return;
  end if;
  update public.event_state
    set active_participant_id = null, round_id = null, started_at = null,
        version = version + 1, updated_at = now()
    where id = 1;
  if s.round_id is not null then
    update public.rounds
      set ended_at = now(),
          taps = coalesce((select sum(t.count) from public.taps t where t.round_id = s.round_id), 0)
      where id = s.round_id;
  end if;
end;
$$;

create or replace function public.admin_reveal(p_revealed boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.event_state;
begin
  perform public.require_admin();
  select * into s from public.event_state where id = 1 for update;
  if p_revealed and s.active_participant_id is not null then
    raise exception 'active';
  end if;
  update public.event_state
    set revealed = coalesce(p_revealed, false), version = version + 1, updated_at = now()
    where id = 1;
end;
$$;

-- 모든 터치와 무대 기록을 지웁니다. 참가자 이름은 남습니다.
create or replace function public.admin_reset()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.require_admin();
  update public.event_state
    set active_participant_id = null, round_id = null, started_at = null, revealed = false,
        version = version + 1, updated_at = now()
    where id = 1;
  delete from public.taps where true;
  delete from public.rounds where true;
  delete from public.tap_clients where true;
end;
$$;

-- 7. 함수 실행 권한 -----------------------------------------------------

revoke execute on function public.public_state() from public;
revoke execute on function public.submit_taps(uuid, int) from public;
revoke execute on function public.admin_dashboard() from public;
revoke execute on function public.admin_start(bigint) from public;
revoke execute on function public.admin_stop() from public;
revoke execute on function public.admin_reveal(boolean) from public;
revoke execute on function public.admin_reset() from public;
revoke execute on function public.require_admin() from public;
revoke execute on function public.bump_state() from public;

grant execute on function public.public_state() to anon, authenticated;
grant execute on function public.submit_taps(uuid, int) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.admin_dashboard() to authenticated;
grant execute on function public.admin_start(bigint) to authenticated;
grant execute on function public.admin_stop() to authenticated;
grant execute on function public.admin_reveal(boolean) to authenticated;
grant execute on function public.admin_reset() to authenticated;

-- 8. 실시간 알림 --------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'event_state'
  ) then
    alter publication supabase_realtime add table public.event_state;
  end if;
end;
$$;
