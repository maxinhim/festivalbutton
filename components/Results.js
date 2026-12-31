import { withRanks, fmt, fmtScore } from '@/lib/rank';

// 최종 순위. 점수 = 10번 이상 누른 사람들의 1인당 초당 평균 터치 수
export default function Results({ list, big = false }) {
  const ranked = withRanks(list || [], 'score');
  const max = Math.max(0.01, ...ranked.map((p) => p.score));
  const podium = [ranked[1], ranked[0], ranked[2]];
  return (
    <div className={'res' + (big ? ' res-big' : '')}>
      <h2>최종 순위</h2>
      {ranked.length > 0 && (
        <div className="podium">
          {podium.map((p, i) =>
            p ? (
              <div key={p.id} className={i === 1 ? 'p1' : ''}>
                <b>{p.rank}위</b>
                <span>{p.name}</span>
                <small>{fmtScore(p.score)}점</small>
              </div>
            ) : (
              <div key={'e' + i} className="empty" />
            )
          )}
        </div>
      )}
      <ol className="rank">
        {ranked.map((p) => (
          <li key={p.id}>
            <span className="n">{p.rank}</span>
            <span>
              {p.name} <small className="ppl">{fmt(p.people)}명</small>
            </span>
            <span className="t">{fmtScore(p.score)}</span>
            <div className="bar">
              <i style={{ width: (p.score / max) * 100 + '%' }} />
            </div>
          </li>
        ))}
      </ol>
      <p className="res-note">점수는 10번 이상 누른 사람들의 1인당 초당 평균 터치 수예요.</p>
    </div>
  );
}
