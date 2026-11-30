import { describe, expect, it } from 'vitest';
import { analyzeNavigation } from '../../src/model/analysis/navigation';
import { buildIndex } from '../../src/model/index';
import { buildGraph } from '../../src/model/graph/build';
import { layoutGraph } from '../../src/model/layout/elk';
import { loadDemo, loadInline, miniPackage } from './helpers';

const part = (mode: string, body: string) => `<qti-test-part identifier="P" navigation-mode="${mode}" submission-mode="individual">${body}</qti-test-part>`;
const sec = (id: string, body: string, extra = '') => `<qti-assessment-section identifier="${id}" title="${id}" visible="true">${extra}${body}</qti-assessment-section>`;
const ref = (id: string, inner = '') => `<qti-assessment-item-ref identifier="${id}" href="${id}.xml">${inner}</qti-assessment-item-ref>`;
const br = (target: string, cond = '<qti-gt><qti-variable identifier="I1.SCORE"/><qti-base-value base-type="float">0</qti-base-value></qti-gt>') =>
  `<qti-branch-rule target="${target}">${cond}</qti-branch-rule>`;
const TRUE = '<qti-base-value base-type="boolean">true</qti-base-value>';
const FALSE = '<qti-base-value base-type="boolean">false</qti-base-value>';

function nav(parts: string, items: string[]) {
  const pkg = loadInline(miniPackage(parts, items));
  return { pkg, nav: analyzeNavigation(pkg.tests[0]) };
}
const short = (id: string) => (id.startsWith('__start__') ? 'start' : id.startsWith('__end__') ? 'end' : id.split('#').pop()!);

describe('navigation analysis', () => {
  it('chains items sequentially in a linear part', () => {
    const { nav: n } = nav(part('linear', sec('S', ref('I1') + ref('I2') + ref('I3'))), ['I1', 'I2', 'I3']);
    const seq = n.transitions.filter(t => t.kind === 'sequential' || t.kind === 'part').map(t => `${short(t.from)}>${short(t.to)}`);
    expect(seq).toEqual(['start>I1', 'I1>I2', 'I2>I3', 'I3>end']);
  });

  it('treats shuffled/selected sections as a single pool unit', () => {
    const pool = sec('POOL', ref('I2') + ref('I3'), '<qti-ordering shuffle="true"/>');
    const { nav: n } = nav(part('linear', sec('S', ref('I1') + pool + ref('I4'))), ['I1', 'I2', 'I3', 'I4']);
    expect(n.units.map(u => short(u.id))).toEqual(['I1', 'POOL', 'I4']);
    const seq = n.transitions.filter(t => t.kind === 'sequential').map(t => `${short(t.from)}>${short(t.to)}`);
    expect(seq).toEqual(['I1>POOL', 'POOL>I4']);
  });

  it('resolves branch targets including EXIT_* and marks backward/unknown targets invalid', () => {
    const { nav: n } = nav(
      part('linear', sec('S', ref('I1', br('I3')) + ref('I2', br('I1')) + ref('I3', br('NOPE')) + ref('I4', br('EXIT_TEST')))),
      ['I1', 'I2', 'I3', 'I4']
    );
    const b = n.transitions.filter(t => t.kind === 'branch');
    expect(short(b[0].to)).toBe('I3');
    expect(b[0].invalid).toBeFalsy();
    expect(b[1].invalid).toBe(true);
    expect(b[1].note).toMatch(/forward/);
    expect(b[2].invalid).toBe(true);
    expect(b[3].to).toBe(n.endId);
  });

  it('marks branch rules in nonlinear parts as inactive', () => {
    const { nav: n } = nav(part('nonlinear', sec('S', ref('I1', br('I2')) + ref('I2'))), ['I1', 'I2']);
    const b = n.transitions.find(t => t.kind === 'branch')!;
    expect(b.inactive).toBe(true);
    expect(n.transitions.filter(t => t.kind === 'free').length).toBe(1);
  });

  it('adds skip routes for pre-conditions', () => {
    const pc = '<qti-pre-condition><qti-gt><qti-variable identifier="I1.SCORE"/><qti-base-value base-type="float">0</qti-base-value></qti-gt></qti-pre-condition>';
    const { nav: n } = nav(part('linear', sec('S', ref('I1') + ref('I2', pc) + ref('I3'))), ['I1', 'I2', 'I3']);
    const skip = n.transitions.find(t => t.kind === 'skip')!;
    expect(`${short(skip.from)}>${short(skip.to)}`).toBe('I1>I3');
    const gated = n.transitions.find(t => short(t.to) === 'I2' && t.kind === 'sequential')!;
    expect(gated.label).toMatch(/^if I1.SCORE > 0/);
  });

  it('detects items made unreachable by constant conditions', () => {
    const { nav: n } = nav(
      part('linear', sec('S', ref('I1', br('I3', TRUE)) + ref('I2') + ref('I3') + ref('I4', `<qti-pre-condition>${FALSE}</qti-pre-condition>`) + ref('I5'))),
      ['I1', 'I2', 'I3', 'I4', 'I5']
    );
    expect([...n.unreachable].map(short).sort()).toEqual(['I2', 'I4']);
  });

  it('exits a section with EXIT_SECTION', () => {
    const { nav: n } = nav(part('linear', sec('A', ref('I1', br('EXIT_SECTION')) + ref('I2')) + sec('B', ref('I3'))), ['I1', 'I2', 'I3']);
    const b = n.transitions.find(t => t.kind === 'branch')!;
    expect(short(b.to)).toBe('I3');
  });

  it('computes the math demo routes', () => {
    const pkg = loadDemo('math-adaptive-screening');
    const n = analyzeNavigation(pkg.tests[0]);
    const branches = n.transitions.filter(t => t.kind === 'branch').map(t => `${short(t.from)}>${short(t.to)}`);
    expect(branches.sort()).toEqual(['M03>S-SUPPORT', 'S-CORE>S-EXTENSION', 'S-SUPPORT>M13']);
    expect(n.unreachable.size).toBe(0);
  });
});

