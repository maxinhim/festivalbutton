'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { withRanks, fmt, mmss, errorText } from '@/lib/rank';
import Flower from '@/components/Flower';
import Setup from '@/components/Setup';

export default function AdminPage() {
  if (!supabase) return <Setup />;
  return <AdminGate />;
}

function Header({ onLogout }) {
  return (
    <header className="top">
      <div className="brand">
        <Flower />
        <div>
          <h1>슈퍼스타 사꽃</h1>
          <p className="sub">관리자 화면</p>
        </div>
      </div>
      {onLogout && (
        <button className="btn ghost" onClick={onLogout}>
          로그아웃
        </button>
      )}
    </header>
  );
}

function AdminGate() {
  const [session, setSession] = useState(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined)
    return (
      <main className="shell">
        <Header />
        <p className="small">불러오는 중이에요</p>
      </main>
    );
  if (!session) return <Login />;
  return <Dashboard session={session} />;
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setMsg('로그인하지 못했어요. 이메일과 비밀번호를 확인해 주세요.');
  };

  return (
    <main className="shell">
      <Header />
      <form className="card login" onSubmit={submit}>
        <h3>관리자 로그인</h3>
        <label htmlFor="email">이메일</label>
        <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label htmlFor="password">비밀번호</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <button className="btn go" disabled={busy}>
          {busy ? '확인 중' : '로그인'}
        </button>
        {msg && <p className="small">{msg}</p>}
      </form>
    </main>
  );
}

