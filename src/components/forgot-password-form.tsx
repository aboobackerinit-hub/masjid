"use client";

import { useState, type FormEvent } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { getFirebaseClient } from "@/lib/firebase/client";

export function ForgotPasswordForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const { auth } = getFirebaseClient();
      await sendPasswordResetEmail(auth, String(form.get("email") ?? "").trim(), {
        url: window.location.origin + "/reset-password",
        handleCodeInApp: false,
      });
      setMessage("If an account matches that email, a secure reset link is on its way.");
    } catch {
      setError("Password recovery is unavailable. Check the email address and try again.");
    } finally {
      setPending(false);
    }
  }

  return <form onSubmit={submit} className="auth-form">
    <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" /></label>
    {error && <p className="form-notice form-error" role="alert">{error}</p>}
    {message && <p className="form-notice form-success" role="status">{message}</p>}
    <button className="button button-primary button-full" type="submit" disabled={pending}>{pending ? "Sending…" : "Send reset link"}<span aria-hidden="true">→</span></button>
  </form>;
}
