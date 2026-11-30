import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { readZip, resolveHref } from '../../src/model/package/files';
import { parseExpression } from '../../src/model/parser/expressions';
import { parseXml } from '../../src/model/parser/xml';
import type { AssessmentSection } from '../../src/model/types';
import { loadDemo, loadInline, miniItem, miniPackage, NS } from './helpers';

const codes = (pkg: { diagnostics: { code: string }[] }) => pkg.diagnostics.map(d => d.code);

describe('package files', () => {
  it('resolves relative hrefs', () => {
    expect(resolveHref('items/M01.xml', '../images/a.svg')).toBe('images/a.svg');
    expect(resolveHref('a/b/c.xml', './d%20e.png')).toBe('a/b/d e.png');
    expect(resolveHref('x.xml', 'https://example.org/a.png')).toBe('https://example.org/a.png');
  });

  it('uses the folder containing imsmanifest.xml as package root', () => {
    const zip = zipSync({
      'wrapper/imsmanifest.xml': strToU8('<manifest/>'),
      'wrapper/items/a.xml': strToU8('<x/>'),
      '__MACOSX/wrapper/._a.xml': strToU8('junk')
    });
    const files = readZip(zip);
    expect([...files.keys()].sort()).toEqual(['imsmanifest.xml', 'items/a.xml']);
  });
});

describe('expressions', () => {
  const expr = (xml: string) => parseExpression(parseXml(`<r ${NS}>${xml}</r>`, 't').documentElement.firstElementChild!);

  it('renders comparisons and collects variables', () => {
    const e = expr('<qti-gte><qti-variable identifier="Q1.SCORE"/><qti-base-value base-type="float">1</qti-base-value></qti-gte>');
    expect(e.text).toBe('Q1.SCORE ≥ 1');
    expect(e.variables).toEqual([{ scope: 'Q1', identifier: 'SCORE', via: 'qti-variable' }]);
    expect(e.unsupported).toEqual([]);
  });

  it('renders aggregates with filters', () => {
    const e = expr('<qti-test-variables section-identifier="S1" variable-identifier="SCORE" include-category="algebra"/>');
    expect(e.text).toBe('Σ SCORE [section S1, category algebra]');
    expect(e.variables[0]).toMatchObject({ identifier: 'SCORE', sectionIdentifier: 'S1', includeCategories: ['algebra'] });
  });

  it('reports unknown operators instead of guessing', () => {
    const e = expr('<qti-custom-operator class="x.Y"/>');
    expect(e.unsupported).toContain('qti-custom-operator');
    expect(e.text).toContain('custom-operator');
  });

  it('folds boolean constants', () => {
    expect(expr('<qti-base-value base-type="boolean">true</qti-base-value>').constant).toBe(true);
    expect(expr('<qti-base-value base-type="boolean">false</qti-base-value>').constant).toBe(false);
  });
});

