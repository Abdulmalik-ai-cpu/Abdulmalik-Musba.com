/**
 * Storage URL seam (§60). The application never writes provider-specific URLs into the
 * database; it stores bucket + path and builds a URL through this function.
 */
export function buildPublicStorageUrl(
  storageBaseUrl: string,
  bucket: string,
  path: string,
): string {
  const base = storageBaseUrl.replace(/\/+$/, '');
  const encodedPath = path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${base}/object/public/${encodeURIComponent(bucket)}/${encodedPath}`;
}
