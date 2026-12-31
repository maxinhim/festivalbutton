'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import Results from '@/components/Results';
import { audienceUrl, audienceQrSvg } from '@/lib/audience';

// 무대 전광판 화면. 행사장 스크린에 전체 화면으로 띄워 둡니다.
// 1초마다 이번 무대에 모인 터치 수를 확인하고, 늘어난 만큼 아래에서 초록 버블이 올라갑니다.
// 터치가 많을수록 버블이 더 많이, 더 크게, 더 천천히 올라가서 화면을 가득 채웁니다.
const POLL_MS = 1000;
const MAX_BUBBLES_PER_SEC = 500; // 터치 1번 = 버블 1개, 이보다 많으면 개수 대신 크기가 커집니다
const FULL_RATE = 1200; // 초당 터치가 이 정도면 최고조(화면 가득)
const ALIVE_MAX = 1800; // 동시에 떠 있는 버블 최대 개수 (화면이 버벅이면 자동으로 줄어듭니다)
const ALIVE_MIN = 400;
// 무대 배경 영상. public/stage-bg.mp4 에 두면 됩니다. 파일이 없으면 기본 무대 배경이 보입니다.
const BG_VIDEO = process.env.NEXT_PUBLIC_STAGE_VIDEO || '/stage-bg.mp4';

