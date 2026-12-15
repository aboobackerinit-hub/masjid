"use client";

import { useEffect } from "react";

export function HomeScrollMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".home-redesign");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!root || reduceMotion || !("IntersectionObserver" in window)) return;

    const reveals = Array.from(root.querySelectorAll<HTMLElement>("[data-home-reveal]"));
    if (!reveals.length) return;

    root.dataset.homeMotionReady = "true";
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("home-visible");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -28px 0px" });

    reveals.forEach((element, index) => {
      element.style.setProperty("--home-reveal-delay", `${(index % 4) * 75}ms`);
      observer.observe(element);
    });

    return () => {
      observer.disconnect();
      delete root.dataset.homeMotionReady;
    };
  }, []);

  return null;
}
