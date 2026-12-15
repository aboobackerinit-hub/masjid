"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { applyActionCode } from "firebase/auth";
import { getFirebaseClient } from "@/lib/firebase/client";

export function VerifyEmail({ code }: { code: string }) {
  const [state, setState] = useState<"checking" | "done" | "error">("checking");
  useEffect(() => {
    if (!code) {
      setState("error");
      return;
    }
    try {
      const { auth } = getFirebaseClient();
      void applyActionCode(auth, code).then(() => setState("done")).catch(() => setState("error"));
    } catch {
      setState("error");
    }
  }, [code]);
  return <section className="auth-page section"><div className="auth-shell auth-shell-single"><div className="auth-card">
    <span className="eyebrow">Email verification</span>
    <h1>{state === "done" ? "Your email is verified." : state === "error" ? "This link needs attention." : "Verifying your email…"}</h1>
    <p className="auth-card-intro">{state === "done" ? "Your Masjid Academy account is ready to use." : state === "error" ? "The link may have expired. Sign in or request a fresh verification email." : "Please keep this page open for a moment."}</p>
    {state !== "checking" && <Link className="button button-primary" href="/login">Continue to log in <span aria-hidden="true">→</span></Link>}
  </div></div></section>;
}
