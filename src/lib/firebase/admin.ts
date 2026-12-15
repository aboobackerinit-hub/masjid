import "server-only";

import { applicationDefault, cert, getApp, getApps, initializeApp, type ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

let firebaseAdminReady = false;

export function isFirebaseAdminConfigured() {
  return Boolean((process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_APPLICATION_CREDENTIALS) && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
}

export function getFirebaseAdmin() {
  if (!isFirebaseAdminConfigured()) throw new Error("Firebase Admin is not configured. Add the Firebase service account JSON on the server.");
  if (!getApps().length) {
    if (process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON) {
      let serviceAccount: ServiceAccount;
      try {
        serviceAccount = JSON.parse(process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON) as ServiceAccount;
      } catch {
        throw new Error("FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON must contain valid service account JSON.");
      }
      initializeApp({ credential: cert(serviceAccount), projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID });
    } else {
      initializeApp({ credential: applicationDefault(), projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID });
    }
  }
  firebaseAdminReady = true;
  return { app: getApp(), auth: getAuth(), db: getFirestore() };
}

export function firebaseAdminIsReady() {
  return firebaseAdminReady;
}
