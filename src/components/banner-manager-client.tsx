"use client";

import { useState, type ChangeEvent } from "react";
import { createBannerAction } from "@/app/portal/admin/banners/actions";

type UploadedImage = {
  imageUrl: string;
  storagePath: string;
  name: string;
};

export function BannerManagerClient({ defaultOrder }: { defaultOrder: number }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [buttonText, setButtonText] = useState("");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [uploadedImages, setUploadedImages] = useState<UploadedImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [showPreview, setShowPreview] = useState(false);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    if (!files || !files.length) return;
    setUploading(true);
    setUploadError("");
    const body = new FormData();
    Array.from(files).forEach((file) => body.append("files", file));
    try {
      const res = await fetch("/api/admin/banners/upload", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) {
        setUploadError(data.error ?? "Could not upload image.");
      } else if (Array.isArray(data.uploaded)) {
        setUploadedImages((prev) => [...prev, ...data.uploaded]);
      }
    } catch {
      setUploadError("Upload failed. You can also paste an https:// image URL below.");
    } finally {
      setUploading(false);
    }
  }

  const previewImage = uploadedImages[0]?.imageUrl || imageUrlInput.trim();

  return (
    <form action={createBannerAction} className="manager-announcement-form">
      <div className="manager-form-grid">
        <label className="manager-form-wide">
          Upload Banner Image(s) (JPG, PNG, WebP · max 5 MB each)
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={handleFileChange} disabled={uploading} />
          {uploading && <small>Uploading image(s) to Cloudinary…</small>}
          {uploadError && <small className="banner-upload-error">{uploadError}</small>}
          {uploadedImages.length > 0 && (
            <div className="banner-thumb-strip">
              {uploadedImages.map((img, i) => (
                <div className="banner-thumb-item" key={img.imageUrl + i}>
                  <img src={img.imageUrl} alt={img.name} />
                  <span>{img.name}</span>
                  <input type="hidden" name="imageUrls" value={img.imageUrl} />
                  <input type="hidden" name="storagePaths" value={img.storagePath} />
                  <button
                    type="button"
                    className="button button-outline button-xs"
                    onClick={() => setUploadedImages((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </label>

        <label className="manager-form-wide">
          Or Image URL (HTTPS or /images/...)
          <input
            name="imageUrl"
            type="text"
            maxLength={1000}
            value={imageUrlInput}
            onChange={(e) => setImageUrlInput(e.target.value)}
            placeholder="https://... or /images/live-banner.jpg (used if no files uploaded)"
          />
        </label>

        <label>
          Banner Title
          <input
            name="title"
            required
            minLength={2}
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Ramadan Tajwid Intensive Open"
          />
        </label>

        <label>
          Display Order
          <input name="displayOrder" type="number" min="1" max="999" defaultValue={defaultOrder} required />
        </label>

        <label className="manager-form-wide">
          Short Description
          <textarea
            name="description"
            rows={2}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief highlight displayed over the banner."
          />
        </label>

        <label>
          Button Text (optional)
          <input
            name="buttonText"
            maxLength={60}
            value={buttonText}
            onChange={(e) => setButtonText(e.target.value)}
            placeholder="e.g. Explore Courses"
          />
        </label>

        <label>
          Destination URL (optional)
          <input
            name="destinationUrl"
            type="text"
            maxLength={1000}
            value={destinationUrl}
            onChange={(e) => setDestinationUrl(e.target.value)}
            placeholder="/courses or https://..."
          />
        </label>

        <label>
          Start Date (optional)
          <input name="startsAt" type="date" />
        </label>

        <label>
          End Date (optional)
          <input name="endsAt" type="date" />
        </label>
      </div>

      <div className="manager-form-options">
        <label><input type="checkbox" name="isActive" defaultChecked /> Active (show on homepage within dates)</label>
      </div>

      <div className="manager-inline-action">
        <button className="button button-primary" type="submit" disabled={uploading || (!uploadedImages.length && !imageUrlInput.trim())}>
          Save &amp; Publish Banner <span aria-hidden="true">→</span>
        </button>
        <button
          className="button button-outline"
          type="button"
          onClick={() => setShowPreview((prev) => !prev)}
          disabled={!previewImage}
        >
          {showPreview ? "Hide Preview" : "Preview Banner"}
        </button>
      </div>

      {showPreview && previewImage && (
        <div className="banner-live-preview">
          <span className="eyebrow">Homepage Preview</span>
          <article className="home-banner-slide" style={{ marginTop: 10 }}>
            <img className="home-banner-img" src={previewImage} alt={title || "Banner preview"} />
            <div className="home-banner-overlay" />
            <div className="home-banner-content">
              <span className="home-banner-kicker">MASJID ACADEMY · FEATURED</span>
              <h2>{title || "Banner Title"}</h2>
              {description && <p>{description}</p>}
              {destinationUrl && (
                <span className="home-button home-button-green banner-cta-btn">
                  {buttonText || "Learn more"} ↗
                </span>
              )}
            </div>
          </article>
        </div>
      )}
    </form>
  );
}
