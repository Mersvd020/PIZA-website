const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");

/**
 * Backend returns uploaded files as relative paths like "/uploads/house/x.jpg".
 * Prefix them with the API base URL. Absolute URLs are returned unchanged.
 */
export function imageUrl(path?: string | null): string {
  if (!path) return "";
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  return `${API_BASE}${path.startsWith("/") ? "" : "/"}${path}`;
}

export function firstImage(photos?: string[] | string | null): string {
  if (!photos) return "";
  if (Array.isArray(photos)) return imageUrl(photos[0] ?? "");
  return imageUrl(photos);
}
