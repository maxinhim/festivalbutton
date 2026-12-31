'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import Flower from '@/components/Flower';

// 무대 전광판 화면. 행사장 스크린에 전체 화면으로 띄워 둡니다.
// 1초마다 이번 무대에 모인 터치 수를 확인하고, 늘어난 만큼 아래에서 초록 버블이 올라갑니다.
const POLL_MS = 1000;
const MAX_QUEUE = 600; // 한꺼번에 몰려도 이만큼까지만 띄웁니다
const MAX_ALIVE = 900; // 화면에 동시에 떠 있는 버블 최대 개수

export default function StagePage() {
  const [view, setView] = useState('loading'); // loading | login | ready | error
  const [d, setD] = useState(null);
  const queue = useRef(0);
  const last = useRef({ id: null, taps: 0 });

  const load = useCallback(async () => {
    const { ok, status, data } = await api('/api/admin/stage');
    if (ok) {
      const id = data.round_id;
      const taps = Number(data.round_taps) || 0;
      if (id !== null && id === last.current.id && taps > last.current.taps) {
        queue.current = Math.min(MAX_QUEUE, queue.current + (taps - last.current.taps));
      }
      last.current = { id, taps };
      setD(data);
      setView('ready');
    } else if (status === 401) setView('login');
    else setView((v) => (v === 'ready' ? v : 'error'));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (view !== 'ready') return;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [view, load]);

  if (view === 'login') return <Login onDone={load} />;
  return <Stage d={d} queue={queue} offline={view === 'error'} />;
}

function Login({ onDone }) {
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const { ok } = await api('/api/admin/login', { password });
    if (ok) onDone();
    else setMsg('비밀번호가 맞지 않아요.');
  };
  return (
    <main className="shell">
      <form className="card login" onSubmit={submit}>
        <h3>무대 화면 열기</h3>
        <p>무대 화면은 관리자 비밀번호로 열어요.</p>
        <label htmlFor="password">관리자 비밀번호</label>
        <input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button className="btn go">열기</button>
        {msg && <p className="small">{msg}</p>}
      </form>
    </main>
  );
}

function makeSprite() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const r = size / 2 - 2;
  const body = g.createRadialGradient(size * 0.38, size * 0.34, r * 0.1, size / 2, size / 2, r);
  body.addColorStop(0, 'rgba(190,255,210,0.95)');
  body.addColorStop(0.45, 'rgba(46,204,113,0.75)');
  body.addColorStop(1, 'rgba(10,120,55,0.55)');
  g.fillStyle = body;
  g.beginPath();
  g.arc(size / 2, size / 2, r, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(200,255,220,0.8)';
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath();
  g.ellipse(size * 0.36, size * 0.3, r * 0.22, r * 0.13, -0.6, 0, Math.PI * 2);
  g.fill();
  return c;
}

function Stage({ d, queue, offline }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const sprite = makeSprite();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0;
    let H = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const bubbles = [];
    let prev = performance.now();
    let raf = 0;

    const spawn = () => {
      const scale = Math.max(0.6, H / 1080);
      const r = (12 + Math.random() * 26) * scale;
      bubbles.push({
        x: W * (0.03 + Math.random() * 0.94),
        y: H + r + Math.random() * 40,
        r,
        vy: H / (2.6 + Math.random() * 2.2), // 화면을 2.6~4.8초에 올라갑니다
        amp: 8 + Math.random() * 26,
        freq: 1 + Math.random() * 2,
        ph: Math.random() * Math.PI * 2,
        t: 0,
      });
    };

    const frame = (now) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      // 대기 중인 버블을 1초 안쪽에 나눠서 띄웁니다
      if (queue.current > 0) {
        const n = Math.min(queue.current, Math.max(1, Math.ceil(queue.current / 40)), 12);
        for (let i = 0; i < n && bubbles.length < MAX_ALIVE; i++) spawn();
        queue.current -= n;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        b.t += dt;
        b.y -= b.vy * dt;
        const x = b.x + (reduce ? 0 : Math.sin(b.t * b.freq + b.ph) * b.amp);
        if (b.y < -b.r * 2) {
          bubbles.splice(i, 1);
          continue;
        }
        const top = b.y / H;
        ctx.globalAlpha = Math.max(0, Math.min(1, top < 0.25 ? top / 0.25 : 1, b.t * 4));
        ctx.drawImage(sprite, x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [queue]);

  const full = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const open = !!d?.open;
  const name = open ? d.participant || '' : '';
  const len = Math.max(4, [...name].length);
  const nameSize = `min(${(64 / len).toFixed(2)}vw, 19vh)`;

  return (
    <main className="stage">
      <div className="spot spot-l" />
      <div className="spot spot-r" />
      <div className="curtain curtain-l" />
      <div className="curtain curtain-r" />
      <div className="valance" />
      <div className="floor" />
      <canvas ref={canvasRef} className="bubbles" aria-hidden="true" />

      <div className="board-frame">
        <div className="board">
          {open ? (
            <>
              <p className="board-label">지금 무대</p>
              <h1 className="board-name" style={{ fontSize: nameSize }}>
                {name}
              </h1>
              <p className="board-sub">초록 버튼을 눌러 응원해 주세요</p>
            </>
          ) : d?.revealed ? (
            <>
              <p className="board-label">슈퍼스타 사꽃</p>
              <h1 className="board-name" style={{ fontSize: 'min(13vw, 19vh)' }}>
                결과 발표
              </h1>
              <p className="board-sub">휴대폰에서 순위를 확인해 주세요</p>
            </>
          ) : (
            <>
              <div className="board-logo">
                <Flower size={64} />
              </div>
              <h1 className="board-name" style={{ fontSize: 'min(12vw, 18vh)' }}>
                슈퍼스타 사꽃
              </h1>
              <p className="board-sub">{d ? '곧 다음 무대가 시작돼요' : '연결하는 중이에요'}</p>
            </>
          )}
        </div>
      </div>

      {offline && <p className="stage-off">연결이 잠시 끊겼어요. 자동으로 다시 연결할게요.</p>}
      <button className="stage-full" onClick={full}>
        전체 화면
      </button>
    </main>
  );
}
