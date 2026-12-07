import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Store, Send } from 'lucide-react';
import { Shell, PinGate, Receipt, AmountChips } from '../ui.jsx';
import { api, fmt, fmtAcct, parseCode } from '../api.js';

export default function Pay({ me, reload, back }) {
  const [target, setTarget] = useState(null);
  const [msg, setMsg] = useState('');
  const [camErr, setCamErr] = useState('');
  const [manual, setManual] = useState('');
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [gate, setGate] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const handled = useRef(false);

  const open = async (text) => {
    const c = parseCode(text);
    const release = () => setTimeout(() => { handled.current = false; }, 2000);
    if (!c) { setMsg('잼민코인 QR이 아니에요'); release(); return; }
    try {
      if (c.kind === 'pay') setTarget({ kind: 'pay', ...(await api(`/api/pay/${c.id}`)) });
      else {
        if (c.no === me.accountNo) throw new Error('내 계좌 QR이에요');
        const a = await api(`/api/account/${c.no}`);
        setAmount(c.amount ? String(c.amount) : '');
        setTarget({ kind: 'acct', no: c.no, name: a.name });
      }
      setMsg('');
    } catch (e) { setMsg(e.message); release(); }
  };

  useEffect(() => {
    if (target) return undefined;
    let scanner = null; let started = false; let dead = false;
    handled.current = false;
    (async () => {
      try {
        scanner = new Html5Qrcode('qr-reader');
        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 220, height: 220 } }, (text) => {
          if (handled.current) return; handled.current = true; open(text);
        }, () => {});
        started = true;
        if (dead) { await scanner.stop(); scanner.clear(); }
      } catch (e) { if (!dead) setCamErr('카메라를 켤 수 없어요. 권한을 허용했는지 확인하거나 아래에 코드를 직접 붙여넣어 주세요'); }
    })();
    return () => { dead = true; if (scanner && started) scanner.stop().then(() => scanner.clear()).catch(() => {}); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const payNow = () => {
    setGate({
      title: '결제 확인', subtitle: `${target.businessName} · ${fmt(target.amount)} JAM`,
      run: async (pin) => {
        const r = await api(`/api/pay/${target.id}/confirm`, { method: 'POST', body: { pin } });
        setReceipt({ title: '결제 완료', amount: r.amount, who: r.businessName, at: r.receipt.at, id: r.receipt.id });
        reload();
      },
    });
  };
  const sendNow = (e) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!Number.isInteger(amt) || amt < 1) return setMsg('금액을 입력해 주세요');
    if (amt > me.balance) return setMsg('잔액이 부족해요');
    setMsg('');
    setGate({
      title: '이체 확인', subtitle: `${target.name} 님에게 ${fmt(amt)} JAM`,
      run: async (pin) => {
        const r = await api('/api/transfer', { method: 'POST', body: { toAccountNo: target.no, amount: amt, memo, pin } });
        setReceipt({ title: '이체 완료', amount: amt, who: r.to, at: r.receipt.at, id: r.receipt.id, memo });
        reload();
      },
    });
  };
  const done = () => { setReceipt(null); setTarget(null); setAmount(''); setMemo(''); setMsg(''); };

  const gateEl = gate && <PinGate me={me} reload={reload} {...gate} onClose={() => setGate(null)} onError={(e) => setMsg(e.message)} />;
  const receiptEl = receipt && <Receipt data={receipt} onClose={done} />;

  if (target && target.kind === 'pay') {
    const open2 = target.status === 'open';
    return (
      <Shell title="QR 결제" back={back}>
        <div className="card center" style={{ alignItems: 'center' }}>
          <div className="logo-mark" style={{ width: 52, height: 52, borderRadius: 16 }}><Store size={24} /></div>
          <div className="muted">결제할 곳</div>
          <h2>{target.businessName}</h2>
          <div className="mono muted sm">{target.businessCode}</div>
          <div className="receipt-amt">{fmt(target.amount)} <small>JAM</small></div>
          {target.memo && <div className="muted">{target.memo}</div>}
          <div className="muted sm">내 잔액 {fmt(me.balance)} JAM</div>
          {msg && <div className="err-text">{msg}</div>}
          {target.status === 'expired' && <div className="err-text">만료된 QR이에요</div>}
          {target.status === 'paid' && !receipt && <div className="err-text">이미 결제된 QR이에요</div>}
          {open2 && <button className="btn primary" disabled={me.balance < target.amount} onClick={payNow}>{me.balance < target.amount ? '잔액이 부족해요' : '결제하기'}</button>}
          <button className="link" onClick={() => { setTarget(null); setMsg(''); }}>다른 QR 스캔</button>
        </div>
        {gateEl}{receiptEl}
      </Shell>
    );
  }

  if (target && target.kind === 'acct') {
    return (
      <Shell title="이체" back={back}>
        <form className="card" onSubmit={sendNow}>
          <div className="card-title"><Send size={17} />받는 분</div>
          <h2>{target.name}</h2>
          <div className="mono muted sm">{fmtAcct(target.no)}</div>
          <input className="field" inputMode="numeric" placeholder="금액 (JAM)" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />
          <AmountChips value={amount} onChange={setAmount} max={me.balance} />
          <input className="field" placeholder="메모 (선택)" maxLength={40} value={memo} onChange={(e) => setMemo(e.target.value)} />
          <div className="muted sm">내 잔액 {fmt(me.balance)} JAM</div>
          {msg && <div className="err-text">{msg}</div>}
          <button className="btn primary" disabled={!amount}>이체하기</button>
          <button type="button" className="link" onClick={() => { setTarget(null); setMsg(''); }}>다른 QR 스캔</button>
        </form>
        {gateEl}{receiptEl}
      </Shell>
    );
  }

  return (
    <Shell title="QR 결제" back={back}>
      <div className="card">
        <div id="qr-reader" className="qr-reader" />
        {camErr && <div className="err-text">{camErr}</div>}
        <div className="muted center sm">가게의 결제 QR 또는 친구의 계좌 QR을 비춰 주세요</div>
        {msg && <div className="err-text center">{msg}</div>}
      </div>
      <div className="card">
        <div className="card-title">코드 직접 입력</div>
        <input className="field" placeholder="JMCPAY:… 또는 JMCACCT:…" autoCapitalize="none" value={manual} onChange={(e) => setManual(e.target.value)} />
        <button className="btn" disabled={!manual} onClick={() => open(manual)}>확인</button>
      </div>
    </Shell>
  );
}
