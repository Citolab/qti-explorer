import type { Diagnostic, Manifest } from '../types';
import { resolveHref } from '../package/files';
import { attr, child, children, descendants, parseXml, textOf } from './xml';

export function parseManifest(xml: string, file: string, diagnostics: Diagnostic[]): Manifest {
  const doc = parseXml(xml, file);
  const root = doc.documentElement;
  if (root.localName !== 'manifest') {
    diagnostics.push({ code: 'manifest.root', severity: 'error', file, message: `${file}: root element is not <manifest>.` });
  }
  const resourcesEl = child(root, 'resources');
  const resources = (resourcesEl ? children(resourcesEl, 'resource') : []).map(r => {
    const xmlBase = attr(r, 'xml:base') ?? '';
    const base = xmlBase ? resolveHref(file, xmlBase.endsWith('/') ? xmlBase + 'x' : xmlBase + '/x').replace(/x$/, '') : '';
    const rel = (h: string) => resolveHref(file, base ? base + h : h);
    const href = attr(r, 'href');
    return {
      identifier: attr(r, 'identifier') ?? '?',
      type: attr(r, 'type') ?? '',
      href: href ? rel(href) : undefined,
      files: children(r, 'file')
        .map(f => attr(f, 'href'))
        .filter((h): h is string => !!h)
        .map(rel),
      dependencies: children(r, 'dependency')
        .map(d => attr(d, 'identifierref'))
        .filter((h): h is string => !!h)
    };
  });
  const titleEl = descendants(root, 'title')[0];
  return {
    file,
    identifier: attr(root, 'identifier'),
    title: titleEl ? textOf(titleEl, 120) || undefined : undefined,
    resources
  };
}

export function isTestResource(type: string): boolean {
  return /imsqti_test_xmlv3p0/i.test(type) || /assessment-?test/i.test(type);
}
export function isItemResource(type: string): boolean {
  return /imsqti_item_xmlv3p0/i.test(type);
}
export function isStimulusResource(type: string): boolean {
  return /imsqti_stimulus_xmlv3p0/i.test(type);
}
export function isQti2Resource(type: string): boolean {
  return /imsqti_(item|test|assessment)_xmlv2p/i.test(type);
}
