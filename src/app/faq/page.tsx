import type { Metadata } from "next";
import { EditorialPage } from "@/components/editorial-page";

export const metadata: Metadata = { title: "Frequently asked questions" };

const questions = [
  ["How do I start learning?", "Create a free student account, browse the course library, and enroll in a free published course. Paid enrollment will be enabled after secure payment verification is configured."],
  ["Can I preview a course before joining?", "Course pages show the published outline. Tutors can mark selected lessons as previews; lesson playback is being added with the secure video system."],
  ["How do I reset my password?", "Choose “Forgot password?” on the login page. We’ll send a reset link if your email matches an account."],
  ["How do tutors and mentors sign in?", "Use the Tutor or Mentor login link with an academy-approved account. After approval, sign-in opens the matching workspace automatically. Academy staff assign tutor and mentor roles; they cannot be selected during student registration."],
  ["How does paid enrollment work?", "Paid courses use Razorpay after the academy configures its merchant account, server-side verification, and signed webhook. Payment methods depend on the gateway account settings."],
  ["Can I use Masjid Academy on my phone?", "The site is responsive and can be installed as a web app on supported devices. Offline learning and push alerts depend on the content and notification services being configured."],
];

export default function FaqPage() {
  return <EditorialPage eyebrow="A few helpful answers" title={<>Frequently asked <em>questions.</em></>}><div className="faq-list">{questions.map(([question, answer]) => <details key={question}><summary>{question}<span aria-hidden="true">＋</span></summary><p>{answer}</p></details>)}</div></EditorialPage>;
}
