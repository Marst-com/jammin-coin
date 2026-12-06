const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
const MAX_AMOUNT = 1_000_000_000;
const QR_TTL_MS = 10 * 60 * 1000;
const ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const rand = (len, chars) => Array.from({ length: len }, () => chars[crypto.randomInt(chars.length)]).join('');
const newAccountNo = () => String(crypto.randomInt(1_000_000_000, 10_000_000_000));
const newBusinessCode = () => 'IEUM-' + rand(6, ALNUM);
const newId = () => crypto.randomBytes(12).toString('hex');

function amountOf(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > MAX_AMOUNT) throw new HttpError(400, `금액은 1 ~ ${MAX_AMOUNT} 사이의 정수여야 해요`);
  return n;
}
function textOf(v, label, min, max) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min || s.length > max) throw new HttpError(400, `${label}은(는) ${min}~${max}자여야 해요`);
  return s;
}
const optText = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const PIN_MAX_FAILS = 5;
const PIN_LOCK_MS = 10 * 60 * 1000;
const scrypt = (pin, salt) => new Promise((res, rej) => crypto.scrypt(pin, salt, 32, (e, k) => (e ? rej(e) : res(k))));
async function hashPin(pin) { const salt = crypto.randomBytes(16); return `${salt.toString('hex')}:${(await scrypt(pin, salt)).toString('hex')}`; }
async function matchPin(pin, stored) {
  const [s, h] = String(stored).split(':');
  const k = await scrypt(pin, Buffer.from(s, 'hex'));
  const hb = Buffer.from(h, 'hex');
  return k.length === hb.length && crypto.timingSafeEqual(k, hb);
}
const pinOf = (v) => { const s = String(v ?? ''); if (!/^\d{6}$/.test(s)) throw new HttpError(400, '결제 비밀번호는 숫자 6자리예요', 'PIN_FORMAT'); return s; };
const kstDay = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
function bizStats(tx, ref, b, amount) {
  const day = kstDay();
  tx.update(ref, { totalSales: (b.totalSales || 0) + amount, salesCount: (b.salesCount || 0) + 1, todayKey: day, todaySales: (b.todayKey === day ? (b.todaySales || 0) : 0) + amount });
}

