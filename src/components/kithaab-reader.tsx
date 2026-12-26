"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type KithaabBook = {
  id: string;
  title: string;
  proxyUrl: string;
  audioUrl?: string | null;
  author?: string | null;
  language?: string | null;
  allowDownload?: boolean;
};

type PdfDocLike = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageLike>;
  destroy?: () => Promise<void> | void;
};

type PdfPageLike = {
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (opts: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
    transform?: number[];
  }) => { promise: Promise<void>; cancel: () => void };
  getTextContent: () => Promise<{ items: Array<{ str?: string }> }>;
};

function playPageFlipSound() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const duration = 0.085;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1350;
    filter.Q.value = 0.9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
    source.onended = () => void ctx.close().catch(() => {});
  } catch {
    // ignore audio restrictions
  }
}

function KithaabThumb({ doc, pageNumber, active, onSelect }: {
  doc: PdfDocLike;
  pageNumber: number;
  active: boolean;
  onSelect: (p: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let task: { promise: Promise<void>; cancel: () => void } | null = null;
    (async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;
        const base = page.getViewport({ scale: 1 });
        const scale = 110 / base.width;
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        task = page.render({ canvasContext: ctx, viewport });
        await task.promise;
      } catch {
        // ignore cancel
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, pageNumber]);

  return (
    <button
      type="button"
      className={`kithaab-thumb-item${active ? " active" : ""}`}
      onClick={() => onSelect(pageNumber)}
    >
      <canvas ref={canvasRef} />
      <span>Page {pageNumber}</span>
    </button>
  );
}

function KithaabBookCard({ book }: { book: KithaabBook }) {
  const [pageNum, setPageNum] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [readingDir, setReadingDir] = useState<"rtl" | "ltr">("rtl");
  const [flipAnim, setFlipAnim] = useState<"next" | "prev" | null>(null);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState("");
  const [showThumbs, setShowThumbs] = useState(false);
  const [showAudioPanel, setShowAudioPanel] = useState(Boolean(book.audioUrl));
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [containerWidth, setContainerWidth] = useState(520);
  const [jumpValue, setJumpValue] = useState("1");
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const progressLoadedRef = useRef(false);

  // Read-aloud speech states
  const [speechState, setSpeechState] = useState<"idle" | "speaking" | "paused">("idle");
  const [speechRate, setSpeechRate] = useState(1);
  const [autoFlipOnSpeech, setAutoFlipOnSpeech] = useState(true);
  const [speechNote, setSpeechNote] = useState("");
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState("");

  const cardRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasPrimaryRef = useRef<HTMLCanvasElement | null>(null);
  const canvasSecondaryRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<PdfDocLike | null>(null);
  const touchStartX = useRef<number | null>(null);
  const flipTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keepReadingRef = useRef(false);

  const stopSpeech = useCallback(() => {
    keepReadingRef.current = false;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeechState("idle");
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onFs = () => setIsFullscreen(document.fullscreenElement === cardRef.current);
    document.addEventListener("fullscreenchange", onFs);

    const el = stageRef.current;
    const updateWidth = () => {
      if (stageRef.current) setContainerWidth(stageRef.current.clientWidth);
    };
    updateWidth();
    const ro = typeof ResizeObserver !== "undefined" && el
      ? new ResizeObserver(() => updateWidth())
      : null;
    if (el && ro) ro.observe(el);

    if ("speechSynthesis" in window) {
      const syncVoices = () => setVoices(window.speechSynthesis.getVoices());
      syncVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", syncVoices);
      return () => {
        document.removeEventListener("fullscreenchange", onFs);
        ro?.disconnect();
        window.speechSynthesis.removeEventListener?.("voiceschanged", syncVoices);
      };
    }

    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      ro?.disconnect();
    };
  }, []);

  useEffect(() => {
    return () => {
      stopSpeech();
      if (flipTimeoutRef.current) clearTimeout(flipTimeoutRef.current);
      pdfDocRef.current?.destroy?.();
      pdfDocRef.current = null;
    };
  }, [stopSpeech]);

  useEffect(() => {
    let cancelled = false;
    stopSpeech();
    setLoading(true);
    setError("");
    setTotalPages(0);
    setPageNum(1);
    setSpeechNote("");

    (async () => {
      try {
        const pdfjsLib = await import("pdfjs-dist");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const loadingTask = pdfjsLib.getDocument({
          url: book.proxyUrl,
          withCredentials: true,
          cMapUrl: "/cmaps/",
          cMapPacked: true,
        });
        const doc = (await loadingTask.promise) as unknown as PdfDocLike;
        if (cancelled) {
          await doc.destroy?.();
          return;
        }
        await pdfDocRef.current?.destroy?.();
        pdfDocRef.current = doc;
        setTotalPages(doc.numPages);
        try {
          const pRes = await fetch(`/api/kithaab/progress?bookKey=${encodeURIComponent(book.id)}`);
          if (pRes.ok && !cancelled) {
            const pData = await pRes.json();
            if (Array.isArray(pData.bookmarks)) setBookmarks(pData.bookmarks);
            if (typeof pData.lastPage === "number" && pData.lastPage >= 1 && pData.lastPage <= doc.numPages) {
              setPageNum(pData.lastPage);
              setJumpValue(String(pData.lastPage));
            }
          }
        } catch {
          // ignore
        }
        progressLoadedRef.current = true;
        setLoading(false);
      } catch {
        if (!cancelled) {
          setError("Could not load this PDF in the flipbook viewer.");
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [book.proxyUrl, stopSpeech]);

  // Cover page (Page 1) is single; pages 2+ render as an open 2-page spread when card has width
  const canSpread = totalPages > 1 && (containerWidth >= 430 || isFullscreen);
  const isCoverView = pageNum === 1 || !canSpread;
  const isBackSingle = canSpread && pageNum === totalPages && totalPages % 2 === 0;
  const showTwoPages = !isCoverView && !isBackSingle;
  const pageLeft = pageNum;
  const pageRight = showTwoPages && pageNum + 1 <= totalPages ? pageNum + 1 : null;

  useEffect(() => {
    const doc = pdfDocRef.current;
    if (!doc || loading || totalPages === 0) return;

    let cancelled = false;
    const activeTasks: Array<{ cancel: () => void }> = [];

    async function renderOne(targetPage: number, canvas: HTMLCanvasElement | null) {
      if (!canvas || !doc) return;
      const page = await doc.getPage(targetPage);
      if (cancelled) return;

      const stageW = Math.max(260, containerWidth);
      const stageH = isFullscreen ? Math.max(420, window.innerHeight - 210) : 410;
      const baseViewport = page.getViewport({ scale: 1 });
      const slotW = showTwoPages
        ? Math.max(130, Math.floor((stageW - 66) / 2))
        : Math.max(190, Math.floor(stageW - 60));

      const scaleByWidth = slotW / baseViewport.width;
      const scaleByHeight = stageH / baseViewport.height;
      const fitScale = Math.min(scaleByWidth, scaleByHeight) * zoom;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: Math.max(0.25, fitScale) });

      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const task = page.render({
        canvasContext: ctx,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      activeTasks.push(task);
      await task.promise;
    }

    setRendering(true);
    (async () => {
      try {
        await renderOne(pageLeft, canvasPrimaryRef.current);
        if (pageRight !== null && canvasSecondaryRef.current) {
          await renderOne(pageRight, canvasSecondaryRef.current);
        } else if (canvasSecondaryRef.current) {
          const ctx2 = canvasSecondaryRef.current.getContext("2d");
          ctx2?.clearRect(0, 0, canvasSecondaryRef.current.width, canvasSecondaryRef.current.height);
        }
      } catch (err) {
        if (!cancelled && !(err instanceof Error && err.name === "RenderingCancelledException")) {
          setError("A page could not render cleanly.");
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();

    return () => {
      cancelled = true;
      activeTasks.forEach((task) => {
        try {
          task.cancel();
        } catch {
          // ignore
        }
      });
    };
  }, [pageLeft, pageRight, zoom, loading, totalPages, showTwoPages, readingDir, containerWidth, isFullscreen]);

  const triggerFlip = useCallback((dir: "next" | "prev") => {
    if (soundEnabled) playPageFlipSound();
    setFlipAnim(null);
    requestAnimationFrame(() => {
      setFlipAnim(dir);
      if (flipTimeoutRef.current) clearTimeout(flipTimeoutRef.current);
      flipTimeoutRef.current = setTimeout(() => setFlipAnim(null), 420);
    });
  }, [soundEnabled]);

  const goToSpreadPage = useCallback((rawTarget: number, anim?: "next" | "prev") => {
    if (!totalPages) return;
    let target = Math.max(1, Math.min(totalPages, rawTarget));
    if (canSpread && target > 1) {
      const isBack = target === totalPages && totalPages % 2 === 0;
      if (!isBack && target % 2 === 1) target -= 1;
    }
    if (target === pageNum) return;
    if (anim) triggerFlip(anim);
    setPageNum(target);
    setJumpValue(String(target));
    setSpeechNote("");
  }, [canSpread, pageNum, totalPages, triggerFlip]);

  const goNextPage = useCallback(() => {
    if (pageNum >= totalPages) return false;
    const nextTarget = pageNum === 1
      ? 2
      : canSpread
        ? Math.min(totalPages, pageNum + 2)
        : Math.min(totalPages, pageNum + 1);
    goToSpreadPage(nextTarget, "next");
    return true;
  }, [canSpread, pageNum, totalPages, goToSpreadPage]);

  const goPrevPage = useCallback(() => {
    if (pageNum <= 1) return false;
    const prevTarget = pageNum === 2
      ? 1
      : canSpread
        ? Math.max(1, pageNum - 2)
        : Math.max(1, pageNum - 1);
    goToSpreadPage(prevTarget, "prev");
    return true;
  }, [canSpread, pageNum, goToSpreadPage]);

  const goFirstPage = () => goToSpreadPage(1, "prev");
  const goLastPage = () => {
    if (!totalPages) return;
    const target = !canSpread
      ? totalPages
      : totalPages % 2 === 0
        ? totalPages
        : totalPages - 1;
    goToSpreadPage(target, "next");
  };

  const speakPages = useCallback(async (startPage: number) => {
    const doc = pdfDocRef.current;
    if (!doc || typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSpeechNote("Voice reading is unavailable in this browser.");
      return;
    }
    setSpeechNote("");
    try {
      const p1 = await doc.getPage(startPage);
      const t1 = await p1.getTextContent();
      let combinedText = t1.items.map((item) => item.str ?? "").join(" ").replace(/\s+/g, " ").trim();
      if (showTwoPages && startPage + 1 <= doc.numPages) {
        const p2 = await doc.getPage(startPage + 1);
        const t2 = await p2.getTextContent();
        const text2 = t2.items.map((item) => item.str ?? "").join(" ").replace(/\s+/g, " ").trim();
        if (text2) combinedText = combinedText ? `${combinedText}. ${text2}` : text2;
      }

      if (!combinedText) {
        keepReadingRef.current = false;
        setSpeechState("idle");
        setSpeechNote("Scanned Kithaab page — use the attached Audio player or flip pages manually.");
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(combinedText);
      utterance.rate = speechRate;
      const hasArabic = /[\u0600-\u06FF]/.test(combinedText);
      const chosenVoice = selectedVoiceUri
        ? voices.find((v) => v.voiceURI === selectedVoiceUri)
        : hasArabic
          ? voices.find((v) => v.lang.toLowerCase().startsWith("ar"))
          : voices.find((v) => v.lang.toLowerCase().startsWith("en"));

      if (chosenVoice) {
        utterance.voice = chosenVoice;
        utterance.lang = chosenVoice.lang;
      } else if (hasArabic) {
        utterance.lang = "ar-SA";
      }

      utterance.onend = () => {
        if (!keepReadingRef.current) {
          setSpeechState("idle");
          return;
        }
        const nextStart = startPage === 1 ? 2 : startPage + (showTwoPages ? 2 : 1);
        if (autoFlipOnSpeech && nextStart <= doc.numPages) {
          triggerFlip("next");
          setPageNum(nextStart);
          void speakPages(nextStart);
        } else {
          keepReadingRef.current = false;
          setSpeechState("idle");
        }
      };
      utterance.onerror = () => {
        keepReadingRef.current = false;
        setSpeechState("idle");
      };

      setSpeechState("speaking");
      window.speechSynthesis.speak(utterance);
    } catch {
      keepReadingRef.current = false;
      setSpeechState("idle");
      setSpeechNote("Could not read text from this page.");
    }
  }, [autoFlipOnSpeech, selectedVoiceUri, showTwoPages, speechRate, triggerFlip, voices]);

  const handleListenToggle = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speechState === "speaking") {
      window.speechSynthesis.pause();
      setSpeechState("paused");
      return;
    }
    if (speechState === "paused") {
      window.speechSynthesis.resume();
      setSpeechState("speaking");
      return;
    }
    keepReadingRef.current = true;
    void speakPages(pageNum);
  };

  const toggleFullscreen = async () => {
    const el = cardRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      await document.exitFullscreen().catch(() => {});
    } else {
      await el.requestFullscreen?.().catch(() => {});
    }
  };

  const displayedPages = readingDir === "rtl" && pageRight !== null
    ? [
        { num: pageRight, ref: canvasSecondaryRef, side: "left" as const },
        { num: pageLeft, ref: canvasPrimaryRef, side: "right" as const },
      ]
    : [
        { num: pageLeft, ref: canvasPrimaryRef, side: "left" as const },
        ...(pageRight !== null ? [{ num: pageRight, ref: canvasSecondaryRef, side: "right" as const }] : []),
      ];

  const onLeftBtn = () => (readingDir === "rtl" ? goNextPage() : goPrevPage());
  const onLeftEndBtn = () => (readingDir === "rtl" ? goLastPage() : goFirstPage());
  const onRightBtn = () => (readingDir === "rtl" ? goPrevPage() : goNextPage());
  const onRightEndBtn = () => (readingDir === "rtl" ? goFirstPage() : goLastPage());

  const syncReadingProgress = useCallback((nextPage: number, nextBookmarks: number[]) => {
    if (!progressLoadedRef.current || totalPages <= 0) return;
    void fetch("/api/kithaab/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bookKey: book.id,
        title: book.title,
        lastPage: nextPage,
        totalPages,
        bookmarks: nextBookmarks,
      }),
    }).catch(() => {});
  }, [book.id, book.title, totalPages]);

  const isBookmarked = bookmarks.includes(pageLeft) || (pageRight !== null && bookmarks.includes(pageRight));
  const toggleBookmark = useCallback(() => {
    const target = pageLeft;
    setBookmarks((prev) => {
      const next = prev.includes(target) ? prev.filter((p) => p !== target) : [...prev, target].sort((a, b) => a - b);
      syncReadingProgress(pageLeft, next);
      return next;
    });
  }, [pageLeft, syncReadingProgress]);

  useEffect(() => {
    if (!loading && totalPages > 0 && progressLoadedRef.current) {
      const t = setTimeout(() => syncReadingProgress(pageNum, bookmarks), 800);
      return () => clearTimeout(t);
    }
  }, [pageNum, bookmarks, loading, totalPages, syncReadingProgress]);

  return (
    <article className={`kithaab-card${isFullscreen ? " is-fullscreen" : ""}`} ref={cardRef}>
      <div className="kithaab-card-head">
        <div>
          <strong>{book.title}</strong>
          <small>
            {totalPages ? `${pageRight ? `Pages ${pageLeft}-${pageRight}` : `Page ${pageLeft}`} of ${totalPages}` : "Opening book…"}
            {book.author ? ` · ${book.author}` : ""}
            {book.language ? ` · ${book.language}` : ""}
          </small>
        </div>
        <div className="kithaab-head-actions">
          <button
            type="button"
            className="kithaab-chip-btn"
            onClick={toggleBookmark}
            title={isBookmarked ? "Remove bookmark" : "Bookmark this page"}
          >
            {isBookmarked ? "★ Saved" : "☆ Bookmark"}
          </button>
          <button
            type="button"
            className="kithaab-chip-btn"
            onClick={() => setReadingDir((d) => (d === "rtl" ? "ltr" : "rtl"))}
            title="Switch Right-to-Left (Arabic Kithaab) or Left-to-Right"
          >
            {readingDir === "rtl" ? "RTL" : "LTR"}
          </button>
          {book.allowDownload !== false ? (
            <a className="kithaab-chip-btn" href={book.proxyUrl} target="_blank" rel="noopener noreferrer">
              PDF ↗
            </a>
          ) : (
            <span className="kithaab-chip-btn" title="Protected view-only library book">View Only</span>
          )}
        </div>
      </div>
      {bookmarks.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "6px 14px", background: "#f4faf6", borderBottom: "1px solid #e1efe5", fontSize: 11 }}>
          <strong style={{ color: "#173b2b" }}>Bookmarks:</strong>
          {bookmarks.map((bm) => (
            <button
              key={bm}
              type="button"
              className="kithaab-chip-btn"
              onClick={() => goToSpreadPage(bm, bm > pageNum ? "next" : "prev")}
            >
              p.{bm}
            </button>
          ))}
        </div>
      )}

      <div
        className="kithaab-book-stage"
        ref={stageRef}
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const startX = touchStartX.current;
          const endX = e.changedTouches[0]?.clientX ?? null;
          if (startX !== null && endX !== null) {
            const diff = startX - endX;
            if (Math.abs(diff) > 40) {
              if (readingDir === "rtl") {
                if (diff > 0) goPrevPage();
                else goNextPage();
              } else {
                if (diff > 0) goNextPage();
                else goPrevPage();
              }
            }
          }
          touchStartX.current = null;
        }}
      >
        {loading && <div className="kithaab-loading">Loading Kithaab pages…</div>}

        {error ? (
          <div className="kithaab-error-box">
            <p>{error}</p>
            <a className="button button-primary button-xs" href={book.proxyUrl} target="_blank" rel="noopener noreferrer">Open PDF ↗</a>
          </div>
        ) : (
          <div className={`kithaab-book-spread${flipAnim ? ` flip-${flipAnim}` : ""}${showTwoPages ? " spread" : " single"}`}>
            <div className="kithaab-pages-wrap">
              {displayedPages.map((slot) => (
                <div
                  className={`kithaab-page-leaf leaf-${slot.side}`}
                  key={slot.side}
                  onClick={() => (slot.side === "left" ? onLeftBtn() : onRightBtn())}
                >
                  <canvas ref={slot.ref} className="kithaab-canvas" />
                  <span className="kithaab-page-badge">{slot.num}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {rendering && !loading && <span className="kithaab-rendering-pill">Turning…</span>}

        <div className="kithaab-stage-watermark">
          <span>م</span>
          <small>MASJID ACADEMY</small>
        </div>

        <div className="kithaab-float-dock" role="toolbar" aria-label={`Controls for ${book.title}`}>
          <button type="button" onClick={onLeftEndBtn} title={readingDir === "rtl" ? "Last page" : "First page"} aria-label={readingDir === "rtl" ? "Last page" : "First page"}>«</button>
          <button type="button" onClick={onLeftBtn} title={readingDir === "rtl" ? "Next page" : "Previous page"} aria-label={readingDir === "rtl" ? "Next page" : "Previous page"}>‹</button>
          <button type="button" onClick={onRightBtn} title={readingDir === "rtl" ? "Previous page" : "Next page"} aria-label={readingDir === "rtl" ? "Previous page" : "Next page"}>›</button>
          <button type="button" onClick={onRightEndBtn} title={readingDir === "rtl" ? "First page" : "Last page"} aria-label={readingDir === "rtl" ? "First page" : "Last page"}>»</button>
          <span className="kithaab-dock-sep" aria-hidden="true" />
          <button type="button" className={showThumbs ? "is-active" : ""} onClick={() => setShowThumbs((v) => !v)} title="All pages grid" aria-label="Toggle page thumbnails">⊞</button>
          <button type="button" onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))} title="Zoom out" aria-label="Zoom out">－</button>
          <button type="button" onClick={toggleFullscreen} className={isFullscreen ? "is-active" : ""} title="Fullscreen" aria-label="Toggle fullscreen">⛶</button>
          <button type="button" onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))} title="Zoom in" aria-label="Zoom in">＋</button>
          <button
            type="button"
            className={showAudioPanel || soundEnabled ? "is-active" : ""}
            onClick={() => {
              setShowAudioPanel((prev) => !prev);
              setSoundEnabled(true);
            }}
            title="Audio & Read Aloud"
            aria-label="Toggle audio & listen controls"
          >
            {soundEnabled ? "🔊" : "🔇"}
          </button>
        </div>
      </div>

      {showThumbs && pdfDocRef.current && totalPages > 0 && (() => {
        const startThumb = Math.max(1, pageNum - 8);
        const endThumb = Math.min(totalPages, Math.max(startThumb + 23, pageNum + 15));
        const thumbPages = Array.from({ length: endThumb - startThumb + 1 }, (_, i) => startThumb + i);
        return (
          <div className="kithaab-thumbs-wrap">
            <form
              className="kithaab-thumbs-jump"
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Number(jumpValue);
                if (Number.isFinite(parsed)) {
                  const target = Math.max(1, Math.min(totalPages, Math.floor(parsed)));
                  goToSpreadPage(target, target > pageNum ? "next" : "prev");
                  setShowThumbs(false);
                }
              }}
            >
              <span>Go to page</span>
              <input
                type="number"
                min={1}
                max={totalPages}
                value={jumpValue}
                onChange={(e) => setJumpValue(e.target.value)}
                aria-label="Go to page number"
              />
              <span>/ {totalPages}</span>
              <button type="submit" className="button button-primary button-xs">Go</button>
            </form>
            <div className="kithaab-thumbs-drawer">
              {thumbPages.map((p) => (
                <KithaabThumb
                  key={p}
                  doc={pdfDocRef.current!}
                  pageNumber={p}
                  active={p === pageLeft || p === pageRight}
                  onSelect={(selected) => {
                    goToSpreadPage(selected, selected > pageNum ? "next" : "prev");
                    setShowThumbs(false);
                  }}
                />
              ))}
            </div>
          </div>
        );
      })()}

      {showAudioPanel && (
        <div className="kithaab-audio-drawer">
          {book.audioUrl && (
            <div className="kithaab-attached-audio">
              <span>▶ {book.title} Audio</span>
              <audio controls preload="metadata" src={book.audioUrl} />
            </div>
          )}
          <div className="kithaab-listen-group">
            <button
              type="button"
              className={`button button-xs ${speechState === "speaking" ? "button-primary" : "button-outline"}`}
              onClick={handleListenToggle}
              disabled={loading || totalPages === 0}
            >
              {speechState === "speaking" ? "⏸ Pause" : speechState === "paused" ? "▶ Resume" : "🔊 Listen Page"}
            </button>
            {speechState !== "idle" && (
              <button type="button" className="button button-outline button-xs" onClick={stopSpeech}>⏹ Stop</button>
            )}
            <select aria-label="Reading speed" value={speechRate} onChange={(e) => setSpeechRate(Number(e.target.value))} className="kithaab-select">
              <option value={0.8}>0.8x</option>
              <option value={1}>1.0x</option>
              <option value={1.25}>1.25x</option>
            </select>
            {voices.length > 0 && (
              <select aria-label="Voice" value={selectedVoiceUri} onChange={(e) => setSelectedVoiceUri(e.target.value)} className="kithaab-select kithaab-voice-select">
                <option value="">Auto Voice</option>
                {voices.slice(0, 20).map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} ({voice.lang})</option>
                ))}
              </select>
            )}
            <label className="kithaab-autoflip-check">
              <input type="checkbox" checked={autoFlipOnSpeech} onChange={(e) => setAutoFlipOnSpeech(e.target.checked)} />
              Auto-flip
            </label>
            <button
              type="button"
              className="kithaab-chip-btn"
              onClick={() => setSoundEnabled((s) => !s)}
            >
              Flip Sound: {soundEnabled ? "On" : "Off"}
            </button>
          </div>
          {speechNote && <p className="kithaab-speech-note">{speechNote}</p>}
        </div>
      )}
    </article>
  );
}

