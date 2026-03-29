import { useState, useEffect, useCallback } from 'react';

const API = '';
const KRW = n => n != null ? Number(n).toLocaleString('ko-KR') + '원' : '-';

const TYPE_COLORS = {
  '발주': { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  '수주': { bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
  '기타': { bg: '#f3f4f6', color: '#6b7280', border: '#e5e7eb' },
};
const STATUS_LABELS = {
  new:       { label: '신규',   bg: '#fef3c7', color: '#92400e' },
  confirmed: { label: '확인됨', bg: '#dbeafe', color: '#1e40af' },
  completed: { label: '완료',   bg: '#d1fae5', color: '#065f46' },
  cancelled: { label: '취소',   bg: '#fee2e2', color: '#991b1b' },
};

export default function OrderList({ onSelectOrder, selectedId }) {
  const [orders,  setOrders]  = useState([]);
  const [search,  setSearch]  = useState('');
  const [type,    setType]    = useState('');
  const [status,  setStatus]  = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (type)   params.set('type',   type);
      if (status) params.set('status', status);
      const r = await fetch(`${API}/api/orders?${params}`);
      setOrders(await r.json());
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [search, type, status]);

  useEffect(() => { load(); }, [load]);

  // Auto-refresh every 20s
  useEffect(() => {
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, [load]);

  return (
    <div style={{ padding: '32px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: '#1e1b4b', flex: 1 }}>발주·수주 목록</h1>
        <span style={{ fontSize: 13, color: '#6b7280' }}>총 {orders.length}건</span>
        <button onClick={load} style={filterBtn}>↻ 새로고침</button>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
        <input
          placeholder="이메일 제목, 업체명, 발주번호 검색…"
          value={search} onChange={e => setSearch(e.target.value)}
          style={searchInput}
          onKeyDown={e => e.key === 'Enter' && load()}
        />
        <select value={type} onChange={e => setType(e.target.value)} style={selectStyle}>
          <option value="">전체 유형</option>
          <option value="발주">발주</option>
          <option value="수주">수주</option>
          <option value="기타">기타</option>
        </select>
        <select value={status} onChange={e => setStatus(e.target.value)} style={selectStyle}>
          <option value="">전체 상태</option>
          <option value="new">신규</option>
          <option value="confirmed">확인됨</option>
          <option value="completed">완료</option>
          <option value="cancelled">취소</option>
        </select>
      </div>

      {/* Table */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.06)' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#f9fafb' }}>
                {['유형','이메일 제목','공급/구매사','발주번호','납기일','금액','상태','수신일'].map(h => (
                  <th key={h} style={th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: 32, color: '#9ca3af' }}>로딩 중…</td></tr>
              )}
              {!loading && orders.length === 0 && (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: 40, color: '#9ca3af' }}>
                  {search || type || status ? '검색 결과가 없습니다' : '아직 등록된 발주·수주가 없습니다'}
                </td></tr>
              )}
              {orders.map(o => {
                const tc = TYPE_COLORS[o.type] || TYPE_COLORS['기타'];
                const sc = STATUS_LABELS[o.status] || STATUS_LABELS['new'];
                const isSelected = o.id === selectedId;
                return (
                  <tr key={o.id} onClick={() => onSelectOrder(o.id)} style={{
                    cursor: 'pointer', borderBottom: '1px solid #f3f4f6',
                    background: isSelected ? '#f0f7ff' : 'transparent',
                    transition: 'background 0.1s',
                  }}>
                    <td style={td}>
                      <span style={{ ...chip, background: tc.bg, color: tc.color, border: `1px solid ${tc.border}` }}>
                        {o.type}
                      </span>
                    </td>
                    <td style={{ ...td, maxWidth: 260 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {o.email_subject}
                      </div>
                      <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>
                        {o.email_from_name || o.email_from}
                      </div>
                    </td>
                    <td style={td}><span style={{ fontSize: 13 }}>{o.supplier || o.buyer || '—'}</span></td>
                    <td style={td}><code style={{ fontSize: 12, color: '#6b7280' }}>{o.po_number || '—'}</code></td>
                    <td style={td}><span style={{ fontSize: 13 }}>{o.delivery_date ? new Date(o.delivery_date).toLocaleDateString('ko-KR') : '—'}</span></td>
                    <td style={{ ...td, textAlign: 'right' }}>
                      <span style={{ fontWeight: 700, fontSize: 13, color: '#4f46e5' }}>
                        {o.total ? KRW(o.total) : '—'}
                      </span>
                    </td>
                    <td style={td}>
                      <span style={{ ...chip, background: sc.bg, color: sc.color }}>
                        {sc.label}
                      </span>
                    </td>
                    <td style={td}>
                      <span style={{ fontSize: 12, color: '#9ca3af' }}>
                        {o.email_date ? new Date(o.email_date).toLocaleDateString('ko-KR') : '—'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const th = {
  padding: '11px 14px', textAlign: 'left', fontSize: 12,
  fontWeight: 700, color: '#6b7280', borderBottom: '1px solid #e5e7eb',
  whiteSpace: 'nowrap',
};
const td = { padding: '12px 14px', verticalAlign: 'middle' };
const chip = {
  display: 'inline-block', padding: '3px 9px', borderRadius: 20,
  fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
};
const searchInput = {
  flex: 1, minWidth: 220, padding: '9px 14px', borderRadius: 9,
  border: '1px solid #e5e7eb', fontSize: 14, outline: 'none',
};
const selectStyle = {
  padding: '9px 12px', borderRadius: 9, border: '1px solid #e5e7eb',
  fontSize: 13, cursor: 'pointer', background: '#fff',
};
const filterBtn = {
  padding: '9px 14px', borderRadius: 9, border: '1px solid #e5e7eb',
  background: '#fff', cursor: 'pointer', fontSize: 13, color: '#4f46e5', fontWeight: 600,
};
