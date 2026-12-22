"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Banner } from "@/lib/courses";

type AnnouncementItem = {
  id: string;
  title: string;
  body: string;
  kind: string;
  starts_at: string | null;
  meeting_url: string | null;
};

export function HomeBannerCarousel({
  banners,
  announcements,
}: {
  banners: Banner[];
  announcements: AnnouncementItem[];
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const count = banners.length;
  const currentIndex = count > 0 ? index % count : 0;

  useEffect(() => {
    if (count <= 1 || paused) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % count);
    }, 5200);
    return () => clearInterval(timer);
  }, [count, paused]);

  if (count === 0) {
    if (!announcements.length) return null;
    return (
      <section className="home-announcements" aria-label="Academy announcements">
        <div className="home-container home-announcement-list">
          {announcements.map((item) => (
            <article className="home-announcement" key={item.id}>
              <span className="home-announcement-icon" aria-hidden="true">
                {item.kind === "live_class" ? "◉" : "✳"}
              </span>
              <div>
                <span className="home-announcement-kind">
                  {item.kind === "live_class" ? "Live class" : "Academy update"}
                </span>
                <h2>{item.title}</h2>
                <p>{item.body}</p>
                {item.kind === "live_class" && item.starts_at && (
                  <time dateTime={item.starts_at}>
                    {new Date(item.starts_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                  </time>
                )}
              </div>
              {item.kind === "live_class" && item.meeting_url && (
                <a className="home-text-link" href={item.meeting_url} target="_blank" rel="noreferrer">
                  Join class <span aria-hidden="true">↗</span>
                </a>
              )}
            </article>
          ))}
        </div>
      </section>
    );
  }

  const goPrev = () => setIndex((prev) => (prev - 1 + count) % count);
  const goNext = () => setIndex((prev) => (prev + 1) % count);

  const renderCta = (banner: Banner) => {
    if (!banner.destination_url) return null;
    const label = banner.button_text || "Learn more";
    if (banner.destination_url.startsWith("/")) {
      return (
        <Link className="home-button home-button-green banner-cta-btn" href={banner.destination_url}>
          {label} <span aria-hidden="true">↗</span>
        </Link>
      );
    }
    return (
      <a className="home-button home-button-green banner-cta-btn" href={banner.destination_url} target="_blank" rel="noopener noreferrer">
        {label} <span aria-hidden="true">↗</span>
      </a>
    );
  };

  return (
    <section
      className="home-banner-section"
      aria-label="Academy highlights"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(event) => {
        setPaused(true);
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const startX = touchStartX.current;
        const endX = event.changedTouches[0]?.clientX ?? null;
        if (startX !== null && endX !== null && count > 1) {
          const diff = startX - endX;
          if (diff > 40) goNext();
          else if (diff < -40) goPrev();
        }
        touchStartX.current = null;
        setPaused(false);
      }}
    >
      <div className="home-container">
        <div className="home-banner-viewport">
          <div
            className="home-banner-track"
            style={{
              transform: count > 1 ? `translateX(-${currentIndex * 100}%)` : "none",
              transition: count > 1 ? "transform .55s cubic-bezier(.22,.61,.36,1)" : "none",
            }}
          >
            {banners.map((banner) => (
              <article className="home-banner-slide" key={banner.id}>
                <img className="home-banner-img" src={banner.image_url} alt={banner.title} />
                <div className="home-banner-overlay" />
                <div className="home-banner-content">
                  <span className="home-banner-kicker">MASJID ACADEMY · FEATURED</span>
                  <h2>{banner.title}</h2>
                  {banner.description && <p>{banner.description}</p>}
                  {renderCta(banner)}
                </div>
              </article>
            ))}
          </div>

          {count > 1 && (
            <>
              <button
                type="button"
                className="home-banner-arrow home-banner-prev"
                onClick={goPrev}
                aria-label="Previous banner"
              >
                ‹
              </button>
              <button
                type="button"
                className="home-banner-arrow home-banner-next"
                onClick={goNext}
                aria-label="Next banner"
              >
                ›
              </button>
              <div className="home-banner-dots" role="tablist" aria-label="Banner slides">
                {banners.map((banner, idx) => (
                  <button
                    key={banner.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === currentIndex}
                    aria-label={`View banner ${idx + 1}: ${banner.title}`}
                    className={`home-banner-dot${idx === currentIndex ? " active" : ""}`}
                    onClick={() => setIndex(idx)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
