import { useEffect, useRef, useState, useCallback } from 'react';
import { Store, QrCode, Package, Trash2, TrendingUp, Pencil, Receipt as ReceiptIcon, Truck } from 'lucide-react';
import { Shell, Sheet, QrImg } from '../ui.jsx';
import { api, fmt, fmtTime, ORDER_STEPS, ORDER_NEXT } from '../api.js';

export default function Business({ reload, back }) {
  const [biz, setBiz] = useState(undefined);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [qr, setQr] = useState(null);
  const [qrState, setQrState] = useState('open');
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [items, setItems] = useState([]);
  const [sales, setSales] = useState([]);
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [desc, setDesc] = useState('');
  const [edit, setEdit] = useState(null);
  const [orders, setOrders] = useState([]);
  const [orderBusy, setOrderBusy] = useState('');
  const pollRef = useRef(null);

  const loadItems = useCallback(async (code) => {
    try { setItems((await api('/api/market')).filter((i) => i.businessCode === code)); } catch (e) { setErr(e.message); }
  }, []);
  const loadSales = useCallback(async () => { try { setSales(await api('/api/business/sales')); } catch (e) { setErr(e.message); } }, []);
  const loadOrders = useCallback(async () => { try { setOrders(await api('/api/business/orders')); } catch { /* 일시 오류는 다음 폴링에서 재시도 */ } }, []);
  const load = useCallback(async () => {
    try {
      const r = await api('/api/business/me'); setBiz(r.business);
      if (r.business) { loadItems(r.business.code); loadSales(); loadOrders(); }
    } catch (e) { setErr(e.message); setBiz(null); }
  }, [loadItems, loadSales, loadOrders]);
  useEffect(() => { load(); return () => clearInterval(pollRef.current); }, [load]);
  const hasBiz = !!biz;
  useEffect(() => { if (!hasBiz) return undefined; const t = setInterval(loadOrders, 4000); return () => clearInterval(t); }, [hasBiz, loadOrders]);
  const advance = async (o) => {
    setOrderBusy(o.id); setErr('');
    try { await api(`/api/business/orders/${o.id}/advance`, { method: 'POST', body: { from: o.status } }); } catch (e) { setErr(e.message); }
    await loadOrders(); setOrderBusy('');
  };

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
    try {
      await api('/api/market', { method: 'POST', body: { title, price: Number(price), desc, stock: stock === '' ? null : Number(stock) } });
      setTitle(''); setPrice(''); setStock(''); setDesc(''); loadItems(biz.code);
    } catch (e2) { setErr(e2.message); }
  };
  const delItem = async (id) => { try { await api(`/api/market/${id}`, { method: 'DELETE' }); loadItems(biz.code); } catch (e) { setErr(e.message); } };
  const saveEdit = async () => {
    try {
      await api(`/api/market/${edit.id}`, { method: 'PATCH', body: { price: Number(edit.price), stock: edit.stock === '' ? null : Number(edit.stock), desc: edit.desc } });
      setEdit(null); loadItems(biz.code);
    } catch (e) { setErr(e.message); setEdit(null); }
  };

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

      <div className="card">
        <div className="card-title"><Truck size={17} />주문 관리</div>
        {orders.length === 0 && <div className="muted">아직 들어온 주문이 없어요</div>}
        <div className="list">
          {orders.slice(0, 20).map((o) => (
            <div className="row" key={o.id} data-order={o.id} data-status={o.status}>
              <div className="grow"><b>{o.title}</b><div className="muted sm">{o.buyerName} · {fmt(o.price)} JAM · {fmtTime(o.at)}</div></div>
              <span className={`badge ${o.status}`}>{ORDER_STEPS.find((x) => x.k === o.status).l}</span>
              {ORDER_NEXT[o.status] && <button className="btn small primary" disabled={orderBusy === o.id} onClick={() => advance(o)}>{ORDER_NEXT[o.status]}</button>}
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-title"><ReceiptIcon size={17} />판매 내역</div>
        {sales.length === 0 && <div className="muted">아직 판매 내역이 없어요</div>}
        <div className="list">
          {sales.map((x) => (
            <div className="row" key={x.id}>
              <div className="grow"><b>{x.buyerName}</b><div className="muted sm">{x.title} · {fmtTime(x.at)}</div></div>
              <div className="amt plus">+{fmt(x.amount)}</div>
            </div>
          ))}
        </div>
      </div>

      <form className="card" onSubmit={addItem}>
        <div className="card-title"><Package size={17} />온라인 시장에 상품 등록</div>
        <input className="field" placeholder="상품 이름" maxLength={40} value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="field" inputMode="numeric" placeholder="가격 (JAM)" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} />
        <input className="field" inputMode="numeric" placeholder="재고 (비우면 무제한)" value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ''))} />
        <input className="field" placeholder="설명 (선택)" maxLength={200} value={desc} onChange={(e) => setDesc(e.target.value)} />
        <button className="btn primary" disabled={!title.trim() || !price}>등록</button>
      </form>

      <div className="card">
        <div className="card-title">내 상품</div>
        {items.length === 0 && <div className="muted">등록한 상품이 없어요</div>}
        <div className="list">
          {items.map((i) => (
            <div className="row" key={i.id}>
              <div className="grow"><b>{i.title}</b><div className="muted sm amt">{fmt(i.price)} JAM · {typeof i.stock === 'number' ? (i.stock === 0 ? '품절' : `재고 ${i.stock}개`) : '재고 무제한'}</div></div>
              <button className="icon-btn" onClick={() => setEdit({ id: i.id, price: String(i.price), stock: typeof i.stock === 'number' ? String(i.stock) : '', desc: i.desc || '' })} aria-label="수정"><Pencil size={16} /></button>
              <button className="icon-btn" onClick={() => delItem(i.id)} aria-label="삭제"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
      </div>

      {edit && (
        <Sheet title="상품 수정" onClose={() => setEdit(null)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input className="field" inputMode="numeric" placeholder="수정할 가격 (JAM)" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value.replace(/\D/g, '') })} />
            <input className="field" inputMode="numeric" placeholder="수정할 재고 (비우면 무제한)" value={edit.stock} onChange={(e) => setEdit({ ...edit, stock: e.target.value.replace(/\D/g, '') })} />
            <input className="field" placeholder="수정할 설명" maxLength={200} value={edit.desc} onChange={(e) => setEdit({ ...edit, desc: e.target.value })} />
            <button className="btn primary" disabled={!edit.price} onClick={saveEdit}>저장</button>
          </div>
        </Sheet>
      )}
    </Shell>
  );
}
