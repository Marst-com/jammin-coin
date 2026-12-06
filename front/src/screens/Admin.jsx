import { useState } from 'react';
import Shell from './Shell.jsx';
import { api, fmt } from '../api.js';

export default function Admin({ back, reload }) {
  const [no, setNo] = useState('');
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const grant = async (e) => {
    e.preventDefault(); setMsg(null); setBusy(true);
    try {
      const r = await api('/api/admin/grant', { method: 'POST', body: { accountNo: no.replace(/\D/g, ''), amount: Number(amount), memo } });
      setMsg({ ok: `${r.to}님에게 ${fmt(amount)} JAM 지급 (잔액 ${fmt(r.balance)})` }); setAmount(''); setMemo(''); reload();
    } catch (e2) { setMsg({ err: e2.message }); }
    setBusy(false);
  };
  return (
    <Shell title="관리자" back={back}>
      <form className="card" onSubmit={grant}>
        <h3>코인 지급</h3>
        <input inputMode="numeric" placeholder="받는 계좌번호 (10자리)" value={no} onChange={(e) => setNo(e.target.value)} />
        <input inputMode="numeric" placeholder="지급 금액 (JAM)" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />
        <input placeholder="메모 (선택)" maxLength={40} value={memo} onChange={(e) => setMemo(e.target.value)} />
        {msg?.err && <div className="err">{msg.err}</div>}
        {msg?.ok && <div className="ok">{msg.ok}</div>}
        <button className="primary" disabled={busy || !no || !amount}>지급하기</button>
      </form>
    </Shell>
  );
}
