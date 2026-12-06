// 화면+백엔드 통합 테스트 (jsdom). 실행: npm i --no-save jsdom && node e2e/e2e.mjs  /  MODE=landing node e2e/e2e.mjs
import { createServer } from 'vite';
import { JSDOM } from 'jsdom';
import React from 'react';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { createApp } = require('../../backend/src/app.js');
const { FakeDb } = require('../../backend/test/fakeDb.js');
const MODE = process.env.MODE || 'app';
const LANDING = MODE.startsWith('landing');
const origErr = console.error; console.error = (...a) => { if (String(a[0]).includes('not wrapped in act')) return; origErr(...a); };

// ---- 백엔드(가짜 DB) ----
const db = new FakeDb();
const server = createApp({ db, verifyToken: async (t) => { const [, uid, email] = t.split(':'); return { uid, email }; }, adminUids: ['admin'] }).listen(0);
const port = server.address().port;
const call = async (who, method, path, body) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer tok:${who}:${who}@x.com` }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, b: await r.json() }; };

// ---- 가상 브라우저 ----
const dom = new JSDOM('<!doctype html><html data-theme="dark"><head><meta name="theme-color" content=""></head><body><div id="root"></div></body></html>', { url: MODE === 'landing' ? 'https://example.com/' : 'https://appassets.local/', pretendToBeVisual: true });
const { window } = dom;
for (const k of Object.getOwnPropertyNames(window)) if (!(k in globalThis)) { try { globalThis[k] = window[k]; } catch { /* skip */ } }
globalThis.window = window; globalThis.document = window.document;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.localStorage = window.localStorage; globalThis.sessionStorage = window.sessionStorage;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.__auth = { currentUser: LANDING ? null : { uid: 'alice', getIdToken: async () => 'tok:alice:alice@x.com' } };

const vite = await createServer({ root: process.cwd(), logLevel: 'silent', resolve: { alias: { 'firebase/auth': process.cwd() + '/e2e/auth-stub.mjs' } }, server: { middlewareMode: true }, appType: 'custom', plugins: [{
  name: 'stub', enforce: 'pre',
  resolveId(id, importer) { if (/firebase\.js$/.test(id) && importer && importer.includes('/src/')) return '\0fb-local'; },
  load(id) {
    if (id === '\0fb-local') return `export const API_URL='http://127.0.0.1:${port}'; export const missingConfig=[]; export const hasSavedConfig=false; export const saveConfig=()=>{}; export const clearConfig=()=>{}; export const auth=globalThis.__auth;`;
    if (id === '\0fb-auth') return `export const onAuthStateChanged=(a,cb)=>{Promise.resolve().then(()=>cb(a.currentUser));return ()=>{};}; export const signInWithEmailAndPassword=async()=>{}; export const createUserWithEmailAndPassword=async()=>{}; export const signOut=async()=>{globalThis.__signedOut=true;};`;
  },
}] });
const App = (await vite.ssrLoadModule('/src/App.jsx')).default;
const { createRoot } = await import('react-dom/client');
const act = React.act;
let root = createRoot(document.getElementById('root'));
const mount = async () => act(async () => { root.render(React.createElement(App)); });

const text = () => document.getElementById('root').textContent + [...document.querySelectorAll('.overlay')].map((o) => o.textContent).join(' ');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wait = async (cond, label, ms = 4000) => { const t = Date.now(); for (;;) { await act(async () => { await sleep(30); }); let ok = false; try { ok = cond(); } catch { ok = false; } if (ok) return; if (Date.now() - t > ms) throw new Error(`타임아웃: ${label}\n화면: ${text().slice(0, 300)}`); } };
const click = (el) => { if (!el) throw new Error('클릭 대상 없음'); return act(async () => { el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true })); }); };
const btn = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(label) && !b.disabled);
const tile = (label) => [...document.querySelectorAll('.tile')].find((t) => t.textContent.startsWith(label));
const input = (ph) => [...document.querySelectorAll('input')].find((i) => i.placeholder.includes(ph));
const setVal = (el, v) => act(async () => { Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new window.Event('input', { bubbles: true })); });
const pin = async (d) => { for (const c of d) await click(document.querySelector(`.key[aria-label="${c}"]`)); };
const back = () => click(document.querySelector('.back'));
let n = 0; const ok = (m) => console.log(`  ✓ ${++n}. ${m}`); const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: 기대 ${b}, 실제 ${a}`); ok(m); };
const me = async (w) => (await call(w, 'GET', '/api/me')).b;

