import { withRanks, fmt } from '@/lib/rank';

export default function Results({ list }) {
  const ranked = withRanks(list || []);
  const max = Math.max(1, ...ranked.map((p) => p.taps));
  const podium = [ranked[1], ranked[0], ranked[2]];
  return (
    <div className="res">
      <h2>최종 순위</h2>
      {ranked.length > 0 && (
        <div className="podium">
          {podium.map((p, i) =>
            p ? (
              <div key={p.id} className={i === 1 ? 'p1' : ''}>
                <b>{p.rank}위</b>
                <span>{p.name}</span>
                <small>{fmt(p.taps)}회</small>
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
            <span>{p.name}</span>
            <span className="t">{fmt(p.taps)}</span>
            <div className="bar">
              <i style={{ width: (p.taps / max) * 100 + '%' }} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
