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
const PIN = '123456';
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
  assert.equal((await call('alice', 'POST', '/api/pin/set', { pin: PIN })).s, 200);
  assert.equal((await call('bob', 'POST', '/api/pin/set', { pin: PIN })).s, 200);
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
  const ok = await call('alice', 'POST', '/api/transfer', { pin: PIN, toAccountNo: bobNo, amount: 300, memo: '용돈' });
  assert.equal(ok.s, 200); assert.equal(ok.b.balance, 700);
  assert.equal((await call('bob', 'GET', '/api/me')).b.balance, 300);
  assert.equal((await call('alice', 'POST', '/api/transfer', { pin: PIN, toAccountNo: bobNo, amount: 5000 })).s, 400);
  assert.equal((await call('alice', 'POST', '/api/transfer', { pin: PIN, toAccountNo: aliceNo, amount: 1 })).s, 400);
  assert.equal((await call('alice', 'POST', '/api/transfer', { pin: PIN, toAccountNo: '9999999999', amount: 1 })).s, 404);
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
  assert.equal((await call('bob', 'POST', `/api/pay/${qrId}/confirm`, { pin: PIN })).s, 400); // 본인 결제 불가
  const pay = await call('alice', 'POST', `/api/pay/${qrId}/confirm`, { pin: PIN });
  assert.equal(pay.s, 200); assert.equal(pay.b.balance, 500);
  assert.equal((await call('bob', 'GET', '/api/me')).b.balance, 500);
  assert.equal((await call('alice', 'GET', `/api/pay/${qrId}`)).b.status, 'paid');
  assert.equal((await call('alice', 'POST', `/api/pay/${qrId}/confirm`, { pin: PIN })).s, 409);
  assert.equal((await call('alice', 'GET', '/api/me')).b.balance, 500); // 두 번 빠지지 않음
  assert.equal((await call('alice', 'GET', '/api/pay/zzz')).s, 400);
});

test('결제 QR: 만료 / 잔액 부족이면 돈 이동 없음 + QR 유지', async () => {
  const q = await call('bob', 'POST', '/api/business/qr', { amount: 100 });
  db.m.get(`payreq/${q.b.id}`).expiresAt = Date.now() - 1;
  assert.equal((await call('alice', 'GET', `/api/pay/${q.b.id}`)).b.status, 'expired');
  assert.equal((await call('alice', 'POST', `/api/pay/${q.b.id}/confirm`, { pin: PIN })).s, 410);
  const big = await call('bob', 'POST', '/api/business/qr', { amount: 99999 });
  assert.equal((await call('alice', 'POST', `/api/pay/${big.b.id}/confirm`, { pin: PIN })).s, 400);
  assert.equal((await call('alice', 'GET', `/api/pay/${big.b.id}`)).b.status, 'open');
  assert.equal((await call('alice', 'GET', '/api/me')).b.balance, 500);
});

test('온라인 시장: 등록/목록/구매/삭제 권한', async () => {
  assert.equal((await call('alice', 'POST', '/api/market', { title: 'x', price: 5 })).s, 400); // 창업 안 함
  const it = await call('bob', 'POST', '/api/market', { title: '순대', price: 150, desc: '맛있음' });
  assert.equal(it.s, 200); itemId = it.b.id;
  const list = await call('alice', 'GET', '/api/market');
  assert.equal(list.b.length, 1); assert.equal(list.b[0].businessCode, bizCode);
  assert.equal((await call('bob', 'POST', `/api/market/${itemId}/buy`, { pin: PIN })).s, 400);
  const buy = await call('alice', 'POST', `/api/market/${itemId}/buy`, { pin: PIN });
  assert.equal(buy.s, 200); assert.equal(buy.b.balance, 350);
  assert.equal((await call('bob', 'GET', '/api/me')).b.balance, 650);
  assert.equal((await call('alice', 'DELETE', `/api/market/${itemId}`)).s, 403);
  assert.equal((await call('bob', 'DELETE', `/api/market/${itemId}`)).s, 200);
  assert.equal((await call('alice', 'GET', '/api/market')).b.length, 0);
  assert.equal((await call('alice', 'POST', `/api/market/${itemId}/buy`, { pin: PIN })).s, 404);
});

test('돈 총량 보존: 지급된 1000 = 앨리스 + 밥 잔액', async () => {
  const a = (await call('alice', 'GET', '/api/me')).b.balance;
  const b = (await call('bob', 'GET', '/api/me')).b.balance;
  const ad = (await call('admin', 'GET', '/api/me')).b.balance;
  assert.equal(a + b + ad, 1000);
});

