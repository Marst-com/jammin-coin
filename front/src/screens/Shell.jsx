export default function Shell({ title, back, children }) {
  return (
    <div className="page">
      <div className="topbar"><button className="link" onClick={back}>‹ 뒤로</button><b>{title}</b><span style={{ width: 48 }} /></div>
      {children}
    </div>
  );
}
