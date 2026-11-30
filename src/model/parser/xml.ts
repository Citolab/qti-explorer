/** Namespace-agnostic XML helpers built on the standard DOM (browser or jsdom). */

export class XmlParseError extends Error {}

export function parseXml(text: string, file: string): Document {
  const doc = new DOMParser().parseFromString(text.replace(/^[\s﻿]+/, ''), 'application/xml');
  const err = doc.getElementsByTagName('parsererror')[0];
  if (err) {
    const msg = (err.textContent ?? 'malformed XML').replace(/\s+/g, ' ').trim().slice(0, 240);
    throw new XmlParseError(`${file}: not well-formed XML (${msg})`);
  }
  return doc;
}

export function children(el: Element, localName?: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < el.children.length; i++) {
    const c = el.children[i];
    if (!localName || c.localName === localName) out.push(c);
  }
  return out;
}

export function child(el: Element, localName: string): Element | undefined {
  return children(el, localName)[0];
}

export function descendants(el: Element | Document, localName: string): Element[] {
  return Array.from(el.getElementsByTagNameNS('*', localName));
}

export function attr(el: Element, name: string): string | undefined {
  const v = el.getAttribute(name);
  return v === null ? undefined : v;
}

export function boolAttr(el: Element, name: string, fallback: boolean): boolean {
  const v = el.getAttribute(name);
  if (v === null) return fallback;
  return v.trim().toLowerCase() === 'true';
}

export function numAttr(el: Element, name: string): number | undefined {
  const v = el.getAttribute(name);
  if (v === null || v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function serialize(el: Element): string {
  return new XMLSerializer().serializeToString(el);
}

/** Readable, whitespace-collapsed text content of an element. */
export function textOf(el: Element | undefined, max = 280): string {
  if (!el) return '';
  const t = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

/** Namespace URI of the root element, used to detect QTI 2.x / non-QTI documents. */
export function rootNamespace(doc: Document): string {
  return doc.documentElement.namespaceURI ?? '';
}

export const QTI3_NS_PREFIX = 'http://www.imsglobal.org/xsd/imsqtiasi_v3p0';

export function isQti3Namespace(ns: string): boolean {
  return ns.startsWith(QTI3_NS_PREFIX) || ns.startsWith('http://www.imsglobal.org/xsd/qti/qtiv3');
}
