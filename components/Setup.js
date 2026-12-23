export default function Setup({ what = 'db' }) {
  return (
    <div className="card">
      <h3>{what === 'password' ? '관리자 비밀번호 설정이 필요해요' : '데이터베이스 연결이 필요해요'}</h3>
      <p>
        {what === 'password'
          ? 'Vercel 프로젝트의 Environment Variables 에 ADMIN_PASSWORD 를 넣고 다시 배포해 주세요.'
          : 'Vercel 프로젝트의 Storage 에서 Neon 을 연결한 뒤 다시 배포해 주세요.'}{' '}
        자세한 방법은 README 에 있어요.
      </p>
    </div>
  );
}
