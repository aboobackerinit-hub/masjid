import { readFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { cert, applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";

function loadEnvLocal() {
  if (!existsSync(".env.local")) return;
  const raw = readFileSync(".env.local", "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvLocal();

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const serviceAccountJson = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
const googleCreds = process.env.GOOGLE_APPLICATION_CREDENTIALS;

if (!projectId || (!serviceAccountJson && !googleCreds)) {
  console.error("ERROR: Firebase Admin credentials are missing.");
  console.error("Add FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON (or GOOGLE_APPLICATION_CREDENTIALS) and NEXT_PUBLIC_FIREBASE_PROJECT_ID to .env.local, then re-run: npm run academy:setup");
  process.exit(1);
}

const credential = serviceAccountJson ? cert(JSON.parse(serviceAccountJson)) : applicationDefault();
const app = initializeApp({ credential, projectId });
const auth = getAuth(app);
const db = getFirestore(app);

const managerPermissions = [
  "courses.read", "courses.approve", "courses.manage",
  "enrollments.read", "enrollments.manage", "applications.manage",
  "payments.read", "payments.refund", "announcements.manage",
];

const staffAccounts = [
  { email: "aboobacker.init@gmail.com", displayName: "Aboobacker (Super Admin)", role: "super_admin", permissions: [] },
  { email: "vaswidheeqpalakkad@gmail.com", displayName: "Vaswidheeq (Manager)", role: "manager", permissions: managerPermissions },
  { email: "masjidinacademy@gmail.com", displayName: "Masjid Academy Mentor", role: "mentor", permissions: [] },
  { email: "aboobackersidhiq1212@gmail.com", displayName: "Aboobacker Sidhiq (Tutor)", role: "tutor", permissions: [] },
];

const categories = [
  ["quran-tajwid", "Qur’an & Tajwid"],
  ["arabic-language", "Arabic Language"],
  ["islamic-studies", "Islamic Studies"],
  ["faith-character", "Faith & Character"],
  ["general-studies", "General Studies"],
  ["spoken-english", "Spoken English"],
  ["german", "German"],
];

const catBatch = db.batch();
for (const [slug, name] of categories) {
  catBatch.set(db.collection("categories").doc(slug), { name, slug, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}
await catBatch.commit();
console.log("Seeded " + categories.length + " course categories.");

const uidByEmail = new Map();
const createdPasswords = [];

for (const account of staffAccounts) {
  let user;
  try {
    user = await auth.getUserByEmail(account.email);
    if (!user.emailVerified) {
      user = await auth.updateUser(user.uid, { emailVerified: true });
    }
  } catch {
    const tempPassword = process.env.ACADEMY_STAFF_TEMP_PASSWORD || ("Masjid@" + randomBytes(6).toString("hex"));
    user = await auth.createUser({
      email: account.email,
      password: tempPassword,
      displayName: account.displayName,
      emailVerified: true,
    });
    createdPasswords.push({ email: account.email, role: account.role, password: tempPassword });
  }

  uidByEmail.set(account.email, user.uid);
  await auth.setCustomUserClaims(user.uid, {
    ...(user.customClaims ?? {}),
    role: account.role,
    approvalStatus: "approved",
    permissions: account.permissions,
  });
  await db.collection("profiles").doc(user.uid).set({
    uid: user.uid,
    displayName: user.displayName || account.displayName,
    email: account.email,
    role: account.role,
    approvalStatus: "approved",
    permissions: account.permissions,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await auth.revokeRefreshTokens(user.uid);
  console.log(`Configured ${account.role}: ${account.email} (${user.uid})`);
}

const mentorUid = uidByEmail.get("masjidinacademy@gmail.com");
const tutorUid = uidByEmail.get("aboobackersidhiq1212@gmail.com");
if (mentorUid && tutorUid) {
  await db.collection("profiles").doc(tutorUid).set({
    mentorUid,
    mentorAssignedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  console.log("Linked tutor aboobackersidhiq1212@gmail.com to mentor masjidinacademy@gmail.com.");
}

const existingCourses = await db.collection("courses").limit(1).get();
if (existingCourses.empty && tutorUid) {
  const courseRef = db.collection("courses").doc();
  await courseRef.set({
    title: "Qur’an & Tajwid Foundations",
    slug: "quran-tajwid-foundations",
    subtitle: "Guided recitation, makharij, and live weekly practice",
    summary: "Learn correct Arabic pronunciation, essential Tajwid rules, and steady daily recitation with tutor feedback.",
    description: "Structured modules with recorded video lessons, downloadable PDF notes, and live interactive sessions.",
    categoryId: "quran-tajwid",
    categoryName: "Qur’an & Tajwid",
    tutorUid,
    mentorUid: mentorUid || null,
    instructorName: "Aboobacker Sidhiq",
    level: "All levels",
    language: "English",
    priceInr: 0,
    accessDurationDays: null,
    scheduleAccess: "Live classes + recorded lessons",
    showOnHomepage: true,
    state: "published",
    publishedAt: Timestamp.now(),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  const modRef = courseRef.collection("modules").doc();
  await modRef.set({ title: "Module 1 · Makharij & Pronunciation", description: "Articulation points and core rules", sortOrder: 0, createdAt: FieldValue.serverTimestamp() });
  await modRef.collection("lessons").add({
    title: "Lesson 1 · Introduction to Tajwid",
    summary: "Overview of recitation etiquette and letter articulation.",
    isPreview: true,
    sortOrder: 0,
    createdAt: FieldValue.serverTimestamp(),
  });
  console.log("Created starter published course linked to tutor & mentor.");
}

if (createdPasswords.length) {
  console.log("\nNew staff accounts created (change passwords after signing in):");
  for (const item of createdPasswords) {
    console.log(`  ${item.role}: ${item.email} | temporary password: ${item.password}`);
  }
}

await app.delete();
