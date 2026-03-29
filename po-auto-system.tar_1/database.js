'use strict';
const { DatabaseSync } = require('node:sqlite');
const path = require('path');

const db = new DatabaseSync(path.join(__dirname, 'orders.db'));

db.exec(`PRAGMA journal_mode = WAL`);
db.exec(`PRAGMA foreign_keys = ON`);
db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email_id TEXT UNIQUE,
    email_subject TEXT,
    email_from TEXT,
    email_from_name TEXT,
    email_date TEXT,
    type TEXT,
    po_number TEXT,
    supplier TEXT,
    buyer TEXT,
    order_date TEXT,
    delivery_date TEXT,
    subtotal REAL,
    tax REAL,
    total REAL,
    currency TEXT DEFAULT 'KRW',
    notes TEXT,
    raw_json TEXT,
    status TEXT DEFAULT 'new',
    processed_at TEXT,
    created_at TEXT DEFAULT (datetime('now','localtime'))
  )
`);
db.exec(`
  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
    name TEXT, spec TEXT, quantity REAL, unit TEXT, unit_price REAL, amount REAL
  )
`);
db.exec(`
  CREATE TABLE IF NOT EXISTS scan_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scanned_at TEXT DEFAULT (datetime('now','localtime')),
    emails_found INTEGER DEFAULT 0,
    emails_new INTEGER DEFAULT 0,
    error TEXT
  )
`);
db.exec(`
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)
`);

function insertOrder(data) {
  const { items = [], ...o } = data;
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO orders
    (email_id,email_subject,email_from,email_from_name,email_date,
     type,po_number,supplier,buyer,order_date,delivery_date,
     subtotal,tax,total,currency,notes,raw_json,processed_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);
  const result = stmt.run(
    o.email_id,o.email_subject,o.email_from,o.email_from_name,o.email_date,
    o.type,o.po_number,o.supplier,o.buyer,o.order_date,o.delivery_date,
    o.subtotal??null,o.tax??null,o.total??null,o.currency||'KRW',o.notes??null,o.raw_json,o.processed_at
  );
  if (result.changes > 0 && items.length > 0) {
    const is = db.prepare(`INSERT INTO order_items (order_id,name,spec,quantity,unit,unit_price,amount) VALUES (?,?,?,?,?,?,?)`);
    for (const item of items) {
      is.run(result.lastInsertRowid,item.name,item.spec??null,item.quantity??null,item.unit??null,item.unit_price??null,item.amount??null);
    }
  }
  return result;
}

function getOrders({ search='',type='',status='',limit=100,offset=0 }={}) {
  let sql = 'SELECT * FROM orders WHERE 1=1';
  const p = [];
  if (search) { sql+=' AND (email_subject LIKE ? OR supplier LIKE ? OR buyer LIKE ? OR po_number LIKE ?)'; const s=`%${search}%`; p.push(s,s,s,s); }
  if (type)   { sql+=' AND type=?';   p.push(type); }
  if (status) { sql+=' AND status=?'; p.push(status); }
  sql+=' ORDER BY created_at DESC LIMIT ? OFFSET ?'; p.push(limit,offset);
  return db.prepare(sql).all(...p);
}

function getOrderById(id) {
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(id);
  if (!o) return null;
  o.items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(id);
  return o;
}
function updateOrderStatus(id,status){ db.prepare('UPDATE orders SET status=? WHERE id=?').run(status,id); }
function deleteOrder(id){ db.prepare('DELETE FROM orders WHERE id=?').run(id); }
function getStats(){
  return {
    total:    db.prepare("SELECT COUNT(*) AS c FROM orders").get().c,
    po:       db.prepare("SELECT COUNT(*) AS c FROM orders WHERE type='발주'").get().c,
    so:       db.prepare("SELECT COUNT(*) AS c FROM orders WHERE type='수주'").get().c,
    today:    db.prepare("SELECT COUNT(*) AS c FROM orders WHERE date(created_at)=date('now','localtime')").get().c,
    totalAmt: db.prepare("SELECT SUM(total) AS s FROM orders WHERE currency='KRW'").get().s||0,
    recent:   db.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT 5").all(),
    lastScan: db.prepare("SELECT * FROM scan_logs ORDER BY id DESC LIMIT 1").get()||null,
  };
}
function insertScanLog({found=0,new_count=0,error=null}={}){
  db.prepare('INSERT INTO scan_logs (emails_found,emails_new,error) VALUES (?,?,?)').run(found,new_count,error);
}
function getSetting(key,def=null){ const r=db.prepare('SELECT value FROM settings WHERE key=?').get(key); return r?r.value:def; }
function setSetting(key,value){ db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(key,value==null?null:String(value)); }
function isEmailProcessed(emailId){ return !!db.prepare('SELECT 1 AS x FROM orders WHERE email_id=?').get(emailId); }

module.exports = { insertOrder,getOrders,getOrderById,updateOrderStatus,deleteOrder,getStats,insertScanLog,getSetting,setSetting,isEmailProcessed };
