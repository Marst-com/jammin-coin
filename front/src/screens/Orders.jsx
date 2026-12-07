import { useCallback, useEffect, useState } from 'react';
import { PackageOpen } from 'lucide-react';
import { Shell, OrderSteps } from '../ui.jsx';
import { api, fmt, fmtTime, ORDER_STEPS, ORDER_MSG } from '../api.js';

export default function Orders({ back }) {
  const [orders, setOrders] = useState(null);
  const [filter, setFilter] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => { try { setOrders(await api('/api/orders/mine')); setErr(''); } catch (e) { setErr(e.message); setOrders((o) => o || []); } }, []);
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);

  const count = (k) => (orders || []).filter((o) => o.status === k).length;
  const shown = (orders || []).filter((o) => !filter || o.status === filter);

  return (
    <Shell title="주문 내역" back={back}>
      <div className="order-sum">
        {ORDER_STEPS.map((x) => (
          <button key={x.k} className={filter === x.k ? 'on' : ''} onClick={() => setFilter(filter === x.k ? '' : x.k)}><b>{count(x.k)}</b>{x.l}</button>
        ))}
      </div>
      {err && <div className="err-text">{err}</div>}
      {orders === null && <div className="muted center">불러오는 중…</div>}
      {orders && shown.length === 0 && <div className="card muted center"><PackageOpen size={28} style={{ alignSelf: 'center' }} />{orders.length === 0 ? '아직 주문한 상품이 없어요' : '해당 상태의 주문이 없어요'}</div>}
      {shown.map((o) => (
        <div className="card order" key={o.id} data-status={o.status}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
            <b>{o.title}</b><span className="amt" style={{ color: 'var(--gold)', fontWeight: 700 }}>{fmt(o.price)} JAM</span>
          </div>
          <div className="muted sm">{o.businessName} · {fmtTime(o.at)} 주문</div>
          <OrderSteps order={o} />
          <div className={`order-msg ${o.status}`}>{ORDER_MSG[o.status]}</div>
        </div>
      ))}
    </Shell>
  );
}
