import './globals.css';

export const metadata = {
  title: '슈퍼스타 사꽃',
  description: '사랑이꽃피는교회 연말 페스티벌 응원 투표',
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
          href="https://fonts.googleapis.com/css2?family=Do+Hyeon&family=Noto+Sans+KR:wght@400;500;700&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
