import { useEffect, useState, useCallback } from 'react';
import Shell from './Shell.jsx';
import { api, fmt, fmtAcct } from '../api.js';

const TYPE = { transfer: '이체', grant: '관리자 지급', payment: 'QR 결제', purchase: '시장 구매' };

export default function Account({ me, reload, back }) {
  const [hist, setHist] = useState([]);
  const [to, setTo] = useState('');
  const [toName, setToName] = useState('');
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => { try { setHist(await api('/api/history')); } catch (e) { setMsg({ err: e.message }); } }, []);
  useEffect(() => { load(); }, [load]);

  const lookup = async () => {
    setToName(''); const no = to.replace(/\D/g, '');
    if (no.length !== 10) return;
    try { setToName((await api(`/api/account/${no}`)).name); } catch (e) { setMsg({ err: e.message }); }
  };
  const send = async (e) => {
    e.preventDefault(); setMsg(null); setBusy(true);
    try {
      const r = await api('/api/transfer', { method: 'POST', body: { toAccountNo: to.replace(/\D/g, ''), amount: Number(amount), memo } });
      setMsg({ ok: `${r.to}님에게 ${fmt(amount)} JAM 보냈어` });
      setAmount(''); setMemo(''); setTo(''); setToName('');
      await Promise.all([reload(), load()]);
    } catch (e2) { setMsg({ err: e2.message }); }
    setBusy(false);
  };

  return (
    <Shell title="계좌" back={back}>
      <div className="balance-card">
        <div className="muted">{me.name}님의 계좌</div>
        <div className="big">{fmt(me.balance)} <small>JAM</small></div>
        <div className="mono" onClick={() => navigator.clipboard && navigator.clipboard.writeText(me.accountNo)}>{fmtAcct(me.accountNo)} <small className="muted">(눌러서 복사)</small></div>
      </div>
      <form className="card" onSubmit={send}>
        <h3>계좌이체</h3>
        <input inputMode="numeric" placeholder="받는 계좌번호 (10자리)" value={to} onChange={(e) => { setTo(e.target.value); setToName(''); }} onBlur={lookup} />
        {toName && <div className="ok">받는 사람: {toName}</div>}
        <input inputMode="numeric" placeholder="금액 (JAM)" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />
        <input placeholder="메모 (선택)" maxLength={40} value={memo} onChange={(e) => setMemo(e.target.value)} />
        {msg?.err && <div className="err">{msg.err}</div>}
        {msg?.ok && <div className="ok">{msg.ok}</div>}
        <button className="primary" disabled={busy || !to || !amount}>{busy ? '보내는 중…' : '보내기'}</button>
      </form>
      <div className="card">
        <h3>거래 내역</h3>
        {hist.length === 0 && <div className="muted">아직 거래가 없어</div>}
        {hist.map((h) => (
          <div className="row" key={h.id}>
            <div><b>{h.counterpart}</b> <small className="muted">{TYPE[h.type] || h.type}</small><div className="muted sm">{h.memo} · {new Date(h.at).toLocaleString('ko-KR')}</div></div>
            <div className={h.dir === 'in' ? 'plus' : 'minus'}>{h.dir === 'in' ? '+' : '-'}{fmt(h.amount)}</div>
          </div>
        ))}
      </div>
    </Shell>
  );
}
