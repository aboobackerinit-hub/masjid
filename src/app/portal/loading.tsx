export default function PortalLoading() {
  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="status-panel" style={{ paddingBlock: 42 }}>
          <span className="eyebrow">Masjid Academy Portal</span>
          <h2 style={{ marginTop: 8 }}>Loading workspace…</h2>
          <p className="portal-subtle-copy">Fetching records, attendance, and schedules.</p>
        </div>
      </div>
    </section>
  );
}
