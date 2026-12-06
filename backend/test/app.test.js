const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { FakeDb } = require('./fakeDb');

let server, base, db;
test.before(async () => {
  db = new FakeDb();
  const app = createApp({
    db,
    verifyToken: async (t) => { if (!t.startsWith('tok:')) throw new Error('bad'); const [, uid, email] = t.split(':'); return { uid, email }; },
    adminUids: ['admin'],
  });
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const call = async (who, method, path, body) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer tok:${who}:${who}@x.com` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { s: r.status, b: await r.json() };
};
let adminNo, aliceNo, bobNo, qrId, itemId, bizCode;

test('인증 없으면 401, 잘못된 토큰도 401', async () => {
  assert.equal((await call(null, 'GET', '/api/me')).s, 401);
  const r = await fetch(base + '/api/me', { headers: { authorization: 'Bearer nope' } });
  assert.equal(r.status, 401);
});

test('계정 생성(init)은 멱등이고 계좌번호가 유지된다', async () => {
  const a = await call('admin', 'POST', '/api/init', { name: '관리자' });
  const al = await call('alice', 'POST', '/api/init', { name: '앨리스' });
  const bo = await call('bob', 'POST', '/api/init', { name: '밥' });
  assert.equal(al.s, 200); assert.equal(al.b.balance, 0); assert.match(al.b.accountNo, /^\d{10}$/);
  assert.equal(a.b.isAdmin, true); assert.equal(al.b.isAdmin, false);
  adminNo = a.b.accountNo; aliceNo = al.b.accountNo; bobNo = bo.b.accountNo;
  const again = await call('alice', 'POST', '/api/init', { name: '다른이름' });
  assert.equal(again.b.accountNo, aliceNo); assert.equal(again.b.name, '앨리스');
});

test('관리자만 지급 가능, 금액 검증', async () => {
  assert.equal((await call('alice', 'POST', '/api/admin/grant', { accountNo: aliceNo, amount: 100 })).s, 403);
  assert.equal((await call('admin', 'POST', '/api/admin/grant', { accountNo: aliceNo, amount: -5 })).s, 400);
  assert.equal((await call('admin', 'POST', '/api/admin/grant', { accountNo: aliceNo, amount: 1.5 })).s, 400);
  assert.equal((await call('admin', 'POST', '/api/admin/grant', { accountNo: '123', amount: 5 })).s, 404);
  const g = await call('admin', 'POST', '/api/admin/grant', { accountNo: aliceNo, amount: 1000 });
  assert.equal(g.s, 200); assert.equal(g.b.balance, 1000);
});

test('계좌이체: 정상/잔액부족/자기자신/없는계좌', async () => {
  const ok = await call('alice', 'POST', '/api/transfer', { toAccountNo: bobNo, amount: 300, memo: '용돈' });
  assert.equal(ok.s, 200); assert.equal(ok.b.balance, 700);
  assert.equal((await call('bob', 'GET', '/api/me')).b.balance, 300);
  assert.equal((await call('alice', 'POST', '/api/transfer', { toAccountNo: bobNo, amount: 5000 })).s, 400);
  assert.equal((await call('alice', 'POST', '/api/transfer', { toAccountNo: aliceNo, amount: 1 })).s, 400);
  assert.equal((await call('alice', 'POST', '/api/transfer', { toAccountNo: '9999999999', amount: 1 })).s, 404);
  assert.equal((await call('alice', 'GET', '/api/me')).b.balance, 700);
  const h = await call('bob', 'GET', '/api/history');
  assert.equal(h.b[0].dir, 'in'); assert.equal(h.b[0].counterpart, '앨리스');
});

test('창업: 고유 코드 발급, 중복 창업 불가', async () => {
  assert.equal((await call('bob', 'POST', '/api/business/qr', { amount: 10 })).s, 400);
  const b = await call('bob', 'POST', '/api/business', { name: '밥의 분식' });
  assert.equal(b.s, 200); assert.match(b.b.code, /^IEUM-[A-Z2-9]{6}$/);
  bizCode = b.b.code;
  assert.equal((await call('bob', 'POST', '/api/business', { name: '또' })).s, 400);
  assert.equal((await call('bob', 'GET', '/api/business/me')).b.business.code, bizCode);
  assert.equal((await call('alice', 'GET', '/api/business/me')).b.business, null);
});

test('결제 QR: 생성 → 미리보기 → 결제 → 재결제 차단', async () => {
  const q = await call('bob', 'POST', '/api/business/qr', { amount: 200, memo: '떡볶이' });
  assert.equal(q.s, 200); assert.match(q.b.payload, /^JMCPAY:[a-f0-9]{24}$/);
  qrId = q.b.id;
  const pv = await call('alice', 'GET', `/api/pay/${qrId}`);
  assert.equal(pv.b.businessCode, bizCode); assert.equal(pv.b.amount, 200); assert.equal(pv.b.status, 'open');
  assert.equal((await call('bob', 'POST', `/api/pay/${qrId}/confirm`)).s, 400); // 본인 결제 불가
  const pay = await call('alice', 'POST', `/api/pay/${qrId}/confirm`);
  assert.equal(pay.s, 200); assert.equal(pay.b.balance, 500);
  assert.equal((await call('bob', 'GET', '/api/me')).b.balance, 500);
  assert.equal((await call('alice', 'GET', `/api/pay/${qrId}`)).b.status, 'paid');
  assert.equal((await call('alice', 'POST', `/api/pay/${qrId}/confirm`)).s, 409);
  assert.equal((await call('alice', 'GET', '/api/me')).b.balance, 500); // 두 번 빠지지 않음
  assert.equal((await call('alice', 'GET', '/api/pay/zzz')).s, 400);
});

test('결제 QR: 만료 / 잔액 부족이면 돈 이동 없음 + QR 유지', async () => {
  const q = await call('bob', 'POST', '/api/business/qr', { amount: 100 });
  db.m.get(`payreq/${q.b.id}`).expiresAt = Date.now() - 1;
  assert.equal((await call('alice', 'GET', `/api/pay/${q.b.id}`)).b.status, 'expired');
  assert.equal((await call('alice', 'POST', `/api/pay/${q.b.id}/confirm`)).s, 410);
  const big = await call('bob', 'POST', '/api/business/qr', { amount: 99999 });
  assert.equal((await call('alice', 'POST', `/api/pay/${big.b.id}/confirm`)).s, 400);
  assert.equal((await call('alice', 'GET', `/api/pay/${big.b.id}`)).b.status, 'open');
  assert.equal((await call('alice', 'GET', '/api/me')).b.balance, 500);
});

test('온라인 시장: 등록/목록/구매/삭제 권한', async () => {
  assert.equal((await call('alice', 'POST', '/api/market', { title: 'x', price: 5 })).s, 400); // 창업 안 함
  const it = await call('bob', 'POST', '/api/market', { title: '순대', price: 150, desc: '맛있음' });
  assert.equal(it.s, 200); itemId = it.b.id;
  const list = await call('alice', 'GET', '/api/market');
  assert.equal(list.b.length, 1); assert.equal(list.b[0].businessCode, bizCode);
  assert.equal((await call('bob', 'POST', `/api/market/${itemId}/buy`)).s, 400);
  const buy = await call('alice', 'POST', `/api/market/${itemId}/buy`);
  assert.equal(buy.s, 200); assert.equal(buy.b.balance, 350);
  assert.equal((await call('bob', 'GET', '/api/me')).b.balance, 650);
  assert.equal((await call('alice', 'DELETE', `/api/market/${itemId}`)).s, 403);
  assert.equal((await call('bob', 'DELETE', `/api/market/${itemId}`)).s, 200);
  assert.equal((await call('alice', 'GET', '/api/market')).b.length, 0);
  assert.equal((await call('alice', 'POST', `/api/market/${itemId}/buy`)).s, 404);
});

test('돈 총량 보존: 지급된 1000 = 앨리스 + 밥 잔액', async () => {
  const a = (await call('alice', 'GET', '/api/me')).b.balance;
  const b = (await call('bob', 'GET', '/api/me')).b.balance;
  const ad = (await call('admin', 'GET', '/api/me')).b.balance;
  assert.equal(a + b + ad, 1000);
});

test('이체 대상 조회 / 잘못된 JSON', async () => {
  assert.equal((await call('alice', 'GET', `/api/account/${bobNo}`)).b.name, '밥');
  const r = await fetch(base + '/api/transfer', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer tok:alice:a@x.com' }, body: '{bad' });
  assert.equal(r.status, 400);
});
