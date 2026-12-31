import './globals.css';

// 링크 미리보기(카카오톡 등)에 쓰일 공개 주소. 관객 QR 과 같은 값을 씁니다.
const SITE = (process.env.NEXT_PUBLIC_AUDIENCE_URL || 'https://festivalbutton.vercel.app').replace(/\/+$/, '');
const TITLE = '슈퍼스타 사꽃 투표 앱';
const DESCRIPTION = '사랑이꽃피는교회 연말 페스티벌, 초록 버튼을 연타해서 무대를 응원하세요.';

export const metadata = {
  metadataBase: new URL(SITE),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    type: 'website',
    url: SITE + '/',
    siteName: '슈퍼스타 사꽃',
    title: TITLE,
    description: DESCRIPTION,
    locale: 'ko_KR',
    images: [{ url: '/og.png?v=1', width: 1200, height: 630, alt: '슈퍼스타 사꽃 응원 투표, 초록 응원 버튼' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: ['/og.png?v=1'],
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#2a0b23',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Do+Hyeon&family=Noto+Sans+KR:wght@400;500;700;900&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
