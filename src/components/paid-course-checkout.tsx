"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, callback: (response: { error?: { description?: string } }) => void) => void };
  }
}

type CheckoutState = { error?: string; loading: boolean };

export function PaidCourseCheckout({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [scriptReady, setScriptReady] = useState(false);
  const [state, setState] = useState<CheckoutState>({ loading: false });

  useEffect(() => {
    if (window.Razorpay) {
      setScriptReady(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => setScriptReady(true);
    script.onerror = () => setState({ loading: false, error: "Secure checkout could not load. Refresh and try again." });
    document.body.appendChild(script);
    return () => { script.onload = null; script.onerror = null; };
  }, []);

  async function startCheckout() {
    setState({ loading: true });
    try {
      const orderResponse = await fetch("/api/payments/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId }),
      });
      const order = await orderResponse.json();
      if (!orderResponse.ok) throw new Error(order.error ?? "Could not start checkout.");
      if (!window.Razorpay) throw new Error("Secure checkout is not ready. Refresh the page and try again.");

      const checkout = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: "Masjid Academy",
        description: order.courseTitle,
        theme: { color: "#16834a" },
        handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          const verifyResponse = await fetch("/api/payments/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orderId: response.razorpay_order_id, paymentId: response.razorpay_payment_id, signature: response.razorpay_signature }),
          });
          const result = await verifyResponse.json();
          if (!verifyResponse.ok) {
            setState({ loading: false, error: result.error ?? "We could not confirm this payment yet. Check your email or contact support." });
            return;
          }
          router.push("/portal?enrolled=1");
          router.refresh();
        },
      });
      checkout.on("payment.failed", (response) => setState({ loading: false, error: response.error?.description ?? "Payment did not complete. You can try again." }));
      checkout.open();
      setState({ loading: false });
    } catch (error) {
      setState({ loading: false, error: error instanceof Error ? error.message : "Checkout could not start." });
    }
  }

  return <div className="paid-checkout">
    <button className="button button-primary button-full" type="button" onClick={startCheckout} disabled={!scriptReady || state.loading}>
      {state.loading ? "Preparing secure checkout…" : scriptReady ? "Continue to secure checkout" : "Loading secure checkout…"}<span aria-hidden="true">→</span>
    </button>
    {state.error && <p className="checkout-error" role="alert">{state.error}</p>}
  </div>;
}
