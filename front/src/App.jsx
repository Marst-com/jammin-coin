import { useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth';
import { Wallet, Store, ShoppingBag, ScanLine, ShieldCheck, Settings as Gear, ArrowDownLeft, ArrowUpRight, ChevronLeft } from 'lucide-react';
import { auth, missingConfig, saveConfig } from './firebase.js';
import { api, fmt, fmtTime } from './api.js';
import { Logo, Splash } from './ui.jsx';
import Landing from './screens/Landing.jsx';
import Account from './screens/Account.jsx';
import Business from './screens/Business.jsx';
import Market from './screens/Market.jsx';
import Pay from './screens/Pay.jsx';
import Admin from './screens/Admin.jsx';
import Settings from './screens/Settings.jsx';

const IN_APP = typeof window !== 'undefined' && window.location.hostname === 'appassets.local';
const TYPE = { transfer: '이체', grant: '관리자 지급', payment: 'QR 결제', purchase: '시장 구매' };

const authMsg = (e) => ({
  'auth/invalid-credential': '이메일 또는 비밀번호가 맞지 않아요',
  'auth/invalid-email': '이메일 형식이 올바르지 않아요',
  'auth/email-already-in-use': '이미 가입된 이메일이에요',
  'auth/weak-password': '비밀번호는 6자 이상이어야 해요',
  'auth/too-many-requests': '시도가 너무 많아요. 잠시 후 다시 해 주세요',
  'auth/network-request-failed': '인터넷 연결을 확인해 주세요',
}[e.code] || e.message);

function AuthScreen({ onBack }) {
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
        if (name.trim().length < 1) throw new Error('이름을 입력해 주세요');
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
      <button className="icon-btn back" style={{ position: 'absolute', top: 14, left: 14 }} onClick={onBack} aria-label="뒤로"><ChevronLeft size={22} /></button>
      <div className="brand"><Logo size={92} /><h1>잼민코인</h1><p className="muted sm">가상코인 계좌 · 창업 · 온라인 시장</p></div>
      <div className="seg"><button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>로그인</button><button className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')}>회원가입</button></div>
      <form onSubmit={submit} className="card">
        {mode === 'signup' && <input className="field" placeholder="이름(닉네임)" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />}
        <input className="field" type="email" placeholder="이메일" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className="field" type="password" placeholder="비밀번호 (6자 이상)" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} />
        {err && <div className="err-text">{err}</div>}
        <button className="btn primary" disabled={busy || !email || !pw}>{busy ? '잠시만요…' : mode === 'login' ? '로그인' : '가입하기'}</button>
      </form>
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
      <div className="brand"><Logo size={72} /><h2>처음 설정</h2><p className="muted sm center">{need.length === 1 && need[0] === 'apiUrl' ? '서버 주소만 한 번 입력해 주세요' : '아래 값을 한 번만 입력해 주세요'}</p></div>
      <form className="card" onSubmit={save}>
        {need.map((k) => <input className="field" key={k} placeholder={LABELS[k]} autoCapitalize="none" autoCorrect="off" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />)}
        <button className="btn primary" disabled={!ok}>저장하고 시작</button>
      </form>
    </div>
  );
}

const TILES = [
  { id: 'account', icon: Wallet, label: '계좌', sub: '잔액 · 이체' },
  { id: 'business', icon: Store, label: '창업', sub: '매출 · 결제 QR' },
  { id: 'market', icon: ShoppingBag, label: '온라인 시장', sub: '사고 팔기' },
  { id: 'pay', icon: ScanLine, label: 'QR 결제', sub: '스캔해서 결제' },
];

