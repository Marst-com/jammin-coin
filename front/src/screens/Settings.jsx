import { useState } from 'react';
import { signOut } from 'firebase/auth';
import { KeyRound, Moon, Sun, LogOut, User, Server } from 'lucide-react';
import { Shell, PinSetup } from '../ui.jsx';
import { auth, hasSavedConfig, clearConfig } from '../firebase.js';
import { getTheme, setTheme } from '../theme.js';
import { fmtAcct } from '../api.js';

export default function Settings({ me, reload, back }) {
  const [theme, setT] = useState(getTheme());
  const [pinOpen, setPinOpen] = useState(false);
  const [done, setDone] = useState('');
  const pick = (t) => { setTheme(t); setT(t); };
  return (
    <Shell title="설정" back={back}>
      <div className="card">
        <div className="card-title"><User size={17} />내 정보</div>
        <div className="list">
          <div className="row"><span className="muted">이름</span><b style={{ marginLeft: 'auto' }}>{me.name}</b></div>
          <div className="row"><span className="muted">이메일</span><b style={{ marginLeft: 'auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{me.email}</b></div>
          <div className="row"><span className="muted">계좌번호</span><b className="mono" style={{ marginLeft: 'auto' }}>{fmtAcct(me.accountNo)}</b></div>
        </div>
      </div>
      <div className="card">
        <div className="card-title"><KeyRound size={17} />보안</div>
        <p className="muted sm" style={{ lineHeight: 1.6 }}>이체, QR 결제, 시장 구매 때 결제 비밀번호 6자리를 입력해요. 5번 틀리면 10분 동안 잠겨요.</p>
        {done && <div className="ok-text">{done}</div>}
        <button className="btn" onClick={() => { setDone(''); setPinOpen(true); }}>{me.hasPin ? '결제 비밀번호 변경' : '결제 비밀번호 설정'}</button>
      </div>
      <div className="card">
        <div className="card-title">{theme === 'dark' ? <Moon size={17} /> : <Sun size={17} />}화면 테마</div>
        <div className="seg"><button className={theme === 'dark' ? 'on' : ''} onClick={() => pick('dark')}>다크</button><button className={theme === 'light' ? 'on' : ''} onClick={() => pick('light')}>라이트</button></div>
      </div>
      {hasSavedConfig && (
        <div className="card">
          <div className="card-title"><Server size={17} />서버</div>
          <button className="btn" onClick={() => { clearConfig(); window.location.reload(); }}>서버 설정 다시 입력</button>
        </div>
      )}
      <button className="btn danger" onClick={() => signOut(auth)}><LogOut size={17} />로그아웃</button>
      <div className="muted sm center">잼민코인 · v1.0.0</div>
      {pinOpen && <PinSetup hasPin={me.hasPin} onClose={() => setPinOpen(false)} onDone={async () => { await reload(); setPinOpen(false); setDone('결제 비밀번호를 저장했어요'); }} />}
    </Shell>
  );
}
