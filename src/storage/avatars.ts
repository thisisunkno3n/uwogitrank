import type { AppConfig } from "@/config";
import { HttpError } from "@/domain/http";

export const AVATAR_MAX_BYTES = 1_000_000;

export interface DetectedImage {
  mime: "image/png" | "image/jpeg" | "image/webp";
  ext: "png" | "jpg" | "webp";
}

export function detectImage(bytes: Uint8Array): DetectedImage | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { mime: "image/png", ext: "png" };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: "image/jpeg", ext: "jpg" };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: "image/webp", ext: "webp" };
  }
  return null;
}

export function avatarStorageConfigured(config: AppConfig): boolean {
  return Boolean(config.supabaseUrl && config.supabaseServiceRoleKey);
}

export async function uploadAvatarObject(input: {
  config: AppConfig;
  userId: string;
  bytes: Uint8Array;
  image: DetectedImage;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  if (!avatarStorageConfigured(input.config) || !input.config.supabaseUrl || !input.config.supabaseServiceRoleKey) {
    throw new HttpError(
      501,
      "Avatar upload is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or save a photo URL / GitHub photo instead.",
      "avatar_unconfigured",
    );
  }
  const objectPath = `${input.userId}.${input.image.ext}`;
  const endpoint = `${input.config.supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/avatars/${objectPath}`;
  const fetchImpl = input.fetchImpl ?? fetch;
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      authorization: `Bearer ${input.config.supabaseServiceRoleKey}`,
      apikey: input.config.supabaseServiceRoleKey,
      "content-type": input.image.mime,
      "x-upsert": "true",
    },
    body: Buffer.from(input.bytes),
  });
  if (!response.ok) {
    throw new HttpError(502, "The avatar could not be stored.", "avatar_upload_failed");
  }
  return `${input.config.supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/avatars/${objectPath}`;
}
