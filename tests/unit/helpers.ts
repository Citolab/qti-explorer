import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { toFileMap } from '../../src/model/package/files';
import { loadPackage } from '../../src/model/parser/package';
import type { AssessmentPackage } from '../../src/model/types';

const demosDir = join(__dirname, '..', '..', 'demos');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function loadDemo(name: string): AssessmentPackage {
  const dir = join(demosDir, name);
  const files = toFileMap(walk(dir).map(p => [relative(dir, p), new Uint8Array(readFileSync(p))] as [string, Uint8Array]));
  return loadPackage(name, files);
}

const enc = new TextEncoder();
export function loadInline(files: Record<string, string>): AssessmentPackage {
  return loadPackage('inline', toFileMap(Object.entries(files).map(([p, s]) => [p, enc.encode(s)] as [string, Uint8Array])));
}

export const NS = 'xmlns="http://www.imsglobal.org/xsd/imsqtiasi_v3p0"';

export function miniItem(id: string): string {
  return `<?xml version="1.0"?><qti-assessment-item ${NS} identifier="${id}" title="${id}" adaptive="false" time-dependent="false">
  <qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="identifier"/>
  <qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float"/>
  <qti-item-body><p>Item ${id}</p><qti-choice-interaction response-identifier="RESPONSE" max-choices="1"><qti-simple-choice identifier="A">A</qti-simple-choice></qti-choice-interaction></qti-item-body>
</qti-assessment-item>`;
}

/** Builds a package with a test whose test-part body is `parts` and items I1..In. */
export function miniPackage(parts: string, itemIds: string[]): Record<string, string> {
  const files: Record<string, string> = {
    'test.xml': `<?xml version="1.0"?><qti-assessment-test ${NS} identifier="T" title="T">${parts}</qti-assessment-test>`
  };
  for (const id of itemIds) files[`${id}.xml`] = miniItem(id);
  return files;
}
