"use client";

import { useEffect, useState, type FormEvent } from "react";
import { confirmPasswordReset, verifyPasswordResetCode } from "firebase/auth";
import { useRouter } from "next/navigation";
import { getFirebaseClient } from "@/lib/firebase/client";

export function ResetPasswordForm({ code }: { code: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!code) {
      setError("This reset link is missing or expired. Request a new one.");
      return;
    }
    try {
      const { auth } = getFirebaseClient();
      void verifyPasswordResetCode(auth, code).then(() => setReady(true)).catch(() => setError("This reset link is invalid or expired. Request a new one."));
    } catch {
      setError("Firebase is not configured. The academy administrator must connect the Firebase project.");
    }
  }, [code]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password.length < 10) {
      setError("Use at least 10 characters for your new password.");
      return;
    }
    if (password !== String(form.get("confirmation") ?? "")) {
      setError("The passwords don’t match.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const { auth } = getFirebaseClient();
      await confirmPasswordReset(auth, code, password);
      router.replace("/login?reset=success");
    } catch {
      setError("The password could not be updated. Request a new reset link.");
      setPending(false);
    }
  }

  return <form onSubmit={submit} className="auth-form">
    <label>New password<input name="password" type="password" autoComplete="new-password" required minLength={10} disabled={!ready || pending} /></label>
    <label>Confirm new password<input name="confirmation" type="password" autoComplete="new-password" required minLength={10} disabled={!ready || pending} /></label>
    {error && <p className="form-notice form-error" role="alert">{error}</p>}
    <button className="button button-primary button-full" type="submit" disabled={!ready || pending}>{pending ? "Updating…" : "Save new password"}<span aria-hidden="true">→</span></button>
  </form>;
}