test('이체 대상 조회 / 잘못된 JSON', async () => {
  assert.equal((await call('alice', 'GET', `/api/account/${bobNo}`)).b.name, '밥');
  const r = await fetch(base + '/api/transfer', { pin: PIN, method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer tok:alice:a@x.com' }, body: '{bad' });
  assert.equal(r.status, 400);
});

test('결제 비밀번호: 형식/변경/없을 때 거래 차단', async () => {
  await call('carol', 'POST', '/api/init', { name: '캐롤' });
  const carolNo = (await call('carol', 'GET', '/api/me')).b.accountNo;
  await call('admin', 'POST', '/api/admin/grant', { accountNo: carolNo, amount: 500 });
  const noPin = await call('carol', 'POST', '/api/transfer', { toAccountNo: bobNo, amount: 10, pin: PIN });
  assert.equal(noPin.s, 403); assert.equal(noPin.b.code, 'PIN_REQUIRED');
  assert.equal((await call('carol', 'POST', '/api/pin/set', { pin: '12ab56' })).b.code, 'PIN_FORMAT');
  assert.equal((await call('carol', 'POST', '/api/pin/set', { pin: '12345' })).s, 400);
  assert.equal((await call('carol', 'POST', '/api/pin/set', { pin: PIN })).s, 200);
  assert.equal((await call('carol', 'GET', '/api/me')).b.hasPin, true);
  assert.ok(!JSON.stringify((await call('carol', 'GET', '/api/me')).b).includes('pinHash'));
  assert.match(db.m.get(`users/${(db.m.get(`accounts/${carolNo}`)).uid}`).pinHash, /^[0-9a-f]{32}:[0-9a-f]{64}$/);
  assert.equal((await call('carol', 'POST', '/api/pin/set', { pin: '654321' })).b.code, 'PIN_WRONG'); // 현재 비번 없이 변경 불가
  assert.equal((await call('carol', 'POST', '/api/pin/set', { pin: '654321', currentPin: PIN })).s, 200);
  assert.equal((await call('carol', 'POST', '/api/transfer', { toAccountNo: bobNo, amount: 10, pin: PIN })).b.code, 'PIN_WRONG');
  assert.equal((await call('carol', 'POST', '/api/transfer', { toAccountNo: bobNo, amount: 10, pin: '654321' })).s, 200);
});

test('결제 비밀번호: 5번 틀리면 잠금, 시간이 지나면 해제, 성공하면 실패 횟수 초기화', async () => {
  const bad = () => call('carol', 'POST', '/api/transfer', { toAccountNo: bobNo, amount: 1, pin: '000000' });
  const r1 = await bad(); assert.equal(r1.b.code, 'PIN_WRONG'); assert.match(r1.b.error, /4회/);
  await bad(); await bad(); await bad();
  const r5 = await bad(); assert.equal(r5.s, 429); assert.equal(r5.b.code, 'PIN_LOCKED');
  const bal = (await call('carol', 'GET', '/api/me')).b.balance;
  const locked = await call('carol', 'POST', '/api/transfer', { toAccountNo: bobNo, amount: 1, pin: '654321' });
  assert.equal(locked.s, 429); // 맞는 비번이어도 잠금 중엔 거부
  assert.equal((await call('carol', 'GET', '/api/me')).b.balance, bal);
  const carolUid = db.m.get(`accounts/${(await call('carol', 'GET', '/api/me')).b.accountNo}`).uid;
  db.m.get(`users/${carolUid}`).pinLockUntil = Date.now() - 1;
  assert.equal((await call('carol', 'POST', '/api/transfer', { toAccountNo: bobNo, amount: 1, pin: '654321' })).s, 200);
  assert.equal(db.m.get(`users/${carolUid}`).pinFails, 0);
  await bad(); // 실패 1회 후 성공하면 초기화
  await call('carol', 'POST', '/api/transfer', { toAccountNo: bobNo, amount: 1, pin: '654321' });
  assert.equal(db.m.get(`users/${carolUid}`).pinFails, 0);
});

test('핀 없이/잘못된 핀으로는 QR 결제·시장 구매도 불가', async () => {
  const q = await call('bob', 'POST', '/api/business/qr', { amount: 5 });
  assert.equal((await call('carol', 'POST', `/api/pay/${q.b.id}/confirm`, {})).s, 403);
  assert.equal((await call('carol', 'POST', `/api/pay/${q.b.id}/confirm`, { pin: '111111' })).b.code, 'PIN_WRONG');
  assert.equal((await call('alice', 'GET', `/api/pay/${q.b.id}`)).b.status, 'open');
});

test('영수증 정보 + 가게 매출 통계(QR 결제/시장 구매 모두 반영)', async () => {
  const before = (await call('bob', 'GET', '/api/business/me')).b.business;
  assert.equal(before.totalSales, 200 + 150); assert.equal(before.salesCount, 2); assert.equal(before.todaySales, 350);
  const q = await call('bob', 'POST', '/api/business/qr', { amount: 50 });
  const pay = await call('alice', 'POST', `/api/pay/${q.b.id}/confirm`, { pin: PIN });
  assert.match(pay.b.receipt.id, /^[a-f0-9]{24}$/); assert.ok(pay.b.receipt.at > 0);
  const it = await call('bob', 'POST', '/api/market', { title: '튀김', price: 30 });
  const buy = await call('alice', 'POST', `/api/market/${it.b.id}/buy`, { pin: PIN });
  assert.equal(buy.b.receipt.id.length, 24); assert.equal(buy.b.price, 30);
  const after = (await call('bob', 'GET', '/api/business/me')).b.business;
  assert.equal(after.totalSales, 350 + 80); assert.equal(after.salesCount, 4); assert.equal(after.todaySales, 430);
  const bizPath = `businesses/${bizCode}`; db.m.get(bizPath).todayKey = '2000-01-01';
  assert.equal((await call('bob', 'GET', '/api/business/me')).b.business.todaySales, 0); // 날짜 지나면 오늘 매출 0
  const tr = await call('alice', 'POST', '/api/transfer', { toAccountNo: bobNo, amount: 1, pin: PIN });
  assert.equal(tr.b.receipt.id.length, 24);
});

test('상품 재고/품절/수정: 한정판 1개는 한 명만 살 수 있다', async () => {
  const it = await call('bob', 'POST', '/api/market', { title: '한정판', price: 10, stock: 1 });
  assert.equal(it.s, 200);
  assert.equal((await call('alice', 'GET', '/api/market')).b.find((x) => x.id === it.b.id).stock, 1);
  assert.equal((await call('bob', 'POST', '/api/market', { title: 'x', price: 5, stock: -1 })).s, 400);
  assert.equal((await call('bob', 'POST', '/api/market', { title: 'x', price: 5, stock: 1.5 })).s, 400);
  const nolimit = await call('bob', 'POST', '/api/market', { title: '무제한', price: 5 });
  assert.equal((await call('alice', 'GET', '/api/market')).b.find((x) => x.id === nolimit.b.id).stock, null);
  const a = await call('alice', 'POST', `/api/market/${it.b.id}/buy`, { pin: PIN });
  assert.equal(a.s, 200);
  const carolBal = (await call('carol', 'GET', '/api/me')).b.balance;
  const soldOut = await call('carol', 'POST', `/api/market/${it.b.id}/buy`, { pin: '654321' });
  assert.equal(soldOut.s, 409); assert.match(soldOut.b.error, /품절/);
  assert.equal((await call('carol', 'GET', '/api/me')).b.balance, carolBal);
  assert.equal((await call('alice', 'GET', '/api/market')).b.find((x) => x.id === it.b.id).stock, 0);
  assert.equal((await call('alice', 'PATCH', `/api/market/${it.b.id}`, { stock: 5 })).s, 403);
  assert.equal((await call('bob', 'PATCH', `/api/market/${it.b.id}`, {})).s, 400);
  assert.equal((await call('bob', 'PATCH', `/api/market/${it.b.id}`, { price: 0 })).s, 400);
  assert.equal((await call('bob', 'PATCH', `/api/market/${it.b.id}`, { stock: 5, price: 12, desc: '재입고' })).s, 200);
  const buy2 = await call('carol', 'POST', `/api/market/${it.b.id}/buy`, { pin: '654321' });
  assert.equal(buy2.s, 200); assert.equal(buy2.b.price, 12);
  assert.equal((await call('alice', 'GET', '/api/market')).b.find((x) => x.id === it.b.id).stock, 4);
  assert.equal((await call('bob', 'PATCH', '/api/market/nope', { stock: 1 })).s, 404);
});

test('가게 판매 내역: QR 결제와 시장 구매가 모두 기록된다', async () => {
  assert.equal((await call('alice', 'GET', '/api/business/sales')).s, 400); // 창업 안 한 유저
  const sales = (await call('bob', 'GET', '/api/business/sales')).b;
  assert.ok(sales.length >= 5);
  assert.ok(sales.some((x) => x.kind === 'payment' && x.buyerName === '앨리스' && x.amount === 200));
  assert.ok(sales.some((x) => x.kind === 'purchase' && x.title === '한정판' && x.buyerName === '캐롤'));
  for (let i = 1; i < sales.length; i++) assert.ok(sales[i - 1].at >= sales[i].at); // 최신순
});

test('관리자 도구: 통계/조회/회수 (일반 유저는 전부 403)', async () => {
  for (const [m, path, body] of [['GET', '/api/admin/overview'], ['GET', `/api/admin/user/${bobNo}`], ['POST', '/api/admin/revoke', { accountNo: bobNo, amount: 1 }]]) {
    assert.equal((await call('alice', m, path, body)).s, 403, path);
  }
  const ov = (await call('admin', 'GET', '/api/admin/overview')).b;
  assert.equal(ov.users, 4); assert.equal(ov.businesses, 1); assert.equal(ov.circulation, 1500);
  assert.equal(ov.top.length, 4); assert.ok(ov.top[0].balance >= ov.top[1].balance);
  const u = (await call('admin', 'GET', `/api/admin/user/${bobNo}`)).b;
  assert.equal(u.name, '밥'); assert.equal(u.hasPin, true); assert.equal(u.businessCode, bizCode); assert.ok(!('pinHash' in u));
  const before = u.balance;
  assert.equal((await call('admin', 'POST', '/api/admin/revoke', { accountNo: bobNo, amount: before + 1 })).s, 400);
  assert.equal((await call('admin', 'POST', '/api/admin/revoke', { accountNo: bobNo, amount: 0 })).s, 400);
  const r = await call('admin', 'POST', '/api/admin/revoke', { accountNo: bobNo, amount: 10, memo: '정정' });
  assert.equal(r.s, 200); assert.equal(r.b.balance, before - 10);
  assert.equal((await call('admin', 'GET', '/api/admin/overview')).b.circulation, 1490);
  const h = (await call('bob', 'GET', '/api/history')).b[0];
  assert.equal(h.type, 'revoke'); assert.equal(h.dir, 'out'); assert.equal(h.memo, '정정');
});

test('거래 내역 페이지네이션: 30개씩, 중복/누락 없이 끝까지', async () => {
  for (let i = 0; i < 35; i++) { await call('alice', 'POST', '/api/transfer', { toAccountNo: bobNo, amount: 1, pin: PIN }); await new Promise((r) => setTimeout(r, 2)); }
  const total = [...db.m.keys()].filter((k) => k.startsWith(`users/alice/tx/`)).length;
  const p1 = (await call('alice', 'GET', '/api/history')).b;
  assert.equal(p1.length, 30);
  const p2 = (await call('alice', 'GET', `/api/history?before=${p1[29].at}`)).b;
  const p3 = p2.length === 30 ? (await call('alice', 'GET', `/api/history?before=${p2[29].at}`)).b : [];
  const ids = [...p1, ...p2, ...p3].map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length); assert.equal(ids.length, total);
  assert.equal((await call('alice', 'GET', '/api/history?before=abc')).b.length, 30); // 잘못된 값은 무시
});

test('주문 진행 상태: 대기 → 준비중 → 배달중 → 완료 (구매자·판매자 양쪽에 반영)', async () => {
  const it = await call('bob', 'POST', '/api/market', { title: '치킨', price: 20 });
  const buy = await call('alice', 'POST', `/api/market/${it.b.id}/buy`, { pin: PIN });
  const oid = buy.b.orderId; assert.match(oid, /^[a-f0-9]{24}$/);
  const o = (await call('alice', 'GET', '/api/orders/mine')).b.find((x) => x.id === oid);
  assert.equal(o.status, 'pending'); assert.equal(o.title, '치킨'); assert.equal(o.price, 20); assert.equal(o.businessName, '밥의 분식');
  assert.equal((await call('bob', 'GET', '/api/business/orders')).b.find((x) => x.id === oid).buyerName, '앨리스');
  assert.equal((await call('carol', 'GET', '/api/orders/mine')).b.some((x) => x.id === oid), false); // 남의 주문은 안 보임
  assert.equal((await call('alice', 'POST', `/api/business/orders/${oid}/advance`, {})).s, 400); // 구매자(가게 없음)는 진행 불가
  await call('carol', 'POST', '/api/business', { name: '캐롤샵' });
  assert.equal((await call('carol', 'POST', `/api/business/orders/${oid}/advance`, {})).s, 404); // 다른 가게도 불가
  assert.equal((await call('bob', 'POST', `/api/business/orders/${oid}/advance`, { from: 'delivering' })).s, 409); // 오래된 화면에서 건너뛰기 방지
  const flow = [];
  for (const from of ['pending', 'preparing', 'delivering']) { const r = await call('bob', 'POST', `/api/business/orders/${oid}/advance`, { from }); assert.equal(r.s, 200); flow.push(r.b.status); }
  assert.deepEqual(flow, ['preparing', 'delivering', 'done']);
  for (const who of ['alice', 'bob']) {
    const d = (await call(who, 'GET', who === 'alice' ? '/api/orders/mine' : '/api/business/orders')).b.find((x) => x.id === oid);
    assert.equal(d.status, 'done'); assert.deepEqual(Object.keys(d.steps).sort(), ['delivering', 'done', 'pending', 'preparing']);
  }
  assert.equal((await call('bob', 'POST', `/api/business/orders/${oid}/advance`, {})).s, 400); // 완료 후 더 못 진행
  assert.equal((await call('alice', 'GET', '/api/orders/mine')).b[0].id, oid); // 최신순
});
