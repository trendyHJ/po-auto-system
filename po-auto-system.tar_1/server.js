'use strict';
require('dotenv').config();

const express = require('express');
const session = require('express-session');
const cron    = require('node-cron');
const cors    = require('cors');
const path    = require('path');

const db          = require('./database');
const graph       = require('./graphService');
const { extractOrderData } = require('./claudeService');

const app  = express();
const PORT = process.env.PORT || 3001;
const POLL_MIN = Math.max(1, parseInt(process.env.POLL_INTERVAL_MINUTES || '5', 10));

app.use(express.json());
app.use(cors({ origin: 'http://localhost:5173', credentials: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'po-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false, maxAge: 30 * 24 * 60 * 60 * 1000 },
}));

// Serve built frontend in production
app.use(express.static(path.join(__dirname, 'dist')));

// ─────────────────────────────────────────────────────────────
//  Core scan function
// ─────────────────────────────────────────────────────────────
let scanStatus = { running: false, lastRun: null, lastResult: null };

async function scanEmails(manual = false) {
  if (scanStatus.running) return { skipped: true };
  if (!graph.isLoggedIn()) return { error: 'NOT_LOGGED_IN' };

  scanStatus.running = true;
  const startTime = Date.now();
  console.log(`[SCAN] ${manual ? '수동' : '자동'} 스캔 시작 - ${new Date().toLocaleString('ko-KR')}`);

  let found = 0, added = 0, errors = 0;

  try {
    // Get last scan time for incremental fetching
    const lastScan = db.getSetting('last_scan_time');
    const since = lastScan
      ? new Date(lastScan).toISOString()
      : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString(); // past 7 days on first run

    const emails = await graph.fetchNewEmails(since);
    found = emails.length;
    console.log(`[SCAN] 키워드 매칭 이메일 ${found}건 발견`);

    for (const email of emails) {
      if (db.isEmailProcessed(email.id)) {
        console.log(`[SCAN] 이미 처리됨: ${email.subject}`);
        continue;
      }

      try {
        // Fetch attachments
        let attachments = [];
        if (email.hasAttachments) {
          attachments = await graph.getEmailAttachments(email.id);
        }

        // Build email text for Claude
        const bodyText = email.body?.content || email.bodyPreview || '';
        const cleanBody = bodyText
          .replace(/<[^>]+>/g, ' ')   // strip HTML tags
          .replace(/\s+/g, ' ')
          .trim()
          .substring(0, 6000);

        const emailText = [
          `제목: ${email.subject}`,
          `발신자: ${email.from?.emailAddress?.name} <${email.from?.emailAddress?.address}>`,
          `수신일: ${email.receivedDateTime}`,
          '',
          '── 본문 ──',
          cleanBody,
        ].join('\n');

        // Extract with Claude
        console.log(`[SCAN] AI 추출 중: ${email.subject}`);
        const extracted = await extractOrderData({ emailText, attachments });

        // Determine type
        const type = graph.detectType(email.subject, cleanBody);

        // Save to DB
        const info = db.insertOrder({
          email_id:       email.id,
          email_subject:  email.subject,
          email_from:     email.from?.emailAddress?.address || '',
          email_from_name: email.from?.emailAddress?.name || '',
          email_date:     email.receivedDateTime,
          type,
          po_number:      extracted?.po_number   || null,
          supplier:       extracted?.supplier    || null,
          buyer:          extracted?.buyer       || null,
          order_date:     extracted?.order_date  || null,
          delivery_date:  extracted?.delivery_date || null,
          subtotal:       extracted?.subtotal    || null,
          tax:            extracted?.tax         || null,
          total:          extracted?.total       || null,
          currency:       extracted?.currency    || 'KRW',
          notes:          extracted?.notes       || null,
          raw_json:       JSON.stringify(extracted),
          processed_at:   new Date().toISOString(),
          items:          extracted?.items || [],
        });

        if (info.changes > 0) {
          added++;
          console.log(`[SCAN] ✅ 등록 완료: [${type}] ${email.subject}`);
        }
      } catch (itemErr) {
        errors++;
        console.error(`[SCAN] ❌ 처리 실패: ${email.subject}`, itemErr.message);
      }
    }

    // Update last scan time
    db.setSetting('last_scan_time', new Date().toISOString());
    db.insertScanLog({ found, new_count: added });

    const result = {
      found, added, errors,
      duration: Math.round((Date.now() - startTime) / 1000),
      time: new Date().toISOString(),
    };
    scanStatus.lastRun    = new Date().toISOString();
    scanStatus.lastResult = result;
    console.log(`[SCAN] 완료 - ${added}건 신규 등록, ${errors}건 오류, ${result.duration}초 소요`);
    return result;

  } catch (err) {
    console.error('[SCAN] 전체 오류:', err.message);
    db.insertScanLog({ found, new_count: added, error: err.message });
    scanStatus.lastResult = { error: err.message };
    return { error: err.message };
  } finally {
    scanStatus.running = false;
  }
}

