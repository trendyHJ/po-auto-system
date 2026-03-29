import { useState, useEffect, useCallback } from 'react';
import Dashboard from './components/Dashboard';
import OrderList from './components/OrderList';
import OrderDetail from './components/OrderDetail';

const API = '';

const NAV_ITEMS = [
  { id: 'dashboard', label: '대시보드', icon: '◈' },
  { id: 'orders',    label: '발주·수주 목록', icon: '≡' },
];

export default function App() {
  const [auth,     setAuth]     = useState(null);   // null=loading, false=unauth, obj=authed
  const [page,     setPage]     = useState('dashboard');
  const [detail,   setDetail]   = useState(null);   // selected order id
  const [scanning, setScanning] = useState(false);
  const [toast,    setToast]    = useState(null);
  const [stats,    setStats]    = useState(null);

  const showToast = (msg, type = 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Check auth on mount + URL params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('auth') === 'success') {
      showToast('Microsoft 365 연결 성공! 스캔을 시작합니다.', 'success');
      window.history.replaceState({}, '', '/');
    }
    if (params.get('auth_error')) {
      showToast('인증 오류: ' + decodeURIComponent(params.get('auth_error')), 'error');
      window.history.replaceState({}, '', '/');
    }
    checkAuth();
  }, []);

  // Poll auth status every 30s to update scan status
  useEffect(() => {
    if (!auth?.loggedIn) return;
    const t = setInterval(checkAuth, 30_000);
    return () => clearInterval(t);
  }, [auth?.loggedIn]);

  async function checkAuth() {
    try {
      const r = await fetch(`${API}/auth/status`);
      const d = await r.json();
      setAuth(d);
    } catch { setAuth(false); }
  }

  async function handleScanNow() {
    if (scanning) return;
    setScanning(true);
    showToast('스캔을 시작합니다…', 'info');
    try {
      const r   = await fetch(`${API}/api/scan`, { method: 'POST' });
      const res = await r.json();
      if (res.error) { showToast('오류: ' + res.error, 'error'); return; }
      showToast(`스캔 완료 — ${res.found}건 발견, ${res.added}건 신규 등록`, 'success');
      checkAuth();
      // Reload stats
      const s = await fetch(`${API}/api/stats`).then(r => r.json());
      setStats(s);
    } catch (e) {
      showToast('스캔 오류: ' + e.message, 'error');
    } finally {
      setScanning(false);
    }
  }

  async function handleLogout() {
    await fetch(`${API}/auth/logout`, { method: 'POST' });
    setAuth({ loggedIn: false });
    showToast('로그아웃 되었습니다', 'info');
  }

  // ── Login screen ──────────────────────────────────────────
  if (auth === null) return <CenteredSpinner />;

  if (!auth?.loggedIn) {
    return (
      <div style={styles.loginWrap}>
        <div style={styles.loginCard}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
          <h1 style={styles.loginTitle}>발주·수주 자동 관리 시스템</h1>
          <p style={styles.loginSub}>
            Outlook 이메일을 자동으로 분석해<br />
            발주서·수주서를 AI가 구조화합니다
          </p>
          <a href="/auth/login" style={styles.msBtn}>
            <MsLogo /> Microsoft 365로 로그인
          </a>
          <p style={styles.loginNote}>
            Mail.Read 권한만 요청합니다 · 이메일 내용은 서버에서만 처리됩니다
          </p>
        </div>
      </div>
    );
  }

  // ── Main app ──────────────────────────────────────────────
  return (
    <div style={styles.shell}>
      {/* Sidebar */}
      <aside style={styles.sidebar}>
        <div style={styles.logo}>
          <span style={{ fontSize: 22 }}>📋</span>
          <span style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.2 }}>발주·수주<br/>관리 시스템</span>
        </div>

        <nav style={{ flex: 1 }}>
          {NAV_ITEMS.map(n => (
            <button key={n.id} onClick={() => setPage(n.id)} style={{
              ...styles.navBtn,
              background: page === n.id ? 'rgba(255,255,255,0.15)' : 'transparent',
              fontWeight:  page === n.id ? 700 : 400,
            }}>
              <span style={{ fontSize: 18 }}>{n.icon}</span> {n.label}
            </button>
          ))}
        </nav>

        {/* Scan status */}
        <div style={styles.scanBox}>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', marginBottom: 6 }}>
            자동 스캔: {auth?.pollInterval ?? 5}분 간격
          </div>
          {auth?.scanStatus?.lastRun && (
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', marginBottom: 8 }}>
              마지막: {new Date(auth.scanStatus.lastRun).toLocaleString('ko-KR')}
            </div>
          )}
          <button onClick={handleScanNow} disabled={scanning} style={styles.scanBtn}>
            {scanning ? '⏳ 스캔 중…' : '⚡ 지금 스캔'}
          </button>
        </div>

        {/* User info */}
        <div style={styles.userBox}>
          <div style={{ fontSize: 12, fontWeight: 700 }}>{auth?.userName || '사용자'}</div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', marginBottom: 8 }}>{auth?.userEmail || ''}</div>
          <button onClick={handleLogout} style={styles.logoutBtn}>로그아웃</button>
        </div>
      </aside>

      {/* Content */}
      <main style={styles.main}>
        {page === 'dashboard' && (
          <Dashboard
            stats={stats} setStats={setStats}
            onViewAll={() => setPage('orders')}
            onSelectOrder={id => { setDetail(id); setPage('orders'); }}
          />
        )}
        {page === 'orders' && (
          <OrderList
            onSelectOrder={setDetail}
            selectedId={detail}
          />
        )}
      </main>

      {/* Detail drawer */}
      {detail && (
        <OrderDetail orderId={detail} onClose={() => setDetail(null)} onToast={showToast} />
      )}

      {/* Toast */}
      {toast && (
        <div style={{ ...styles.toast, background: toast.type === 'error' ? '#ef4444' : toast.type === 'success' ? '#10b981' : '#3b82f6' }}>
          {toast.msg}
        </div>
      )}
    </div>
  );
}

