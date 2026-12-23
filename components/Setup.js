export default function Setup() {
  return (
    <main className="shell">
      <div className="card">
        <h3>Supabase 연결이 필요해요</h3>
        <p>
          NEXT_PUBLIC_SUPABASE_URL 과 NEXT_PUBLIC_SUPABASE_ANON_KEY 환경 변수를 넣은 뒤 다시 배포해 주세요. 자세한 방법은 README 에
          있어요.
        </p>
      </div>
    </main>
  );
}
