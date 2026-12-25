"use client";

import { useState, type ChangeEvent } from "react";
import type { CourseKithaabBook } from "@/lib/courses";

export function CourseKithaabEditor({ defaultBooks = [] }: { defaultBooks?: CourseKithaabBook[] }) {
  const [books, setBooks] = useState<CourseKithaabBook[]>(defaultBooks);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function uploadAsset(file: File, kind: "pdf" | "audio") {
    const signRes = await fetch("/api/uploads/sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind }),
    });
    const signData = await signRes.json();
    if (!signRes.ok) {
      throw new Error(signData.error ?? "Could not authorize upload.");
    }

    const body = new FormData();
    body.append("file", file);
    body.append("folder", signData.folder);
    body.append("timestamp", String(signData.timestamp));
    body.append("api_key", signData.apiKey);
    body.append("signature", signData.signature);

    const uploadRes = await fetch(signData.uploadUrl, { method: "POST", body });
    const uploadData = await uploadRes.json();
    if (!uploadRes.ok || !uploadData.secure_url) {
      throw new Error(uploadData?.error?.message ?? "Cloudinary upload failed.");
    }
    return String(uploadData.secure_url);
  }

  function makeBookId() {
    return `kb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function addEmptyBook() {
    setBooks((prev) => [...prev, { id: makeBookId(), title: "", pdfUrl: "", audioUrl: null }]);
  }

  function updateBook(idx: number, field: keyof CourseKithaabBook, value: string) {
    setBooks((prev) => prev.map((item, i) => (i === idx ? { ...item, [field]: value || (field === "audioUrl" ? null : "") } : item)));
  }

  function removeBook(idx: number) {
    setBooks((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleMultiPdfUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    setError("");
    setUploadingKey("batch");
    try {
      const added: CourseKithaabBook[] = [];
      for (const file of files) {
        if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
          throw new Error(`Unsupported file (${file.name}). Only PDF files are allowed.`);
        }
        if (file.size > 10 * 1024 * 1024) {
          throw new Error(`${file.name} exceeds 10 MB direct upload limit. Paste an HTTPS / Google Drive link in a PDF row instead.`);
        }
        const uploadedUrl = await uploadAsset(file, "pdf");
        const cleanTitle = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 120) || "Course Kithaab";
        added.push({ id: makeBookId(), title: cleanTitle, pdfUrl: uploadedUrl, audioUrl: null });
      }
      setBooks((prev) => [...prev, ...added]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload PDFs.");
    } finally {
      setUploadingKey(null);
      event.target.value = "";
    }
  }

  async function handleRowPdfUpload(idx: number, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a valid PDF file (.pdf).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Direct PDF upload supports up to 10 MB. Paste an HTTPS link for larger files.");
      return;
    }
    setError("");
    setUploadingKey(`pdf-${idx}`);
    try {
      const uploadedUrl = await uploadAsset(file, "pdf");
      setBooks((prev) => prev.map((item, i) => {
        if (i !== idx) return item;
        const cleanTitle = item.title.trim() || file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 120);
        return { ...item, title: cleanTitle, pdfUrl: uploadedUrl };
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "PDF upload failed.");
    } finally {
      setUploadingKey(null);
      event.target.value = "";
    }
  }

  async function handleRowAudioUpload(idx: number, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("audio/") && !/\.(mp3|m4a|wav|ogg|aac|webm)$/i.test(file.name)) {
      setError("Please select an audio file (MP3, M4A, WAV, OGG).");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError("Audio file must be 25 MB or smaller.");
      return;
    }
    setError("");
    setUploadingKey(`audio-${idx}`);
    try {
      const uploadedUrl = await uploadAsset(file, "audio");
      updateBook(idx, "audioUrl", uploadedUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Audio upload failed.");
    } finally {
      setUploadingKey(null);
      event.target.value = "";
    }
  }

  return (
    <div className="manager-form-wide pricing-editor-box">
      <input type="hidden" name="kithaabBooksJson" value={JSON.stringify(books)} />
      <div className="pricing-editor-head">
        <div>
          <strong>Additional Course Kithaab PDFs (Add Multiple Books)</strong>
          <small>Upload one or more PDF books (plus optional audio) directly to this course so enrolled students &amp; tutors can open, flip, and read them.</small>
        </div>
        <div className="manager-inline-action">
          <label className="button button-primary button-xs" style={{ cursor: "pointer" }}>
            {uploadingKey === "batch" ? "Uploading PDFs…" : "+ Upload multiple PDFs"}
            <input
              type="file"
              multiple
              accept=".pdf,application/pdf"
              onChange={handleMultiPdfUpload}
              disabled={uploadingKey !== null}
              style={{ display: "none" }}
            />
          </label>
          <button type="button" className="button button-outline button-xs" onClick={addEmptyBook}>
            + Add URL row
          </button>
        </div>
      </div>

      {error && <small className="banner-upload-error">{error}</small>}

      {books.length > 0 && (
        <div className="kithaab-editor-list">
          {books.map((book, idx) => (
            <div className="kithaab-editor-row" key={book.id}>
              <div className="kithaab-editor-row-grid">
                <label>
                  Book Title
                  <input
                    type="text"
                    maxLength={140}
                    value={book.title}
                    onChange={(e) => updateBook(idx, "title", e.target.value)}
                    placeholder={`Kithaab ${idx + 1} (e.g. Juz Amma / Al-Asasa)`}
                  />
                </label>
                <label>
                  PDF URL (HTTPS)
                  <input
                    type="url"
                    maxLength={1000}
                    value={book.pdfUrl}
                    onChange={(e) => updateBook(idx, "pdfUrl", e.target.value)}
                    placeholder="https://.../book.pdf"
                  />
                </label>
                <label>
                  Audio URL (optional · MP3/M4A)
                  <input
                    type="url"
                    maxLength={1000}
                    value={book.audioUrl ?? ""}
                    onChange={(e) => updateBook(idx, "audioUrl", e.target.value)}
                    placeholder="https://.../audio.mp3"
                  />
                </label>
              </div>
              <div className="kithaab-editor-row-actions">
                <label className="media-chip" style={{ cursor: "pointer" }}>
                  {uploadingKey === `pdf-${idx}` ? "Uploading PDF…" : "Upload PDF"}
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(e) => handleRowPdfUpload(idx, e)}
                    disabled={uploadingKey !== null}
                    style={{ display: "none" }}
                  />
                </label>
                <label className="media-chip" style={{ cursor: "pointer" }}>
                  {uploadingKey === `audio-${idx}` ? "Uploading Audio…" : "Upload Audio"}
                  <input
                    type="file"
                    accept="audio/*,.mp3,.m4a,.wav,.ogg"
                    onChange={(e) => handleRowAudioUpload(idx, e)}
                    disabled={uploadingKey !== null}
                    style={{ display: "none" }}
                  />
                </label>
                <button
                  type="button"
                  className="button button-outline button-xs"
                  onClick={() => removeBook(idx)}
                  aria-label="Remove book"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
