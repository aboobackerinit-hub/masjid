"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
  const count = banners.length;
  const [trackIndex, setTrackIndex] = useState(count > 1 ? 1 : 0);
  const [isInstant, setIsInstant] = useState(false);
  const [touchPaused, setTouchPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const realIndex = count <= 1
    ? 0
    : trackIndex <= 0
      ? count - 1
      : trackIndex >= count + 1
        ? 0
        : trackIndex - 1;

  const snapEdgeIfNeeded = useCallback((idx: number) => {
    if (count <= 1) return;
    if (idx <= 0) {
      setIsInstant(true);
      setTrackIndex(count);
    } else if (idx >= count + 1) {
      setIsInstant(true);
      setTrackIndex(1);
    }
  }, [count]);

  useEffect(() => {
    setIsInstant(true);
    setTrackIndex(count > 1 ? 1 : 0);
  }, [count]);

  useEffect(() => {
    if (!isInstant) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setIsInstant(false));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [isInstant]);

  useEffect(() => {
    if (count <= 1) return;
    if (trackIndex <= 0 || trackIndex >= count + 1) {
      const fallback = setTimeout(() => snapEdgeIfNeeded(trackIndex), 820);
      return () => clearTimeout(fallback);
    }
  }, [count, trackIndex, snapEdgeIfNeeded]);

  useEffect(() => {
    if (count <= 1 || touchPaused) return;
    const timer = setInterval(() => {
      setIsInstant(false);
      setTrackIndex((prev) => (prev <= 0 ? count - 1 : prev - 1));
    }, 3400);
    return () => clearInterval(timer);
  }, [count, touchPaused]);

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

  const goLeftToRight = () => {
    if (count <= 1) return;
    setIsInstant(false);
    setTrackIndex((prev) => (prev <= 0 ? count - 1 : prev - 1));
  };

  const goRightToLeft = () => {
    if (count <= 1) return;
    setIsInstant(false);
    setTrackIndex((prev) => (prev >= count + 1 ? 2 : prev + 1));
  };

  const trackSlides = count > 1
    ? [
        { banner: banners[count - 1], key: `${banners[count - 1].id}-clone-prev` },
        ...banners.map((banner) => ({ banner, key: banner.id })),
        { banner: banners[0], key: `${banners[0].id}-clone-next` },
      ]
    : [{ banner: banners[0], key: banners[0].id }];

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
      onTouchStart={(event) => {
        setTouchPaused(true);
        touchStartX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const startX = touchStartX.current;
        const endX = event.changedTouches[0]?.clientX ?? null;
        if (startX !== null && endX !== null && count > 1) {
          const diff = startX - endX;
          if (diff > 40) goRightToLeft();
          else if (diff < -40) goLeftToRight();
        }
        touchStartX.current = null;
        setTouchPaused(false);
      }}
    >
      <div className="home-container">
        <div className="home-banner-viewport">
          <div
            className="home-banner-track"
            onTransitionEnd={(event) => {
              if (event.target === event.currentTarget && event.propertyName === "transform") {
                snapEdgeIfNeeded(trackIndex);
              }
            }}
            style={{
              transform: count > 1 ? `translateX(-${trackIndex * 100}%)` : "none",
              transition: !isInstant && count > 1 ? "transform .75s cubic-bezier(.22,.61,.36,1)" : "none",
            }}
          >
            {trackSlides.map(({ banner, key }) => (
              <article className="home-banner-slide" key={key}>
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
                onClick={goLeftToRight}
                aria-label="Previous banner"
              >
                ‹
              </button>
              <button
                type="button"
                className="home-banner-arrow home-banner-next"
                onClick={goRightToLeft}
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
                    aria-selected={idx === realIndex}
                    aria-label={`View banner ${idx + 1}: ${banner.title}`}
                    className={`home-banner-dot${idx === realIndex ? " active" : ""}`}
                    onClick={() => {
                      setIsInstant(false);
                      setTrackIndex(idx + 1);
                    }}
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
