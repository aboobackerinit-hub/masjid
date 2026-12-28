"use client";

import { useState, type FormEvent } from "react";
import { createUserWithEmailAndPassword, sendEmailVerification, updateProfile } from "firebase/auth";
import { useRouter } from "next/navigation";
import { getFirebaseClient } from "@/lib/firebase/client";

type JoinRole = "student" | "tutor" | "mentor";

export function RegisterForm({
  initialRole = "student",
  tutorAgreement = null,
}: {
  initialRole?: JoinRole;
  tutorAgreement?: { version: string; title: string; body: string } | null;
}) {
  const role: JoinRole = initialRole;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    setMessage("");
    const form = new FormData(event.currentTarget);
    const fullName = String(form.get("fullName") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const phone = String(form.get("phone") ?? "").trim();
    const notes = String(form.get("notes") ?? "").trim();
    const cvInput = form.get("cvFile");
    const cvFile = cvInput instanceof File && cvInput.size > 0 ? cvInput : null;
    const acceptedAgreement = role === "tutor" && tutorAgreement ? form.get("acceptAgreement") === "on" : true;

    if (!acceptedAgreement) {
      setError("Please read and accept the Masjid Academy Tutor Agreement before submitting your application.");
      setPending(false);
      return;
    }
    if (cvFile && cvFile.size > 5 * 1024 * 1024) {
      setError("CV / Resume file must be 5 MB or smaller.");
      setPending(false);
      return;
    }

    if (fullName.length < 2 || fullName.length > 100 || password.length < 6) {
      setError("Enter your name and use a password with at least 6 characters.");
      setPending(false);
      return;
    }

    let accountCreated = false;
    try {
      const { auth } = getFirebaseClient();
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      accountCreated = true;
      await updateProfile(credential.user, { displayName: fullName });
      await sendEmailVerification(credential.user, { url: window.location.origin + "/auth/callback?next=/portal" });
      const idToken = await credential.user.getIdToken(true);

      if (role === "tutor" || role === "mentor") {
        let cvMeta: { cvUrl?: string; cvPublicId?: string; cvResourceType?: string; cvFileName?: string } = {};
        if (cvFile) {
          const uploadForm = new FormData();
          uploadForm.append("idToken", idToken);
          uploadForm.append("file", cvFile);
          const upRes = await fetch("/api/auth/upload-cv", { method: "POST", body: uploadForm });
          const upData = await upRes.json().catch(() => ({}));
          if (!upRes.ok) {
            throw new Error(String(upData.error ?? "Could not upload CV file."));
          }
          cvMeta = {
            cvUrl: upData.cvUrl,
            cvPublicId: upData.cvPublicId,
            cvResourceType: upData.cvResourceType,
            cvFileName: upData.cvFileName,
          };
        }

        const res = await fetch("/api/auth/apply-staff", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            idToken,
            role,
            fullName,
            phone,
            notes,
            agreementVersion: tutorAgreement?.version ?? null,
            acceptedAgreement,
            ...cvMeta,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(res.status === 503 ? "firebase-server-not-configured" : (data.error ?? "Application could not finish."));
        setMessage(`Your ${role} application has been submitted for Manager approval. Please also verify your email from your inbox.`);
        setPending(false);
        return;
      }

      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken, next: "/portal" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(response.status === 503 ? "firebase-server-not-configured" : (result.error ?? "Account setup could not finish."));
      setMessage("Your student account is ready. Check your inbox to verify your email.");
      router.replace(result.destination);
      router.refresh();
    } catch (cause) {
      const code = cause && typeof cause === "object" && "code" in cause ? String(cause.code) : "";
      const errMessage = cause instanceof Error ? cause.message : "";
      setError(accountCreated
        ? errMessage === "firebase-server-not-configured"
          ? "Your account was created, but secure sign-in is not ready yet. The academy administrator must finish Firebase server setup."
          : errMessage.includes("Verify the email address")
            ? "Your account was created and a verification email was sent. Click the verification link in your inbox, then log in to open your staff workspace."
            : errMessage || "Your account was created, but setup could not finish. Try logging in again or contact the academy administrator."
        : code.includes("email-already-in-use")
          ? "An account already uses this email. Log in or reset its password."
          : code.includes("weak-password")
            ? "Choose a password with at least 6 characters."
            : code.includes("unauthorized-domain")
              ? "This website is not authorized in Firebase yet. Contact the academy administrator."
              : code.includes("operation-not-allowed")
                ? "Email and password sign-in is not enabled for this Firebase project. Contact the academy administrator."
                : "We couldn’t create the account. Check the details and try again.");
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="auth-form">
      <label>Full name<input name="fullName" type="text" autoComplete="name" required minLength={2} maxLength={100} placeholder="Your name" /></label>
      <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" /></label>
      <label>Password<input name="password" type="password" autoComplete="new-password" required minLength={6} aria-describedby="password-help" placeholder="At least 6 characters" /><small id="password-help">Use 6 or more characters.</small></label>
      {(role === "tutor" || role === "mentor") && (
        <>
          <label>Phone / WhatsApp number<input name="phone" type="tel" required maxLength={30} placeholder="+91 98765 43210" /></label>
          <label>Qualification &amp; experience<textarea name="notes" rows={2} maxLength={1000} placeholder={role === "tutor" ? "Subjects you teach, qualification, and experience" : "Mentoring background and availability"} /></label>
          <label>
            Upload CV / Resume (PDF or DOC/DOCX, optional)
            <input
              name="cvFile"
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            />
            <small>Max 5 MB · Automatically removed from server storage once approved or rejected.</small>
          </label>
          {role === "tutor" && tutorAgreement && (
            <div style={{ padding: 12, borderRadius: 10, border: "1px solid #d5e8da", background: "#f4faf6", marginBottom: 8 }}>
              <strong style={{ display: "block", fontSize: 13, color: "#0b5135" }}>
                {tutorAgreement.title} ({tutorAgreement.version})
              </strong>
              <div style={{ maxHeight: 150, overflowY: "auto", margin: "8px 0", padding: 10, background: "#ffffff", borderRadius: 8, border: "1px solid #e1efe5", fontSize: 12, whiteSpace: "pre-wrap", color: "#173b2b" }}>
                {tutorAgreement.body}
              </div>
              <label style={{ flexDirection: "row", alignItems: "center", gap: 8, fontSize: 12 }}>
                <input type="checkbox" name="acceptAgreement" required style={{ width: 16, height: 16 }} />
                <span>I accept the Tutor Agreement ({tutorAgreement.version})</span>
              </label>
            </div>
          )}
        </>
      )}
      {error && <p className="form-notice form-error" role="alert">{error}</p>}
      {message && <p className="form-notice form-success" role="status">{message}</p>}
      <button className="button button-primary button-full" type="submit" disabled={pending}>
        {pending
          ? "Submitting…"
          : role === "student"
            ? "Create student account"
            : `Submit ${role} application`}
        <span aria-hidden="true">→</span>
      </button>
      <p className="form-terms">By joining, you agree to the academy’s <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.</p>
    </form>
  );
}