function Home({ user }) {
  const [me, setMe] = useState(null);
  const [err, setErr] = useState('');
  const [screen, setScreen] = useState('home');
  const [recent, setRecent] = useState([]);

  const reload = useCallback(async () => {
    try {
      const pending = sessionStorage.getItem('pendingName');
      const m = await api('/api/init', { method: 'POST', body: pending ? { name: pending } : {} });
      sessionStorage.removeItem('pendingName');
      setMe(m); setErr('');
    } catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { reload(); }, [reload, user.uid]);
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [reload]);
  const balance = me ? me.balance : null;
  useEffect(() => { if (screen === 'home' && balance !== null) api('/api/history').then((h) => setRecent(h.slice(0, 3))).catch(() => {}); }, [screen, balance]);

  if (err && !me) {
    return (
      <div className="center-wrap">
        <div className="brand"><Logo size={72} /></div>
        <div className="err-text center">{err}</div>
        <button className="btn primary" onClick={reload}>다시 시도</button>
      </div>
    );
  }
  if (!me) return <Splash />;

  const props = { me, reload, back: () => setScreen('home') };
  if (screen === 'account') return <Account {...props} />;
  if (screen === 'business') return <Business {...props} />;
  if (screen === 'market') return <Market {...props} />;
  if (screen === 'pay') return <Pay {...props} />;
  if (screen === 'admin') return <Admin {...props} />;
  if (screen === 'settings') return <Settings {...props} />;

  return (
    <div className="page">
      <div className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Logo size={36} /><b style={{ letterSpacing: '.04em' }}>잼민코인</b></div>
        <button className="icon-btn" onClick={() => setScreen('settings')} aria-label="설정"><Gear size={19} /></button>
      </div>
      <div className="muted">안녕하세요, <b style={{ color: 'var(--text)' }}>{me.name}</b> 님</div>
      <div className="balance-card">
        <div className="label">내 잔액</div>
        <div className="big">{fmt(me.balance)}<small>JAM</small></div>
        <div className="acct-row"><span className="mono">{me.accountNo.replace(/(\d{3})(\d{4})(\d{3})/, '$1-$2-$3')}</span></div>
      </div>
      <div className="grid2">
        {TILES.map((t) => { const I = t.icon; return (
          <button key={t.id} className="tile" onClick={() => setScreen(t.id)}><span className="tile-ico"><I size={23} /></span>{t.label}<small>{t.sub}</small></button>
        ); })}
        {me.isAdmin && <button className="tile" onClick={() => setScreen('admin')}><span className="tile-ico"><ShieldCheck size={23} /></span>관리자<small>코인 지급</small></button>}
      </div>
      {!me.hasPin && <button className="card" style={{ textAlign: 'left', color: 'var(--text)' }} onClick={() => setScreen('settings')}><b>결제 비밀번호를 설정해 주세요</b><span className="muted sm">이체와 결제를 하려면 6자리 비밀번호가 필요해요</span></button>}
      {recent.length > 0 && (
        <div className="card">
          <div className="card-title" style={{ justifyContent: 'space-between' }}>최근 거래<button className="link" style={{ padding: 0 }} onClick={() => setScreen('account')}>전체보기</button></div>
          <div className="list">
            {recent.map((h) => (
              <div className="row" key={h.id}>
                <div className={`ico ${h.dir}`}>{h.dir === 'in' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</div>
                <div className="grow"><b>{h.counterpart}</b><div className="muted sm">{TYPE[h.type] || h.type} · {fmtTime(h.at)}</div></div>
                <div className={`amt ${h.dir === 'in' ? 'plus' : 'minus'}`}>{h.dir === 'in' ? '+' : '-'}{fmt(h.amount)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(undefined);
  const [showAuth, setShowAuth] = useState(false);
  useEffect(() => (auth ? onAuthStateChanged(auth, (u) => { setUser(u); if (u) setShowAuth(false); }) : undefined), []);

  if (missingConfig.length) return <SetupScreen />;
  if (user === undefined) return <Splash />;
  if (user) return <Home user={user} />;
  if (showAuth) return <AuthScreen onBack={() => setShowAuth(false)} />;
  return <Landing inApp={IN_APP} onStart={() => setShowAuth(true)} />;
}