function Dashboard({ session }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [notAdmin, setNotAdmin] = useState(false);
  const [edits, setEdits] = useState({});
  const [sel, setSel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [newName, setNewName] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [origin, setOrigin] = useState('');
  const offset = useRef(0);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_dashboard');
    if (error) {
      if (error.message.includes('not_admin')) setNotAdmin(true);
      else setErr('서버와 연결이 불안정해요. 자동으로 다시 시도할게요.');
      return;
    }
    setErr('');
    offset.current = Date.parse(data.now) - Date.now();
    setD(data);
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
    load();
    const poll = setInterval(load, 1000);
    const clock = setInterval(() => setNow(Date.now()), 250);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [load]);

  const logout = () => supabase.auth.signOut();

  if (notAdmin)
    return (
      <main className="shell">
        <Header onLogout={logout} />
        <div className="card">
          <h3>관리자 권한이 없는 계정이에요</h3>
          <p>
            Supabase SQL Editor 에서 아래 문장을 실행하면 이 계정이 관리자가 돼요. 자세한 방법은 README 에 있어요.
          </p>
          <p>
            <code>{`insert into public.admins (user_id) values ('${session.user.id}');`}</code>
          </p>
        </div>
      </main>
    );

  if (!d)
    return (
      <main className="shell">
        <Header onLogout={logout} />
        {err ? <p className="notice">{err}</p> : <p className="small">불러오는 중이에요</p>}
      </main>
    );

  const s = d.state || {};
  const parts = d.participants || [];
  const active = s.active_participant_id != null;
  const revealed = !!s.revealed;
  const current = parts.find((p) => p.id === s.active_participant_id);
  const selId = parts.some((p) => p.id === sel) ? sel : active ? s.active_participant_id : parts[0]?.id ?? null;
  const elapsed = active && s.started_at ? (now + offset.current - Date.parse(s.started_at)) / 1000 : 0;
  const max = Math.max(1, ...parts.map((p) => Number(p.taps)));
  const rankOf = Object.fromEntries(withRanks(parts).map((p) => [p.id, p.rank]));

  const run = async (fn, args) => {
    setBusy(true);
    const { error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) setErr(errorText(error));
    else setErr('');
    await load();
  };

  const start = () => selId && run('admin_start', { p_participant: selId });
  const stop = () => run('admin_stop');
  const reveal = () =>
    setConfirm({
      text: '모든 관객 화면에 순위와 터치 수를 공개할까요?',
      yes: '공개하기',
      go: () => run('admin_reveal', { p_revealed: true }),
    });
  const unreveal = () => run('admin_reveal', { p_revealed: false });
  const reset = () =>
    setConfirm({
      text: '모든 참가자의 누적 터치와 무대별 기록을 지울까요? 참가자 이름은 그대로 남아요. 지운 기록은 되돌릴 수 없어요.',
      yes: '모두 지우기',
      go: () => run('admin_reset'),
    });

  const add = async (e) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const sort_order = Math.max(0, ...parts.map((p) => p.sort_order || 0)) + 1;
    const { error } = await supabase.from('participants').insert({ name, sort_order });
    if (error) setErr(errorText(error));
    else setNewName('');
    load();
  };

  const saveName = async (p) => {
    const value = edits[p.id];
    if (value === undefined) return;
    const name = value.trim();
    const next = { ...edits };
    delete next[p.id];
    if (!name || name === p.name) {
      setEdits(next);
      return;
    }
    const { error } = await supabase.from('participants').update({ name }).eq('id', p.id);
    if (error) setErr(errorText(error));
    setEdits(next);
    load();
  };

  const remove = (p) =>
    setConfirm({
      text: `'${p.name}'을(를) 삭제할까요? 누적 ${fmt(p.taps)}회도 함께 사라져요.`,
      yes: '삭제',
      go: async () => {
        const { error } = await supabase.from('participants').delete().eq('id', p.id);
        if (error) setErr(errorText(error));
        load();
      },
    });

  const stateText = active ? '투표 중 · ' + (current?.name ?? '') : revealed ? '결과 공개 중' : '대기 중';

  return (
    <main className="shell">
      <Header onLogout={logout} />
      {err && <p className="notice">{err}</p>}

      <div className="grid">
        <section className="card live">
          <div className="liveTop">
            <div>
              <span className="lbl">현재 상태</span>
              <strong className="state">{stateText}</strong>
            </div>
            <span className={'timer' + (active ? ' on' : '')}>{mmss(elapsed)}</span>
          </div>
          <div>
            <label htmlFor="curSel">무대에 오를 참가자</label>
            <select id="curSel" value={selId ?? ''} disabled={active} onChange={(e) => setSel(Number(e.target.value))}>
              {parts.length === 0 && <option value="">참가자를 먼저 추가해 주세요</option>}
              {parts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="row">
            <button className="btn go" onClick={start} disabled={busy || active || revealed || !selId}>
              투표 시작
            </button>
            <button className="btn stop" onClick={stop} disabled={busy || !active}>
              투표 중단
            </button>
          </div>
          <div className="liveTop">
            <span className="small">{active ? '이번 무대 터치 (진행 중)' : '진행 중인 투표가 없어요'}</span>
            <span className="big-n">{fmt(d.round_taps)}</span>
          </div>
          {revealed && !active && <p className="small">결과를 공개하는 중에는 투표를 시작할 수 없어요. 공개를 취소하면 시작할 수 있어요.</p>}
        </section>

        <section className="card">
          <div className="head">
            <h3>참가자와 누적 터치</h3>
            <span className="small">관리자에게만 보여요</span>
          </div>
          <ul className="plist">
            {parts.length === 0 && <li className="empty">참가자를 추가해 주세요</li>}
            {parts.map((p) => {
              const live = active && s.active_participant_id === p.id;
              return (
                <li key={p.id} className={live ? 'on' : ''}>
                  <span className="rk">{Number(p.taps) ? rankOf[p.id] + '위' : '–'}</span>
                  <input
                    type="text"
                    id={'nm' + p.id}
                    aria-label="참가자 이름"
                    maxLength={60}
                    value={edits[p.id] ?? p.name}
                    onChange={(e) => setEdits({ ...edits, [p.id]: e.target.value })}
                    onBlur={() => saveName(p)}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  />
                  <span className="cnt">{fmt(p.taps)}</span>
                  <button className="del" onClick={() => remove(p)} disabled={live} aria-label={p.name + ' 삭제'}>
                    삭제
                  </button>
                  <div className="bar">
                    <i style={{ width: (Number(p.taps) / max) * 100 + '%' }} />
                  </div>
                </li>
              );
            })}
          </ul>
          <form className="addForm" onSubmit={add}>
            <input
              type="text"
              id="newName"
              aria-label="새 참가자 이름"
              placeholder="참가자 이름 (예: 1번 청년부 워십)"
              maxLength={60}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button className="btn go" type="submit">
              추가
            </button>
          </form>
        </section>

        <section className="card">
          <h3>결과 공개</h3>
          <p>
            {active
              ? '투표를 멈춘 뒤에 공개할 수 있어요.'
              : revealed
                ? '지금 모든 관객 화면에 순위가 보이고 있어요. 취소하면 다시 대기 화면으로 돌아가요.'
                : '누르는 순간 모든 관객 화면에 순위와 터치 수가 떠요.'}
          </p>
          <button className="btn pubb" onClick={revealed ? unreveal : reveal} disabled={busy || active}>
            {revealed ? '공개 취소' : '전체 공개'}
          </button>
        </section>

        <section className="card">
          <h3>관객 접속 주소</h3>
          <p>이 주소를 화면에 띄우거나 QR 코드로 만들어 나눠 주세요.</p>
          <p>
            <code>{origin || '배포한 주소'}</code>
          </p>
        </section>

        <section className="card">
          <h3>무대별 기록</h3>
          <p>투표를 시작하고 멈출 때마다 한 줄씩 쌓여요.</p>
          <ol className="rounds">
            {(d.rounds || []).length === 0 && <li className="small">아직 기록이 없어요</li>}
            {(d.rounds || []).map((r) => (
              <li key={r.id}>
                {r.participant_name} · <b>{fmt(r.taps)}회</b>{' '}
                <span>({mmss((Date.parse(r.ended_at) - Date.parse(r.started_at)) / 1000)})</span>
              </li>
            ))}
          </ol>
          <button className="btn ghost" onClick={reset} disabled={busy || active}>
            모든 기록 초기화
          </button>
        </section>
      </div>

      {confirm && (
        <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="dlgTxt">
          <div className="box">
            <p id="dlgTxt">{confirm.text}</p>
            <div className="row">
              <button className="btn ghost" onClick={() => setConfirm(null)} autoFocus>
                취소
              </button>
              <button
                className="btn stop"
                onClick={() => {
                  const go = confirm.go;
                  setConfirm(null);
                  go();
                }}
              >
                {confirm.yes}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
