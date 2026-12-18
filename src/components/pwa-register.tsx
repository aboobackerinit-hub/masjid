"use client";

import { useEffect } from "react";

export function PwaRegister() {
  useEffect(() => {
    const closeMenus = (event: Event) => {
      const target = event.target as HTMLElement | null;
      document.querySelectorAll<HTMLDetailsElement>("details.mobile-menu[open], details.home-mobile-menu[open]").forEach((menu) => {
        if (!target || !menu.contains(target) || target.closest("nav a")) {
          menu.removeAttribute("open");
        }
      });
    };
    document.addEventListener("pointerdown", closeMenus);
    document.addEventListener("click", closeMenus);

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    return () => {
      document.removeEventListener("pointerdown", closeMenus);
      document.removeEventListener("click", closeMenus);
    };
  }, []);

  return null;
}