describe('math demo package', () => {
  const pkg = loadDemo('math-adaptive-screening');
  const test = pkg.tests[0];

  it('parses manifest, test, items and assets', () => {
    expect(pkg.manifest?.resources.length).toBeGreaterThan(14);
    expect(pkg.tests).toHaveLength(1);
    expect(pkg.items.size).toBe(14);
    expect(test.title).toContain('Mathematics');
    expect(test.testParts.map(p => [p.identifier, p.navigationMode])).toEqual([
      ['P-SCREENING', 'linear'],
      ['P-REFLECTION', 'nonlinear']
    ]);
    expect(pkg.items.get('items/M07.xml')?.assets).toEqual(['images/right-triangle.svg']);
  });

  it('parses nested sections with selection and ordering', () => {
    const core = test.testParts[0].children.find(c => c.identifier === 'S-CORE') as AssessmentSection;
    const algebra = core.children[0] as AssessmentSection;
    expect(algebra.identifier).toBe('S-ALGEBRA');
    expect(algebra.selection).toEqual({ select: 2, withReplacement: false });
    expect(algebra.ordering).toEqual({ shuffle: true });
    expect(core.branchRules[0].target).toBe('S-EXTENSION');
  });

  it('parses item interactions and response processing', () => {
    const m12 = pkg.items.get('items/M12.xml')!;
    expect(m12.interactions[0]).toMatchObject({ type: 'match', responseIdentifier: 'RESPONSE' });
    expect(m12.responseProcessing.template).toMatch(/map_response/);
    const m14 = pkg.items.get('items/M14.xml')!;
    expect(m14.responseProcessing.rules[0].writes).toEqual(['CONFIDENCE']);
  });

  it('parses outcome processing dependencies', () => {
    const passed = test.outcomeProcessing.find(r => r.target === 'PASSED')!;
    expect(passed.reads.map(r => r.identifier)).toEqual(['SCORE_TOTAL']);
    const cond = test.outcomeProcessing.find(r => r.kind === 'condition')!;
    expect(cond.writes).toEqual(['ROUTE']);
  });

  it('produces no errors', () => {
    expect(pkg.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
  });

  it('never modifies the original files', () => {
    const before = pkg.files.get('assessment-test.xml')!.bytes;
    expect(new TextDecoder().decode(before)).toContain('MATH-SCREENING-G7');
    expect(pkg.items.get('items/M01.xml')!.xml).toBe(new TextDecoder().decode(pkg.files.get('items/M01.xml')!.bytes));
  });
});

describe('reading demo package', () => {
  const pkg = loadDemo('reading-shared-stimuli');

  it('resolves shared stimuli and their assets', () => {
    expect(pkg.stimuli.size).toBe(3);
    const users = [...pkg.items.values()].filter(i => i.stimulusRefs.some(s => s.resolvedPath === 'stimuli/coral-reefs.xml'));
    expect(users.map(u => u.identifier).sort()).toEqual(['R01', 'R02', 'R03', 'R04']);
    expect(pkg.stimuli.get('stimuli/coral-reefs.xml')!.assets).toEqual(['css/reading.css', 'images/coral-reef.svg']);
  });

  it('produces no errors', () => {
    expect(pkg.diagnostics.filter(d => d.severity === 'error')).toEqual([]);
  });
});

describe('diagnostics demo package', () => {
  const pkg = loadDemo('diagnostics-showcase');
  const c = codes(pkg);

  it('reports unsupported and invalid constructs', () => {
    expect(c).toContain('package.qti2');
    expect(c).toContain('item-ref.missing-file');
    expect(c).toContain('structure.unrecognized-element');
    expect(c).toContain('expression.unsupported-operator');
    expect(c).toContain('branch-rule.invalid');
    expect(c).toContain('branch-rule.nonlinear');
    expect(c).toContain('selection.with-replacement');
    expect(c).toContain('test.undeclared-outcome');
    expect(c).toContain('item.unreferenced');
    expect(c).toContain('navigation.unreachable');
  });

  it('includes sections referenced with qti-assessment-section-ref', () => {
    const after = pkg.tests[0].testParts[0].children[1] as AssessmentSection;
    const bonus = after.children.find(ch => ch.identifier === 'S-BONUS') as AssessmentSection;
    expect(bonus.includedFrom).toBe('sections/bonus-section.xml');
    expect(bonus.children.map(ch => ch.identifier)).toEqual(['D08', 'D09']);
  });

  it('lists unreferenced items', () => {
    expect(pkg.unreferencedItems).toEqual(['items/D10.xml']);
  });
});

describe('robustness', () => {
  it('reports malformed XML without throwing', () => {
    const pkg = loadInline({ ...miniPackage('', []), 'broken.xml': '<qti-assessment-item><oops></qti-assessment-item>' });
    expect(codes(pkg)).toContain('xml.parse');
  });

  it('works without a manifest', () => {
    const pkg = loadInline(miniPackage(`<qti-test-part identifier="P" navigation-mode="linear" submission-mode="individual"><qti-assessment-section identifier="S" title="S" visible="true"><qti-assessment-item-ref identifier="I1" href="I1.xml"/></qti-assessment-section></qti-test-part>`, ['I1']));
    expect(codes(pkg)).toContain('manifest.missing');
    expect(pkg.tests[0].testParts[0].children).toHaveLength(1);
  });

  it('shows loose items when there is no test', () => {
    const pkg = loadInline({ 'a.xml': miniItem('A') });
    expect(pkg.unreferencedItems).toEqual(['a.xml']);
    expect(codes(pkg)).toContain('package.no-test');
  });
});
