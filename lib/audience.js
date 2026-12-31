import QRCode from 'qrcode';

// 관객에게 알려 줄 공개 운영 주소. Vercel 의 배포별 주소(festivalbutton-xxxx-....vercel.app)는
// 배포 보호 때문에 Vercel 로그인을 요구하므로, 항상 운영 주소로 QR 코드를 만듭니다.
// 바꾸려면 Vercel 환경 변수 NEXT_PUBLIC_AUDIENCE_URL 에 넣고 다시 배포하세요.
const PUBLIC_URL = process.env.NEXT_PUBLIC_AUDIENCE_URL || 'https://festivalbutton.vercel.app';

export function audienceUrl() {
  const { hostname, origin } = window.location;
  // 내 PC 에서 시험할 때는 지금 주소를 그대로 씁니다.
  const base = hostname === 'localhost' || hostname === '127.0.0.1' ? origin : PUBLIC_URL;
  return base.replace(/\/+$/, '') + '/';
}

// 관리자 화면과 무대 화면이 같은 모양(진한 녹색 점, 흰 바탕)의 QR 코드를 씁니다.
export function audienceQrSvg(url) {
  return QRCode.toString(url, {
    type: 'svg',
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0b6a36', light: '#ffffff' },
  });
}
