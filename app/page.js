'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { burst } from '@/lib/fx';
import Flower from '@/components/Flower';
import Results from '@/components/Results';
import Setup from '@/components/Setup';

// 터치를 모아서 보내는 간격(밀리초). 서버는 휴대폰마다 초당 25회, 한 번에 40회까지만 인정합니다.
const FLUSH_MS = 600;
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
  if (!supabase) return <Setup />;
  return <Audience />;
}

function Audience() {
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  const pending = useRef(0);
  const clientId = useRef(null);
  const activeRef = useRef(false);
  const wrapRef = useRef(null);
  const fxRef = useRef(null);
  const btnRef = useRef(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('public_state');
    if (error) {
      setErr('연결이 잠시 불안정해요. 자동으로 다시 연결할게요.');
      return;
    }
    setErr('');
    setSt(data);
    activeRef.current = !!data?.active && !data?.revealed;
    if (!activeRef.current) pending.current = 0;
  }, []);

  useEffect(() => {
    clientId.current = getClientId();
    load();

    // 상태가 바뀌면 실시간으로 알림을 받고, 혹시 놓쳐도 4초마다 다시 확인합니다.
    const channel = supabase
      .channel('event-state')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_state' }, () => load())
      .subscribe();
    const poll = setInterval(load, 4000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);

    const flush = setInterval(async () => {
      const n = pending.current;
      if (!n) return;
      pending.current = 0;
      if (!activeRef.current) return;
      const { error } = await supabase.rpc('submit_taps', { p_client: clientId.current, p_count: n });
      if (error) pending.current = Math.min(pending.current + n, MAX_PENDING);
    }, FLUSH_MS);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(poll);
      clearInterval(flush);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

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
