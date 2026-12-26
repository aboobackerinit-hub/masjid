import Link from "next/link";
import { redirect } from "next/navigation";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity } from "@/lib/firebase/server-auth";
import { docRow, toMillis } from "@/lib/finance";
import { markNotificationReadAction, saveNotificationPreferencesAction } from "@/app/portal/notifications/actions";

export const dynamic = "force-dynamic";

const PREF_OPTIONS = [
  ["assignment", "Course & tutor assignments"],
  ["schedule", "Class schedules & reminders"],
  ["attendance", "Attendance updates"],
  ["payment", "Payment & fee notices"],
  ["announcement", "Course & academy announcements"],
  ["exam", "Examinations & results"],
  ["certificate", "Certificate availability"],
  ["ticket", "Support ticket replies"],
] as const;

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");

  const params = await searchParams;
  const { db } = getFirebaseAdmin();
  const [notifSnap, prefDoc, annSnap] = await Promise.all([
    db.collection("notifications").where("recipientUid", "==", identity.uid).limit(80).get(),
    db.collection("notificationPrefs").doc(identity.uid).get(),
    db.collection("announcements").where("isPublished", "==", true).limit(15).get(),
  ]);

  const notifications = notifSnap.docs
    .map(docRow)
    .sort((a, b) => (toMillis(b.createdAt) ?? 0) - (toMillis(a.createdAt) ?? 0));
  const unreadCount = notifications.filter((n) => !n.read).length;

  const muted = new Set<string>(
    prefDoc.exists && Array.isArray(prefDoc.data()?.mutedCategories)
      ? prefDoc.data()!.mutedCategories.map(String)
      : [],
  );

  const backHref = identity.role === "super_admin"
    ? "/portal/admin"
    : identity.role === "manager"
      ? "/portal/manager"
      : identity.role === "mentor"
        ? "/portal/mentoring"
        : identity.role === "tutor"
          ? "/portal/teaching"
          : "/portal";

  const vapidConfigured = Boolean(process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim());

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav">
          <Link className="back-link" href={backHref}>← Back to workspace</Link>
          <span className="eyebrow">Notification Centre</span>
        </div>

        <div className="portal-topline">
          <div>
            <span className="eyebrow">In-App Alerts &amp; Preferences</span>
            <h1>Notifications ({unreadCount} unread)</h1>
            <p className="portal-subtle-copy">
              Assignments, schedule changes, attendance updates, payments, exams, certificates &amp; ticket replies.
            </p>
          </div>
          {unreadCount > 0 && (
            <form action={markNotificationReadAction}>
              <input type="hidden" name="markAll" value="true" />
              <button className="button button-outline" type="submit">Mark all read</button>
            </form>
          )}
        </div>

        {params.saved && <p className="form-notice form-success" role="status">Notification preferences saved.</p>}

        <div className="manager-data-list">
          {notifications.length ? notifications.map((n) => (
            <article className="manager-data-row" key={n.id}>
              <div>
                <span className={"state-pill " + (n.read ? "state-pending" : "state-active")}>
                  {String(n.category ?? "alert").toUpperCase()} {n.read ? "· Read" : "· New"}
                </span>
                <strong style={{ display: "block", marginTop: 4 }}>{String(n.title ?? "Notification")}</strong>
                <small>{String(n.body ?? "")}</small>
              </div>
              <div className="manager-inline-action">
                {n.link && <Link className="button button-outline" href={String(n.link)}>Open →</Link>}
                {!n.read && (
                  <form action={markNotificationReadAction}>
                    <input type="hidden" name="notificationId" value={n.id} />
                    <button className="button button-primary" type="submit">Mark Read</button>
                  </form>
                )}
              </div>
            </article>
          )) : <div className="empty-catalog"><div className="empty-symbol">◉</div><div><h3>All caught up</h3><p>Personal account and class notifications will appear here.</p></div></div>}
        </div>

        {annSnap.size > 0 && (
          <section className="manager-section" style={{ marginTop: 26 }}>
            <div className="manager-section-heading"><div><span className="eyebrow">Academy broadcast</span><h2>Published Announcements</h2></div></div>
            <div className="manager-data-list">
              {annSnap.docs.map((a) => (
                <article className="manager-data-row" key={a.id}>
                  <div><strong>{String(a.data().title ?? "Announcement")}</strong><small>{String(a.data().body ?? "")}</small></div>
                </article>
              ))}
            </div>
          </section>
        )}

        <section className="manager-section" style={{ marginTop: 28 }}>
          <div className="manager-section-heading">
            <div><span className="eyebrow">Channel settings</span><h2>Notification Preferences</h2></div>
            <p>Browser Push (FCM Web Push): {vapidConfigured ? "VAPID Key Active" : "Free-tier ready (add NEXT_PUBLIC_FIREBASE_VAPID_KEY when enabling browser push)"}.</p>
          </div>
          <form action={saveNotificationPreferencesAction} className="manager-announcement-form">
            <div className="permission-grid">
              {PREF_OPTIONS.map(([key, label]) => (
                <label key={key}>
                  <input type="checkbox" name="enabled" value={key} defaultChecked={!muted.has(key)} />
                  {label}
                </label>
              ))}
            </div>
            <button className="button button-primary" type="submit" style={{ marginTop: 14 }}>Save Preferences →</button>
          </form>
        </section>
      </div>
    </section>
  );
}