function CenteredSpinner() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', flexDirection: 'column', gap: 12 }}>
      <div style={{ width: 36, height: 36, border: '4px solid #e5e7eb', borderTopColor: '#4f46e5', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
      <span style={{ color: '#6b7280', fontSize: 14 }}>로딩 중…</span>
    </div>
  );
}

function MsLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 21 21" style={{ marginRight: 8, flexShrink: 0 }}>
      <rect x="1"  y="1"  width="9" height="9" fill="#F25022" />
      <rect x="11" y="1"  width="9" height="9" fill="#7FBA00" />
      <rect x="1"  y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}

const styles = {
  shell: { display: 'flex', height: '100vh', overflow: 'hidden' },
  sidebar: {
    width: 220, flexShrink: 0, background: 'linear-gradient(180deg, #1e1b4b 0%, #312e81 100%)',
    color: '#fff', display: 'flex', flexDirection: 'column', padding: '0 0 16px',
  },
  logo: {
    display: 'flex', alignItems: 'center', gap: 10, padding: '20px 20px 16px',
    borderBottom: '1px solid rgba(255,255,255,0.1)', marginBottom: 8,
  },
  navBtn: {
    width: '100%', display: 'flex', alignItems: 'center', gap: 10,
    padding: '11px 20px', border: 'none', color: '#fff', cursor: 'pointer',
    fontSize: 14, borderRadius: 0, transition: 'background 0.15s',
  },
  scanBox: { margin: '0 12px 8px', padding: '12px', background: 'rgba(255,255,255,0.08)', borderRadius: 10 },
  scanBtn: {
    width: '100%', padding: '8px', background: '#4f46e5', border: 'none',
    color: '#fff', borderRadius: 7, cursor: 'pointer', fontWeight: 700, fontSize: 13,
  },
  userBox: { margin: '0 12px 0', padding: '12px', background: 'rgba(255,255,255,0.06)', borderRadius: 10 },
  logoutBtn: {
    background: 'transparent', border: '1px solid rgba(255,255,255,0.3)',
    color: 'rgba(255,255,255,0.7)', borderRadius: 6, padding: '5px 10px',
    cursor: 'pointer', fontSize: 12,
  },
  main: { flex: 1, overflow: 'auto', background: '#f4f6f9' },
  toast: {
    position: 'fixed', bottom: 24, right: 24, color: '#fff',
    padding: '12px 20px', borderRadius: 10, fontWeight: 600, fontSize: 14,
    boxShadow: '0 4px 20px rgba(0,0,0,0.2)', zIndex: 9999,
    animation: 'fadeIn 0.2s',
  },
  loginWrap: {
    minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
    background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 50%, #4f46e5 100%)',
  },
  loginCard: {
    background: '#fff', borderRadius: 20, padding: '48px 40px',
    textAlign: 'center', maxWidth: 420, width: '90%',
    boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
  },
  loginTitle: { fontSize: 22, fontWeight: 800, margin: '0 0 10px', color: '#1e1b4b' },
  loginSub:   { color: '#64748b', lineHeight: 1.7, margin: '0 0 28px', fontSize: 15 },
  msBtn: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    background: '#2563eb', color: '#fff', textDecoration: 'none',
    padding: '13px 24px', borderRadius: 10, fontWeight: 700, fontSize: 15,
    width: '100%', transition: 'background 0.2s',
  },
  loginNote: { fontSize: 12, color: '#94a3b8', marginTop: 16 },
};
