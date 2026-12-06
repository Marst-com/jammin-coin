import { useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth, missingConfig, hasSavedConfig, saveConfig, clearConfig } from './firebase.js';
import { api, fmt } from './api.js';
import Account from './screens/Account.jsx';
import Business from './screens/Business.jsx';
import Market from './screens/Market.jsx';
import Pay from './screens/Pay.jsx';
import Admin from './screens/Admin.jsx';

const IN_APP = typeof window !== 'undefined' && window.location.hostname === 'appassets.local';

const authMsg = (e) => ({
  'auth/invalid-credential': '이메일 또는 비밀번호가 틀렸어',
  'auth/invalid-email': '이메일 형식이 올바르지 않아',
  'auth/email-already-in-use': '이미 가입된 이메일이야',
  'auth/weak-password': '비밀번호는 6자 이상이어야 해',
  'auth/too-many-requests': '시도가 너무 많아. 잠시 후 다시 해줘',
  'auth/network-request-failed': '인터넷 연결을 확인해줘',
}[e.code] || e.message);

function AuthScreen() {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (mode === 'signup') {
        if (name.trim().length < 1) throw new Error('이름을 입력해줘');
        sessionStorage.setItem('pendingName', name.trim());
        await createUserWithEmailAndPassword(auth, email.trim(), pw);
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), pw);
      }
    } catch (e2) { setErr(authMsg(e2)); sessionStorage.removeItem('pendingName'); }
    setBusy(false);
  };

  return (
    <div className="center-wrap">
      <div className="logo">🪙</div>
      <h1>잼민코인</h1>
      <p className="muted">가상코인 계좌 · 창업 · 온라인 시장</p>
      <div className="tabs">
        <button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>로그인</button>
        <button className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')}>회원가입</button>
      </div>
      <form onSubmit={submit} className="card">
        {mode === 'signup' && <input placeholder="이름(닉네임)" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />}
        <input type="email" placeholder="이메일" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input type="password" placeholder="비밀번호 (6자 이상)" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} />
        {err && <div className="err">{err}</div>}
        <button className="primary" disabled={busy}>{busy ? '잠깐만…' : mode === 'login' ? '로그인' : '가입하기'}</button>
      </form>
      {!IN_APP && <a className="download" href="./jammin-coin.apk" download>📱 안드로이드 앱 다운로드 (APK)</a>}
      {hasSavedConfig && <button className="link" onClick={() => { clearConfig(); window.location.reload(); }}>서버 설정 다시 입력</button>}
    </div>
  );
}

const MENU = [
  { id: 'account', icon: '💳', label: '계좌' },
  { id: 'business', icon: '🏪', label: '창업' },
  { id: 'market', icon: '🛒', label: '온라인 시장' },
  { id: 'pay', icon: '📷', label: 'QR 결제' },
];

function Home({ user }) {
  const [me, setMe] = useState(null);
  const [err, setErr] = useState('');
  const [screen, setScreen] = useState('home');

  const reload = useCallback(async () => {
    try {
      const pending = sessionStorage.getItem('pendingName');
      const m = await api('/api/init', { method: 'POST', body: pending ? { name: pending } : {} });
      sessionStorage.removeItem('pendingName');
      setMe(m); setErr('');
    } catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { reload(); }, [reload, user.uid]);

  if (err && !me) return <div className="center-wrap"><div className="err">{err}</div><button className="primary" onClick={reload}>다시 시도</button><button className="link" onClick={() => signOut(auth)}>로그아웃</button></div>;
  if (!me) return <div className="center-wrap muted">불러오는 중…</div>;

  const props = { me, reload, back: () => setScreen('home') };
  if (screen === 'account') return <Account {...props} />;
  if (screen === 'business') return <Business {...props} />;
  if (screen === 'market') return <Market {...props} />;
  if (screen === 'pay') return <Pay {...props} />;
  if (screen === 'admin') return <Admin {...props} />;

  return (
    <div className="page home">
      <div className="topbar"><span>안녕, {me.name}</span><button className="link" onClick={() => signOut(auth)}>로그아웃</button></div>
      <div className="balance-card"><div className="muted">내 잔액</div><div className="big">{fmt(me.balance)} <small>JAM</small></div></div>
      <div className="menu-grid">
        {MENU.map((m) => (
          <button key={m.id} className="menu-btn" onClick={() => setScreen(m.id)}><span className="ico">{m.icon}</span>{m.label}</button>
        ))}
        {me.isAdmin && <button className="menu-btn" onClick={() => setScreen('admin')}><span className="ico">🛠️</span>관리자</button>}
      </div>
    </div>
  );
}

const ENV_KEY = { VITE_API_URL: 'apiUrl', VITE_FIREBASE_API_KEY: 'apiKey', VITE_FIREBASE_AUTH_DOMAIN: 'authDomain', VITE_FIREBASE_PROJECT_ID: 'projectId', VITE_FIREBASE_APP_ID: 'appId' };
const LABELS = { apiUrl: '서버 주소 (https://….onrender.com)', apiKey: 'Firebase apiKey', authDomain: 'Firebase authDomain', projectId: 'Firebase projectId', appId: 'Firebase appId' };

function SetupScreen() {
  const need = missingConfig.map((n) => ENV_KEY[n]);
  const [v, setV] = useState(Object.fromEntries(need.map((k) => [k, ''])));
  const ok = need.every((k) => v[k].trim());
  const save = (e) => { e.preventDefault(); saveConfig(Object.fromEntries(need.map((k) => [k, v[k].trim()]))); window.location.reload(); };
  return (
    <div className="center-wrap">
      <h2>⚙️ 처음 설정</h2>
      <p className="muted">{need.length === 1 && need[0] === 'apiUrl' ? '서버 주소만 한 번 넣어줘.' : '아래 값을 한 번만 넣어줘.'}</p>
      <form className="card" onSubmit={save}>
        {need.map((k) => <input key={k} placeholder={LABELS[k]} autoCapitalize="none" autoCorrect="off" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />)}
        <button className="primary" disabled={!ok}>저장하고 시작</button>
      </form>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined);
  useEffect(() => (auth ? onAuthStateChanged(auth, (u) => setUser(u)) : undefined), []);

  if (missingConfig.length) return <SetupScreen />;
  if (user === undefined) return <div className="center-wrap muted">불러오는 중…</div>;
  return user ? <Home user={user} /> : <AuthScreen />;
}
