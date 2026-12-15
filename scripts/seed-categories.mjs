import { cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const serviceAccountJson = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
if (!serviceAccountJson || !projectId) {
  console.error("Set FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON and NEXT_PUBLIC_FIREBASE_PROJECT_ID first.");
  process.exit(1);
}
const app = initializeApp({ credential: cert(JSON.parse(serviceAccountJson)), projectId });
const db = getFirestore(app);
const categories = [
  ["quran-tajwid", "Qur’an & Tajwid"],
  ["arabic-language", "Arabic Language"],
  ["islamic-studies", "Islamic Studies"],
  ["faith-character", "Faith & Character"],
  ["general-studies", "General Studies"],
  ["spoken-english", "Spoken English"],
  ["german", "German"],
];
const batch = db.batch();
for (const [slug, name] of categories) {
  batch.set(db.collection("categories").doc(slug), { name, slug, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}
await batch.commit();
console.log("Seeded " + categories.length + " course categories for " + projectId + ".");
await app.delete();
