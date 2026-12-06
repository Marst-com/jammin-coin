import { useCallback, useEffect, useState } from 'react';
import { Gem, BarChart3 } from 'lucide-react';
import { Shell } from '../ui.jsx';
import { api, fmt } from '../api.js';

export default function Admin({ back, reload }) {
  const [ov, setOv] = useState(null);
  const [mode, setMode] = useState('grant');
  const [no, setNo] = useState('');
  const [u, setU] = useState(null);
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const loadOv = useCallback(async () => { try { setOv(await api('/api/admin/overview')); } catch (e) { setMsg({ err: e.message }); } }, []);
  useEffect(() => { loadOv(); }, [loadOv]);

  const lookup = async (raw = no, keepMsg = false) => {
    setU(null); const n = raw.replace(/\D/g, '');
    if (n.length !== 10) return;
    try { setU(await api(`/api/admin/user/${n}`)); if (!keepMsg) setMsg(null); } catch (e) { setMsg({ err: e.message }); }
  };
  const run = async (e) => {
    e.preventDefault();
    if (mode === 'revoke' && !confirm) { setConfirm(true); return; }
    setMsg(null); setBusy(true);
    try {
      const r = await api(mode === 'grant' ? '/api/admin/grant' : '/api/admin/revoke', { method: 'POST', body: { accountNo: no.replace(/\D/g, ''), amount: Number(amount), memo } });
      setMsg({ ok: `${r.to} 님에게 ${fmt(amount)} JAM을 ${mode === 'grant' ? '지급' : '회수'}했어요 (잔액 ${fmt(r.balance)})` });
      setAmount(''); setMemo(''); reload(); loadOv(); lookup(no, true);
    } catch (e2) { setMsg({ err: e2.message }); }
    setConfirm(false); setBusy(false);
  };

  return (
    <Shell title="관리자" back={back}>
      <div className="card">
        <div className="card-title"><BarChart3 size={17} />현황</div>
        {!ov && <div className="muted">불러오는 중…</div>}
        {ov && (
          <>
            <div className="stat-grid">
              <div className="stat"><span className="muted sm">가입자</span><b>{fmt(ov.users)}</b></div>
              <div className="stat"><span className="muted sm">가게</span><b>{fmt(ov.businesses)}</b></div>
              <div className="stat"><span className="muted sm">총 유통량</span><b>{fmt(ov.circulation)}</b></div>
            </div>
            <div className="muted sm">보유 상위</div>
            <div className="list">{ov.top.map((t, i) => <div className="row" key={i}><div className="grow"><b>{i + 1}. {t.name}</b></div><div className="amt plus">{fmt(t.balance)}</div></div>)}</div>
          </>
        )}
      </div>

      <form className="card" onSubmit={run}>
        <div className="card-title"><Gem size={17} />코인 관리</div>
        <div className="seg"><button type="button" className={mode === 'grant' ? 'on' : ''} onClick={() => { setMode('grant'); setConfirm(false); }}>지급</button><button type="button" className={mode === 'revoke' ? 'on' : ''} onClick={() => { setMode('revoke'); setConfirm(false); }}>회수</button></div>
        <input className="field" inputMode="numeric" placeholder="계좌번호 (10자리)" value={no} onChange={(e) => { setNo(e.target.value); setU(null); }} onBlur={() => lookup()} />
        {u && <div className="ok-text">{u.name} · 잔액 {fmt(u.balance)} JAM{u.businessCode ? ` · 가게 ${u.businessCode}` : ''}</div>}
        <input className="field" inputMode="numeric" placeholder="금액 (JAM)" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/\D/g, '')); setConfirm(false); }} />
        <input className="field" placeholder="메모 (선택)" maxLength={40} value={memo} onChange={(e) => setMemo(e.target.value)} />
        {msg?.err && <div className="err-text">{msg.err}</div>}
        {msg?.ok && <div className="ok-text">{msg.ok}</div>}
        <button className={`btn ${mode === 'grant' || confirm ? 'primary' : ''}`} disabled={busy || !no || !amount}>
          {mode === 'grant' ? '지급하기' : confirm ? '정말 회수할까요? 한 번 더 눌러 주세요' : '회수하기'}
        </button>
      </form>
    </Shell>
  );
}
