import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import Shell from './Shell.jsx';
import { api, fmt } from '../api.js';

const parse = (t) => { const m = /^JMCPAY:([a-f0-9]{24})$/.exec((t || '').trim()); return m ? m[1] : null; };

export default function Pay({ me, reload, back }) {
  const [preview, setPreview] = useState(null);
  const [msg, setMsg] = useState(null);
  const [camErr, setCamErr] = useState('');
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);
  const handled = useRef(false);

  const open = async (text) => {
    const id = parse(text);
    if (!id) { setMsg({ err: '잼민코인 결제 QR이 아니야' }); return; }
    try { setPreview(await api(`/api/pay/${id}`)); setMsg(null); } catch (e) { setMsg({ err: e.message }); }
  };

  useEffect(() => {
    if (preview) return undefined;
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
      } catch (e) { if (!dead) setCamErr('카메라를 켤 수 없어. 권한을 허용했는지 확인하거나 아래에 코드를 직접 붙여넣어줘.'); }
    })();
    return () => { dead = true; if (scanner && started) scanner.stop().then(() => scanner.clear()).catch(() => {}); };
  }, [preview]);

  const confirm = async () => {
    setBusy(true); setMsg(null);
    try { const r = await api(`/api/pay/${preview.id}/confirm`, { method: 'POST' }); setMsg({ ok: `${r.businessName}에 ${fmt(r.amount)} JAM 결제 완료!` }); setPreview({ ...preview, status: 'paid' }); await reload(); }
    catch (e) { setMsg({ err: e.message }); }
    setBusy(false);
  };

  if (preview) {
    const payable = preview.status === 'open';
    return (
      <Shell title="QR 결제" back={back}>
        <div className="card center">
          <div className="muted">결제할 곳</div>
          <h2>{preview.businessName}</h2>
          <div className="mono">{preview.businessCode}</div>
          <div className="big">{fmt(preview.amount)} <small>JAM</small></div>
          {preview.memo && <div className="muted">{preview.memo}</div>}
          <div className="muted sm">내 잔액 {fmt(me.balance)} JAM</div>
          {msg?.err && <div className="err">{msg.err}</div>}
          {msg?.ok && <div className="ok big-msg">✅ {msg.ok}</div>}
          {preview.status === 'expired' && <div className="err">만료된 QR이야</div>}
          {preview.status === 'paid' && !msg?.ok && <div className="err">이미 결제된 QR이야</div>}
          {payable && <button className="primary" disabled={busy || me.balance < preview.amount} onClick={confirm}>{me.balance < preview.amount ? '잔액 부족' : busy ? '결제 중…' : '결제하기'}</button>}
          <button className="link" onClick={() => { setPreview(null); setMsg(null); }}>다른 QR 스캔</button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell title="QR 결제" back={back}>
      <div className="card">
        <div id="qr-reader" className="qr-reader" />
        {camErr && <div className="err">{camErr}</div>}
        <div className="muted center">가게의 결제 QR을 비춰줘</div>
      </div>
      <div className="card">
        <h3>코드 직접 입력</h3>
        <input placeholder="JMCPAY:… 붙여넣기" value={manual} onChange={(e) => setManual(e.target.value)} />
        <button className="primary" disabled={!manual} onClick={() => open(manual)}>확인</button>
        {msg?.err && <div className="err">{msg.err}</div>}
      </div>
    </Shell>
  );
}
