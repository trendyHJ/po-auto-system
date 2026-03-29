'use strict';
require('dotenv').config();
const { getSetting, setSetting } = require('./database');

const TENANT_ID     = process.env.AZURE_TENANT_ID || 'common';
const CLIENT_ID     = process.env.AZURE_CLIENT_ID;
const CLIENT_SECRET = process.env.AZURE_CLIENT_SECRET;
const REDIRECT_URI  = process.env.REDIRECT_URI || 'http://localhost:3001/auth/callback';

const TOKEN_URL = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`;
const AUTH_URL  = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/authorize`;
const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

const SCOPES = [
  'https://graph.microsoft.com/Mail.Read',
  'https://graph.microsoft.com/User.Read',
  'offline_access',
].join(' ');

// ── OAuth helpers ─────────────────────────────────────────────
function getLoginUrl(state) {
  const params = new URLSearchParams({
    client_id:     CLIENT_ID,
    response_type: 'code',
    redirect_uri:  REDIRECT_URI,
    scope:         SCOPES,
    response_mode: 'query',
    state:         state || 'default',
  });
  return `${AUTH_URL}?${params}`;
}

async function exchangeCode(code) {
  const body = new URLSearchParams({
    grant_type:    'authorization_code',
    client_id:     CLIENT_ID,
    client_secret: CLIENT_SECRET,
    code,
    redirect_uri:  REDIRECT_URI,
    scope:         SCOPES,
  });
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error_description || data.error);
  return data;
}

async function refreshAccessToken(refreshToken) {
  const body = new URLSearchParams({
    grant_type:    'refresh_token',
    client_id:     CLIENT_ID,
    client_secret: CLIENT_SECRET,
    refresh_token: refreshToken,
    scope:         SCOPES,
  });
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error_description || data.error);
  return data;
}

function saveTokens(tokens) {
  setSetting('access_token',  tokens.access_token);
  setSetting('refresh_token', tokens.refresh_token || getSetting('refresh_token'));
  setSetting('token_expiry',  String(Date.now() + (tokens.expires_in - 60) * 1000));
  if (tokens.id_token) {
    // decode name/email from JWT payload (no verification needed here)
    try {
      const payload = JSON.parse(Buffer.from(tokens.id_token.split('.')[1], 'base64').toString());
      setSetting('user_name',  payload.name || payload.preferred_username || '');
      setSetting('user_email', payload.preferred_username || payload.email || '');
    } catch (_) {}
  }
}

async function getValidAccessToken() {
  const expiry = Number(getSetting('token_expiry', '0'));
  if (Date.now() < expiry) return getSetting('access_token');

  const rt = getSetting('refresh_token');
  if (!rt) throw new Error('NOT_LOGGED_IN');

  const tokens = await refreshAccessToken(rt);
  saveTokens(tokens);
  return tokens.access_token;
}

function isLoggedIn() {
  return !!(getSetting('refresh_token') || getSetting('access_token'));
}

function logout() {
  ['access_token','refresh_token','token_expiry','user_name','user_email'].forEach(k => setSetting(k, ''));
}

// ── Graph API calls ───────────────────────────────────────────
async function graphGet(path, params = {}) {
  const token = await getValidAccessToken();
  const url = new URL(`${GRAPH_BASE}${path}`);
  Object.entries(params).forEach(([k,v]) => url.searchParams.set(k, v));

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `Graph error ${res.status}`);
  }
  return res.json();
}

async function graphGetBytes(path) {
  const token = await getValidAccessToken();
  const res = await fetch(`${GRAPH_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Graph bytes error ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// ── Email fetching ────────────────────────────────────────────
const PO_KEYWORDS = (process.env.PO_KEYWORDS || '발주,수주,purchase order,PO #,주문서,견적,ORDER').split(',').map(k => k.trim());

function detectType(subject = '', body = '') {
  const text = (subject + ' ' + body).toLowerCase();
  if (/수주|판매\s*주문|so\s*#|sale\s*order/.test(text)) return '수주';
  if (/발주|구매\s*주문|po\s*#|purchase\s*order|주문서/.test(text)) return '발주';
  return '기타';
}

function matchesKeyword(subject = '', bodyPreview = '') {
  const text = (subject + ' ' + bodyPreview).toLowerCase();
  return PO_KEYWORDS.some(kw => text.includes(kw.toLowerCase()));
}

async function fetchNewEmails(sinceDateTime) {
  // Search in inbox for PO-related emails
  const filter = sinceDateTime
    ? `receivedDateTime ge ${sinceDateTime}`
    : undefined;

  const params = {
    '$select': 'id,subject,from,receivedDateTime,bodyPreview,hasAttachments,body',
    '$orderby': 'receivedDateTime desc',
    '$top': '50',
  };
  if (filter) params['$filter'] = filter;

  const data = await graphGet('/me/mailFolders/inbox/messages', params);
  const messages = data.value || [];

  // Filter by keywords
  return messages.filter(m => matchesKeyword(m.subject, m.bodyPreview));
}

async function getEmailAttachments(messageId) {
  const data = await graphGet(`/me/messages/${messageId}/attachments`);
  const results = [];
  for (const att of (data.value || [])) {
    if (att['@odata.type'] === '#microsoft.graph.fileAttachment') {
      results.push({
        name:        att.name,
        contentType: att.contentType,
        size:        att.size,
        content:     att.contentBytes, // base64
      });
    }
  }
  return results;
}

module.exports = {
  getLoginUrl, exchangeCode, saveTokens,
  getValidAccessToken, isLoggedIn, logout,
  fetchNewEmails, getEmailAttachments, detectType,
};
