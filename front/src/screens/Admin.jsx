import { useState } from 'react';
import { Gem } from 'lucide-react';
import { Shell } from '../ui.jsx';
import { api, fmt } from '../api.js';

export default function Admin({ back, reload }) {
  const [no, setNo] = useState('');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const lookup = async () => {
    setName(''); const n = no.replace(/\D/g, '');
    if (n.length !== 10) return;
    try { setName((await api(`/api/account/${n}`)).name); setMsg(null); } catch (e) { setMsg({ err: e.message }); }
  };
  const grant = async (e) => {
    e.preventDefault(); setMsg(null); setBusy(true);
    try {
      const r = await api('/api/admin/grant', { method: 'POST', body: { accountNo: no.replace(/\D/g, ''), amount: Number(amount), memo } });
      setMsg({ ok: `${r.to} 님에게 ${fmt(amount)} JAM을 지급했어요 (잔액 ${fmt(r.balance)})` }); setAmount(''); setMemo(''); reload();
    } catch (e2) { setMsg({ err: e2.message }); }
    setBusy(false);
  };
  return (
    <Shell title="관리자" back={back}>
      <form className="card" onSubmit={grant}>
        <div className="card-title"><Gem size={17} />코인 지급</div>
        <input className="field" inputMode="numeric" placeholder="받는 계좌번호 (10자리)" value={no} onChange={(e) => { setNo(e.target.value); setName(''); }} onBlur={lookup} />
        {name && <div className="ok-text">받는 분: {name}</div>}
        <input className="field" inputMode="numeric" placeholder="지급 금액 (JAM)" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />
        <input className="field" placeholder="메모 (선택)" maxLength={40} value={memo} onChange={(e) => setMemo(e.target.value)} />
        {msg?.err && <div className="err-text">{msg.err}</div>}
        {msg?.ok && <div className="ok-text">{msg.ok}</div>}
        <button className="btn primary" disabled={busy || !no || !amount}>지급하기</button>
      </form>
    </Shell>
  );
}
