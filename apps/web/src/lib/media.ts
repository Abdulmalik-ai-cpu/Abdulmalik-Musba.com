/**
 * Public media is addressed by asset id only (§16, §37, §52): the storage bucket and path never
 * appear in a URL, so a URL cannot be turned into a directory listing and a renamed object cannot
 * break a page.
 */
export function publicMediaUrl(mediaId: string): string {
  return `/api/v1/media/${encodeURIComponent(mediaId)}`;
}

export interface MediaRef {
  id: string;
  altText: string | null;
  width?: number | null;
  height?: number | null;
}

export function mediaUrl(media: Pick<MediaRef, 'id'> | null | undefined): string | null {
  return media ? publicMediaUrl(media.id) : null;
}

/**
 * Intrinsic size for the layout box, so images never shift the page as they load (§47). The
 * defaults are a 4:5 portrait, matching the hero.
 */
export function mediaSize(
  media: Pick<MediaRef, 'width' | 'height'>,
  fallback: { width: number; height: number } = { width: 640, height: 800 },
): { width: number; height: number } {
  return {
    width: media.width && media.width > 0 ? media.width : fallback.width,
    height: media.height && media.height > 0 ? media.height : fallback.height,
  };
}

/** Alt text always exists for a meaningful image; records without one fall back to their title. */
export function mediaAltText(media: Pick<MediaRef, 'altText'>, fallback: string): string {
  const alt = media.altText?.trim();
  return alt && alt.length > 0 ? alt : fallback;
}