export function KithaabReader({
  books,
}: {
  books: KithaabBook[];
  courseTitle: string;
}) {
  const [search, setSearch] = useState("");
  const [langFilter, setLangFilter] = useState("all");

  if (!books.length) return null;

  const languages = Array.from(new Set(books.map((b) => b.language?.trim()).filter(Boolean))) as string[];
  const filtered = books.filter((b) => {
    const matchesLang = langFilter === "all" || (b.language ?? "").toLowerCase() === langFilter.toLowerCase();
    const matchesText = !search.trim()
      || `${b.title} ${b.author ?? ""} ${b.language ?? ""}`.toLowerCase().includes(search.trim().toLowerCase());
    return matchesLang && matchesText;
  });

  return (
    <div>
      {books.length > 1 && (
        <div className="manager-inline-action" style={{ marginBottom: 14, flexWrap: "wrap" }}>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search book title or author…"
            aria-label="Search Kithaab books"
            style={{ minHeight: 38, padding: "6px 12px", borderRadius: 8, border: "1px solid #cbe0d0", fontSize: 13, minWidth: 220 }}
          />
          {languages.length > 0 && (
            <select
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
              aria-label="Filter books by language"
              style={{ minHeight: 38, padding: "6px 10px", borderRadius: 8, border: "1px solid #cbe0d0", fontSize: 13 }}
            >
              <option value="all">All Languages</option>
              {languages.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          )}
        </div>
      )}
      <div className={`kithaab-cards-grid${filtered.length === 1 ? " single-book" : ""}`}>
        {filtered.map((book) => (
          <KithaabBookCard book={book} key={book.id} />
        ))}
      </div>
    </div>
  );
}
