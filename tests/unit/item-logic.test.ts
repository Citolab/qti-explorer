import { describe, expect, it } from 'vitest';
import { analyzeItem, isShown } from '../../src/model/item/logic';
import { buildItemGraph } from '../../src/model/item/graph';
import { layoutGraph } from '../../src/model/layout/elk';
import { parseItem } from '../../src/model/parser/item';
import { loadDemo, NS } from './helpers';

const demoItem = (name: string) => {
  const pkg = loadDemo(name);
  return { pkg, item: [...pkg.items.values()][0] };
};
const machine = (l: ReturnType<typeof analyzeItem>, v: string) => l.machines.find(m => m.variable === v)!;
const edges = (l: ReturnType<typeof analyzeItem>, v: string) => machine(l, v).transitions.map(t => `${t.from.join('|')}>${t.to}`);

describe('item logic: adaptive story (detective)', () => {
  const { pkg, item } = demoItem('item-detective-adaptive');
  const l = analyzeItem(item);

  it('loads as a clean single-item package', () => {
    expect(pkg.tests).toHaveLength(0);
    expect(pkg.diagnostics.filter(d => d.severity !== 'info')).toEqual([]);
    expect(l.diagnostics).toEqual([]);
  });

  it('derives the STAGE state machine with source states from or-conditions', () => {
    const m = machine(l, 'STAGE');
    expect(m.states.find(s => s.initial)?.value).toBe('briefing');
    expect(edges(l, 'STAGE')).toEqual(['accuse>solved', 'accuse>wrong', 'briefing|investigating>accuse', 'briefing|investigating>investigating']);
    const toAccuse = m.transitions.find(t => t.to === 'accuse')!;
    expect(toAccuse.guard).toBe('SUSPECT ≠ NULL and size(REMAINING) ≤ 1');
    expect(m.transitions.find(t => t.to === 'wrong')!.guard).toBe('otherwise · ACCUSE ≠ NULL');
  });

  it('links feedback to outcomes and finds the interaction nested in feedback', () => {
    expect(l.feedback.filter(f => f.kind === 'block')).toHaveLength(5);
    expect(l.feedback.filter(f => f.kind === 'inline' && f.outcomeIdentifier === 'REMAINING' && f.showHide === 'hide')).toHaveLength(4);
    expect(l.feedback.filter(f => f.kind === 'modal')).toHaveLength(2);
    const accuse = l.feedback.find(f => f.identifier === 'accuse')!;
    expect(accuse.interactions).toEqual(['ACCUSE']);
    expect(l.interactions.find(i => i.responseIdentifier === 'ACCUSE')!.insideOf).toEqual([accuse.id]);
    expect(l.feedback.find(f => f.outcomeIdentifier === 'REMAINING' && f.identifier === 'TOM')!.location).toBe('choice TOM of SUSPECT');
  });

  it('evaluates feedback visibility for single and multiple cardinality', () => {
    const solved = l.feedback.find(f => f.identifier === 'solved')!;
    expect(isShown(solved, 'solved')).toBe(true);
    expect(isShown(solved, 'accuse')).toBe(false);
    // show-hide="hide": Tom's statement appears once he is no longer in REMAINING.
    const tom = l.feedback.find(f => f.outcomeIdentifier === 'REMAINING' && f.identifier === 'TOM')!;
    expect(isShown(tom, ['BAKER', 'TOM'])).toBe(false);
    expect(isShown(tom, ['BAKER'])).toBe(true);
  });

  it('builds the states graph and lays it out', async () => {
    const g = buildItemGraph(l, 'item-states');
    expect(g.nodes.filter(n => n.kind === 'state').map(n => n.label)).toContain('investigating');
    expect(g.edges.filter(e => e.kind === 'reveals').map(e => e.target)).toEqual(['var:ACCUSE']);
    // Multiple-cardinality REMAINING gets a "contains" group instead of a state machine.
    expect(g.nodes.find(n => n.id === 'machine:REMAINING')).toBeTruthy();
    expect(g.edges.filter(e => e.kind === 'hides')).toHaveLength(4);
    const p = await layoutGraph(g);
    expect(p.edges.every(e => e.points && e.points.length >= 2)).toBe(true);
  });
});

