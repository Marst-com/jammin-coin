import { useEffect, useMemo, useState, useCallback } from 'react';
import { Search, ShoppingBag } from 'lucide-react';
import { Shell, PinGate, Receipt } from '../ui.jsx';
import { api, fmt } from '../api.js';

export default function Market({ me, reload, back }) {
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [gate, setGate] = useState(null);
  const [receipt, setReceipt] = useState(null);

  const load = useCallback(async () => { try { setItems(await api('/api/market')); } catch (e) { setMsg(e.message); setItems([]); } }, []);
  useEffect(() => { load(); }, [load]);

  const list = useMemo(() => (items || []).filter((i) => !q.trim() || `${i.title} ${i.businessName} ${i.desc || ''}`.toLowerCase().includes(q.trim().toLowerCase())), [items, q]);

  const buy = (it) => {
    setMsg('');
    setGate({
      title: '구매 확인', subtitle: `${it.title} · ${fmt(it.price)} JAM`,
      run: async (pin) => {
        const r = await api(`/api/market/${it.id}/buy`, { method: 'POST', body: { pin } });
        setReceipt({ title: `${r.title} 구매 완료`, amount: r.price, who: r.businessName, at: r.receipt.at, id: r.receipt.id, note: '주문 내역에서 진행 상태를 확인할 수 있어요' });
        reload(); load();
      },
    });
  };

  return (
    <Shell title="온라인 시장" back={back}>
      <div className="muted center sm">내 잔액 <b className="amt" style={{ color: 'var(--gold)' }}>{fmt(me.balance)} JAM</b></div>
      <div style={{ position: 'relative' }}>
        <Search size={17} style={{ position: 'absolute', left: 14, top: 16, color: 'var(--faint)' }} />
        <input className="field" style={{ paddingLeft: 42 }} placeholder="상품·가게 검색" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {msg && <div className="err-text">{msg}</div>}
      {items === null && <div className="muted center">불러오는 중…</div>}
      {items && list.length === 0 && <div className="card muted center">{items.length === 0 ? '아직 등록된 상품이 없어요. 창업해서 첫 상품을 올려 보세요' : '검색 결과가 없어요'}</div>}
      {list.map((it) => (
        <div className="card" key={it.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ minWidth: 0 }}>
            <b>{it.title}</b>
            <div className="muted sm">{it.businessName} · {it.businessCode}</div>
            {it.desc && <div className="sm" style={{ marginTop: 4 }}>{it.desc}</div>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, flex: 'none' }}>
            <div className="amt" style={{ fontSize: 19, fontWeight: 750, color: 'var(--gold)' }}>{fmt(it.price)}</div>
            {typeof it.stock === 'number' && <span className="muted sm">{it.stock === 0 ? '품절' : `남은 수량 ${it.stock}개`}</span>}
            {it.ownerUid === me.uid ? <span className="muted sm">내 상품</span>
              : <button className="btn primary small" disabled={it.stock === 0 || me.balance < it.price} onClick={() => buy(it)}><ShoppingBag size={15} />{it.stock === 0 ? '품절' : me.balance < it.price ? '잔액 부족' : '구매'}</button>}
          </div>
        </div>
      ))}
      {gate && <PinGate me={me} reload={reload} {...gate} onClose={() => setGate(null)} onError={(e) => { setMsg(e.message); load(); }} />}
      {receipt && <Receipt data={receipt} onClose={() => setReceipt(null)} />}
    </Shell>
  );
}
