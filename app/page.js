'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { burst } from '@/lib/fx';
import Flower from '@/components/Flower';
import Results from '@/components/Results';

// 서버와 주고받는 간격(밀리초).
// 투표 중에는 모아 둔 터치를 1.5초마다 보내고, 기다리는 동안에는 3초마다 상태만 확인합니다.
// 서버는 휴대폰마다 초당 25회, 한 번에 40회까지만 인정합니다.
const ACTIVE_MS = 1500;
const IDLE_MS = 3000;
const REVEALED_MS = 6000;
const MAX_PENDING = 40;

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

export default function AudiencePage() {
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  const pending = useRef(0);
  const activeRef = useRef(false);
  const wrapRef = useRef(null);
  const fxRef = useRef(null);
  const btnRef = useRef(null);

  useEffect(() => {
    const clientId = getClientId();
    let timer = null;
    let stopped = false;
    let running = false;

    const sync = async () => {
      if (running) return;
      running = true;
      clearTimeout(timer);
      const n = activeRef.current ? pending.current : 0;
      pending.current = 0;
      const { ok, status, data } = await api('/api/sync', { client: clientId, taps: n });
      running = false;
      if (stopped) return;
      if (ok) {
        setErr('');
        setSt(data);
        activeRef.current = !!data.active && !data.revealed;
        if (!activeRef.current) pending.current = 0;
      } else {
        if (activeRef.current) pending.current = Math.min(pending.current + n, MAX_PENDING);
        setErr(status === 503 ? '아직 준비 중이에요. 관리자에게 알려 주세요.' : '연결이 잠시 불안정해요. 자동으로 다시 연결할게요.');
      }
      const wait = activeRef.current ? ACTIVE_MS : data?.revealed ? REVEALED_MS : IDLE_MS;
      if (document.visibilityState === 'visible') timer = setTimeout(sync, wait);
    };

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
    if (!activeRef.current) return;
    pending.current = Math.min(pending.current + 1, MAX_PENDING);
    burst(fxRef.current, x, y);
    try {
      navigator.vibrate?.(6);
    } catch {}
  };

  const onPointerDown = (e) => {
    if (!activeRef.current) return;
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

  const revealed = !!st?.revealed;
  const active = !!st?.active && !revealed;

  return (
    <main className="aud-page">
      <div className="phone">
        <div className="pbar">
          <span className="brandmini">
            <Flower size={30} />
            슈퍼스타 사꽃
          </span>
          <span className={'chip' + (active ? ' on' : revealed ? ' pub' : '')}>
            {active ? '투표 중' : revealed ? '결과 발표' : '대기 중'}
          </span>
        </div>

        {revealed ? (
          <Results list={st.results} />
        ) : (
          <div className="vote">
            <p className="now">{active ? '지금 무대' : st ? '다음 무대를 기다리고 있어요' : '연결하는 중이에요'}</p>
            <h2>{active ? st.participant : '곧 시작해요'}</h2>
            <div className={'btnwrap' + (active ? ' live' : '')} ref={wrapRef}>
              <button
                ref={btnRef}
                className="big"
                aria-label="응원 버튼"
                disabled={!active}
                onPointerDown={onPointerDown}
                onPointerUp={release}
                onPointerCancel={release}
                onPointerLeave={release}
                onClick={onClick}
                onContextMenu={(e) => e.preventDefault()}
              >
                {active ? '응원하기' : '잠김'}
              </button>
              <div className="fx" ref={fxRef} />
            </div>
            <p className="hint">
              {active ? '버튼을 마음껏 연타해서 응원해 주세요' : '관리자가 투표를 시작하면 버튼이 초록색으로 켜져요'}
            </p>
          </div>
        )}
        {err && <p className="err">{err}</p>}
      </div>
    </main>
  );
}
