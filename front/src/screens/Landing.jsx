import { useEffect, useState } from 'react';
import { Download, ArrowRight, Wallet, ScanLine, Store, ShieldCheck, Check, Smartphone } from 'lucide-react';
import { Logo } from '../ui.jsx';

const mb = (n) => (n / 1048576).toFixed(2);

// 웹/앱 공통 첫 화면: 소개를 보고 [다운로드] / [시작하기] 버튼을 눌러야 로그인으로 넘어간다.
export default function Landing({ inApp, onStart }) {
  const [size, setSize] = useState(0);
  const [phase, setPhase] = useState('idle');
  const [got, setGot] = useState(0);
  const [pct, setPct] = useState(0);
  const [err, setErr] = useState('');
  const isAndroid = /Android/i.test(navigator.userAgent);

  useEffect(() => {
    if (inApp) return;
    fetch('./jammin-coin.apk', { method: 'HEAD' }).then((r) => { const n = Number(r.headers.get('content-length')); if (n) setSize(n); }).catch(() => {});
  }, [inApp]);

  const download = async () => {
    setErr(''); setPhase('downloading'); setPct(0); setGot(0);
    try {
      const res = await fetch('./jammin-coin.apk');
      if (!res.ok) throw new Error('설치 파일을 찾을 수 없어요');
      const total = Number(res.headers.get('content-length')) || size || 0;
      if (total) setSize(total);
      const reader = res.body.getReader(); const chunks = []; let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); loaded += value.length; setGot(loaded);
        if (total) setPct(Math.min(99, Math.round((loaded / total) * 100)));
      }
      const url = URL.createObjectURL(new Blob(chunks, { type: 'application/vnd.android.package-archive' }));
      const a = document.createElement('a'); a.href = url; a.download = 'jammin-coin.apk'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setPct(100); setPhase('done');
    } catch (e) { setErr(e.message || '다운로드에 실패했어요'); setPhase('idle'); }
  };

  const downloading = phase === 'downloading';
  return (
    <div className="store">
      <div className="store-head">
        <Logo size={88} />
        <div><h1>잼민코인</h1><p>가상코인 계좌 · 창업 · 온라인 시장</p></div>
      </div>
      <div className="store-meta">
        <div><b>1.2.0</b><span>버전</span></div>
        {inApp ? <div><b>설치됨</b><span>상태</span></div> : <div><b>{size ? `${mb(size)} MB` : '—'}</b><span>크기</span></div>}
        <div><b>6.0+</b><span>Android</span></div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {inApp ? (
          <div className="installed"><Smartphone size={16} /><Check size={16} />앱으로 이용 중이에요</div>
        ) : (
          <>
            <button className="btn" disabled={downloading} onClick={download}>
              {downloading ? `다운로드 중${size ? ` ${pct}%` : '…'}` : phase === 'done' ? '다시 받기' : <><Download size={18} />다운로드</>}
            </button>
            {(downloading || phase === 'done') && (
              <>
                <div className={`progress ${downloading && !size ? 'indet' : ''}`}><i style={{ width: `${pct}%` }} /></div>
                <div className="muted sm center">{mb(got)}{size ? ` / ${mb(size)}` : ''} MB</div>
              </>
            )}
          </>
        )}
        <button className="btn primary" onClick={onStart}>시작하기<ArrowRight size={18} /></button>
        {err && <div className="err-text center">{err}</div>}
        {!inApp && !isAndroid && <div className="muted sm center">앱은 안드로이드 폰에서 설치할 수 있어요. 지금 기기에서는 시작하기로 웹에서 이용해 주세요</div>}
      </div>

      {!inApp && phase === 'done' && (
        <div className="card">
          <div className="card-title"><Check size={17} />다운로드가 끝났어요</div>
          <ol className="steps">
            <li>알림창이나 '다운로드' 폴더에서 jammin-coin.apk를 눌러 주세요</li>
            <li>'출처를 알 수 없는 앱' 설치 허용 화면이 뜨면 허용해 주세요</li>
            <li>설치가 끝나면 '열기'를 눌러 시작해요</li>
          </ol>
        </div>
      )}

      <div className="card">
        <div className="card-title">이런 걸 할 수 있어요</div>
        <div className="feature"><div className="tile-ico"><Wallet size={19} /></div><div><b>코인 계좌와 이체</b><span>계좌번호나 QR로 바로 보내요</span></div></div>
        <div className="feature"><div className="tile-ico"><ScanLine size={19} /></div><div><b>QR 결제</b><span>가게 QR을 스캔하면 결제가 끝나요</span></div></div>
        <div className="feature"><div className="tile-ico"><Store size={19} /></div><div><b>창업과 온라인 시장</b><span>고유 코드로 가게를 열고 상품을 팔아요</span></div></div>
        <div className="feature"><div className="tile-ico"><ShieldCheck size={19} /></div><div><b>결제 비밀번호</b><span>모든 거래는 6자리 비밀번호로 확인해요</span></div></div>
      </div>
    </div>
  );
}
