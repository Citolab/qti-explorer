import { unzipSync } from 'fflate';
import type { PackageFile } from '../types';

const MIME: Record<string, string> = {
  xml: 'application/xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  webm: 'video/webm',
  css: 'text/css',
  js: 'text/javascript',
  json: 'application/json',
  html: 'text/html',
  txt: 'text/plain',
  pdf: 'application/pdf',
  woff: 'font/woff',
  woff2: 'font/woff2'
};

export function mimeTypeFor(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return MIME[ext] ?? 'application/octet-stream';
}

/** Normalizes a package path: forward slashes, no leading `./` or `/`, resolves `..` segments. */
export function normalizePath(path: string): string {
  const parts: string[] = [];
  for (const segment of path.replace(/\\/g, '/').split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return parts.join('/');
}

export function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? '' : path.slice(0, i);
}

/** Resolves `href` relative to the file at `fromFile`. Absolute URLs are returned unchanged. */
export function resolveHref(fromFile: string, href: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) return href;
  const clean = safeDecode(href.split('#')[0].split('?')[0]);
  const base = dirname(fromFile);
  return normalizePath(base ? `${base}/${clean}` : clean);
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function isExternalUrl(href: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//');
}

/**
 * Reads a ZIP archive into an in-memory file map. Everything happens in the browser;
 * the archive is never uploaded anywhere.
 *
 * If the archive wraps the package in a single top-level folder, the folder that contains
 * `imsmanifest.xml` becomes the package root.
 */
export function readZip(data: Uint8Array): Map<string, PackageFile> {
  const entries = unzipSync(data);
  const raw: [string, Uint8Array][] = Object.entries(entries).filter(
    ([name]) => !name.endsWith('/') && !name.startsWith('__MACOSX/') && !name.split('/').pop()!.startsWith('.')
  );
  return toFileMap(raw);
}

export function toFileMap(raw: Iterable<[string, Uint8Array]>): Map<string, PackageFile> {
  const list = [...raw].map(([p, b]) => [normalizePath(p), b] as const);
  const manifests = list.map(([p]) => p).filter(p => p.split('/').pop()?.toLowerCase() === 'imsmanifest.xml');
  manifests.sort((a, b) => a.split('/').length - b.split('/').length);
  const root = manifests.length ? dirname(manifests[0]) : '';
  const files = new Map<string, PackageFile>();
  for (const [p, bytes] of list) {
    if (root && !p.startsWith(root + '/')) continue;
    const path = root ? p.slice(root.length + 1) : p;
    files.set(path, { path, bytes, mimeType: mimeTypeFor(path) });
  }
  return files;
}

const decoder = new TextDecoder('utf-8');
export function fileText(file: PackageFile): string {
  return decoder.decode(file.bytes);
}

/** Case-insensitive lookup fallback: packages authored on Windows often mismatch case. */
export function findFile(files: Map<string, PackageFile>, path: string): PackageFile | undefined {
  const direct = files.get(path);
  if (direct) return direct;
  const lower = path.toLowerCase();
  for (const [p, f] of files) if (p.toLowerCase() === lower) return f;
  return undefined;
}