export default function StagePage() {
  const [view, setView] = useState('loading'); // loading | login | ready | error
  const [d, setD] = useState(null);
  const feed = useRef({ queue: 0, rate: 0, emit: 0 }); // 띄울 버블 수, 초당 터치(부드럽게 만든 값), 초당 띄우는 버블 수
  const last = useRef({ id: null, taps: 0, at: 0 });

  const load = useCallback(async () => {
    const { ok, status, data } = await api('/api/admin/stage');
    if (ok) {
      const id = data.round_id;
      const taps = Number(data.round_taps) || 0;
      const now = performance.now();
      const dt = last.current.at ? Math.min(5, Math.max(0.5, (now - last.current.at) / 1000)) : 1;
      const f = feed.current;
      if (id !== null && id === last.current.id && taps > last.current.taps) {
        const delta = taps - last.current.taps;
        f.rate = f.rate * 0.4 + (delta / dt) * 0.6;
        f.queue = Math.min(MAX_BUBBLES_PER_SEC * 2, f.queue + Math.min(delta, MAX_BUBBLES_PER_SEC * dt));
        f.emit = f.queue / (POLL_MS / 1000); // 다음 확인 때까지 1초 동안 고르게 띄웁니다
      } else {
        f.rate *= 0.4;
      }
      if (!data.open && id !== last.current.id) f.rate = 0;
      last.current = { id, taps, at: now };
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
  return <Stage d={d} feed={feed} offline={view === 'error'} />;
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

// 입체감 있는 초록 구슬 그림을 미리 그려 둡니다. 색이 조금씩 다른 세 가지를 번갈아 씁니다.
function makeSprite(hue) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const cx = size / 2;
  const r = size / 2 - 6;

  // 몸통: 왼쪽 위에서 빛을 받는 공
  const body = g.createRadialGradient(cx - r * 0.35, cx - r * 0.4, r * 0.05, cx, cx, r);
  body.addColorStop(0, `hsla(${hue},95%,86%,1)`);
  body.addColorStop(0.35, `hsla(${hue},78%,56%,1)`);
  body.addColorStop(0.8, `hsla(${hue},85%,30%,1)`);
  body.addColorStop(1, `hsla(${hue},90%,16%,1)`);
  g.fillStyle = body;
  g.beginPath();
  g.arc(cx, cx, r, 0, Math.PI * 2);
  g.fill();

  // 아래쪽 반사광: 바닥에서 튀어 올라온 빛
  const bounce = g.createRadialGradient(cx + r * 0.25, cx + r * 0.55, 0, cx + r * 0.25, cx + r * 0.55, r * 0.6);
  bounce.addColorStop(0, `hsla(${hue},100%,75%,0.55)`);
  bounce.addColorStop(1, `hsla(${hue},100%,75%,0)`);
  g.fillStyle = bounce;
  g.beginPath();
  g.arc(cx, cx, r, 0, Math.PI * 2);
  g.fill();

  // 가장자리 유리 테두리
  g.lineWidth = 4;
  g.strokeStyle = `hsla(${hue},100%,88%,0.55)`;
  g.beginPath();
  g.arc(cx, cx, r - 2, 0, Math.PI * 2);
  g.stroke();

  // 큰 하이라이트
  const spec = g.createRadialGradient(cx - r * 0.38, cx - r * 0.45, 0, cx - r * 0.38, cx - r * 0.45, r * 0.42);
  spec.addColorStop(0, 'rgba(255,255,255,0.95)');
  spec.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = spec;
  g.beginPath();
  g.ellipse(cx - r * 0.36, cx - r * 0.44, r * 0.42, r * 0.28, -0.7, 0, Math.PI * 2);
  g.fill();

  // 작은 반짝임
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  g.arc(cx + r * 0.42, cx + r * 0.36, r * 0.07, 0, Math.PI * 2);
  g.fill();
  return c;
}

function Stage({ d, feed, offline }) {
  const canvasRef = useRef(null);
  const [video, setVideo] = useState('loading'); // loading | ok | none
  const [qr, setQr] = useState({ svg: '', host: '' });

  useEffect(() => {
    const u = audienceUrl();
    audienceQrSvg(u)
      .then((svg) => setQr({ svg, host: u.replace(/^https?:\/\//, '').replace(/\/$/, '') }))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const sprites = [138, 145, 152].map(makeSprite);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0;
    let H = 0;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // 작은 버블은 멀리(흐리고 느리게), 큰 버블은 가까이(진하고 빠르게) 보여서 깊이가 생깁니다.
    const bubbles = []; // 작은 것부터 큰 것 순서로 그립니다
    let prev = performance.now();
    let raf = 0;

    let intensity = 0; // 0 조용함 ~ 1 최고조
    let aliveCap = ALIVE_MAX;
    let slow = 0;
    let acc = 0;
    let fast = 0;

    const spawn = () => {
      const base = Math.max(0.6, H / 1080);
      const z = Math.random(); // 0 멀리 ~ 1 가까이
      // 크기를 들쭉날쭉하게: 작은 것, 중간, 아주 큰 것을 섞습니다.
      // 투표가 많을수록 큰 것은 더 커지지만 작은 것도 계속 섞여서 크기 차이가 유지됩니다.
      const pick = Math.random();
      let vary;
      if (pick < 0.62) vary = (0.25 + Math.random() * 0.45) * (0.8 + 0.4 * intensity);
      else if (pick < 0.96) vary = (0.6 + Math.random() * 0.8) * (0.6 + 0.5 * intensity);
      else vary = (1.4 + Math.random() * 0.9) * (0.55 + 0.6 * intensity);
      const r = Math.min(H * 0.13, (7 + z * 68) * base * vary);
      const b = {
        x: W * (0.02 + Math.random() * 0.96),
        y: H + r + Math.random() * 60,
        r,
        z,
        vy: (H / (6.2 - z * 3.4 + Math.random() * 1.2)) * (1 - 0.3 * intensity), // 멀리 있는 건 6초쯤, 가까운 건 3초쯤
        amp: (6 + Math.random() * 18) * (0.6 + z),
        freq: 0.8 + Math.random() * 1.6,
        ph: Math.random() * Math.PI * 2,
        sq: Math.random() * Math.PI * 2,
        img: sprites[(Math.random() * sprites.length) | 0],
        t: 0,
      };
      let lo = 0;
      let hi = bubbles.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (bubbles[mid].r < r) lo = mid + 1;
        else hi = mid;
      }
      bubbles.splice(lo, 0, b);
    };

    const frame = (now) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      const f = feed.current;
      const target = Math.min(1, Math.sqrt(f.rate / FULL_RATE)); // 초당 20번이면 0.13, 300번이면 0.5, 1200번이면 1
      intensity += (target - intensity) * Math.min(1, dt * 1.5);

      // 화면이 버벅이면 동시에 띄우는 버블 수를 줄이고, 여유가 있으면 다시 늘립니다
      if (dt > 0.028) slow += 1;
      else if (dt < 0.019) fast += 1;
      if (slow > 20) {
        aliveCap = Math.max(ALIVE_MIN, aliveCap * 0.85);
        slow = 0;
        fast = 0;
      } else if (fast > 120) {
        aliveCap = Math.min(ALIVE_MAX, aliveCap * 1.1);
        fast = 0;
        slow = 0;
      }

      // 대기 중인 버블을 다음 확인 때까지 고르게 나눠서 띄웁니다
      if (f.queue > 0) {
        acc += Math.max(f.emit, 2) * dt;
        const n = Math.min(Math.floor(acc), Math.ceil(f.queue));
        acc -= n;
        for (let i = 0; i < n; i++) {
          // 한도에 닿으면 가장 위쪽 버블을 빼고 새 버블을 아래에서 올립니다
          if (bubbles.length >= aliveCap) {
            let top = 0;
            for (let j = 1; j < bubbles.length; j++) if (bubbles[j].y < bubbles[top].y) top = j;
            if (bubbles[top].y > H * 0.5) break; // 아직 위로 올라간 버블이 없으면 이번에는 쉬어 갑니다
            bubbles.splice(top, 1);
          }
          spawn();
        }
        f.queue = Math.max(0, f.queue - n);
      } else acc = 0;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (intensity > 0.02) {
        // 응원이 뜨거울수록 바닥에서 초록빛이 차오릅니다
        const glow = ctx.createLinearGradient(0, H, 0, H * (1 - 0.6 * intensity));
        glow.addColorStop(0, `rgba(46,204,113,${0.45 * intensity})`);
        glow.addColorStop(1, 'rgba(46,204,113,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, H * 0.3, W, H * 0.7);
      }
      let w = 0;
      for (let i = 0; i < bubbles.length; i++) {
        const b = bubbles[i];
        b.t += dt;
        b.y -= b.vy * dt;
        if (b.y < -b.r * 2) continue; // 화면 위로 나간 버블은 버립니다
        bubbles[w++] = b;
        const x = b.x + (reduce ? 0 : Math.sin(b.t * b.freq + b.ph) * b.amp);
        // 올라가면서 살짝 출렁이는 모양
        const s = reduce ? 0 : Math.sin(b.t * 3 + b.sq) * 0.04;
        const rw = b.r * (1 + s);
        const rh = b.r * (1 - s);
        const top = b.y / H;
        const fade = Math.min(1, top < 0.22 ? Math.max(0, top) / 0.22 : 1, b.t * 3);
        ctx.globalAlpha = (0.5 + b.z * 0.5) * fade;
        ctx.drawImage(b.img, x - rw, b.y - rh, rw * 2, rh * 2);
      }
      bubbles.length = w;
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [feed]);

  const full = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  // F 키(한글 자판이면 ㄹ)로 전체 화면 켜기/끄기. 글자를 입력하는 칸에서는 무시합니다.
  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.code === 'KeyF' || e.key === 'f' || e.key === 'F' || e.key === 'ㄹ') {
        e.preventDefault();
        if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
        else document.documentElement.requestFullscreen?.().catch(() => {});
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const open = !!d?.open;
  const name = open ? d.participant || '' : '';
  const len = Math.max(4, [...name].length);
  const nameSize = `min(${(40 / len).toFixed(2)}vw, 11vh)`;

  let label = '';
  let title = '슈퍼스타 사꽃';
  let sub = d ? '곧 다음 무대가 시작돼요' : '연결하는 중이에요';
  let size = 'min(6.5vw, 10vh)';
  if (open) {
    label = '지금 무대';
    title = name;
    sub = '초록 버튼을 눌러 응원해 주세요';
    size = nameSize;
  }
  const revealed = !open && !!d?.revealed;

  return (
    <main className={'stage' + (video === 'ok' ? ' has-video' : '')}>
      {video !== 'none' && (
        <video
          className="stage-video"
          src={BG_VIDEO}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          onLoadedData={() => setVideo('ok')}
          onError={() => setVideo('none')}
        />
      )}
      <div className="stage-deco" aria-hidden="true">
        <div className="spot spot-l" />
        <div className="spot spot-r" />
        <div className="curtain curtain-l" />
        <div className="curtain curtain-r" />
        <div className="floor" />
      </div>
      <div className="stage-shade" aria-hidden="true" />
      <canvas ref={canvasRef} className="bubbles" aria-hidden="true" />

      {revealed ? (
        <section className="board board-results" aria-live="polite">
          <div className="board-inner">
            <Results list={d.results} big />
          </div>
        </section>
      ) : (
        <section className="board" aria-live="polite">
          <div key={title} className="board-inner">
            {label ? <p className="board-label">{label}</p> : <p className="board-label board-label-quiet">사랑이꽃피는교회 연말 페스티벌</p>}
            <h1 className="board-name" style={{ fontSize: size }}>
              {title}
            </h1>
            <p className="board-sub">{sub}</p>
          </div>
        </section>
      )}

      {qr.svg && !revealed && (
        <aside className="stage-qr" aria-label="관객 투표 QR코드">
          <div className="stage-qr-img" dangerouslySetInnerHTML={{ __html: qr.svg }} />
          <p>QR 찍고 응원 투표</p>
        </aside>
      )}

      {offline && <p className="stage-off">연결이 잠시 끊겼어요. 자동으로 다시 연결할게요.</p>}
      <button className="stage-full" onClick={full} title="F 키로도 켜고 끌 수 있어요">
        전체 화면 (F)
      </button>
    </main>
  );
}
