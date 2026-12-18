"use client";

export function PrintReportButton() {
  return (
    <button className="button button-outline" type="button" onClick={() => window.print()}>
      Download PDF / Print <span aria-hidden="true">↗</span>
    </button>
  );
}
