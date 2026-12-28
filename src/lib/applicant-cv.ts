import { FieldValue } from "firebase-admin/firestore";
import { deleteCloudinaryAsset } from "@/lib/cloudinary";

export const CLEAR_PENDING_CV_FIELDS = {
  cvUrl: FieldValue.delete(),
  cvPublicId: FieldValue.delete(),
  cvResourceType: FieldValue.delete(),
  cvFileName: FieldValue.delete(),
} as const;

export async function destroyPendingCvFromProfile(data: Record<string, unknown> | undefined | null) {
  if (!data) return;
  const publicId = data.cvPublicId ? String(data.cvPublicId).trim() : "";
  if (!publicId) return;
  const resourceType = data.cvResourceType === "image" || data.cvResourceType === "video" ? data.cvResourceType : "raw";
  await deleteCloudinaryAsset(publicId, resourceType);
}
