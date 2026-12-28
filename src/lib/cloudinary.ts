import "server-only";

import { createHash } from "node:crypto";

function getCloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Cloudinary server credentials are not configured.");
  }
  return { cloudName, apiKey, apiSecret };
}

export function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim()
    && process.env.CLOUDINARY_API_KEY?.trim()
    && process.env.CLOUDINARY_API_SECRET?.trim(),
  );
}

function signParams(params: Record<string, string | number>, apiSecret: string) {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1").update(toSign + apiSecret).digest("hex");
}

function optimizeCloudinaryUrl(secureUrl: string) {
  return secureUrl.replace("/upload/", "/upload/f_auto,q_auto/");
}

export async function uploadImageToCloudinary(
  file: File,
  folder: "masjid-academy/banners" | "masjid-academy/courses" | "masjid-academy/assets",
): Promise<{ imageUrl: string; publicId: string }> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signParams({ folder, timestamp }, apiSecret);

  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);
  formData.append("timestamp", String(timestamp));
  formData.append("api_key", apiKey);
  formData.append("signature", signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST",
    body: formData,
  });

  const payload = await response.json();
  if (!response.ok || !payload.secure_url || !payload.public_id) {
    throw new Error(payload?.error?.message ?? "Cloudinary image upload failed.");
  }

  return {
    imageUrl: optimizeCloudinaryUrl(String(payload.secure_url)),
    publicId: String(payload.public_id),
  };
}

export async function uploadRawAssetToCloudinary(
  file: File,
  folder: "masjid-academy/cv-pending" | "masjid-academy/kithaab",
): Promise<{ assetUrl: string; publicId: string }> {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signParams({ folder, timestamp }, apiSecret);

  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);
  formData.append("timestamp", String(timestamp));
  formData.append("api_key", apiKey);
  formData.append("signature", signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/raw/upload`, {
    method: "POST",
    body: formData,
  });

  const payload = await response.json();
  if (!response.ok || !payload.secure_url || !payload.public_id) {
    throw new Error(payload?.error?.message ?? "Cloudinary file upload failed.");
  }

  return {
    assetUrl: String(payload.secure_url),
    publicId: String(payload.public_id),
  };
}

export async function deleteCloudinaryAsset(
  publicId: string,
  resourceType: "image" | "raw" | "video" = "image",
) {
  if (!isCloudinaryConfigured() || !publicId) return;
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signParams({ public_id: publicId, timestamp }, apiSecret);

  const formData = new FormData();
  formData.append("public_id", publicId);
  formData.append("timestamp", String(timestamp));
  formData.append("api_key", apiKey);
  formData.append("signature", signature);

  await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`, {
    method: "POST",
    body: formData,
  }).catch(() => {});
}

export async function deleteCloudinaryImage(publicId: string) {
  await deleteCloudinaryAsset(publicId, "image");
}

export function createCloudinaryUploadSignature(kind: "pdf" | "audio" | "image") {
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const folder = kind === "pdf"
    ? "masjid-academy/kithaab"
    : kind === "audio"
      ? "masjid-academy/audio"
      : "masjid-academy/courses";
  const resourceType = kind === "pdf" ? "raw" : kind === "audio" ? "video" : "image";
  const signature = signParams({ folder, timestamp }, apiSecret);
  return {
    cloudName,
    apiKey,
    timestamp,
    folder,
    signature,
    resourceType,
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
  };
}

export function getCloudinarySignedDownloadUrl(assetUrl: string): string | null {
  if (!isCloudinaryConfigured()) return null;
  const { cloudName, apiKey, apiSecret } = getCloudinaryConfig();
  try {
    const parsed = new URL(assetUrl);
    if (parsed.hostname !== "res.cloudinary.com") return null;
    const prefix = `/${cloudName}/`;
    if (!parsed.pathname.startsWith(prefix)) return null;
    const rest = parsed.pathname.slice(prefix.length);
    const match = rest.match(/^(raw|image|video)\/upload\/(?:v\d+\/)?(.+)$/);
    if (!match) return null;
    const resourceType = match[1];
    const rawPublicPath = decodeURIComponent(match[2]);
    if (resourceType !== "raw") return assetUrl;
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signParams(
      { attachment: "false", public_id: rawPublicPath, timestamp, type: "upload" },
      apiSecret,
    );
    return `https://api.cloudinary.com/v1_1/${cloudName}/raw/download?api_key=${encodeURIComponent(apiKey)}&attachment=false&public_id=${encodeURIComponent(rawPublicPath)}&timestamp=${timestamp}&type=upload&signature=${signature}`;
  } catch {
    return null;
  }
}