describe('item logic: template variables (train)', () => {
  const { item } = demoItem('item-train-template');
  const l = analyzeItem(item);

  it('reads template processing, constraints and correct responses', () => {
    expect(l.variables.filter(v => v.kind === 'template').map(v => v.identifier)).toEqual(['TIME', 'SPEED', 'DIST', 'CITY']);
    expect(l.constraints.map(c => c.expression.text)).toEqual(['DIST ≤ 500']);
    expect(l.flows.find(f => f.role === 'correct')).toMatchObject({ from: 'SPEED', to: 'RESPONSE' });
    expect(l.printed.map(p => p.identifier)).toEqual(expect.arrayContaining(['CITY', 'DIST', 'TIME', 'SPEED']));
  });

  it('turns misconception feedback into states', () => {
    expect(edges(l, 'FEEDBACK')).toEqual(['*>empty', '*>correct', '*>multiplied', '*>distance', '*>incorrect']);
    expect(machine(l, 'FEEDBACK').transitions.find(t => t.to === 'multiplied')!.guard).toBe('RESPONSE = (DIST × TIME)');
  });

  it('builds a data flow graph from templates to responses and outcomes', () => {
    const g = buildItemGraph(l, 'item-dataflow');
    expect(g.edges.some(e => e.kind === 'correct-response' && e.source === 'var:SPEED' && e.target === 'var:RESPONSE')).toBe(true);
    expect(g.edges.some(e => e.kind === 'flow' && e.source === 'var:SPEED' && e.target === 'var:DIST')).toBe(true);
    expect(g.nodes.filter(n => n.parentId === 'group:template')).toHaveLength(4);
  });
});

describe('item logic: hint ladder (fractions)', () => {
  const { item } = demoItem('item-fraction-hints');
  const l = analyzeItem(item);

  it('models the hint ladder and the end-attempt interaction', () => {
    expect(edges(l, 'STAGE')).toEqual(['working>hint1', 'hint1>hint2', 'hint2>revealed', 'working|hint1|hint2>solved']);
    expect(l.interactions.find(i => i.responseIdentifier === 'HINT')!.type).toBe('end-attempt');
    expect(l.variables.find(v => v.identifier === 'completionStatus')).toMatchObject({ builtin: true });
  });
});

describe('item logic: constructs the demos do not use', () => {
  it('reads template blocks/inlines and reports unknown rules', () => {
    const xml = `<qti-assessment-item ${NS} identifier="T" title="T" adaptive="false" time-dependent="false">
      <qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="identifier"/>
      <qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float"/>
      <qti-template-declaration identifier="VARIANT" cardinality="single" base-type="identifier"/>
      <qti-template-processing>
        <qti-set-template-value identifier="VARIANT"><qti-random><qti-multiple><qti-base-value base-type="identifier">A</qti-base-value><qti-base-value base-type="identifier">B</qti-base-value></qti-multiple></qti-random></qti-set-template-value>
      </qti-template-processing>
      <qti-item-body>
        <qti-template-block template-identifier="VARIANT" show-hide="show" identifier="A"><qti-content-body><p>Variant A</p></qti-content-body></qti-template-block>
        <p>Pick <qti-template-inline template-identifier="VARIANT" show-hide="hide" identifier="A">not A</qti-template-inline></p>
      </qti-item-body>
      <qti-response-processing><qti-lookup-outcome-value identifier="SCORE"><qti-variable identifier="RESPONSE"/></qti-lookup-outcome-value><qti-custom-thing/></qti-response-processing>
    </qti-assessment-item>`;
    const l = analyzeItem(parseItem(xml, 't.xml', []));
    expect(l.templateElements.map(t => `${t.kind}:${t.identifier}:${t.showHide}`)).toEqual(['template-block:A:show', 'template-inline:A:hide']);
    expect(machine(l, 'VARIANT').states.map(s => s.value)).toEqual(['NULL', '(random(multiple(A, B)))', 'A']);
    expect(l.diagnostics.map(d => d.code)).toContain('item-logic.unsupported-rule');
  });
});
