import Link from "next/link";

/** Shared server-safe pagination bar for portal tables and user lists. */
export function PaginationBar({
  page,
  totalItems,
  pageSize,
  basePath,
  query,
  anchor,
}: {
  page: number;
  totalItems: number;
  pageSize: number;
  basePath: string;
  query?: Record<string, string | number | undefined>;
  anchor?: string;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalPages <= 1) return null;

  const buildHref = (targetPage: number) => {
    const sp = new URLSearchParams();
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && String(v).trim() !== "") sp.set(k, String(v));
      }
    }
    sp.set("page", String(targetPage));
    const qs = sp.toString();
    const url = qs ? `${basePath}?${qs}` : basePath;
    return anchor ? `${url}#${anchor}` : url;
  };

  const startItem = (page - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, page * pageSize);

  return (
    <div
      className="manager-inline-action"
      style={{
        marginTop: 14,
        justifyContent: "space-between",
        paddingTop: 12,
        borderTop: "1px solid #dcebe0",
      }}
    >
      <small style={{ color: "#4c6657", fontSize: 12 }}>
        Showing <strong>{startItem}–{endItem}</strong> of <strong>{totalItems}</strong> · Page {page} of {totalPages}
      </small>
      <div className="manager-inline-action">
        {page > 1 && <Link className="button button-outline" href={buildHref(page - 1)}>← Previous</Link>}
        {page < totalPages && <Link className="button button-outline" href={buildHref(page + 1)}>Next →</Link>}
      </div>
    </div>
  );
}
