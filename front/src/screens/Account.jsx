import { useEffect, useMemo, useState, useCallback } from 'react';
import { ArrowDownLeft, ArrowUpRight, QrCode, Send, History, Copy, Check } from 'lucide-react';
import { Shell, Sheet, QrImg, PinGate, Receipt, AmountChips } from '../ui.jsx';
import { api, fmt, fmtAcct, fmtTime, loadRecent, saveRecent, TYPE_LABEL } from '../api.js';

const PAGE = 30;

export default function Account({ me, reload, back }) {
  const [hist, setHist] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [filter, setFilter] = useState('all');
  const [to, setTo] = useState('');
  const [toName, setToName] = useState('');
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [msg, setMsg] = useState('');
  const [gate, setGate] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [showQr, setShowQr] = useState(false);
  const [qrAmt, setQrAmt] = useState('');
  const [copied, setCopied] = useState(false);
  const [recent, setRecent] = useState(loadRecent());

  const load = useCallback(async () => {
    try { const h = await api('/api/history'); setHist(h); setHasMore(h.length >= PAGE); } catch (e) { setMsg(e.message); setHist([]); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const more = async () => {
    if (!hist || !hist.length) return;
    setMoreBusy(true);
    try { const h = await api(`/api/history?before=${hist[hist.length - 1].at}`); setHist([...hist, ...h]); setHasMore(h.length >= PAGE); } catch (e) { setMsg(e.message); }
    setMoreBusy(false);
  };

  const lookup = async (raw = to) => {
    setToName(''); const no = raw.replace(/\D/g, '');
    if (no.length !== 10) return;
    try { setToName((await api(`/api/account/${no}`)).name); setMsg(''); } catch (e) { setMsg(e.message); }
  };

  const submit = (e) => {
    e.preventDefault(); setMsg('');
    const no = to.replace(/\D/g, ''); const amt = Number(amount);
    if (no.length !== 10) return setMsg('계좌번호 10자리를 입력해 주세요');
    if (!Number.isInteger(amt) || amt < 1) return setMsg('금액을 입력해 주세요');
    if (amt > me.balance) return setMsg('잔액이 부족해요');
    setGate({
      title: '이체 확인', subtitle: `${toName || fmtAcct(no)} 님에게 ${fmt(amt)} JAM`,
      run: async (pin) => {
        const r = await api('/api/transfer', { method: 'POST', body: { toAccountNo: no, amount: amt, memo, pin } });
        saveRecent({ accountNo: no, name: r.to }); setRecent(loadRecent());
        setReceipt({ title: '이체 완료', amount: amt, who: r.to, at: r.receipt.at, id: r.receipt.id, memo });
        setAmount(''); setMemo(''); setTo(''); setToName('');
        reload(); load();
      },
    });
  };

  const month = useMemo(() => {
    const now = new Date(); let inn = 0; let out = 0;
    (hist || []).forEach((h) => { const d = new Date(h.at); if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) { if (h.dir === 'in') inn += h.amount; else out += h.amount; } });
    return { inn, out };
  }, [hist]);
  const shown = (hist || []).filter((h) => filter === 'all' || h.dir === filter);
  const copy = () => { if (navigator.clipboard) navigator.clipboard.writeText(me.accountNo).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); };
  const detail = (h) => setReceipt({ title: `${TYPE_LABEL[h.type] || h.type} ${h.dir === 'in' ? '입금' : '출금'}`, label: h.dir === 'in' ? '보낸 곳' : '받는 곳', amount: h.amount, who: h.counterpart, at: h.at, id: h.id, memo: h.memo });
  const qrText = `JMCACCT:${me.accountNo}${Number(qrAmt) > 0 ? ':' + Number(qrAmt) : ''}`;

  return (
    <Shell title="계좌" back={back}>
      <div className="balance-card">
        <div className="label">{me.name} 님의 계좌</div>
        <div className="big">{fmt(me.balance)}<small>JAM</small></div>
        <div className="acct-row"><span className="mono">{fmtAcct(me.accountNo)}</span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? '복사됨' : '복사'}</button>
            <button onClick={() => setShowQr(true)}><QrCode size={14} />내 QR</button>
          </span>
        </div>
      </div>

      <form className="card" onSubmit={submit}>
        <div className="card-title"><Send size={17} />이체</div>
        {recent.length > 0 && (
          <div className="chips">{recent.map((r) => <button type="button" key={r.accountNo} className="chip" onClick={() => { setTo(r.accountNo); setToName(r.name); }}>{r.name}</button>)}</div>
        )}
        <input className="field" inputMode="numeric" placeholder="받는 계좌번호 (10자리)" value={to} onChange={(e) => { setTo(e.target.value); setToName(''); }} onBlur={() => lookup()} />
        {toName && <div className="ok-text">받는 분: {toName}</div>}
        <input className="field" inputMode="numeric" placeholder="금액 (JAM)" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />
        <AmountChips value={amount} onChange={setAmount} max={me.balance} />
        <input className="field" placeholder="메모 (선택)" maxLength={40} value={memo} onChange={(e) => setMemo(e.target.value)} />
        {msg && <div className="err-text">{msg}</div>}
        <button className="btn primary" disabled={!to || !amount}>이체하기</button>
      </form>

      <div className="card">
        <div className="card-title"><History size={17} />거래 내역</div>
        <div className="stat-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="stat"><span className="muted sm">이번 달 입금</span><b>+{fmt(month.inn)}</b></div>
          <div className="stat"><span className="muted sm">이번 달 출금</span><b>-{fmt(month.out)}</b></div>
        </div>
        <div className="chips">
          {[['all', '전체'], ['in', '입금'], ['out', '출금']].map(([k, l]) => <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}
        </div>
        {hist === null && <div className="muted">불러오는 중…</div>}
        {hist && shown.length === 0 && <div className="muted">거래 내역이 없어요</div>}
        <div className="list">
          {shown.map((h) => (
            <div className="row tap" key={h.id} onClick={() => detail(h)}>
              <div className={`ico ${h.dir}`}>{h.dir === 'in' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</div>
              <div className="grow"><b>{h.counterpart}</b><div className="muted sm">{TYPE_LABEL[h.type] || h.type}{h.memo ? ` · ${h.memo}` : ''} · {fmtTime(h.at)}</div></div>
              <div className={`amt ${h.dir === 'in' ? 'plus' : 'minus'}`}>{h.dir === 'in' ? '+' : '-'}{fmt(h.amount)}</div>
            </div>
          ))}
        </div>
        {hasMore && <button className="btn" disabled={moreBusy} onClick={more}>{moreBusy ? '불러오는 중…' : '더 보기'}</button>}
      </div>

      {showQr && (
        <Sheet title="내 계좌 QR" onClose={() => setShowQr(false)}>
          <div className="qr-box"><QrImg text={qrText} size={230} />
            <div className="mono">{fmtAcct(me.accountNo)}{Number(qrAmt) > 0 ? ` · ${fmt(Number(qrAmt))} JAM` : ''}</div>
            <input className="field" inputMode="numeric" placeholder="받을 금액 (선택)" value={qrAmt} onChange={(e) => setQrAmt(e.target.value.replace(/\D/g, '').slice(0, 10))} />
            <div className="muted sm center">상대가 앱의 'QR 결제'에서 스캔하면 나에게 바로 이체할 수 있어요. 금액을 넣으면 금액까지 채워져요</div></div>
        </Sheet>
      )}
      {gate && <PinGate me={me} reload={reload} {...gate} onClose={() => setGate(null)} onError={(e) => setMsg(e.message)} />}
      {receipt && <Receipt data={receipt} onClose={() => setReceipt(null)} />}
    </Shell>
  );
}
