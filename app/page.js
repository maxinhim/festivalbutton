'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { burst } from '@/lib/fx';
import { COUNTDOWN, TAP_START, TAP_MS, STOP_MS, MAX_TAPS, JOIN_SECONDS } from '@/lib/round';
import Flower from '@/components/Flower';
import Results from '@/components/Results';

// 기다리는 동안 서버에 상태를 묻는 간격(밀리초).
// 관리자가 시작을 누르면 휴대폰마다 이 간격 안에 신호를 받고, 받은 순간부터 3·2·1 과 10초를 따로 잽니다.
const IDLE_MS = 3000;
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

// 무대별로 이 휴대폰이 누른 횟수와 전송 여부를 기억합니다. 새로고침해도 다시 보내고, 다시 참여하지는 않습니다.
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default function AudiencePage() {
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  const [phase, setPhase] = useState({ kind: 'idle' }); // idle | count | tap | stop
  const [note, setNote] = useState('');

  const clientId = useRef(null);
  const store = useRef({});
  const offset = useRef(0); // 서버 시각 - 내 시각
  const phaseRef = useRef('idle');
  const countRef = useRef(0);
  const wrapRef = useRef(null);
  const fxRef = useRef(null);
  const btnRef = useRef(null);
  const syncRef = useRef(() => {});

  useEffect(() => {
    clientId.current = getClientId();
    store.current = readStore();
    let timer = null;
    let stopped = false;
    let running = false;

    const save = (id, patch) => {
      store.current[id] = { ...(store.current[id] || {}), ...patch };
      writeStore(store.current);
    };

    // 누른 횟수를 보냅니다. 마지막 전송은 마감 전까지 다시 시도합니다.
    const send = async (round, final) => {
      const id = round.id;
      const deadline = Date.parse(round.closes_at) - offset.current;
      let wait = 1000;
      for (;;) {
        const count = store.current[id]?.count || 0;
        const { ok, data } = await api('/api/submit', { client: clientId.current, round: id, count });
        if (ok) {
          if (final) {
            save(id, { sent: true });
            if (data.closed) setNote('집계가 마감된 뒤에 도착해서 이번 응원은 반영되지 않았어요.');
            else setNote('응원이 전달됐어요! 다음 무대를 기다려 주세요.');
          }
          return;
        }
        if (!final || stopped) return;
        if (Date.now() > deadline + 5000) {
          setNote('연결이 불안정해서 응원을 보내지 못했어요.');
          return;
        }
        setNote('응원을 보내는 중이에요. 화면을 닫지 말아 주세요.');
        await sleep(wait);
        wait = Math.min(wait * 2, 8000);
      }
    };

    const play = (round) => {
      phaseRef.current = 'count';
      countRef.current = 0;
      save(round.id, { count: 0, sent: false, closes_at: round.closes_at });
      setNote('');
      try {
        navigator.vibrate?.(30);
      } catch {}
      const t0 = performance.now();
      let midSent = false;
      let lastSaved = 0;
      const tick = setInterval(() => {
        const el = performance.now() - t0;
        if (el < TAP_START) {
          const step = [...COUNTDOWN].reverse().find((c) => el >= c.at);
          setPhase({ kind: 'count', text: step.text });
        } else if (el < TAP_START + TAP_MS) {
          phaseRef.current = 'tap';
          const remaining = Math.ceil((TAP_START + TAP_MS - el) / 1000);
          setPhase({ kind: 'tap', remaining });
          if (el - lastSaved > 500) {
            lastSaved = el;
            save(round.id, { count: countRef.current });
          }
          // 중간에 한 번 보내 둡니다. 마지막 전송이 실패해도 여기까지는 남습니다.
          if (!midSent && el >= TAP_START + TAP_MS / 2) {
            midSent = true;
            send(round, false);
          }
        } else {
          clearInterval(tick);
          phaseRef.current = 'stop';
          btnRef.current?.classList.remove('hit');
          save(round.id, { count: countRef.current });
          setPhase({ kind: 'stop' });
          try {
            navigator.vibrate?.([60, 60, 60]);
          } catch {}
          send(round, true);
          setTimeout(() => {
            phaseRef.current = 'idle';
            setPhase({ kind: 'idle' });
            syncRef.current();
          }, STOP_MS);
        }
      }, 50);
    };

    const onState = (data) => {
      offset.current = Date.parse(data.now) - Date.now();
      setSt(data);
      const round = data.round;
      if (!round || phaseRef.current !== 'idle') return;
      const rec = store.current[round.id];
      if (rec) {
        if (!rec.sent) send(round, true);
        return;
      }
      const age = (Date.now() + offset.current - Date.parse(round.started_at)) / 1000;
      if (age <= JOIN_SECONDS) play(round);
      else {
        save(round.id, { count: 0, sent: true, missed: true });
        setNote('이번 무대 투표 시간은 지나갔어요. 다음 무대를 기다려 주세요.');
      }
    };

    const sync = async () => {
      if (running || stopped) return;
      clearTimeout(timer);
      if (phaseRef.current !== 'idle') return; // 투표 중에는 묻지 않습니다
      running = true;
      const { ok, status, data } = await api('/api/sync', {});
      running = false;
      if (stopped) return;
      if (ok) {
        setErr('');
        onState(data);
      } else {
        setErr(status === 503 ? '아직 준비 중이에요. 관리자에게 알려 주세요.' : '연결이 잠시 불안정해요. 자동으로 다시 연결할게요.');
      }
      if (phaseRef.current === 'idle' && document.visibilityState === 'visible') {
        timer = setTimeout(sync, ok && data.revealed ? REVEALED_MS : IDLE_MS);
      }
    };
    syncRef.current = sync;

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
    countRef.current = Math.min(countRef.current + 1, MAX_TAPS);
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
  const tone = open ? (phase.remaining <= 3 ? 'red' : phase.remaining <= 6 ? 'yellow' : 'white') : '';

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
            <div className={'timer10 ' + tone} aria-live="off">
              {open ? phase.remaining : '\u00a0'}
            </div>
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
                ? '버튼을 마음껏 연타해서 응원해 주세요'
                : note || '무대가 시작되면 3, 2, 1 신호 뒤에 10초 동안 버튼이 열려요'}
            </p>
          </div>
        )}
        {err && <p className="err">{err}</p>}
      </div>

      {(phase.kind === 'count' || phase.kind === 'stop') && (
        <div className="cover" role="status" aria-live="assertive">
          <span key={phase.kind === 'count' ? phase.text : 'stop'} className={phase.kind === 'count' && phase.text.length > 1 ? 'word' : phase.kind === 'stop' ? 'word' : ''}>
            {phase.kind === 'count' ? phase.text : '그만!'}
          </span>
        </div>
      )}
    </main>
  );
}
