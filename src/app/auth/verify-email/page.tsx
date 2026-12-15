import type { Metadata } from "next";
import { VerifyEmail } from "@/components/verify-email";

export const metadata: Metadata = { title: "Verify email" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ oobCode?: string }> }) {
  const params = await searchParams;
  return <VerifyEmail code={params.oobCode ?? ""} />;
}