try {
  if (MODE === 'landing-app') {
    await mount();
    await wait(() => text().includes('시작하기'), '앱 소개 화면'); ok('앱 실행 + 로그아웃 상태 → 웹과 같은 소개 화면');
    if (!text().includes('설치됨') || !text().includes('앱으로 이용 중')) throw new Error('설치됨 표시 없음'); ok('앱에서는 다운로드 대신 "설치됨 · 앱으로 이용 중" 표시');
    if (btn('다운로드')) throw new Error('앱에 다운로드 버튼이 있음'); ok('앱에는 다운로드 버튼 없음');
    if (text().includes('로그인') && text().includes('회원가입')) throw new Error('버튼 누르기 전에 로그인 화면이 보임'); ok('버튼을 누르기 전에는 로그인 화면이 안 보임');
    await click(btn('시작하기')); await wait(() => text().includes('회원가입') && text().includes('로그인'), '로그인 화면'); ok('시작하기 → 로그인/회원가입 화면');
    await click(document.querySelector('.back')); await wait(() => text().includes('이런 걸 할 수 있어요'), '뒤로'); ok('뒤로 버튼 → 소개 화면 (네이티브 뒤로가기가 쓰는 .back)');
  } else if (MODE === 'landing') {
    const realFetch = globalThis.fetch; const SIZE = 217965; const part = Math.floor(SIZE / 5);
    globalThis.fetch = (u, o) => {
      if (!String(u).startsWith('./')) return realFetch(u, o);
      if (o && o.method === 'HEAD') return Promise.resolve(new Response(null, { headers: { 'content-length': String(part * 5) } }));
      const stream = new ReadableStream({ async start(c) { for (let i = 0; i < 5; i++) { c.enqueue(new Uint8Array(part)); await sleep(60); } c.close(); } });
      return Promise.resolve(new Response(stream, { headers: { 'content-length': String(part * 5) } }));
    };
    await mount();
    await wait(() => text().includes('다운로드') && text().includes('시작하기'), '소개 화면');
    ok('로그아웃 상태 + 웹 접속 → 소개 화면 + [다운로드] [시작하기] 버튼'); if (text().includes('회원가입')) throw new Error('버튼 누르기 전에 로그인 화면이 보임'); ok('버튼을 누르기 전에는 로그인 화면이 안 보임');
    if (!text().includes('버전') || !text().includes('Android')) throw new Error('앱 정보 누락'); ok('버전/크기/Android 정보 표시');
    await wait(() => text().includes('0.21 MB'), '파일 크기 표시'); ok('설치 파일 크기(0.21 MB) 자동 표시');
    await click(btn('다운로드')); await wait(() => /다운로드 중 \d+%/.test(text()), '진행률'); ok('다운로드 클릭 → 진행률(%) 표시');
    await wait(() => text().includes('다시 받기') && text().includes('다운로드가 끝났어요'), '완료', 6000); ok('다운로드 완료 → 설치 방법 안내 + "다시 받기"');
    if (!document.querySelector('.progress i').style.width.startsWith('100')) throw new Error('진행바 100% 아님'); ok('진행바 100%');
    await click(btn('시작하기')); await wait(() => text().includes('로그인') && text().includes('회원가입'), '로그인 화면'); ok('시작하기 → 로그인/회원가입 화면');
  } else {
    // 준비: 밥 계정/PIN, 관리자
    await call('admin', 'POST', '/api/init', { name: '관리자' });
    const bob = (await call('bob', 'POST', '/api/init', { name: '밥' })).b; await call('bob', 'POST', '/api/pin/set', { pin: '123456' });
    await mount();
    await wait(() => text().includes('안녕하세요'), '홈 화면'); ok('로그인 상태로 앱 실행 → 홈 화면(앱 안이라 설치 페이지 건너뜀)');
    if (!text().includes('결제 비밀번호를 설정해 주세요')) throw new Error('PIN 안내 없음'); ok('PIN 미설정 → 안내 카드 표시');
    const alice = await me('alice');
    await call('admin', 'POST', '/api/admin/grant', { accountNo: alice.accountNo, amount: 1000 });
    await act(async () => { document.dispatchEvent(new window.Event('visibilitychange')); }); await wait(() => text().includes('1,000'), '잔액 갱신'); ok('앱으로 돌아오면 잔액 자동 갱신 (1,000)');

    // 이체 + PIN 최초 설정 + 오입력 + 영수증
    await click(tile('계좌')); await wait(() => text().includes('이체하기'), '계좌 화면');
    await setVal(input('받는 계좌번호'), bob.accountNo); await act(async () => { input('받는 계좌번호').dispatchEvent(new window.FocusEvent('focusout', { bubbles: true })); });
    await wait(() => text().includes('받는 분: 밥'), '수취인 이름 조회'); ok('계좌번호 입력 → 받는 분 이름 조회');
    await setVal(input('금액'), '100'); await click(btn('이체하기'));
    await wait(() => text().includes('결제 비밀번호 설정'), 'PIN 설정'); ok('PIN 없는 상태에서 이체 → PIN 설정부터 요구');
    await pin('123456'); await wait(() => text().includes('한 번 더'), '확인 단계'); await pin('123456');
    await wait(() => text().includes('이체 확인'), '이체 확인 시트'); ok('PIN 설정 완료 후 이체 확인 단계로 이어짐');
    await pin('000000'); await wait(() => text().includes('남은 시도 4회'), '오입력'); ok('틀린 PIN → "남은 시도 4회" 안내, 돈 이동 없음');
    eq((await me('alice')).balance, 1000, '오입력 후 잔액 그대로');
    await pin('123456'); await wait(() => text().includes('이체 완료'), '영수증'); ok('올바른 PIN → 영수증 표시');
    if (!/#[0-9A-F]{8}/.test(text())) throw new Error('거래번호 없음'); ok('영수증에 거래번호 표시');
    eq((await me('alice')).balance, 900, '앨리스 잔액 900'); eq((await me('bob')).balance, 100, '밥 잔액 100');
    await click(btn('확인')); await wait(() => text().includes('-100') && text().includes('이번 달 출금'), '내역'); ok('거래 내역 -100 + 이번 달 출금 합계 표시');
    await click([...document.querySelectorAll('.chip')].find((c) => c.textContent === '입금')); await wait(() => document.querySelectorAll('.row .minus').length === 0 && document.querySelectorAll('.row .plus').length === 1, '입금 필터'); ok('입금 필터 → 출금 내역 숨기고 입금(+1,000)만 표시');
    await click(document.querySelector('.acct-row button:last-child')); await wait(() => document.querySelector('.qr-img'), '내 QR'); ok('내 계좌 QR 생성');
    await click(document.querySelector('.overlay')); await back();

    // QR 결제 (수동 입력 경로)
    const bq = await call('bob', 'POST', '/api/business', { name: '밥의 분식' }); const q = await call('bob', 'POST', '/api/business/qr', { amount: 200, memo: '떡볶이' });
    await click(tile('QR 결제')); await wait(() => text().includes('코드 직접 입력'), 'Pay 화면');
    await wait(() => text().includes('카메라를 켤 수 없어요'), '카메라 실패 안내'); ok('카메라 불가 환경 → 안내 문구 + 수동 입력 제공');
    await setVal(input('JMCPAY'), q.b.payload); await click(btn('확인'));
    await wait(() => text().includes('밥의 분식') && text().includes('200'), '결제 미리보기'); ok('QR 코드 입력 → 가게/금액 미리보기');
    await click(btn('결제하기')); await wait(() => text().includes('결제 확인'), 'PIN'); await pin('123456'); await wait(() => text().includes('결제 완료'), '결제 영수증'); ok('결제 → PIN → 영수증');
    eq((await me('alice')).balance, 700, '앨리스 잔액 700'); eq((await call('bob', 'GET', '/api/business/me')).b.business.totalSales, 200, '밥 가게 누적 매출 200');
    await click(btn('확인')); await wait(() => text().includes('코드 직접 입력'), '스캔 화면 복귀'); ok('영수증 닫으면 스캔 화면 복귀');
    // 계좌 QR 스캔 → 이체
    await setVal(input('JMCPAY'), `JMCACCT:${bob.accountNo}`); await click(btn('확인')); await wait(() => text().includes('받는 분') && text().includes('밥'), '계좌 QR'); ok('계좌 QR(JMCACCT) 입력 → 이체 화면');
    await setVal(input('금액'), '50'); await click(btn('이체하기')); await wait(() => text().includes('이체 확인'), 'PIN'); await pin('123456'); await wait(() => text().includes('이체 완료'), '이체 영수증');
    eq((await me('alice')).balance, 650, 'QR 이체 후 앨리스 잔액 650'); await click(btn('확인')); await back();

    // 시장
    await call('bob', 'POST', '/api/market', { title: '순대', price: 150, desc: '맛있음' });
    await click(tile('온라인 시장')); await wait(() => text().includes('순대'), '시장'); ok('시장에 상품 표시');
    await setVal(input('검색'), '없는상품'); await wait(() => text().includes('검색 결과가 없어요'), '검색'); await setVal(input('검색'), '분식'); await wait(() => text().includes('순대'), '가게명 검색'); ok('시장 검색 필터');
    await click(btn('구매')); await wait(() => text().includes('구매 확인'), 'PIN'); await pin('123456'); await wait(() => text().includes('구매 완료'), '구매 영수증'); ok('구매 → PIN → 영수증');
    eq((await me('alice')).balance, 500, '앨리스 잔액 500'); eq((await call('bob', 'GET', '/api/business/me')).b.business.salesCount, 2, '밥 가게 판매 2건'); await click(btn('확인')); await back();

    // 창업 + 매출
    await click(tile('창업')); await wait(() => text().includes('IEUM 창업하기'), '창업'); await setVal(input('가게 이름'), '앨리스네'); await click(btn('창업하기'));
    await wait(() => text().includes('IEUM-') && text().includes('매출 현황'), '창업 완료'); ok('창업 → 고유 코드(IEUM-…) + 매출 현황 표시');
    await setVal(input('받을 금액'), '70'); await click(btn('QR 만들기')); await wait(() => document.querySelector('.qr-box .qr-img'), '가게 QR'); ok('결제 QR 생성');
    const reqKey = [...db.m.keys()].find((k) => k.startsWith('payreq/') && db.m.get(k).ownerUid === 'alice'); const payId = reqKey.split('/')[1];
    await call('bob', 'POST', `/api/pay/${payId}/confirm`, { pin: '123456' });
    await wait(() => text().includes('결제가 완료됐어요'), 'QR 결제 감지', 6000); ok('손님이 결제하면 가게 화면이 자동으로 "결제 완료"');
    await wait(() => /오늘 매출\s*70/.test(text()), '매출 반영'); ok('오늘 매출 70 반영'); await back();

    // 설정: 테마 + PIN 변경
    await click(document.querySelector('[aria-label="설정"]')); await wait(() => text().includes('화면 테마'), '설정'); await click(btn('라이트'));
    eq(document.documentElement.dataset.theme, 'light', '라이트 테마 적용'); eq(localStorage.getItem('jmcTheme'), 'light', '테마 저장'); await click(btn('다크')); eq(document.documentElement.dataset.theme, 'dark', '다크 복귀');
    await click(btn('결제 비밀번호 변경')); await wait(() => text().includes('현재 비밀번호'), 'PIN 변경'); await pin('123456'); await wait(() => text().includes('새 비밀번호'), '새 번호'); await pin('654321'); await wait(() => text().includes('한 번 더'), '확인'); await pin('654321');
    await wait(() => text().includes('저장했어요'), 'PIN 변경 완료'); ok('결제 비밀번호 변경 완료');
    eq((await call('alice', 'POST', '/api/transfer', { toAccountNo: bob.accountNo, amount: 1, pin: '123456' })).b.code, 'PIN_WRONG', '이전 PIN은 거부'); eq((await call('alice', 'POST', '/api/transfer', { toAccountNo: bob.accountNo, amount: 1, pin: '654321' })).s, 200, '새 PIN 사용 가능');

    // 관리자 화면
    await act(async () => { root.unmount(); }); globalThis.__auth.currentUser = { uid: 'admin', getIdToken: async () => 'tok:admin:admin@x.com' };
    root = createRoot(document.getElementById('root')); await mount(); await wait(() => tile('관리자'), '관리자 타일'); ok('관리자 계정에만 관리자 메뉴 표시');
    await click(tile('관리자')); await setVal(input('받는 계좌번호'), bob.accountNo); await setVal(input('지급 금액'), '50'); await click(btn('지급하기')); await wait(() => text().includes('지급했어요'), '지급');
    // 밥: +100(이체) +200(QR) +50(QR이체) +150(시장) +1(PIN테스트 이체) +50(관리자 지급) -70(앨리스 가게 결제) = 481
    eq((await me('bob')).balance, 481, '관리자 지급 반영 + 밥 최종 잔액 481');
  }
  console.log(`\n통과 ${n}개`);
} catch (e) { console.log('\n❌ 실패:', e.message); process.exitCode = 1; }
await vite.close(); server.close(); process.exit(process.exitCode || 0);
