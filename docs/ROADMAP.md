# Masjid Academy delivery plan

## Architecture

- Web and installable PWA: Next.js App Router, React, TypeScript, responsive CSS, and a small offline shell.
- Identity and data: Firebase Authentication, Firestore, and the Firebase Admin SDK on trusted server routes/actions. Server-rendered pages use a verified, HTTP-only Firebase session cookie.
- Roles: public registration creates students only. Staff roles are set through verified Firebase custom claims by a trusted administrator or an exact verified email allowlist. Firestore client rules deny writes to privileged records.
- Learning content: course documents with module and lesson subcollections; enrollment documents link students to published courses. Lesson detail access is checked on the server.
- Payments: Razorpay order verification and signed webhooks. Refund requests are reviewed by managers, and payment/enrollment state changes only after provider confirmation.
- Announcements and live classes: published Firestore records appear in the homepage and learner portal. Meeting delivery uses a configured HTTPS provider link.

## Phases

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Project setup, architecture, branding, environment template | Foundation in place |
| 2 | Firebase student auth, Firestore rules and protected portal boundary | Implemented; requires Firebase Admin credentials and deployed rules |
| 3 | Public pages and course discovery | Implemented; live records require Firestore setup |
| 4 | Student enrollments and progress shell | Free/paid enrollment records implemented; player and assessments remain |
| 5 | Tutor course authoring and submission for approval | Implemented foundation; tutor provisioning is an admin operation |
| 6 | Mentor assignments, sessions and feedback | Planned |
| 7 | Manager course publishing, enrollments, approvals, payments and announcements | Implemented; requires manager custom claims |
| 8 | Super admin access and manager permissions | Implemented; initial super admin must be provisioned out of band |
| 9 | Razorpay checkout, verification, receipts and refunds | Implemented; requires merchant credentials, webhook deployment, and approved policy |
| 10 | Secure video/PDF storage and delivery | Requires storage/provider configuration |
| 11 | Quizzes, assignments and certificates | Planned |
| 12 | Notifications and live classes | Requires email, push and meeting-provider configuration |
| 13 | PWA installability and offline shell | Manifest and offline shell foundation in place |
| 14 | Security and end-to-end verification | Pending implementation of remaining phases and service credentials |
| 15 | Deployment and operations | Requires production project, domain, secrets and backup policy |

## Release gates

- Configure Firebase Auth email templates and authorized domains, Firestore backups, storage rules, and production rules before onboarding users.
- Provision the first super administrator out of band; never allow role selection in a public form.
- Configure and test Razorpay signatures and webhooks before accepting payment or exposing paid lessons.
- Choose the video, email, push, and live-class providers; add webhook verification, retention settings, and operational monitoring.
- Replace this project's draft policy copy with institution-approved legal text and verified contact details.
- Complete role-by-role authorization checks, mobile/device checks, payment sandbox scenarios, accessibility review, and production build before launch.
