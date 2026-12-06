import { useEffect, useRef, useState, useCallback } from 'react';
import QRCode from 'qrcode';
import Shell from './Shell.jsx';
import { api, fmt } from '../api.js';

export default function Business({ me, reload, back }) {
  const [biz, setBiz] = useState(undefined);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [qr, setQr] = useState(null); // { id, img, amount, expiresAt }
  const [qrState, setQrState] = useState('open');
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [items, setItems] = useState([]);
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [desc, setDesc] = useState('');
  const pollRef = useRef(null);

  const loadItems = useCallback(async (code) => {
    try { setItems((await api('/api/market')).filter((i) => i.businessCode === code)); } catch (e) { setErr(e.message); }
  }, []);
  const load = useCallback(async () => {
    try { const r = await api('/api/business/me'); setBiz(r.business); if (r.business) loadItems(r.business.code); } catch (e) { setErr(e.message); }
  }, [loadItems]);
  useEffect(() => { load(); return () => clearInterval(pollRef.current); }, [load]);

  const found = async (e) => {
    e.preventDefault(); setErr('');
    try { await api('/api/business', { method: 'POST', body: { name } }); await Promise.all([load(), reload()]); } catch (e2) { setErr(e2.message); }
  };

  const makeQr = async (e) => {
    e.preventDefault(); setErr(''); clearInterval(pollRef.current);
    try {
      const r = await api('/api/business/qr', { method: 'POST', body: { amount: Number(amount), memo } });
      const img = await QRCode.toDataURL(r.payload, { width: 280, margin: 1 });
      setQr({ id: r.id, img, amount: r.amount, expiresAt: r.expiresAt }); setQrState('open');
      pollRef.current = setInterval(async () => {
        try {
          const s = await api(`/api/pay/${r.id}`);
          if (s.status !== 'open') { setQrState(s.status); clearInterval(pollRef.current); if (s.status === 'paid') reload(); }
        } catch { /* 네트워크 일시 오류는 다음 폴링에서 재시도 */ }
      }, 3000);
    } catch (e2) { setErr(e2.message); }
  };

  const addItem = async (e) => {
    e.preventDefault(); setErr('');
    try { await api('/api/market', { method: 'POST', body: { title, price: Number(price), desc } }); setTitle(''); setPrice(''); setDesc(''); loadItems(biz.code); } catch (e2) { setErr(e2.message); }
  };
  const delItem = async (id) => { try { await api(`/api/market/${id}`, { method: 'DELETE' }); loadItems(biz.code); } catch (e) { setErr(e.message); } };

  if (biz === undefined) return <Shell title="창업" back={back}><div className="muted">불러오는 중…</div>{err && <div className="err">{err}</div>}</Shell>;

  if (!biz) {
    return (
      <Shell title="창업" back={back}>
        <form className="card" onSubmit={found}>
          <h3>🏪 IEUM 창업하기</h3>
          <p className="muted">창업하면 나만의 고유 코드가 생기고, 결제 QR과 온라인 시장 등록을 할 수 있어.</p>
          <input placeholder="가게 이름" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
          {err && <div className="err">{err}</div>}
          <button className="primary" disabled={!name.trim()}>창업하기</button>
        </form>
      </Shell>
    );
  }

  return (
    <Shell title="창업" back={back}>
      <div className="balance-card"><div className="muted">내 가게</div><div className="big sm2">{biz.name}</div><div className="mono">고유 코드 {biz.code}</div></div>
      {err && <div className="err">{err}</div>}

      <form className="card" onSubmit={makeQr}>
        <h3>결제 QR 만들기</h3>
        <input inputMode="numeric" placeholder="받을 금액 (JAM)" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />
        <input placeholder="메모 (선택)" maxLength={40} value={memo} onChange={(e) => setMemo(e.target.value)} />
        <button className="primary" disabled={!amount}>QR 만들기</button>
        {qr && (
          <div className="qr-box">
            <img src={qr.img} alt="결제 QR" width="240" height="240" />
            <div>{fmt(qr.amount)} JAM · 10분간 유효</div>
            {qrState === 'paid' && <div className="ok big-msg">✅ 결제 완료!</div>}
            {qrState === 'expired' && <div className="err">만료됐어. 새로 만들어줘</div>}
            {qrState === 'open' && <div className="muted">손님이 스캔하면 자동으로 결제돼</div>}
          </div>
        )}
      </form>

      <form className="card" onSubmit={addItem}>
        <h3>온라인 시장에 상품 등록</h3>
        <input placeholder="상품 이름" maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} />
        <input inputMode="numeric" placeholder="가격 (JAM)" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} />
        <input placeholder="설명 (선택)" maxLength={200} value={desc} onChange={(e) => setDesc(e.target.value)} />
        <button className="primary" disabled={!title.trim() || !price}>등록</button>
      </form>

      <div className="card">
        <h3>내 상품</h3>
        {items.length === 0 && <div className="muted">등록한 상품이 없어</div>}
        {items.map((i) => (
          <div className="row" key={i.id}><div><b>{i.title}</b><div className="muted sm">{fmt(i.price)} JAM</div></div><button className="link danger" onClick={() => delItem(i.id)}>삭제</button></div>
        ))}
      </div>
    </Shell>
  );
}
