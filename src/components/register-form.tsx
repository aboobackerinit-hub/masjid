"use client";

import { useState, type FormEvent } from "react";
import { createUserWithEmailAndPassword, sendEmailVerification, updateProfile } from "firebase/auth";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getFirebaseClient } from "@/lib/firebase/client";

export function RegisterForm() {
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
    if (fullName.length < 2 || fullName.length > 100 || password.length < 10) {
      setError("Enter your name and use a password with at least 10 characters.");
      setPending(false);
      return;
    }

    try {
      const { auth } = getFirebaseClient();
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, { displayName: fullName });
      await sendEmailVerification(credential.user, { url: window.location.origin + "/auth/callback?next=/portal" });
      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: await credential.user.getIdToken(true), next: "/portal" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Account setup could not finish.");
      setMessage("Your student account is ready. Check your inbox to verify your email.");
      router.replace(result.destination);
      router.refresh();
    } catch (cause) {
      const code = cause && typeof cause === "object" && "code" in cause ? String(cause.code) : "";
      setError(code.includes("email-already-in-use")
        ? "An account already uses this email. Log in or reset its password."
        : code.includes("weak-password")
          ? "Choose a password with at least 10 characters."
          : "We couldn’t create the account. Check the details and try again.");
      setPending(false);
    }
  }

  return <form onSubmit={submit} className="auth-form">
    <label>Full name<input name="fullName" type="text" autoComplete="name" required minLength={2} maxLength={100} placeholder="Your name" /></label>
    <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" /></label>
    <label>Password<input name="password" type="password" autoComplete="new-password" required minLength={10} aria-describedby="password-help" placeholder="At least 10 characters" /><small id="password-help">Use 10 or more characters.</small></label>
    {error && <p className="form-notice form-error" role="alert">{error}</p>}
    {message && <p className="form-notice form-success" role="status">{message}</p>}
    <button className="button button-primary button-full" type="submit" disabled={pending}>{pending ? "Creating account…" : "Create student account"}<span aria-hidden="true">→</span></button>
    <p className="form-terms">By joining, you agree to the academy’s <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.</p>
  </form>;
}
