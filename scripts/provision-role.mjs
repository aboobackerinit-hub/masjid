import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const email = (process.argv[2] ?? "").trim().toLowerCase();
const role = process.argv[3] ?? "manager";
const validRoles = ["manager", "super_admin", "tutor", "mentor"];
if (!email || !validRoles.includes(role)) {
  console.error("Usage: npm run role:provision -- email@example.com manager|super_admin|tutor|mentor");
  process.exit(1);
}
const serviceAccountJson = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
if (!serviceAccountJson || !projectId) {
  console.error("Set FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON and NEXT_PUBLIC_FIREBASE_PROJECT_ID first.");
  process.exit(1);
}

const serviceAccount = JSON.parse(serviceAccountJson);
const app = initializeApp({ credential: cert(serviceAccount), projectId });
const auth = getAuth(app);
const db = getFirestore(app);
const user = await auth.getUserByEmail(email);
const approvalStatus = role === "tutor" || role === "mentor" ? "pending" : "approved";
const permissions = role === "manager" ? [
  "courses.read", "courses.approve", "courses.manage", "enrollments.read", "enrollments.manage",
  "applications.manage", "payments.read", "payments.refund", "announcements.manage",
] : [];
await auth.setCustomUserClaims(user.uid, {
  ...(user.customClaims ?? {}),
  role,
  approvalStatus,
  permissions,
});
await db.collection("profiles").doc(user.uid).set({
  uid: user.uid,
  displayName: user.displayName ?? email.split("@")[0],
  email,
  role,
  approvalStatus,
  permissions,
  updatedAt: FieldValue.serverTimestamp(),
}, { merge: true });
await auth.revokeRefreshTokens(user.uid);
console.log(role + " role provisioned for " + email + ". The user must sign in again.");
await app.delete();
