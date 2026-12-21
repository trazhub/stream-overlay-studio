/**
 * Where OBS loads overlays from. A browser Studio is served from the same place the overlays are, so it uses
 * its own address. The desktop app is not: its address only exists inside the app, so OBS could never open
 * it. It builds overlay links for the public site instead.
 */
export const DEPLOYED_OVERLAY_HOST = 'https://studio.voxelport.in/';

/** An optional build-time override, for people who host their own copy. */
export const OVERLAY_HOST_OVERRIDE: string = import.meta.env.VITE_OVERLAY_HOST ?? '';

function isHttpUrl(text: string): boolean {
  try {
    const { protocol } = new URL(text);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

/** The address overlay links should be built from. */
export function overlayBase(desktop: boolean, pageUrl: string, override: string = OVERLAY_HOST_OVERRIDE): string {
  if (!desktop) return pageUrl;
  return isHttpUrl(override) ? override : DEPLOYED_OVERLAY_HOST;
}