// ─────────────────────────────────────────────────────────────
//  Auto-polling cron
// ─────────────────────────────────────────────────────────────
const cronExpr = `*/${POLL_MIN} * * * *`;
console.log(`[CRON] 자동 스캔 설정: ${POLL_MIN}분마다 (${cronExpr})`);

cron.schedule(cronExpr, () => {
  scanEmails(false).catch(e => console.error('[CRON]', e.message));
});

// ─────────────────────────────────────────────────────────────
//  Auth routes
// ─────────────────────────────────────────────────────────────
app.get('/auth/login', (req, res) => {
  const state = Math.random().toString(36).substring(2);
  req.session.oauthState = state;
  res.redirect(graph.getLoginUrl(state));
});

app.get('/auth/callback', async (req, res) => {
  const { code, state, error } = req.query;
  if (error) return res.redirect(`/?auth_error=${encodeURIComponent(req.query.error_description || error)}`);

  try {
    const tokens = await graph.exchangeCode(code);
    graph.saveTokens(tokens);

    // Trigger immediate scan
    scanEmails(false);
    res.redirect('/?auth=success');
  } catch (err) {
    console.error('Auth callback error:', err.message);
    res.redirect(`/?auth_error=${encodeURIComponent(err.message)}`);
  }
});

app.get('/auth/status', (req, res) => {
  const loggedIn = graph.isLoggedIn();
  res.json({
    loggedIn,
    userName:  db.getSetting('user_name'),
    userEmail: db.getSetting('user_email'),
    scanStatus,
    pollInterval: POLL_MIN,
  });
});

app.post('/auth/logout', (req, res) => {
  graph.logout();
  req.session.destroy(() => res.json({ ok: true }));
});

// ─────────────────────────────────────────────────────────────
//  API routes
// ─────────────────────────────────────────────────────────────
app.get('/api/stats', (req, res) => {
  res.json(db.getStats());
});

app.get('/api/orders', (req, res) => {
  const { search, type, status, limit, offset } = req.query;
  res.json(db.getOrders({ search, type, status,
    limit: Number(limit) || 100, offset: Number(offset) || 0 }));
});

app.get('/api/orders/:id', (req, res) => {
  const order = db.getOrderById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: '없음' });
  res.json(order);
});

app.patch('/api/orders/:id/status', (req, res) => {
  db.updateOrderStatus(Number(req.params.id), req.body.status);
  res.json({ ok: true });
});

app.delete('/api/orders/:id', (req, res) => {
  db.deleteOrder(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/scan', async (req, res) => {
  const result = await scanEmails(true);
  res.json(result);
});

app.get('/api/settings', (req, res) => {
  res.json({
    pollInterval: POLL_MIN,
    lastScanTime: db.getSetting('last_scan_time'),
    keywords: process.env.PO_KEYWORDS || '발주,수주,purchase order,PO,주문서,견적',
  });
});

// Fallback to React app
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n🚀 발주/수주 자동 처리 시스템 시작`);
  console.log(`   서버: http://localhost:${PORT}`);
  console.log(`   개발모드: http://localhost:5173`);
  console.log(`   Outlook 연동: http://localhost:${PORT}/auth/login\n`);
});