describe('graph generation and layout', () => {
  const pkg = loadDemo('math-adaptive-screening');
  const index = buildIndex(pkg);

  it('builds containers and items for the structure view', () => {
    const g = buildGraph(index, 'structure');
    expect(g.nodes.filter(n => n.kind === 'item')).toHaveLength(14);
    expect(g.nodes.filter(n => n.kind === 'section').length).toBe(8);
    const algebra = g.nodes.find(n => n.label === 'Algebra pool')!;
    expect(algebra.flags.pool).toBe(true);
    expect(g.nodes.find(n => n.sublabel === 'M04')!.parentId).toBe(algebra.id);
  });

  it('builds branch, skip and terminal nodes for the navigation view', () => {
    const g = buildGraph(index, 'navigation');
    expect(g.nodes.filter(n => n.kind === 'terminal').map(n => n.label)).toEqual(['Start', 'End of test']);
    expect(g.edges.filter(e => e.kind === 'branch')).toHaveLength(3);
    expect(g.edges.filter(e => e.kind === 'skip')).toHaveLength(1);
  });

  it('collapses sections and reroutes edges', () => {
    const core = [...index.entities.values()].find(e => e.identifier === 'S-CORE')!;
    const g = buildGraph(index, 'navigation', { collapsed: new Set([core.id]) });
    expect(g.nodes.some(n => n.sublabel === 'M07')).toBe(false);
    const collapsed = g.nodes.find(n => n.id === core.id)!;
    expect(collapsed.flags.collapsed).toBe(true);
    expect(collapsed.hiddenCount).toBe(7);
    expect(g.edges.some(e => e.target === core.id)).toBe(true);
    expect(g.edges.every(e => g.nodes.some(n => n.id === e.source) && g.nodes.some(n => n.id === e.target))).toBe(true);
  });

  it('builds shared stimulus nodes for the resources view', () => {
    const r = loadDemo('reading-shared-stimuli');
    const g = buildGraph(buildIndex(r), 'resources');
    const coral = g.nodes.find(n => n.id === 'stimulus:stimuli/coral-reefs.xml')!;
    expect(coral.flags.shared).toBe(true);
    expect(g.edges.filter(e => e.target === coral.id)).toHaveLength(4);
    expect(g.nodes.find(n => n.id === 'asset:css/reading.css')!.flags.shared).toBe(true);
  });

  it('builds score dependencies for the scoring view', () => {
    const g = buildGraph(index, 'scoring');
    const total = g.nodes.find(n => n.label === 'SCORE_TOTAL')!;
    const passed = g.nodes.find(n => n.label === 'PASSED')!;
    expect(g.edges.some(e => e.source === total.id && e.target === passed.id && e.kind === 'outcome-dependency')).toBe(true);
    // Category-filtered aggregate links to individual items.
    const algebra = g.nodes.find(n => n.label === 'SCORE_ALGEBRA')!;
    expect(g.edges.filter(e => e.target === algebra.id).length).toBe(6);
    // Branch conditions reading item scores.
    expect(g.edges.some(e => e.kind === 'condition-dependency')).toBe(true);
  });

  it('lays out the graph with ELK and orthogonal routes', async () => {
    const g = buildGraph(index, 'navigation');
    const p = await layoutGraph(g);
    expect(p.nodes).toHaveLength(g.nodes.length);
    const routed = p.edges.filter(e => e.points && e.points.length >= 2);
    expect(routed.length).toBe(g.edges.length);
    for (const e of routed) {
      for (let i = 1; i < e.points!.length; i++) {
        const a = e.points![i - 1];
        const b = e.points![i];
        expect(Math.abs(a.x - b.x) < 0.5 || Math.abs(a.y - b.y) < 0.5).toBe(true);
      }
    }
    // Children lie inside their parents.
    const byId = new Map(p.nodes.map(n => [n.id, n]));
    for (const n of p.nodes) {
      if (!n.parentId) continue;
      const parent = byId.get(n.parentId)!;
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.x + n.width).toBeLessThanOrEqual(parent.width + 0.5);
    }
  });
});

describe('layout keeps authored order', () => {
  it('does not let an invalid backward branch reorder items', async () => {
    const g = buildGraph(buildIndex(loadDemo('diagnostics-showcase')), 'navigation');
    const p = await layoutGraph(g);
    const x = (id: string) => p.nodes.find(n => n.sublabel === id)!.absX;
    expect(x('D01')).toBeLessThan(x('D02'));
    expect(x('D02')).toBeLessThan(x('D03'));
  });
});
