'use client';

import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';

// 관객에게 알려 줄 공개 운영 주소. Vercel 의 배포별 주소(festivalbutton-xxxx-....vercel.app)는
// 배포 보호 때문에 Vercel 로그인을 요구하므로, 항상 운영 주소로 QR 코드를 만듭니다.
// 바꾸려면 Vercel 환경 변수 NEXT_PUBLIC_AUDIENCE_URL 에 넣고 다시 배포하세요.
const PUBLIC_URL = process.env.NEXT_PUBLIC_AUDIENCE_URL || 'https://festivalbutton.vercel.app';

function audienceUrl() {
  const { hostname, origin } = window.location;
  // 내 PC 에서 시험할 때는 지금 주소를 그대로 씁니다.
  const base = hostname === 'localhost' || hostname === '127.0.0.1' ? origin : PUBLIC_URL;
  return base.replace(/\/+$/, '') + '/';
}

// 외부 서비스 없이 브라우저 안에서 QR 코드를 직접 그립니다.
export default function AudienceQR() {
  const [url, setUrl] = useState('');
  const [svg, setSvg] = useState('');
  const [big, setBig] = useState(false);
  const [copied, setCopied] = useState('');
  const [elsewhere, setElsewhere] = useState(false);
  const overlayRef = useRef(null);

  useEffect(() => {
    const u = audienceUrl();
    setUrl(u);
    setElsewhere(new URL(u).host !== window.location.host);
    QRCode.toString(u, {
      type: 'svg',
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#1c0617', light: '#ffffff' },
    })
      .then(setSvg)
      .catch(() => setSvg(''));
  }, []);

  useEffect(() => {
    if (!big) return;
    const onKey = (e) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    // 행사장 화면에서 전체 화면으로 띄웁니다. 브라우저가 막으면 화면 안에서만 크게 보여요.
    overlayRef.current?.requestFullscreen?.().catch(() => {});
    return () => document.removeEventListener('keydown', onKey);
  }, [big]);

  const close = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    setBig(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied('주소를 복사했어요');
    } catch {
      setCopied('복사하지 못했어요. 주소를 길게 눌러 복사해 주세요.');
    }
    setTimeout(() => setCopied(''), 2500);
  };

  const host = url.replace(/^https?:\/\//, '').replace(/\/$/, '');

  return (
    <section className="card qrcard">
      <h3>관객 접속 QR코드</h3>
      <p>휴대폰 카메라로 찍으면 바로 관객 화면이 열려요.</p>
      {svg ? (
        <div className="qr" role="img" aria-label={'관객 화면 주소 QR코드: ' + url} dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <div className="qr qr-empty">QR코드를 만드는 중이에요</div>
      )}
      <p className="qrurl">
        <code>{host || '주소 확인 중'}</code>
      </p>
      {elsewhere && (
        <p className="small">
          지금 보고 계신 주소와 관객 주소가 달라요. 관객에게는 위 주소를 알려 주세요. 배포별 주소는 Vercel 로그인을 요구할 수 있어요.
        </p>
      )}
      <div className="row">
        <button className="btn pubb" onClick={() => setBig(true)} disabled={!svg}>
          크게 띄우기
        </button>
        <button className="btn ghost" onClick={copy} disabled={!url}>
          주소 복사
        </button>
      </div>
      {copied && <p className="small">{copied}</p>}

      {big && (
        <div className="qrbig" ref={overlayRef} role="dialog" aria-modal="true" aria-label="관객 접속 QR코드 크게 보기">
          <h2>슈퍼스타 사꽃 응원 투표</h2>
          <p>휴대폰 카메라로 QR코드를 찍어 들어오세요</p>
          <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />
          <p className="qrbig-url">{host}</p>
          <button className="btn ghost" onClick={close} autoFocus>
            닫기
          </button>
        </div>
      )}
    </section>
  );
}
