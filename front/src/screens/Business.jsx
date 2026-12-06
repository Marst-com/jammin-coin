import { useEffect, useRef, useState, useCallback } from 'react';
import { Store, QrCode, Package, Trash2, TrendingUp } from 'lucide-react';
import { Shell, QrImg } from '../ui.jsx';
import { api, fmt } from '../api.js';

export default function Business({ reload, back }) {
  const [biz, setBiz] = useState(undefined);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [qr, setQr] = useState(null);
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
    try { const r = await api('/api/business/me'); setBiz(r.business); if (r.business) loadItems(r.business.code); } catch (e) { setErr(e.message); setBiz(null); }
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
      setQr({ id: r.id, payload: r.payload, amount: r.amount }); setQrState('open');
      pollRef.current = setInterval(async () => {
        try {
          const s = await api(`/api/pay/${r.id}`);
          if (s.status !== 'open') { setQrState(s.status); clearInterval(pollRef.current); if (s.status === 'paid') { reload(); load(); } }
        } catch { /* 일시적인 네트워크 오류는 다음 폴링에서 재시도 */ }
      }, 3000);
    } catch (e2) { setErr(e2.message); }
  };

  const addItem = async (e) => {
    e.preventDefault(); setErr('');
    try { await api('/api/market', { method: 'POST', body: { title, price: Number(price), desc } }); setTitle(''); setPrice(''); setDesc(''); loadItems(biz.code); } catch (e2) { setErr(e2.message); }
  };
  const delItem = async (id) => { try { await api(`/api/market/${id}`, { method: 'DELETE' }); loadItems(biz.code); } catch (e) { setErr(e.message); } };

  if (biz === undefined) return <Shell title="창업" back={back}><div className="muted center">불러오는 중…</div>{err && <div className="err-text">{err}</div>}</Shell>;

  if (!biz) {
    return (
      <Shell title="창업" back={back}>
        <form className="card" onSubmit={found}>
          <div className="card-title"><Store size={17} />IEUM 창업하기</div>
          <p className="muted sm" style={{ lineHeight: 1.6 }}>창업하면 나만의 고유 코드가 발급돼요. 결제 QR을 만들어 손님에게 결제받고, 온라인 시장에 상품도 등록할 수 있어요.</p>
          <input className="field" placeholder="가게 이름" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
          {err && <div className="err-text">{err}</div>}
          <button className="btn primary" disabled={!name.trim()}>창업하기</button>
        </form>
      </Shell>
    );
  }

  return (
    <Shell title="창업" back={back}>
      <div className="balance-card">
        <div className="label">내 가게</div>
        <div className="big" style={{ fontSize: 28 }}>{biz.name}</div>
        <div className="acct-row"><span>고유 코드</span><span className="mono">{biz.code}</span></div>
      </div>
      <div className="card">
        <div className="card-title"><TrendingUp size={17} />매출 현황</div>
        <div className="stat-grid">
          <div className="stat"><span className="muted sm">오늘 매출</span><b>{fmt(biz.todaySales)}</b></div>
          <div className="stat"><span className="muted sm">누적 매출</span><b>{fmt(biz.totalSales)}</b></div>
          <div className="stat"><span className="muted sm">판매 건수</span><b>{fmt(biz.salesCount)}</b></div>
        </div>
      </div>
      {err && <div className="err-text">{err}</div>}

      <form className="card" onSubmit={makeQr}>
        <div className="card-title"><QrCode size={17} />결제 QR 만들기</div>
        <input className="field" inputMode="numeric" placeholder="받을 금액 (JAM)" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} />
        <input className="field" placeholder="메모 (선택)" maxLength={40} value={memo} onChange={(e) => setMemo(e.target.value)} />
        <button className="btn primary" disabled={!amount}>QR 만들기</button>
        {qr && (
          <div className="qr-box">
            <QrImg text={qr.payload} size={230} />
            <div><b className="amt">{fmt(qr.amount)} JAM</b> <span className="muted sm">· 10분간 유효</span></div>
            {qrState === 'paid' && <div className="ok-text" style={{ fontSize: 18, fontWeight: 700 }}>✓ 결제가 완료됐어요</div>}
            {qrState === 'expired' && <div className="err-text">만료됐어요. 새로 만들어 주세요</div>}
            {qrState === 'open' && <div className="muted sm">손님이 스캔하면 자동으로 결제돼요</div>}
          </div>
        )}
      </form>

      <form className="card" onSubmit={addItem}>
        <div className="card-title"><Package size={17} />온라인 시장에 상품 등록</div>
        <input className="field" placeholder="상품 이름" maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="field" inputMode="numeric" placeholder="가격 (JAM)" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} />
        <input className="field" placeholder="설명 (선택)" maxLength={200} value={desc} onChange={(e) => setDesc(e.target.value)} />
        <button className="btn primary" disabled={!title.trim() || !price}>등록</button>
      </form>

      <div className="card">
        <div className="card-title">내 상품</div>
        {items.length === 0 && <div className="muted">등록한 상품이 없어요</div>}
        <div className="list">
          {items.map((i) => (
            <div className="row" key={i.id}><div className="grow"><b>{i.title}</b><div className="muted sm amt">{fmt(i.price)} JAM</div></div>
              <button className="icon-btn" onClick={() => delItem(i.id)} aria-label="삭제"><Trash2 size={17} /></button></div>
          ))}
        </div>
      </div>
    </Shell>
  );
}
