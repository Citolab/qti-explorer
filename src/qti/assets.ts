import type { AssessmentPackage } from '../model/types';
import { findFile, isExternalUrl, resolveHref } from '../model/package/files';

/**
 * Serves package files to the renderer as `blob:` URLs, so items can show their images,
 * media and stylesheets without anything leaving the browser.
 *
 * Rendering always works on a *copy* of the item XML in which relative URLs are rewritten to
 * blob URLs. The original files in the package are never modified.
 */
export class AssetResolver {
  private urls = new Map<string, string>();
  constructor(private pkg: AssessmentPackage) {}

  url(path: string): string | undefined {
    const cached = this.urls.get(path);
    if (cached) return cached;
    const f = findFile(this.pkg.files, path);
    if (!f) return undefined;
    // Copy into a fresh ArrayBuffer-backed view so Blob accepts it in every TS lib variant.
    const u = URL.createObjectURL(new Blob([new Uint8Array(f.bytes)], { type: f.mimeType }));
    this.urls.set(path, u);
    return u;
  }

  /** Returns a render-only copy of `xml` with relative asset URLs resolved against `file`. */
  rewrite(xml: string, file: string): string {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) return xml;
    // Render copies never execute package scripts: drop <script> and inline event handlers.
    for (const s of Array.from(doc.getElementsByTagNameNS('*', 'script'))) s.parentNode?.removeChild(s);
    const all = doc.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      for (const at of Array.from(el.attributes)) {
        if (/^on/i.test(at.name) || /^\s*javascript:/i.test(at.value)) el.removeAttribute(at.name);
      }
      if (el.localName === 'qti-assessment-stimulus-ref') continue; // resolved by the preview
      for (const a of ['src', 'href', 'data', 'poster']) {
        const v = el.getAttribute(a);
        if (!v || isExternalUrl(v) || v.startsWith('#') || v.startsWith('data:') || v.startsWith('blob:')) continue;
        const u = this.url(resolveHref(file, v));
        if (u) el.setAttribute(a, u);
      }
    }
    return new XMLSerializer().serializeToString(doc);
  }

  dispose() {
    for (const u of this.urls.values()) URL.revokeObjectURL(u);
    this.urls.clear();
  }
}
