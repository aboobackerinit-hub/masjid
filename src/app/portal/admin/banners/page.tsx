import Link from "next/link";
import { redirect } from "next/navigation";
import { BannerManagerClient } from "@/components/banner-manager-client";
import { LogoutButton } from "@/components/logout-button";
import { deleteBannerAction, toggleBannerActiveAction, updateBannerAction } from "@/app/portal/admin/banners/actions";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";

export const dynamic = "force-dynamic";

type BannerDocRow = {
  id: string;
  title?: string;
  description?: string;
  imageUrl?: string;
  buttonText?: string | null;
  destinationUrl?: string | null;
  displayOrder?: number;
  isActive?: boolean;
  startsAt?: { toDate?: () => Date } | null;
  endsAt?: { toDate?: () => Date } | null;
};

function toDateInput(value: unknown) {
  const date = value && typeof value === "object" && "toDate" in value && typeof (value as { toDate: () => Date }).toDate === "function"
    ? (value as { toDate: () => Date }).toDate()
    : null;
  return date && !Number.isNaN(date.getTime()) ? new Date(date.getTime() + 5.5 * 3600000).toISOString().slice(0, 10) : "";
}

export default async function AdminBannersPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const params = await searchParams;
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.role !== "super_admin" || identity.approvalStatus !== "approved") redirect("/portal");

  const { db } = getFirebaseAdmin();
  const [bannersSnap, announcementsSnap] = await Promise.all([
    db.collection("banners").limit(100).get(),
    db.collection("announcements").limit(50).get(),
  ]);

  const banners = bannersSnap.docs
    .map((doc) => ({ id: doc.id, ...doc.data() }) as BannerDocRow)
    .sort((a, b) => Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0));

  const announcementsCount = announcementsSnap.size;
  const publishedAnnouncementsCount = announcementsSnap.docs.filter((d) => d.data().isPublished === true).length;

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href="/portal/admin">← Super Admin overview</Link>
          <span className="eyebrow">Banner Management</span>
        </div>
        <div className="manager-heading">
          <div>
            <span className="eyebrow">Homepage carousel</span>
            <h1>Banner <em>management.</em></h1>
            <p>Upload promotional banners, schedule active dates, control display order, and preview before publishing.</p>
          </div>
          <LogoutButton />
        </div>

        {params.saved === "created" && <p className="form-notice form-success" role="status">Banner created and published.</p>}
        {params.saved === "updated" && <p className="form-notice form-success" role="status">Banner changes saved.</p>}
        {params.saved === "deleted" && <p className="form-notice form-success" role="status">Banner deleted.</p>}
        {params.error && <p className="form-notice form-error" role="alert">Check banner title, image URL, and date range, then try again.</p>}

        <div className="admin-section-head">
          <div><span className="eyebrow">New banner</span><h2>Add homepage banner(s)</h2></div>
          <p>Upload one or multiple images (each creates a slide in order) or enter a hosted image URL.</p>
        </div>
        <BannerManagerClient defaultOrder={banners.length + 1} />

        <div className="admin-section-head" style={{ marginTop: 28 }}>
          <div><span className="eyebrow">Manage existing</span><h2>Active &amp; scheduled banners ({banners.length})</h2></div>
          <Link className="button button-outline" href="/">View on Homepage ↗</Link>
        </div>

        {banners.length ? (
          <div className="manager-course-list">
            {banners.map((banner) => {
              const startInput = toDateInput(banner.startsAt);
              const endInput = toDateInput(banner.endsAt);
              return (
                <details className="manager-course-details" key={banner.id}>
                  <summary>
                    <div className="banner-row-summary">
                      {banner.imageUrl && <img className="banner-row-thumb" src={banner.imageUrl} alt={String(banner.title ?? "Banner")} />}
                      <div>
                        <span className={"state-pill " + (banner.isActive ? "state-active" : "state-draft")}>
                          {banner.isActive ? "Active" : "Inactive"}
                        </span>
                        <h3>#{Number(banner.displayOrder ?? 1)} · {String(banner.title ?? "Banner")}</h3>
                        <p>
                          {startInput || "Immediate"} → {endInput || "No end date"}
                          {banner.destinationUrl ? ` · ${banner.destinationUrl}` : ""}
                        </p>
                      </div>
                    </div>
                    <span className="manager-disclosure">Edit <span aria-hidden="true">⌄</span></span>
                  </summary>

                  <form action={updateBannerAction} className="manager-editor-form">
                    <input type="hidden" name="bannerId" value={banner.id} />
                    <div className="manager-form-grid">
                      <label>Banner Title<input name="title" required minLength={2} maxLength={140} defaultValue={String(banner.title ?? "")} /></label>
                      <label>Display Order<input name="displayOrder" type="number" min="1" max="999" required defaultValue={Number(banner.displayOrder ?? 1)} /></label>
                      <label className="manager-form-wide">Image URL<input name="imageUrl" type="text" required maxLength={1000} defaultValue={String(banner.imageUrl ?? "")} /></label>
                      <label className="manager-form-wide">Short Description<textarea name="description" rows={2} maxLength={500} defaultValue={String(banner.description ?? "")} /></label>
                      <label>Button Text (optional)<input name="buttonText" maxLength={60} defaultValue={String(banner.buttonText ?? "")} /></label>
                      <label>Destination URL (optional)<input name="destinationUrl" type="text" maxLength={1000} defaultValue={String(banner.destinationUrl ?? "")} /></label>
                      <label>Start Date<input name="startsAt" type="date" defaultValue={startInput} /></label>
                      <label>End Date<input name="endsAt" type="date" defaultValue={endInput} /></label>
                    </div>
                    <div className="manager-form-options">
                      <label><input type="checkbox" name="isActive" defaultChecked={Boolean(banner.isActive)} /> Active</label>
                    </div>
                    <button className="button button-primary" type="submit">Save Changes →</button>
                  </form>

                  <div className="banner-row-actions">
                    <form action={toggleBannerActiveAction}>
                      <input type="hidden" name="bannerId" value={banner.id} />
                      <input type="hidden" name="isActive" value={String(!banner.isActive)} />
                      <button className="button button-outline" type="submit">
                        {banner.isActive ? "Deactivate" : "Activate"}
                      </button>
                    </form>
                    <form action={deleteBannerAction}>
                      <input type="hidden" name="bannerId" value={banner.id} />
                      <button className="button button-outline" type="submit">Delete Banner</button>
                    </form>
                  </div>
                </details>
              );
            })}
          </div>
        ) : (
          <div className="empty-catalog">
            <div className="empty-symbol" aria-hidden="true">✳</div>
            <div>
              <h3>No promotional banners yet</h3>
              <p>Create your first banner above. Until an active banner is published, existing Academy Updates remain visible on the homepage.</p>
            </div>
          </div>
        )}

        <div className="admin-section-head" style={{ marginTop: 32 }}>
          <div><span className="eyebrow">Preserved feature</span><h2>Existing Academy Updates ({publishedAnnouncementsCount}/{announcementsCount} published)</h2></div>
          <Link className="button button-outline" href="/portal/manager?tab=announcements">Manage Academy Updates →</Link>
        </div>
      </div>
    </section>
  );
}