function createApp({ db, verifyToken, adminUids = [] }) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '20kb' }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: true, legacyHeaders: false }));

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).then((r) => { if (r !== undefined) res.json(r); }).catch(next);
  const isAdmin = (uid) => adminUids.includes(uid);

  app.get('/health', (_req, res) => res.json({ ok: true }));

  app.use('/api', async (req, _res, next) => {
    try {
      const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
      if (!m) throw new HttpError(401, '로그인이 필요해요');
      let decoded;
      try { decoded = await verifyToken(m[1]); } catch { throw new HttpError(401, '로그인이 만료됐어요. 다시 로그인해 주세요'); }
      req.uid = decoded.uid; req.email = decoded.email || '';
      next();
    } catch (e) { next(e); }
  });

  async function getUser(uid) {
    const s = await db.doc(`users/${uid}`).get();
    if (!s.exists) throw new HttpError(404, '계정이 아직 만들어지지 않았어요. 앱을 다시 켜 주세요');
    return s.data();
  }
  const publicUser = (u, uid) => ({
    uid, name: u.name, email: u.email, accountNo: u.accountNo, balance: u.balance,
    businessCode: u.businessCode || null, isAdmin: isAdmin(uid), hasPin: !!u.pinHash,
  });

  // 한 트랜잭션으로 돈 이동 + 양쪽 내역 기록. before: 추가 검증/읽기(쓰기 전에 실행), after: 추가 쓰기
  function move(p) {
    return db.runTransaction(async (tx) => {
      const toRef = db.doc(`users/${p.toUid}`);
      const fromRef = p.fromUid ? db.doc(`users/${p.fromUid}`) : null;
      const toSnap = await tx.get(toRef);
      const fromSnap = fromRef ? await tx.get(fromRef) : null;
      const extra = p.before ? await p.before(tx) : null;
      if (!toSnap.exists || (fromRef && !fromSnap.exists)) throw new HttpError(404, '계좌를 찾을 수 없어요');
      const to = toSnap.data();
      const from = fromSnap ? fromSnap.data() : null;
      if (from && from.balance < p.amount) throw new HttpError(400, '잔액이 부족해요');
      const now = Date.now();
      const txId = newId();
      if (from) tx.update(fromRef, { balance: from.balance - p.amount });
      tx.update(toRef, { balance: to.balance + p.amount });
      if (from) tx.set(db.doc(`users/${p.fromUid}/tx/${txId}`), { type: p.type, dir: 'out', amount: p.amount, memo: p.memo || '', counterpart: to.name, at: now });
      tx.set(db.doc(`users/${p.toUid}/tx/${txId}`), { type: p.type, dir: 'in', amount: p.amount, memo: p.memo || '', counterpart: from ? from.name : '관리자', at: now });
      if (p.after) p.after(tx, extra, { from, to, now });
      return { balance: from ? from.balance - p.amount : to.balance + p.amount, to: { name: to.name }, extra, txId, at: now };
    });
  }

  async function uidByAccountNo(no) {
    const s = await db.doc(`accounts/${String(no).replace(/\D/g, '')}`).get();
    if (!s.exists) throw new HttpError(404, '없는 계좌번호예요');
    return s.data().uid;
  }

  // 결제 비밀번호 확인 (트랜잭션으로 실패 횟수를 직렬화해서 동시 대입 공격을 막음)
  async function checkPin(uid, rawPin) {
    const pin = typeof rawPin === 'string' && /^\d{6}$/.test(rawPin) ? rawPin : null;
    const ref = db.doc(`users/${uid}`);
    const out = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { s: 'nouser' };
      const u = snap.data();
      if (!u.pinHash) return { s: 'required' };
      const now = Date.now();
      if (u.pinLockUntil && u.pinLockUntil > now) return { s: 'locked', min: Math.ceil((u.pinLockUntil - now) / 60000) };
      if (pin && (await matchPin(pin, u.pinHash))) {
        if (u.pinFails) tx.update(ref, { pinFails: 0, pinLockUntil: 0 });
        return { s: 'ok' };
      }
      const fails = (u.pinFails || 0) + 1;
      const lock = fails >= PIN_MAX_FAILS;
      tx.update(ref, { pinFails: lock ? 0 : fails, pinLockUntil: lock ? now + PIN_LOCK_MS : 0 });
      return { s: lock ? 'lockednow' : 'wrong', left: PIN_MAX_FAILS - fails };
    });
    if (out.s === 'ok') return;
    if (out.s === 'nouser') throw new HttpError(404, '계정이 없어요');
    if (out.s === 'required') throw new HttpError(403, '결제 비밀번호를 먼저 설정해 주세요', 'PIN_REQUIRED');
    if (out.s === 'locked') throw new HttpError(429, `비밀번호를 여러 번 틀려서 잠겼어요. ${out.min}분 뒤에 다시 해 주세요`, 'PIN_LOCKED');
    if (out.s === 'lockednow') throw new HttpError(429, '5번 틀려서 10분 동안 잠겼어요', 'PIN_LOCKED');
    throw new HttpError(403, `결제 비밀번호가 틀렸어요 (남은 시도 ${out.left}회)`, 'PIN_WRONG');
  }

  app.post('/api/pin/set', wrap(async (req) => {
    const pin = pinOf(req.body.pin);
    const u = await getUser(req.uid);
    if (u.pinHash) await checkPin(req.uid, req.body.currentPin);
    await db.doc(`users/${req.uid}`).update({ pinHash: await hashPin(pin), pinFails: 0, pinLockUntil: 0 });
    return { ok: true };
  }));

  // ---- 계정 ----
  app.post('/api/init', wrap(async (req) => {
    const fallback = (req.email.split('@')[0] || '사용자').slice(0, 20);
    const name = optText(req.body.name, 20) || fallback;
    const cands = Array.from({ length: 5 }, newAccountNo);
    await db.runTransaction(async (tx) => {
      const userRef = db.doc(`users/${req.uid}`);
      const us = await tx.get(userRef);
      if (us.exists) return;
      let no = null;
      for (const c of cands) { const s = await tx.get(db.doc(`accounts/${c}`)); if (!s.exists) { no = c; break; } }
      if (!no) throw new HttpError(503, '계좌번호 발급에 실패했어요. 다시 시도해 주세요');
      tx.set(userRef, { name, email: req.email, accountNo: no, balance: 0, businessCode: null, createdAt: Date.now() });
      tx.set(db.doc(`accounts/${no}`), { uid: req.uid });
    });
    return publicUser(await getUser(req.uid), req.uid);
  }));

  app.get('/api/me', wrap(async (req) => publicUser(await getUser(req.uid), req.uid)));

  app.get('/api/history', wrap(async (req) => {
    const snap = await db.collection(`users/${req.uid}/tx`).orderBy('at', 'desc').limit(50).get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }));

  app.get('/api/account/:no', wrap(async (req) => {
    const uid = await uidByAccountNo(req.params.no);
    const u = await getUser(uid);
    return { accountNo: u.accountNo, name: u.name };
  }));

  app.post('/api/transfer', wrap(async (req) => {
    const amount = amountOf(req.body.amount);
    const toUid = await uidByAccountNo(req.body.toAccountNo);
    if (toUid === req.uid) throw new HttpError(400, '내 계좌로는 보낼 수 없어요');
    await checkPin(req.uid, req.body.pin);
    const r = await move({ fromUid: req.uid, toUid, amount, type: 'transfer', memo: optText(req.body.memo, 40) });
    return { balance: r.balance, to: r.to.name, receipt: { id: r.txId, at: r.at } };
  }));

  // ---- 창업 ----
  app.post('/api/business', wrap(async (req) => {
    const name = textOf(req.body.name, '가게 이름', 1, 30);
    const cands = Array.from({ length: 5 }, newBusinessCode);
    const code = await db.runTransaction(async (tx) => {
      const userRef = db.doc(`users/${req.uid}`);
      const us = await tx.get(userRef);
      if (!us.exists) throw new HttpError(404, '계정이 없어요');
      if (us.data().businessCode) throw new HttpError(400, '이미 창업했어요');
      let found = null;
      for (const c of cands) { const s = await tx.get(db.doc(`businesses/${c}`)); if (!s.exists) { found = c; break; } }
      if (!found) throw new HttpError(503, '코드 발급에 실패했어요. 다시 시도해 주세요');
      tx.set(db.doc(`businesses/${found}`), { ownerUid: req.uid, name, createdAt: Date.now() });
      tx.update(userRef, { businessCode: found });
      return found;
    });
    return { code, name };
  }));

  async function myBusiness(uid) {
    const u = await getUser(uid);
    if (!u.businessCode) throw new HttpError(400, '먼저 창업해야 해요');
    return { code: u.businessCode, ...(await db.doc(`businesses/${u.businessCode}`).get()).data() };
  }

  app.get('/api/business/me', wrap(async (req) => {
    const u = await getUser(req.uid);
    if (!u.businessCode) return { business: null };
    const b = (await db.doc(`businesses/${u.businessCode}`).get()).data();
    return { business: { code: u.businessCode, name: b.name, totalSales: b.totalSales || 0, salesCount: b.salesCount || 0, todaySales: b.todayKey === kstDay() ? (b.todaySales || 0) : 0 } };
  }));

  app.post('/api/business/qr', wrap(async (req) => {
    const biz = await myBusiness(req.uid);
    const amount = amountOf(req.body.amount);
    const id = newId();
    const expiresAt = Date.now() + QR_TTL_MS;
    await db.doc(`payreq/${id}`).set({ businessCode: biz.code, businessName: biz.name, ownerUid: req.uid, amount, memo: optText(req.body.memo, 40), status: 'open', expiresAt, createdAt: Date.now() });
    return { id, payload: `JMCPAY:${id}`, amount, expiresAt };
  }));

  // ---- 결제 ----
  const payView = (id, r) => ({ id, businessCode: r.businessCode, businessName: r.businessName, amount: r.amount, memo: r.memo, status: r.status === 'open' && r.expiresAt < Date.now() ? 'expired' : r.status, expiresAt: r.expiresAt });
  const payId = (v) => { if (!/^[a-f0-9]{24}$/.test(v)) throw new HttpError(400, '올바른 결제 QR이 아니에요'); return v; };

  app.get('/api/pay/:id', wrap(async (req) => {
    const id = payId(req.params.id);
    const s = await db.doc(`payreq/${id}`).get();
    if (!s.exists) throw new HttpError(404, '없는 결제 요청이에요');
    return payView(id, s.data());
  }));

  app.post('/api/pay/:id/confirm', wrap(async (req) => {
    const id = payId(req.params.id);
    const ref = db.doc(`payreq/${id}`);
    const pre = await ref.get();
    if (!pre.exists) throw new HttpError(404, '없는 결제 요청이에요');
    const r0 = pre.data();
    if (r0.ownerUid === req.uid) throw new HttpError(400, '내 가게 QR은 직접 결제할 수 없어요');
    await checkPin(req.uid, req.body.pin);
    const r = await move({
      fromUid: req.uid, toUid: r0.ownerUid, amount: r0.amount, type: 'payment', memo: `${r0.businessName}${r0.memo ? ' · ' + r0.memo : ''}`,
      before: async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw new HttpError(404, '없는 결제 요청이에요');
        const d = s.data();
        if (d.status !== 'open') throw new HttpError(409, '이미 처리된 결제예요');
        if (d.expiresAt < Date.now()) throw new HttpError(410, '만료된 QR이에요. 새로 받아 주세요');
        const bref = db.doc(`businesses/${d.businessCode}`);
        const bs = await tx.get(bref);
        return { bref, b: bs.exists ? bs.data() : null };
      },
      after: (tx, ex) => {
        tx.update(ref, { status: 'paid', paidBy: req.uid, paidAt: Date.now() });
        if (ex.b) bizStats(tx, ex.bref, ex.b, r0.amount);
      },
    });
    return { balance: r.balance, businessName: r0.businessName, amount: r0.amount, receipt: { id: r.txId, at: r.at } };
  }));

  // ---- 온라인 시장 ----
  app.get('/api/market', wrap(async () => {
    const snap = await db.collection('market').orderBy('createdAt', 'desc').limit(100).get();
    return snap.docs.map((d) => { const x = d.data(); return { id: d.id, title: x.title, desc: x.desc, price: x.price, businessName: x.businessName, businessCode: x.businessCode, ownerUid: x.ownerUid }; });
  }));

  app.post('/api/market', wrap(async (req) => {
    const biz = await myBusiness(req.uid);
    const title = textOf(req.body.title, '상품 이름', 1, 40);
    const price = amountOf(req.body.price);
    const id = newId();
    await db.doc(`market/${id}`).set({ title, desc: optText(req.body.desc, 200), price, businessCode: biz.code, businessName: biz.name, ownerUid: req.uid, createdAt: Date.now() });
    return { id };
  }));

  app.delete('/api/market/:id', wrap(async (req) => {
    const ref = db.doc(`market/${req.params.id}`);
    const s = await ref.get();
    if (!s.exists) throw new HttpError(404, '없는 상품이에요');
    if (s.data().ownerUid !== req.uid) throw new HttpError(403, '내 상품만 삭제할 수 있어요');
    await ref.delete();
    return { ok: true };
  }));

  app.post('/api/market/:id/buy', wrap(async (req) => {
    const ref = db.doc(`market/${req.params.id}`);
    const pre = await ref.get();
    if (!pre.exists) throw new HttpError(404, '없는 상품이에요');
    const it = pre.data();
    if (it.ownerUid === req.uid) throw new HttpError(400, '내 상품은 구매할 수 없어요');
    await checkPin(req.uid, req.body.pin);
    const r = await move({
      fromUid: req.uid, toUid: it.ownerUid, amount: it.price, type: 'purchase', memo: `구매: ${it.title}`,
      before: async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists || s.data().price !== it.price) throw new HttpError(409, '상품 정보가 바뀌었어요. 새로고침해 주세요');
        const bref = db.doc(`businesses/${it.businessCode}`);
        const bs = await tx.get(bref);
        return { bref, b: bs.exists ? bs.data() : null };
      },
      after: (tx, ex) => { if (ex.b) bizStats(tx, ex.bref, ex.b, it.price); },
    });
    return { balance: r.balance, title: it.title, price: it.price, businessName: it.businessName, receipt: { id: r.txId, at: r.at } };
  }));

  // ---- 관리자 ----
  app.post('/api/admin/grant', wrap(async (req) => {
    if (!isAdmin(req.uid)) throw new HttpError(403, '관리자만 사용할 수 있어요');
    const amount = amountOf(req.body.amount);
    const toUid = await uidByAccountNo(req.body.accountNo);
    const r = await move({ fromUid: null, toUid, amount, type: 'grant', memo: optText(req.body.memo, 40) || '관리자 지급' });
    return { ok: true, to: r.to.name, balance: r.balance };
  }));

  app.use((_req, _res, next) => next(new HttpError(404, '없는 API예요')));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: '잘못된 요청이에요' });
    console.error(err);
    res.status(500).json({ error: '서버 오류예요. 잠시 후 다시 시도해 주세요' });
  });
  return app;
}

module.exports = { createApp, HttpError };
