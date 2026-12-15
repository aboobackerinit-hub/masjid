"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ManagerRefundButton({ requestId, amount }: { requestId: string; amount: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function issueRefund() {
    if (pending || !window.confirm("Issue a full refund of " + amount + " through Razorpay? This will revoke the learner’s course access after the payment provider confirms it.")) return;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/manager/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Refund could not be started.");
      setMessage(result.status === "processed" ? "Refund processed." : "Refund submitted; waiting for Razorpay confirmation.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Refund could not be started.");
    } finally {
      setPending(false);
    }
  }

  return <div className="manager-refund-process"><button className="button button-primary" type="button" onClick={issueRefund} disabled={pending}>{pending ? "Submitting refund…" : "Issue full refund · " + amount}</button>{message && <p role="status">{message}</p>}</div>;
}
