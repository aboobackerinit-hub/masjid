"use client";

import { useState, type ChangeEvent } from "react";

export function CourseAssetUpload({
  inputName,
  audioInputName,
  label,
  defaultUrl,
  defaultAudioUrl,
  placeholder = "https://.../kithaab.pdf",
  wide = true,
}: {
  inputName: string;
  audioInputName?: string;
  label: string;
  defaultUrl?: string | null;
  defaultAudioUrl?: string | null;
  placeholder?: string;
  wide?: boolean;
}) {
  const [pdfUrl, setPdfUrl] = useState(defaultUrl ?? "");
  const [audioUrl, setAudioUrl] = useState(defaultAudioUrl ?? "");
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [pdfStatus, setPdfStatus] = useState("");
  const [audioStatus, setAudioStatus] = useState("");
  const [error, setError] = useState("");

  async function uploadToCloudinary(file: File, kind: "pdf" | "audio") {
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

  async function onPdfSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a valid PDF file (.pdf).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Cloudinary direct PDF upload supports up to 10 MB. For larger books, paste an HTTPS / Google Drive link.");
      return;
    }
    setUploadingPdf(true);
    setError("");
    setPdfStatus("");
    try {
      const uploadedUrl = await uploadToCloudinary(file, "pdf");
      setPdfUrl(uploadedUrl);
      setPdfStatus(`Uploaded ${file.name} ✓`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload PDF.");
    } finally {
      setUploadingPdf(false);
    }
  }

  async function onAudioSelected(event: ChangeEvent<HTMLInputElement>) {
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
    setUploadingAudio(true);
    setError("");
    setAudioStatus("");
    try {
      const uploadedUrl = await uploadToCloudinary(file, "audio");
      setAudioUrl(uploadedUrl);
      setAudioStatus(`Uploaded ${file.name} ✓`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload audio.");
    } finally {
      setUploadingAudio(false);
    }
  }

  return (
    <div className={wide ? "manager-form-wide" : ""} style={{ display: "grid", gap: 8 }}>
      <label>
        {label}
        <input
          name={inputName}
          type="url"
          maxLength={1000}
          value={pdfUrl}
          onChange={(e) => setPdfUrl(e.target.value)}
          placeholder={placeholder}
        />
      </label>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <input
          type="file"
          accept=".pdf,application/pdf"
          onChange={onPdfSelected}
          disabled={uploadingPdf}
          aria-label="Upload Kithaab PDF file"
        />
        {uploadingPdf && <small>Uploading PDF…</small>}
        {pdfStatus && <small style={{ color: "#16834a", fontWeight: 700 }}>{pdfStatus}</small>}
      </div>

      {audioInputName && (
        <>
          <label>
            Kithaab Audio / Recitation URL (optional · MP3 / M4A)
            <input
              name={audioInputName}
              type="url"
              maxLength={1000}
              value={audioUrl}
              onChange={(e) => setAudioUrl(e.target.value)}
              placeholder="https://.../audio.mp3"
            />
          </label>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <input
              type="file"
              accept="audio/*,.mp3,.m4a,.wav,.ogg"
              onChange={onAudioSelected}
              disabled={uploadingAudio}
              aria-label="Upload Kithaab audio file"
            />
            {uploadingAudio && <small>Uploading audio…</small>}
            {audioStatus && <small style={{ color: "#16834a", fontWeight: 700 }}>{audioStatus}</small>}
          </div>
        </>
      )}

      {error && <small className="banner-upload-error">{error}</small>}
    </div>
  );
}
