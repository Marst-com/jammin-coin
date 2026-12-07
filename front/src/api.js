import { auth, API_URL } from './firebase.js';

export async function api(path, { method = 'GET', body } = {}) {
  const user = auth && auth.currentUser;
  if (!user) throw new Error('로그인이 필요해요');
  const token = await user.getIdToken();
  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('서버에 연결할 수 없어요. 인터넷 연결을 확인해 주세요');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const err = new Error(data.error || `요청에 실패했어요 (${res.status})`); err.code = data.code; throw err; }
  return data;
}

export const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');
export const fmtAcct = (s = '') => (s.length === 10 ? `${s.slice(0, 3)}-${s.slice(3, 7)}-${s.slice(7)}` : s);
export const fmtTime = (t) => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export const fmtFull = (t) => new Date(t).toLocaleString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const shortId = (id = '') => '#' + id.slice(0, 8).toUpperCase();
export const TYPE_LABEL = { transfer: '이체', grant: '관리자 지급', revoke: '관리자 회수', payment: 'QR 결제', purchase: '시장 구매' };
export const parseCode = (t) => {
  const s = (t || '').trim();
  let m = /^JMCPAY:([a-f0-9]{24})$/.exec(s); if (m) return { kind: 'pay', id: m[1] };
  m = /^JMCACCT:(\d{10})(?::(\d{1,10}))?$/.exec(s); if (m) return { kind: 'acct', no: m[1], amount: m[2] ? Number(m[2]) : 0 };
  return null;
};
export const loadRecent = () => { try { return JSON.parse(localStorage.getItem('jmcRecent') || '[]'); } catch { return []; } };
export const saveRecent = (r) => {
  try { const list = [r, ...loadRecent().filter((x) => x.accountNo !== r.accountNo)].slice(0, 5); localStorage.setItem('jmcRecent', JSON.stringify(list)); } catch { /* 무시 */ }
};

export const ORDER_STEPS = [{ k: 'pending', l: '대기' }, { k: 'preparing', l: '준비중' }, { k: 'delivering', l: '배달중' }, { k: 'done', l: '완료' }];
export const ORDER_NEXT = { pending: '준비 시작', preparing: '배달 시작', delivering: '배달 완료' };
export const ORDER_MSG = { pending: '판매자가 주문을 확인하고 있어요', preparing: '상품을 준비하고 있어요', delivering: '배달이 진행 중이에요', done: '배달이 완료됐어요' };
export const fmtClock = (t) => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
