import { auth, API_URL } from './firebase.js';

export async function api(path, { method = 'GET', body } = {}) {
  const user = auth && auth.currentUser;
  if (!user) throw new Error('로그인이 필요해');
  const token = await user.getIdToken();
  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('서버에 연결할 수 없어. 인터넷/서버 상태를 확인해줘');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
  return data;
}

export const fmt = (n) => Number(n || 0).toLocaleString('ko-KR');
export const fmtAcct = (s = '') => (s.length === 10 ? `${s.slice(0, 3)}-${s.slice(3, 7)}-${s.slice(7)}` : s);
