"use client";

import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { getFirebaseClient } from "@/lib/firebase/client";

export function HomeCourseLiveRefresh() {
  const router = useRouter();

  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let lastRefreshAt = Date.now();
    const refreshSoon = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        lastRefreshAt = Date.now();
        router.refresh();
      }, 250);
    };
    let stopCourses = () => {};
    let stopAnnouncements = () => {};
    let stopBanners = () => {};
    let coursesInitial = true;
    let announcementsInitial = true;
    let bannersInitial = true;

    try {
      const { db } = getFirebaseClient();
      stopCourses = onSnapshot(
        query(collection(db, "courses"), where("state", "==", "published"), where("showOnHomepage", "==", true)),
        () => {
          if (coursesInitial) { coursesInitial = false; return; }
          refreshSoon();
        },
        () => {},
      );
      stopAnnouncements = onSnapshot(
        query(collection(db, "announcements"), where("isPublished", "==", true)),
        () => {
          if (announcementsInitial) { announcementsInitial = false; return; }
          refreshSoon();
        },
        () => {},
      );
      stopBanners = onSnapshot(
        query(collection(db, "banners"), where("isActive", "==", true)),
        () => {
          if (bannersInitial) { bannersInitial = false; return; }
          refreshSoon();
        },
        () => {},
      );
      const refreshOnFocus = () => {
        if (document.visibilityState === "visible" && Date.now() - lastRefreshAt > 45000) {
          refreshSoon();
        }
      };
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
