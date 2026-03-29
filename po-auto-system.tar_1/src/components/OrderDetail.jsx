import { useState, useEffect } from 'react';

const API = '';
const KRW = (n, cur = 'KRW') => {
  if (n == null || n === '') return '—';
  const num = Number(n);
  if (isNaN(num)) return '—';
  if (cur === 'KRW') return num.toLocaleString('ko-KR') + '원';
  if (cur === 'USD') return '$' + num.toLocaleString('en-US');
  return num.toLocaleString() + ' ' + cur;
};
const STATUS_OPTIONS = [
  { value: 'new',       label: '신규',   color: '#f59e0b' },
  { value: 'confirmed', label: '확인됨', color: '#3b82f6' },
  { value: 'completed', label: '완료',   color: '#10b981' },
  { value: 'cancelled', label: '취소',   color: '#ef4444' },
];

export default function OrderDetail({ orderId, onClose, onToast }) {
  const [order,  setOrder]  = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    setOrder(null);
    fetch(`${API}/api/orders/${orderId}`)
      .then(r => r.json())
      .then(setOrder)
      .catch(() => {});
  }, [orderId]);

  async function changeStatus(status) {
    setSaving(true);
    await fetch(`${API}/api/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    setOrder(o => ({ ...o, status }));
    setSaving(false);
    onToast('상태가 변경되었습니다', 'success');
  }

  async function deleteOrder() {
    if (!confirm('이 항목을 삭제하시겠습니까?')) return;
    await fetch(`${API}/api/orders/${orderId}`, { method: 'DELETE' });
    onToast('삭제되었습니다', 'info');
    onClose();
  }

  const cur = order?.currency || 'KRW';

  return (
    <>
      {/* Backdrop */}
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 100 }} />

      {/* Drawer */}
      <div style={{
        position: 'fixed', top: 0, right: 0, width: 520, height: '100vh',
        background: '#fff', zIndex: 101, display: 'flex', flexDirection: 'column',
        boxShadow: '-4px 0 24px rgba(0,0,0,0.15)',
        animation: 'slideIn 0.2s ease',
      }}>
        <style>{`@keyframes slideIn { from { transform: translateX(100%) } to { transform: translateX(0) } }`}</style>

        {/* Header */}
        <div style={{ padding: '20px 24px', borderBottom: '1px solid #f3f4f6', display: 'flex', alignItems: 'center', gap: 12 }}>
          <button onClick={onClose} style={iconBtn}>✕</button>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {order?.email_subject || '로딩 중…'}
          </h2>
        </div>

        {!order && (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9ca3af' }}>
            불러오는 중…
          </div>
        )}

        {order && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px' }}>

            {/* Status change */}
            <div style={section}>
              <label style={label}>처리 상태</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {STATUS_OPTIONS.map(s => (
                  <button key={s.value} disabled={saving} onClick={() => changeStatus(s.value)} style={{
                    padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600,
                    border: order.status === s.value ? `2px solid ${s.color}` : '2px solid #e5e7eb',
                    background: order.status === s.value ? s.color : '#fff',
                    color:      order.status === s.value ? '#fff' : '#374151',
                    transition: 'all 0.15s',
                  }}>{s.label}</button>
                ))}
              </div>
            </div>

            {/* Email meta */}
            <div style={section}>
              <label style={label}>이메일 정보</label>
              <div style={infoGrid}>
                <InfoRow k="발신자" v={order.email_from_name ? `${order.email_from_name} <${order.email_from}>` : order.email_from} />
                <InfoRow k="수신일" v={order.email_date ? new Date(order.email_date).toLocaleString('ko-KR') : '—'} />
                <InfoRow k="유형"   v={order.type} />
              </div>
            </div>

            {/* Extracted PO info */}
            <div style={section}>
              <label style={label}>발주·수주 정보 (AI 추출)</label>
              <div style={infoGrid}>
                <InfoRow k="발주번호"  v={order.po_number}     />
                <InfoRow k="공급업체"  v={order.supplier}      />
                <InfoRow k="구매업체"  v={order.buyer}         />
                <InfoRow k="주문일자"  v={order.order_date ? new Date(order.order_date).toLocaleDateString('ko-KR') : null} />
                <InfoRow k="납기일"    v={order.delivery_date ? new Date(order.delivery_date).toLocaleDateString('ko-KR') : null} />
                <InfoRow k="특이사항" v={order.notes} />
              </div>
            </div>

            {/* Items table */}
            {order.items?.length > 0 && (
              <div style={section}>
                <label style={label}>품목 내역</label>
                <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid #e5e7eb' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        {['품목','규격','수량','단가','금액'].map(h => (
                          <th key={h} style={itemTh}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {order.items.map((item, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #f3f4f6' }}>
                          <td style={itemTd}>{item.name}</td>
                          <td style={itemTd}>{item.spec || '—'}</td>
                          <td style={{ ...itemTd, textAlign: 'right' }}>{item.quantity != null ? `${item.quantity} ${item.unit || ''}` : '—'}</td>
                          <td style={{ ...itemTd, textAlign: 'right' }}>{KRW(item.unit_price, cur)}</td>
                          <td style={{ ...itemTd, textAlign: 'right', fontWeight: 700, color: '#4f46e5' }}>{KRW(item.amount, cur)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Totals */}
            {(order.subtotal != null || order.tax != null || order.total != null) && (
              <div style={{ ...section, background: '#f9fafb', borderRadius: 10, padding: '14px 18px' }}>
                {order.subtotal != null && <TotalRow label="소계" value={KRW(order.subtotal, cur)} />}
                {order.tax      != null && <TotalRow label="세금(VAT)" value={KRW(order.tax, cur)} />}
                {order.total    != null && <TotalRow label="합계" value={KRW(order.total, cur)} bold />}
              </div>
            )}

            {/* Delete */}
            <div style={{ marginTop: 24, paddingTop: 16, borderTop: '1px solid #f3f4f6' }}>
              <button onClick={deleteOrder} style={deleteBtn}>🗑 이 항목 삭제</button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function InfoRow({ k, v }) {
  return (
    <div style={{ display: 'flex', gap: 10, padding: '7px 0', borderBottom: '1px solid #f9fafb' }}>
      <span style={{ width: 80, color: '#6b7280', fontSize: 13, flexShrink: 0 }}>{k}</span>
      <span style={{ fontSize: 13, fontWeight: 600, color: v ? '#111827' : '#d1d5db' }}>{v || '—'}</span>
    </div>
  );
}

function TotalRow({ label, value, bold }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0',
      fontWeight: bold ? 800 : 500, fontSize: bold ? 15 : 13,
      color: bold ? '#4f46e5' : '#374151',
    }}>
      <span>{label}</span><span>{value}</span>
    </div>
  );
}

const section  = { marginBottom: 20 };
const label    = { display: 'block', fontSize: 12, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 };
const infoGrid = { border: '1px solid #e5e7eb', borderRadius: 10, padding: '4px 14px', background: '#fafafa' };
const itemTh   = { padding: '9px 10px', fontSize: 12, fontWeight: 700, color: '#6b7280', textAlign: 'left' };
const itemTd   = { padding: '9px 10px', fontSize: 13, verticalAlign: 'middle' };
const iconBtn  = { background: 'none', border: '1px solid #e5e7eb', borderRadius: 8, width: 34, height: 34, cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6b7280', flexShrink: 0 };
const deleteBtn = { background: 'none', border: '1px solid #fecaca', color: '#ef4444', borderRadius: 8, padding: '8px 16px', cursor: 'pointer', fontSize: 13, fontWeight: 600 };
