import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, Delete, Check, ChevronLeft } from 'lucide-react';
import logoUrl from './assets/logo.png';
import { api, fmt, fmtFull, shortId, ORDER_STEPS, fmtClock } from './api.js';

export function Logo({ size = 44 }) {
  return <img className="logo-img" src={logoUrl} width={size} height={size} alt="잼민코인" draggable="false" />;
}

export function Splash() {
  return <div className="splash"><Logo size={72} /><div className="splash-title">잼민코인</div></div>;
}

export function Shell({ title, back, right, children }) {
  return (
    <div className="page">
      <div className="topbar">
        <button className="icon-btn back" onClick={back} aria-label="뒤로"><ChevronLeft size={22} /></button>
        <b className="topbar-title">{title}</b>
        <div style={{ width: 40, display: 'flex', justifyContent: 'flex-end' }}>{right}</div>
      </div>
      {children}
    </div>
  );
}

export function Sheet({ title, onClose, children }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head"><b>{title}</b><button className="icon-btn" onClick={onClose} aria-label="닫기"><X size={18} /></button></div>
        {children}
      </div>
    </div>
  );
}

export function QrImg({ text, size = 240 }) {
  const [src, setSrc] = useState('');
  useEffect(() => { let off = false; QRCode.toDataURL(text, { width: size * 2, margin: 1, color: { dark: '#14110B', light: '#FFFFFF' } }).then((u) => { if (!off) setSrc(u); }); return () => { off = true; }; }, [text, size]);
  return src ? <img className="qr-img" data-text={text} src={src} alt="QR 코드" width={size} height={size} /> : <div style={{ width: size, height: size }} />;
}

export function PinSheet({ title, subtitle, onSubmit, onClose }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const press = async (d) => {
    if (busy) return;
    const next = d === 'del' ? pin.slice(0, -1) : (pin + d).slice(0, 6);
    setPin(next); setErr('');
    if (next.length < 6) return;
    setBusy(true);
    try { await onSubmit(next); } catch (e) { setErr(e.message); setShake((k) => k + 1); }
    setPin(''); setBusy(false);
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
  return (
    <Sheet title={title} onClose={onClose}>
      {subtitle && <div className="muted center sm" style={{ marginBottom: 6 }}>{subtitle}</div>}
      <div className={`pin-dots ${shake ? 'shake' : ''}`} key={shake}>{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={`dot ${i < pin.length ? 'on' : ''}`} />)}</div>
      <div className="err-text center" style={{ minHeight: 20 }}>{err}</div>
      <div className="keypad">
        {keys.map((k, i) => (k === '' ? <span key={i} /> : <button key={i} className="key" disabled={busy} onClick={() => press(k)} aria-label={k === 'del' ? '지우기' : k}>{k === 'del' ? <Delete size={20} /> : k}</button>))}
      </div>
    </Sheet>
  );
}

export function PinSetup({ hasPin, onClose, onDone }) {
  const [step, setStep] = useState(hasPin ? 'cur' : 'new');
  const [cur, setCur] = useState('');
  const [nw, setNw] = useState('');
  const [note, setNote] = useState('');
  const titles = { cur: '현재 비밀번호', new: hasPin ? '새 비밀번호' : '결제 비밀번호 설정', confirm: '한 번 더 입력해 주세요' };
  const subs = { cur: '현재 결제 비밀번호 6자리를 입력해 주세요', new: '이체·결제 때 사용할 숫자 6자리를 정해 주세요', confirm: '방금 입력한 번호를 다시 입력해 주세요' };
  return (
    <PinSheet key={step} title={titles[step]} subtitle={note || subs[step]} onClose={onClose}
      onSubmit={async (pin) => {
        if (step === 'cur') { setCur(pin); setNote(''); setStep('new'); return; }
        if (step === 'new') { setNw(pin); setNote(''); setStep('confirm'); return; }
        if (pin !== nw) { setNw(''); setNote('입력한 두 번호가 달라요. 처음부터 다시 해 주세요'); setStep('new'); return; }
        try { await api('/api/pin/set', { method: 'POST', body: { pin, currentPin: hasPin ? cur : undefined } }); }
        catch (e) { setNote(e.message); setStep(hasPin && e.code && e.code.startsWith('PIN_') ? 'cur' : 'new'); return; }
        await onDone();
      }} />
  );
}

// 이체/결제/구매 직전에 결제 비밀번호를 받는 게이트. 비밀번호가 아직 없으면 설정부터 시킨다.
export function PinGate({ me, reload, title, subtitle, run, onClose, onError }) {
  const [needSetup, setNeedSetup] = useState(!me.hasPin);
  if (needSetup) return <PinSetup hasPin={false} onClose={onClose} onDone={async () => { await reload(); setNeedSetup(false); }} />;
  return (
    <PinSheet title={title} subtitle={subtitle} onClose={onClose}
      onSubmit={async (pin) => {
        try { await run(pin); onClose(); }
        catch (e) { if (e.code && e.code.startsWith('PIN_')) throw e; onClose(); if (onError) onError(e); }
      }} />
  );
}

export function Receipt({ data, onClose }) {
  return (
    <Sheet title="영수증" onClose={onClose}>
      <div className="receipt">
        <div className="receipt-check"><Check size={26} strokeWidth={2.4} /></div>
        <div className="muted">{data.title}</div>
        <div className="receipt-amt">{fmt(data.amount)} <small>JAM</small></div>
        <div className="receipt-lines">
          <div><span>{data.label || '받는 곳'}</span><b>{data.who}</b></div>
          {data.memo ? <div><span>메모</span><b>{data.memo}</b></div> : null}
          <div><span>일시</span><b>{fmtFull(data.at)}</b></div>
          <div><span>거래번호</span><b className="mono">{shortId(data.id)}</b></div>
        </div>
        {data.note && <div className="muted sm center" style={{ marginBottom: 10 }}>{data.note}</div>}
        <button className="btn primary" onClick={onClose}>확인</button>
      </div>
    </Sheet>
  );
}

export function AmountChips({ value, onChange, max }) {
  const add = (n) => onChange(String(Math.min((Number(value) || 0) + n, max > 0 ? max : 1_000_000_000)));
  return (
    <div className="chips">
      {[100, 1000, 10000].map((n) => <button type="button" key={n} className="chip" onClick={() => add(n)}>+{fmt(n)}</button>)}
      {max > 0 && <button type="button" className="chip" onClick={() => onChange(String(max))}>전액</button>}
    </div>
  );
}

// 쿠팡 스타일 주문 진행 표시: 대기 → 준비중 → 배달중 → 완료
export function OrderSteps({ order }) {
  const idx = ORDER_STEPS.findIndex((x) => x.k === order.status);
  return (
    <div className="steps-bar">
      {ORDER_STEPS.map((x, i) => (
        <div key={x.k} className={`st ${i < idx ? 'past' : i === idx ? 'now' : ''}`}>
          <span className="dot">{i < idx || (order.status === 'done' && i === idx) ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
          <b>{x.l}</b>
          <small>{order.steps && order.steps[x.k] ? fmtClock(order.steps[x.k]) : ''}</small>
        </div>
      ))}
    </div>
  );
}
