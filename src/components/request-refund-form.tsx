import { requestRefundAction } from "@/app/portal/actions";

export function RequestRefundForm({ paymentId }: { paymentId: string }) {
  return <form action={requestRefundAction} className="request-refund-form">
    <input type="hidden" name="paymentId" value={paymentId} />
    <label>Why are you requesting a refund?<textarea name="reason" rows={2} minLength={5} maxLength={1500} required placeholder="Share a short reason for the academy team." /></label>
    <button className="button button-outline" type="submit">Request refund review</button>
  </form>;
}
