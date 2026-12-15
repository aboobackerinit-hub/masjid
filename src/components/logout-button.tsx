"use client";

import { useState } from "react";
import { signOut } from "firebase/auth";
import { useRouter } from "next/navigation";
import { getFirebaseClient } from "@/lib/firebase/client";

export function LogoutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function logout() {
    if (pending) return;
    setPending(true);
    try {
      const { auth } = getFirebaseClient();
      await signOut(auth);
    } catch {
      // Clearing the verified server session remains the required logout boundary.
    }
    await fetch("/api/auth/session", { method: "DELETE" });
    router.replace("/");
    router.refresh();
  }

  return <button className="button button-outline" type="button" onClick={logout} disabled={pending}>{pending ? "Logging out…" : "Log out"}</button>;
}
