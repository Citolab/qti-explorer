import type { AssessmentPackage, SectionChild } from '../types';
import { findFile } from '../package/files';
import { analyzeNavigation } from './navigation';

/**
 * Package-level validation. Appends diagnostics to `pkg.diagnostics`; never mutates content.
 * Extension point: further validators (schema checks, accessibility, ...) belong here.
 */
export function validatePackage(pkg: AssessmentPackage): void {
  const d = pkg.diagnostics;

  for (const item of pkg.items.values()) {
    for (const ref of item.stimulusRefs) {
      if (!findFile(pkg.files, ref.resolvedPath)) {
        d.push({ code: 'stimulus-ref.missing-file', severity: 'error', file: item.file, message: `${item.identifier} references stimulus ${ref.resolvedPath}, which is not in the package.` });
      } else if (!pkg.stimuli.has(ref.resolvedPath)) {
        d.push({ code: 'stimulus-ref.not-stimulus', severity: 'error', file: item.file, message: `${item.identifier} references ${ref.resolvedPath}, which is not a qti-assessment-stimulus.` });
      }
    }
    for (const a of item.assets) {
      if (!findFile(pkg.files, a)) d.push({ code: 'asset.missing', severity: 'warning', file: item.file, message: `${item.identifier} references missing asset ${a}.` });
    }
    // Declared outcomes vs. response processing writes.
    // Built-in item variables (QTI ASI §5): never declared by authors.
    const declared = new Set([...item.variables.map(v => v.identifier), 'completionStatus', 'numAttempts', 'duration']);
    for (const r of item.responseProcessing.rules) {
      for (const w of r.writes) {
        if (!declared.has(w)) d.push({ code: 'item.undeclared-variable', severity: 'warning', file: item.file, message: `${item.identifier}: response processing sets undeclared variable ${w}.` });
      }
    }
  }
  for (const s of pkg.stimuli.values()) {
    for (const a of s.assets) {
      if (!findFile(pkg.files, a)) d.push({ code: 'asset.missing', severity: 'warning', file: s.file, message: `Stimulus ${s.identifier} references missing asset ${a}.` });
    }
  }

  for (const test of pkg.tests) {
    const seen = new Map<string, number>();
    const visit = (children: SectionChild[]) =>
      children.forEach(c => {
        seen.set(c.identifier, (seen.get(c.identifier) ?? 0) + 1);
        if (c.kind === 'section') visit(c.children);
      });
    test.testParts.forEach(tp => {
      seen.set(tp.identifier, (seen.get(tp.identifier) ?? 0) + 1);
      visit(tp.children);
    });
    for (const [id, n] of seen) {
      if (n > 1) d.push({ code: 'structure.duplicate-identifier', severity: 'error', file: test.file, message: `Identifier ${id} is used ${n} times in ${test.file}; branch targets referring to it are ambiguous.` });
    }

    // Test-level variable references.
    const declared = new Set(test.outcomes.map(o => o.identifier));
    for (const r of test.outcomeProcessing) {
      for (const w of r.writes) if (!declared.has(w)) d.push({ code: 'test.undeclared-outcome', severity: 'warning', file: test.file, message: `Outcome processing sets undeclared outcome ${w}.` });
    }

    const nav = analyzeNavigation(test);
    d.push(...nav.diagnostics);
  }

  for (const p of pkg.unreferencedItems) {
    if (pkg.tests.length) d.push({ code: 'item.unreferenced', severity: 'info', file: p, message: `${p} is not referenced by any assessment test.` });
  }
}
