import { describe, expect, it } from 'vitest';
import { analyzeItem } from '../../src/model/item/logic';
import { buildStoryboard, frameXml, humanize } from '../../src/model/item/storyboard';
import { parseItem } from '../../src/model/parser/item';
import { loadDemo, NS } from './helpers';

const board = (name: string) => {
  const item = [...loadDemo(name).items.values()][0];
  const logic = analyzeItem(item);
  return { logic, sb: buildStoryboard(logic) };
};
const route = (sb: ReturnType<typeof buildStoryboard>) => sb.arrows.map(a => `${a.from.split('=')[1]}>${a.to.split('=')[1]}`);

describe('storyboard: adaptive story', () => {
  const { logic, sb } = board('item-detective-adaptive');

  it('orders frames along the story', () => {
    expect(sb.primary).toBe('STAGE');
    expect(sb.frames.map(f => f.title)).toEqual(['Briefing', 'Investigating', 'Accuse', 'Solved', 'Wrong']);
    expect(sb.frames.map(f => f.terminal)).toEqual([false, false, false, true, true]);
  });

  it('writes arrow labels in plain language', () => {
    const solved = sb.arrows.find(a => a.to.endsWith('=solved'))!;
    expect(solved.label).toBe('When the answer to “Who took the cookie?” is correct (“Tom”)');
    expect(solved.detail).toContain('correct(ACCUSE)');
    expect(sb.arrows.find(a => a.from.endsWith('=briefing') && a.to.endsWith('=investigating'))!.label).toBe('Otherwise, when the candidate answers “Who do you want to question?”');
    expect(sb.arrows.find(a => a.from.endsWith('=investigating'))!.label).toContain('at most 1 left in REMAINING');
  });

  it('tracks what is new, per answer, popping up and looping in each frame', () => {
    const [briefing, investigating, accuse, solved] = sb.frames;
    const label = (ids: string[]) => ids.map(id => logic.feedback.find(f => f.id === id)!.identifier);
    expect(label(briefing.visible)).toEqual(['briefing']);
    expect(label(investigating.added)).toContain('investigating');
    expect(investigating.progressive).toHaveLength(4);
    expect(label(accuse.added)).toEqual(['accuse']);
    expect(accuse.interactions).toEqual(['SUSPECT', 'ACCUSE']);
    expect(label(solved.modals)).toEqual(['correct']);
    expect(investigating.loops).toHaveLength(1);
  });

  it('builds render-only XML per frame without touching the item', () => {
    const accuse = sb.frames[2];
    const xml = frameXml(logic, accuse);
    expect(xml).toContain('data-sb-new');
    expect(xml).not.toContain('qti-feedback-block');
    expect(xml).not.toContain('qti-modal-feedback');
    expect(xml).toContain('response-identifier="ACCUSE"');
    expect(frameXml(logic, sb.frames[0])).not.toContain('response-identifier="ACCUSE"');
    expect(logic.item.xml).toContain('qti-feedback-block');
  });
});

describe('storyboard: template item with misconceptions', () => {
  const { logic, sb } = board('item-train-template');

  it('branches from the question to one frame per outcome', () => {
    expect(sb.frames.map(f => f.title)).toEqual(['Start', 'Empty', 'Correct', 'Multiplied', 'Distance', 'Incorrect']);
    expect(route(sb)).toEqual(['NULL>empty', 'NULL>correct', 'NULL>multiplied', 'NULL>distance', 'NULL>incorrect']);
    expect(sb.arrows.find(a => a.to.endsWith('=multiplied'))!.label).toBe('When the answer to “What is its average speed?” equals DIST × TIME');
    expect(sb.arrows.find(a => a.to.endsWith('=incorrect'))!.label).toBe('In all other cases');
  });

  it('fills printed variables with sample values', () => {
    const xml = frameXml(logic, sb.frames[0], { DIST: '480', TIME: '4', CITY: 'Utrecht' });
    expect(xml).toContain('>480<');
    expect(xml).toContain('>Utrecht<');
    expect(xml).not.toContain('qti-printed-variable');
    expect(xml).not.toContain('qti-template-processing');
  });
});

describe('storyboard: hint ladder', () => {
  const { sb } = board('item-fraction-hints');

  it('reads the hint button and the wrong-answer reaction', () => {
    expect(sb.frames.map(f => f.title)).toEqual(['Working', 'Hint 1', 'Hint 2', 'Revealed', 'Solved']);
    expect(sb.arrows.find(a => a.to.endsWith('=hint1'))!.label).toBe('When the candidate presses “Give me a hint”');
    expect(sb.frames[0].followUps.map(f => `${f.variable}=${f.value}`)).toEqual(['CHECK=wrong']);
    expect(sb.frames[0].followUps[0].label).toBe('In all other cases');
  });
});

describe('storyboard: edge cases', () => {
  it('shows a single frame for an item without states', () => {
    const xml = `<qti-assessment-item ${NS} identifier="S" title="S" adaptive="false" time-dependent="false">
      <qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="identifier"/>
      <qti-item-body><p>Static</p></qti-item-body></qti-assessment-item>`;
    const sb = buildStoryboard(analyzeItem(parseItem(xml, 's.xml', [])));
    expect(sb.frames).toHaveLength(1);
    expect(sb.arrows).toHaveLength(0);
    expect(sb.notes[0]).toMatch(/single frame/);
  });

  it('humanizes state values', () => {
    expect(humanize('openingGambit')).toBe('Opening gambit');
    expect(humanize('hint2')).toBe('Hint 2');
    expect(humanize('NULL')).toBe('Start');
  });
});
