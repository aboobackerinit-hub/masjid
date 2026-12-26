import "server-only";

export type FirestoreRow = { id: string; [key: string]: any };

export function docRow(doc: { id: string; data: () => Record<string, any> }): FirestoreRow {
  return { id: doc.id, ...doc.data() };
}

export function toMillis(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === "object" && "toDate" in value && typeof (value as { toDate?: () => Date }).toDate === "function") {
    const d = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.getTime();
  }
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

export function formatCsvCell(value: unknown): string {
  const str = String(value ?? "").replace(/\r?\n/g, " ").trim();
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (safe.includes(",") || safe.includes("\"")) {
    return `"${safe.replaceAll("\"", "\"\"")}"`;
  }
  return safe;
}

export function buildCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(formatCsvCell).join(",");
  const dataLines = rows.map((row) => row.map(formatCsvCell).join(","));
  return [headerLine, ...dataLines].join("\r\n");
}

export function isWithinRange(ms: number | null, fromIso?: string, toIso?: string): boolean {
  if (!fromIso && !toIso) return true;
  if (ms === null) return false;
  if (fromIso && /^\d{4}-\d{2}-\d{2}$/.test(fromIso)) {
    const fromMs = new Date(`${fromIso}T00:00:00+05:30`).getTime();
    if (ms < fromMs) return false;
  }
  if (toIso && /^\d{4}-\d{2}-\d{2}$/.test(toIso)) {
    const toMs = new Date(`${toIso}T23:59:59.999+05:30`).getTime();
    if (ms > toMs) return false;
  }
  return true;
}

export function istTodayRange() {
  const now = new Date(Date.now() + 5.5 * 3600000);
  const dateStr = now.toISOString().slice(0, 10);
  return {
    dateStr,
    startMs: new Date(`${dateStr}T00:00:00+05:30`).getTime(),
    endMs: new Date(`${dateStr}T23:59:59.999+05:30`).getTime(),
  };
}

export function currentIstMonthRange() {
  const now = new Date(Date.now() + 5.5 * 3600000);
  const ym = now.toISOString().slice(0, 7);
  const [y, m] = ym.split("-").map(Number);
  const nextMonth = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return {
    monthKey: ym,
    startMs: new Date(`${ym}-01T00:00:00+05:30`).getTime(),
    endMs: new Date(`${nextMonth}-01T00:00:00+05:30`).getTime() - 1,
  };
}
