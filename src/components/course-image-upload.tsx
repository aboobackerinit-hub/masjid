"use client";

import { useState, type ChangeEvent } from "react";

export function CourseImageUpload({ defaultUrl }: { defaultUrl?: string | null }) {
  const [url, setUrl] = useState(defaultUrl ?? "");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    const body = new FormData();
    body.append("file", file);
    body.append("folder", "courses");
    try {
      const res = await fetch("/api/uploads/image", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Upload failed.");
      } else if (data.imageUrl) {
        setUrl(String(data.imageUrl));
      }
    } catch {
      setError("Could not upload course image.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="manager-form-wide" style={{ display: "grid", gap: 8 }}>
      <label>
        Cover Image URL (or upload to Cloudinary below)
        <input
          name="thumbnailUrl"
          type="url"
          maxLength={1000}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://res.cloudinary.com/..."
        />
      </label>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onFile} disabled={uploading} aria-label="Upload course cover image" />
        {uploading && <small>Uploading to Cloudinary…</small>}
        {error && <small className="banner-upload-error">{error}</small>}
        {url && <img src={url} alt="Course cover preview" style={{ width: 64, height: 42, objectFit: "cover", borderRadius: 6, border: "1px solid #d4e4d8" }} />}
      </div>
    </div>
  );
}
