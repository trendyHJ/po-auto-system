import { useEffect } from 'react';

const API = '';
const KRW = n => (n != null ? Number(n).toLocaleString('ko-KR') + '원' : '-');
const typeColor = t => t === '발주' ? { bg: '#eff6ff', color: '#1d4ed8' } : t === '수주' ? { bg: '#f0fdf4', color: '#15803d' } : { bg: '#f3f4f6', color: '#6b7280' };

export default function Dashboard({ stats, setStats, onViewAll, onSelectOrder }) {
  useEffect(() => {
    fetch(`${API}/api/stats`).then(r => r.json()).then(setStats).catch(() => {});
    const t = setInterval(() => {
      fetch(`${API}/api/stats`).then(r => r.json()).then(setStats).catch(() => {});
    }, 15_000);
    return () => clearInterval(t);
  }, []);

  if (!stats) return <div style={{ padding: 40, color: '#6b7280' }}>데이터 로딩 중…</div>;

  const cards = [
    { label: '전체 등록건',  value: stats.total,    sub: '건',  color: '#4f46e5', bg: '#eef2ff' },
    { label: '발주',        value: stats.po,        sub: '건',  color: '#2563eb', bg: '#eff6ff' },
    { label: '수주',        value: stats.so,        sub: '건',  color: '#059669', bg: '#ecfdf5' },
    { label: '오늘 신규',   value: stats.today,     sub: '건',  color: '#d97706', bg: '#fffbeb' },
    { label: '총 발주금액', value: KRW(stats.totalAmt), sub: '', color: '#7c3aed', bg: '#f5f3ff', wide: true },
  ];

  return (
    <div style={{ padding: '32px 32px 40px' }}>
      <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 6px', color: '#1e1b4b' }}>대시보드</h1>
      <p style={{ color: '#6b7280', marginBottom: 28, fontSize: 14 }}>
        Outlook 이메일을 자동 스캔하여 발주·수주를 등록합니다
      </p>

      {/* Stat cards */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 32 }}>
        {cards.map(c => (
          <div key={c.label} style={{
            flex: c.wide ? '1 1 100%' : '1 1 180px',
            background: '#fff', borderRadius: 14, padding: '20px 24px',
            boxShadow: '0 1px 4px rgba(0,0,0,0.07)', border: '1px solid #e5e7eb',
            display: 'flex', alignItems: c.wide ? 'center' : 'flex-start',
            justifyContent: c.wide ? 'space-between' : 'flex-start',
            flexDirection: c.wide ? 'row' : 'column', gap: c.wide ? 0 : 4,
          }}>
            <span style={{ fontSize: 13, color: '#6b7280', fontWeight: 600 }}>{c.label}</span>
            <span style={{ fontSize: c.wide ? 28 : 32, fontWeight: 800, color: c.color }}>
              {c.value}<span style={{ fontSize: 14, fontWeight: 500 }}>{c.sub}</span>
            </span>
          </div>
        ))}
      </div>

      {/* Recent orders */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.07)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 24px', borderBottom: '1px solid #f3f4f6' }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: '#1e1b4b' }}>최근 등록</h2>
          <button onClick={onViewAll} style={btn}>전체 보기 →</button>
        </div>
        {stats.recent?.length === 0 && (
          <div style={{ padding: '40px', textAlign: 'center', color: '#9ca3af' }}>
            아직 등록된 발주·수주가 없습니다
          </div>
        )}
        {stats.recent?.map(o => {
          const tc = typeColor(o.type);
          return (
            <div key={o.id} onClick={() => onSelectOrder(o.id)} style={row}>
              <span style={{ ...pill, background: tc.bg, color: tc.color }}>{o.type}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {o.email_subject}
                </div>
                <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>
                  {o.email_from_name || o.email_from} · {o.supplier || o.buyer || '—'}
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                {o.total ? <div style={{ fontWeight: 700, color: '#4f46e5', fontSize: 14 }}>{KRW(o.total)}</div> : null}
                <div style={{ fontSize: 12, color: '#9ca3af' }}>
                  {o.email_date ? new Date(o.email_date).toLocaleDateString('ko-KR') : '—'}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Last scan info */}
      {stats.lastScan && (
        <div style={{ marginTop: 16, fontSize: 12, color: '#9ca3af' }}>
          마지막 스캔: {new Date(stats.lastScan.scanned_at).toLocaleString('ko-KR')} —
          {stats.lastScan.emails_found}건 발견, {stats.lastScan.emails_new}건 신규 등록
          {stats.lastScan.error && <span style={{ color: '#ef4444' }}> · 오류: {stats.lastScan.error}</span>}
        </div>
      )}
    </div>
  );
}

const btn = {
  background: 'none', border: '1px solid #e5e7eb', borderRadius: 7,
  padding: '6px 14px', cursor: 'pointer', fontSize: 13, color: '#4f46e5', fontWeight: 600,
};
const row = {
  display: 'flex', alignItems: 'center', gap: 14, padding: '14px 24px',
  borderBottom: '1px solid #f9fafb', cursor: 'pointer', transition: 'background 0.1s',
  ':hover': { background: '#f9fafb' },
};
const pill = {
  display: 'inline-block', padding: '3px 10px', borderRadius: 20,
  fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0,
};
