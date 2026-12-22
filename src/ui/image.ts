const SIDE = 512;
const MAX_BYTES = 1_000_000;
const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];

/** Crop to a square and shrink, so a phone photo fits under the server's 1 MB limit. */
export async function squarePhoto(file: File): Promise<Blob> {
  if (!ACCEPTED.includes(file.type)) throw new Error("Choose a PNG, JPEG, or WebP image.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That image could not be read. Try another one.");
  }
  const crop = Math.min(bitmap.width, bitmap.height);
  const side = Math.min(SIDE, crop);
  const canvas = document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  canvas
    .getContext("2d")
    ?.drawImage(bitmap, (bitmap.width - crop) / 2, (bitmap.height - crop) / 2, crop, crop, 0, 0, side, side);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
  const result = blob ?? file;
  if (result.size > MAX_BYTES) throw new Error("That image is over 1 MB. Try a smaller one.");
  return result;
}
