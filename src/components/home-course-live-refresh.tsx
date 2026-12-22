"use client";

import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getFirebaseClient } from "@/lib/firebase/client";

export function HomeCourseLiveRefresh() {
  const router = useRouter();

  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshSoon = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => router.refresh(), 150);
    };
    let stopCourses = () => {};
    let stopAnnouncements = () => {};
    let stopBanners = () => {};
    try {
      const { db } = getFirebaseClient();
      stopCourses = onSnapshot(query(collection(db, "courses"), where("state", "==", "published"), where("showOnHomepage", "==", true)), refreshSoon, () => {});
      stopAnnouncements = onSnapshot(query(collection(db, "announcements"), where("isPublished", "==", true)), refreshSoon, () => {});
      stopBanners = onSnapshot(query(collection(db, "banners"), where("isActive", "==", true)), refreshSoon, () => {});
      const refreshOnFocus = () => { if (document.visibilityState === "visible") refreshSoon(); };
      document.addEventListener("visibilitychange", refreshOnFocus);
      return () => {
        if (refreshTimer) clearTimeout(refreshTimer);
        document.removeEventListener("visibilitychange", refreshOnFocus);
        stopCourses();
        stopAnnouncements();
        stopBanners();
      };
    } catch {
      return () => { if (refreshTimer) clearTimeout(refreshTimer); };
    }
  }, [router]);

  return null;
}
