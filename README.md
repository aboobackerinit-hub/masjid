# MASJID ACADEMY

A Next.js learning platform using **Firebase Authentication and Cloud Firestore** for accounts, course publishing, enrollments, announcements, manager operations, and payment records. Razorpay is optional and remains server-side.

## Firebase setup

1. Create a Firebase project and register a Web app.
2. Enable **Authentication → Email/Password**.
3. Create a Cloud Firestore database and deploy firestore.rules and firestore.indexes.json with the Firebase CLI (firebase deploy --only firestore).
4. Copy .env.example to .env.local.
5. Fill the NEXT_PUBLIC_FIREBASE_* values from Firebase Console → Project settings → General.
6. Create a Firebase service account and place its JSON in FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON. Keep this variable server-only; never add a NEXT_PUBLIC_ prefix.
7. Seed the initial course categories with npm run firebase:seed, or add documents to the categories collection in Firestore.
8. Run npm run dev and open http://localhost:3000.

The service account lets trusted Next.js server code read and write Firestore. The Firestore rules deny client-side writes to roles, courses, enrollments, payments, refunds, and announcements. Server actions verify the Firebase session cookie and manager role before using the Admin SDK.

## Manager access

A role cannot be selected in public registration. New accounts are always students.

To provision a manager from a trusted machine with the Firebase service account configured, run:

    npm run manager:provision -- manager@example.com

Provision the first super administrator out of band with:

    npm run role:provision -- admin@example.com super_admin

The command sets the Firebase custom claims and manager profile, then revokes existing refresh tokens so the manager must sign in again. Alternatively, set an exact verified address in FIREBASE_MANAGER_EMAILS; do not use broad domain rules. A configured email allowlist is server-side role assignment. For a first super administrator, set a tightly controlled exact address in FIREBASE_SUPER_ADMIN_EMAILS; verified sign-in routes that account directly to /portal/admin.

## Course publishing and enrollment

Managers can create and publish homepage courses from /portal/manager. A published course appears on the homepage only when **Show on main homepage** is enabled. Firebase listeners refresh the rendered homepage when a course or announcement changes. Free course enrollment is recorded transactionally in Firestore. Paid enrollment uses Razorpay only when its server credentials and payment verification are configured.

Refund requests are created by students from the learning portal. A manager can review them and explicitly issue a full Razorpay refund. Payment and enrollment records change only after the provider confirms the refund.

## Server configuration

Required server-side setting:

- FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON

Optional payment settings:

- RAZORPAY_KEY_ID
- RAZORPAY_KEY_SECRET
- RAZORPAY_WEBHOOK_SECRET

Configure Firebase Auth's authorized domains and email templates before production sign-in. Keep service account credentials in the deployment secret manager, restrict access to them, and use a dedicated Firebase project for production.

