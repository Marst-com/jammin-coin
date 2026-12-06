import { useEffect, useState, useCallback } from 'react';
import Shell from './Shell.jsx';
import { api, fmt } from '../api.js';

export default function Market({ me, reload, back }) {
  const [items, setItems] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => { try { setItems(await api('/api/market')); } catch (e) { setMsg({ err: e.message }); setItems([]); } }, []);
  useEffect(() => { load(); }, [load]);

  const buy = async (it) => {
    if (!window.confirm(`${it.title}\n${fmt(it.price)} JAM 결제할까?`)) return;
    setMsg(null); setBusyId(it.id);
    try { const r = await api(`/api/market/${it.id}/buy`, { method: 'POST' }); setMsg({ ok: `${r.title} 구매 완료!` }); await reload(); }
    catch (e) { setMsg({ err: e.message }); load(); }
    setBusyId('');
  };

  return (
    <Shell title="온라인 시장" back={back}>
      <div className="muted center">내 잔액 {fmt(me.balance)} JAM</div>
      {msg?.err && <div className="err">{msg.err}</div>}
      {msg?.ok && <div className="ok">{msg.ok}</div>}
      {items === null && <div className="muted">불러오는 중…</div>}
      {items && items.length === 0 && <div className="card muted">아직 등록된 상품이 없어. 창업해서 첫 상품을 올려봐!</div>}
      {items && items.map((it) => (
        <div className="card item" key={it.id}>
          <div><b>{it.title}</b><div className="muted sm">{it.businessName} · {it.businessCode}</div>{it.desc && <div className="sm">{it.desc}</div>}</div>
          <div className="right">
            <div className="price">{fmt(it.price)}</div>
            {it.ownerUid === me.uid ? <span className="muted sm">내 상품</span> : <button className="primary small" disabled={busyId === it.id || me.balance < it.price} onClick={() => buy(it)}>{me.balance < it.price ? '잔액 부족' : '구매'}</button>}
          </div>
        </div>
      ))}
    </Shell>
  );
}
