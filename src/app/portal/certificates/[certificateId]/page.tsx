import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { PrintReportButton } from "@/components/print-report-button";
import { getFirebaseAdmin, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getFirebaseIdentity, hasWorkspacePermission } from "@/lib/firebase/server-auth";

export const dynamic = "force-dynamic";

export default async function PrintableCertificatePage({
  params,
}: {
  params: Promise<{ certificateId: string }>;
}) {
  if (!isFirebaseAdminConfigured()) redirect("/portal");
  const { certificateId } = await params;
  const identity = await getFirebaseIdentity();
  if (!identity) redirect("/login");
  if (identity.approvalStatus !== "approved") redirect("/portal");

  const { db } = getFirebaseAdmin();
  const doc = await db.collection("certificates").doc(certificateId).get();
  if (!doc.exists) notFound();
  const cert = doc.data() ?? {};

  const isStaff = identity.role === "super_admin"
    || (identity.role === "manager" && hasWorkspacePermission(identity, "enrollments.read"))
    || identity.role === "mentor"
    || identity.role === "tutor";
  if (!isStaff && String(cert.studentUid ?? "") !== identity.uid) {
    redirect("/portal");
  }

  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const verifyUrl = `${baseUrl}/verify/${encodeURIComponent(certificateId)}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 180,
    margin: 1,
    color: { dark: "#0b5135", light: "#ffffff" },
  });

  return (
    <section className="section portal-page">
      <div className="shell manager-shell">
        <div className="portal-subnav no-print">
          <Link className="back-link" href="/portal/certificates">← Certificates</Link>
          <div className="manager-inline-action">
            <PrintReportButton />
            <Link className="button button-outline" href={`/verify/${encodeURIComponent(certificateId)}`}>Public Verification Link ↗</Link>
          </div>
        </div>

        <article
          className="printable-slip"
          style={{
            background: "#ffffff",
            border: "6px double #0b5135",
            borderRadius: 18,
            padding: "42px 36px",
            textAlign: "center",
            color: "#123b28",
            boxShadow: "0 20px 50px rgb(11 81 53 / 12%)",
          }}
        >
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 14, marginBottom: 14 }}>
            <Image src="/icons/logo.png" alt="Masjid Academy" width={60} height={60} style={{ borderRadius: 14 }} />
            <div style={{ textAlign: "left" }}>
              <strong style={{ display: "block", fontSize: 20, letterSpacing: "0.08em", color: "#0b5135" }}>MASJID ACADEMY</strong>
              <small style={{ color: "#16834a", letterSpacing: "0.2em", textTransform: "uppercase", fontSize: 10 }}>Teach · Touch · Transform</small>
            </div>
          </div>

          <span className="eyebrow">Certificate of Completion</span>
          <p style={{ margin: "18px 0 6px", color: "#52675a" }}>This certifies that</p>
          <h1 style={{ fontSize: "clamp(28px, 4vw, 42px)", margin: "0 0 8px", color: "#0b5135" }}>{String(cert.studentName ?? "Student")}</h1>
          <p style={{ margin: "0 0 18px", fontWeight: 700, color: "#16834a" }}>Student ID: {String(cert.studentId ?? "—")}</p>

          <p style={{ margin: "0 auto 10px", maxWidth: 560, color: "#4c6657" }}>
            has successfully completed the academic requirements and assessments for
          </p>
          <h2 style={{ fontSize: 26, margin: "0 0 26px", color: "#123b28" }}>{String(cert.courseTitle ?? "Academy Course")}</h2>

          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-around", alignItems: "center", gap: 24, marginTop: 28, paddingTop: 24, borderTop: "1px solid #d9e9dd" }}>
            <div style={{ textAlign: "left" }}>
              <small style={{ display: "block", color: "#607568" }}>Completion Date</small>
              <strong>{String(cert.completionDate ?? "—")}</strong>
              <small style={{ display: "block", color: "#607568", marginTop: 8 }}>Certificate ID</small>
              <strong>{String(cert.certificateId ?? certificateId)}</strong>
            </div>

            <div style={{ textAlign: "center" }}>
              <img src={qrDataUrl} alt={`Verification QR code for ${certificateId}`} width={110} height={110} style={{ border: "1px solid #d9e9dd", borderRadius: 10 }} />
              <small style={{ display: "block", marginTop: 4, fontSize: 10, color: "#607568" }}>Scan to Verify</small>
            </div>

            <div style={{ textAlign: "right" }}>
              <div style={{ borderTop: "1px solid #0b5135", paddingTop: 8, minWidth: 210 }}>
                <strong style={{ display: "block", fontSize: 13 }}>{String(cert.issuedByName ?? "Academy Director")}</strong>
                <small style={{ color: "#52675a" }}>{String(cert.issuerDesignation ?? "Masjid Academy")}</small>
              </div>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
