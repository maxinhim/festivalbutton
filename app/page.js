'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { burst } from '@/lib/fx';
import { COUNTDOWN, TAP_START } from '@/lib/round';
import Flower from '@/components/Flower';
import Results from '@/components/Results';

// 서버와 주고받는 간격(밀리초).
// 기다리는 동안에는 3초마다 상태를 묻고, 투표 중에는 1.5초마다 지금까지 누른 횟수를 보내면서 종료 신호를 확인합니다.
const IDLE_MS = 3000;
const ACTIVE_MS = 1500;
const REVEALED_MS = 6000;
const STORE_KEY = 'sakkot-rounds';

function getClientId() {
  try {
    let id = localStorage.getItem('sakkot-client');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('sakkot-client', id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

// 무대별로 이 휴대폰이 누른 횟수를 기억합니다. 새로고침해도 이어서 세고, 처음부터 다시 세지 않습니다.
function readStore() {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
  } catch {
    return {};
  }
}
function writeStore(store) {
  try {
    const ids = Object.keys(store).sort((a, b) => Number(b) - Number(a)).slice(0, 30);
    localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(ids.map((k) => [k, store[k]]))));
  } catch {}
}

export default function AudiencePage() {
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  const [phase, setPhase] = useState({ kind: 'idle' }); // idle | count | tap
  const [note, setNote] = useState('');

  const clientId = useRef(null);
  const store = useRef({});
  const phaseRef = useRef('idle');
  const roundRef = useRef(null); // 지금 참여 중인 무대
  const countRef = useRef(0);
  const finalRef = useRef(null); // 종료 뒤 마지막으로 보낼 { id, count }
  const wrapRef = useRef(null);
  const fxRef = useRef(null);
  const btnRef = useRef(null);

  useEffect(() => {
    clientId.current = getClientId();
    store.current = readStore();
    let timer = null;
    let stopped = false;
    let running = false;
    let again = false;

    const save = (id, patch) => {
      store.current[id] = { ...(store.current[id] || {}), ...patch };
      writeStore(store.current);
    };

    const schedule = (ms) => {
      clearTimeout(timer);
      if (!stopped && document.visibilityState === 'visible') timer = setTimeout(sync, ms);
    };

    const openTap = (round, count) => {
      roundRef.current = round;
      countRef.current = count;
      phaseRef.current = 'tap';
      setPhase({ kind: 'tap' });
    };

    const play = (round) => {
      roundRef.current = round;
      countRef.current = 0;
      phaseRef.current = 'count';
      save(round.id, { count: 0 });
      setNote('');
      try {
        navigator.vibrate?.(30);
      } catch {}
      const t0 = performance.now();
      const tick = setInterval(() => {
        const el = performance.now() - t0;
        if (el < TAP_START) {
          const step = [...COUNTDOWN].reverse().find((c) => el >= c.at);
          setPhase({ kind: 'count', text: step.text });
        } else {
          clearInterval(tick);
          openTap(round, 0);
          schedule(ACTIVE_MS);
        }
      }, 50);
    };

    const endRound = () => {
      const round = roundRef.current;
      if (!round) return;
      save(round.id, { count: countRef.current, ended: true });
      finalRef.current = { id: round.id, count: countRef.current };
      roundRef.current = null;
      phaseRef.current = 'idle';
      btnRef.current?.classList.remove('hit');
      setPhase({ kind: 'idle' });
      setNote('투표가 끝났어요. 응원이 전달됐어요!');
    };

    const onState = (data) => {
      setSt(data);
      const round = data.round;
      if (phaseRef.current === 'tap') {
        if (!round || round.id !== roundRef.current?.id) endRound();
        return;
      }
      if (phaseRef.current !== 'idle' || !round) return;
      const rec = store.current[round.id];
      if (rec?.ended) return;
      if (rec) openTap(round, rec.count || 0); // 새로고침했을 때는 카운트다운 없이 이어서
      else play(round);
    };

    async function sync() {
      if (stopped) return;
      if (running) {
        again = true;
        return;
      }
      clearTimeout(timer);
      if (phaseRef.current === 'count') return; // 카운트다운이 끝나면 다시 시작합니다
      running = true;
      let body = {};
      let sentFinal = null;
      if (phaseRef.current === 'tap' && roundRef.current) {
        save(roundRef.current.id, { count: countRef.current });
        body = { client: clientId.current, round: roundRef.current.id, count: countRef.current };
      } else if (finalRef.current) {
        sentFinal = finalRef.current;
        body = { client: clientId.current, round: sentFinal.id, count: sentFinal.count };
      }
      const { ok, status, data } = await api('/api/sync', body);
      running = false;
      if (stopped) return;
      if (ok) {
        setErr('');
        if (sentFinal && finalRef.current === sentFinal) finalRef.current = null;
        onState(data);
      } else {
        setErr(status === 503 ? '아직 준비 중이에요. 관리자에게 알려 주세요.' : '연결이 잠시 불안정해요. 자동으로 다시 연결할게요.');
      }
      if (again || (finalRef.current && ok)) {
        // 종료를 알게 되면 마지막 횟수를 바로 한 번 더 보냅니다
        again = false;
        schedule(0);
      } else if (phaseRef.current === 'tap') schedule(ACTIVE_MS);
      else if (phaseRef.current === 'idle') schedule(finalRef.current ? 1000 : ok && data.revealed ? REVEALED_MS : IDLE_MS);
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') sync();
    };
    document.addEventListener('visibilitychange', onVisible);
    sync();

    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const tap = (x, y) => {
    if (phaseRef.current !== 'tap') return;
    countRef.current += 1;
    burst(fxRef.current, x, y);
    try {
      navigator.vibrate?.(6);
    } catch {}
  };
  const onPointerDown = (e) => {
    if (phaseRef.current !== 'tap') return;
    btnRef.current?.classList.add('hit');
    const r = wrapRef.current.getBoundingClientRect();
    tap(e.clientX - r.left, e.clientY - r.top);
  };
  const release = () => btnRef.current?.classList.remove('hit');
  const onClick = (e) => {
    // 키보드(Enter, Space)로 누른 경우
    if (e.detail === 0) {
      const r = wrapRef.current.getBoundingClientRect();
      tap(r.width / 2, r.height / 2);
    }
  };

  const playing = phase.kind !== 'idle';
  const open = phase.kind === 'tap';
  const revealed = !!st?.revealed && !playing;
  const name = st?.round?.participant;

  return (
    <main className="aud-page">
      <div className="phone">
        <div className="pbar">
          <span className="brandmini">
            <Flower size={30} />
            슈퍼스타 사꽃
          </span>
          <span className={'chip' + (playing ? ' on' : revealed ? ' pub' : '')}>
            {playing ? '투표 중' : revealed ? '결과 발표' : '대기 중'}
          </span>
        </div>

        {revealed ? (
          <Results list={st.results} />
        ) : (
          <div className="vote">
            <p className="now">{playing ? '지금 무대' : st ? '다음 무대를 기다리고 있어요' : '연결하는 중이에요'}</p>
            <h2>{playing && name ? name : '곧 시작해요'}</h2>
            <div className={'btnwrap' + (open ? ' live' : '')} ref={wrapRef}>
              <button
                ref={btnRef}
                className="big"
                aria-label="응원 버튼"
                disabled={!open}
                onPointerDown={onPointerDown}
                onPointerUp={release}
                onPointerCancel={release}
                onPointerLeave={release}
                onClick={onClick}
                onContextMenu={(e) => e.preventDefault()}
              >
                {open ? '응원하기' : '잠김'}
              </button>
              <div className="fx" ref={fxRef} />
            </div>
            <p className="hint">
              {open
                ? '투표가 끝날 때까지 버튼을 마음껏 연타해 주세요'
                : note || '무대가 시작되면 3, 2, 1 신호 뒤에 버튼이 열려요'}
            </p>
          </div>
        )}
        {err && <p className="err">{err}</p>}
      </div>

      {phase.kind === 'count' && (
        <div className="cover" role="status" aria-live="assertive">
          <span key={phase.text} className={phase.text.length > 1 ? 'word' : ''}>
            {phase.text}
          </span>
        </div>
      )}
    </main>
  );
}
