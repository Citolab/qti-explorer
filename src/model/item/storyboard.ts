import { parseExpression } from '../parser/expressions';
import { attr, children, descendants, parseXml } from '../parser/xml';
import type { Assignment, FeedbackElement, InteractionInfo, ItemLogic, PathCondition, StateMachine, StateTransition } from './logic';
import { isShown } from './logic';

/**
 * Storyboard — what the candidate sees at each moment of an item, and what moves them on.
 *
 * Frames are the states of the item's main state variable (e.g. STAGE or STORY). Each frame
 * knows which feedback is visible, which is new compared to the previous frame, which modal
 * feedback pops up, and which follow-up reactions happen without changing the main state.
 * Arrows carry plain-language labels derived from the conditions ("the candidate chooses
 * “Tom”"), with the original QTI expression kept alongside.
 *
 * Framework-independent; the canvas renders frames with qti-components from `frameXml`.
 * Every element has an `origin` so sketched additions (and later: template blanks) can live
 * next to what was derived from the item.
 */

export type Origin = 'item' | 'sketch';

export interface FollowUp {
  id: string;
  /** Plain-language trigger, e.g. "the candidate chooses “Always switch”". */
  label: string;
  /** QTI guard text. */
  detail: string;
  variable: string;
  value: string;
  /** Feedback (usually modal) that appears as a result. */
  feedback: string[];
}

export interface StoryFrame {
  id: string;
  origin: Origin;
  index: number;
  title: string;
  /** Value of the main state variable in this frame (`NULL` when unset). */
  state: string;
  /** Values of other single-valued state variables in this frame. */
  values: Record<string, string>;
  /** Visible block/inline feedback ids. */
  visible: string[];
  /** Subset of `visible` that is new compared to the frame before. */
  added: string[];
  /** Feedback keyed on containers that changes per answer (shown with a marker). */
  progressive: string[];
  /** Modal feedback that pops up when this frame is reached. */
  modals: string[];
  /** Response identifiers of interactions visible in this frame. */
  interactions: string[];
  followUps: FollowUp[];
  /** Plain-language conditions under which the item stays in this frame (self-transitions). */
  loops: string[];
  initial: boolean;
  terminal: boolean;
}

export interface StoryArrow {
  id: string;
  origin: Origin;
  from: string;
  to: string;
  /** Plain-language label. */
  label: string;
  /** Original QTI guard. */
  detail: string;
  transition: string;
  /** True when the rule applies from any state (drawn from the start frame). */
  fromAny: boolean;
}

export interface Storyboard {
  /** Main state variable, if any. */
  primary?: string;
  frames: StoryFrame[];
  arrows: StoryArrow[];
  /** Notes about simplifications made, shown in the UI. */
  notes: string[];
}

// -----------------------------------------------------------------------------------------------
// Plain-language conditions
// -----------------------------------------------------------------------------------------------

const quote = (s: string) => `“${s}”`;

function describeVar(id: string, logic: ItemLogic): { interaction?: InteractionInfo; isResponse: boolean } {
  const interaction = logic.interactions.find(i => i.responseIdentifier === id);
  const v = logic.variables.find(x => x.identifier === id);
  return { interaction, isResponse: v?.kind === 'response' };
}

function questionOf(i: InteractionInfo | undefined, id: string, logic?: ItemLogic): string {
  const text = i?.prompt ?? i?.title ?? i?.context;
  if (!text) return id;
  // Several fields under the same question (e.g. numerator and denominator): name the field.
  const shared = logic?.interactions.filter(x => (x.prompt ?? x.title ?? x.context) === text).length ?? 1;
  return shared > 1 ? `${quote(text)} (${id})` : quote(text);
}

/** Renders a QTI condition element as a sentence fragment; falls back to the expression text. */
export function describeCondition(el: Element, logic: ItemLogic): string {
  const kids = children(el);
  const ln = el.localName;
  const varOf = (e?: Element) => (e?.localName === 'qti-variable' ? attr(e, 'identifier') : undefined);

  if (ln === 'qti-and') return kids.map(k => describeCondition(k, logic)).join(' and ');
  if (ln === 'qti-or') return kids.map(k => describeCondition(k, logic)).join(' or ');

  if (ln === 'qti-not' && kids[0]?.localName === 'qti-is-null') {
    const id = varOf(children(kids[0])[0]);
    if (id) {
      const { interaction, isResponse } = describeVar(id, logic);
      if (interaction?.type === 'end-attempt') return `the candidate presses ${questionOf(interaction, id, logic)}`;
      if (isResponse) return `the candidate answers ${questionOf(interaction, id, logic)}`;
      return `${id} has a value`;
    }
  }
  if (ln === 'qti-is-null') {
    const id = varOf(kids[0]);
    if (id) {
      const { interaction, isResponse } = describeVar(id, logic);
      return isResponse ? `there is no answer to ${questionOf(interaction, id, logic)}` : `${id} is empty`;
    }
  }
  if ((ln === 'qti-match' || ln === 'qti-equal') && kids.length === 2) {
    const [a, b] = varOf(kids[0]) ? [kids[0], kids[1]] : [kids[1], kids[0]];
    const id = varOf(a);
    if (id) {
      const { interaction, isResponse } = describeVar(id, logic);
      if (b.localName === 'qti-correct' && attr(b, 'identifier') === id) {
        const decl = logic.variables.find(v => v.identifier === id);
        const label = decl?.correctResponse && interaction?.choiceLabels[decl.correctResponse];
        return `the answer to ${questionOf(interaction, id, logic)} is correct${label ? ` (${quote(label)})` : ''}`;
      }
      if (b.localName === 'qti-base-value') {
        const value = b.textContent?.trim() ?? '';
        if (interaction?.type === 'end-attempt' && value === 'true') return `the candidate presses ${questionOf(interaction, id, logic)}`;
        if (interaction?.choiceLabels[value]) return `the candidate chooses ${quote(interaction.choiceLabels[value])}`;
        if (isResponse) return `the answer to ${questionOf(interaction, id, logic)} is ${value}`;
        return `${id} is ${value}`;
      }
      if (isResponse) return `the answer to ${questionOf(interaction, id, logic)} equals ${parseExpression(b).text}`;
    }
  }
  // Container sizes: "at most 1 left in REMAINING", "at least 3 in QUESTIONED".
  if (['qti-lt', 'qti-lte', 'qti-gt', 'qti-gte'].includes(ln) && kids[0]?.localName === 'qti-container-size' && kids[1]?.localName === 'qti-base-value') {
    const id = varOf(children(kids[0])[0]) ?? 'the list';
    const n = Number(kids[1].textContent?.trim());
    const phrase = { 'qti-lt': `fewer than ${n}`, 'qti-lte': `at most ${n}`, 'qti-gt': `more than ${n}`, 'qti-gte': `at least ${n}` }[ln];
    return `${phrase} left in ${id}`;
  }
  return parseExpression(el).text;
}

function capitalize(s: string) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function transitionLabel(t: StateTransition, logic: ItemLogic): string {
  const parts: string[] = [];
  if (t.viaVariable) {
    const i = logic.interactions.find(x => x.responseIdentifier === t.viaVariable);
    parts.push(i?.choiceLabels[t.to] ? `the candidate chooses ${quote(i.choiceLabels[t.to])}` : `${t.viaVariable} = ${t.to}`);
  }
  parts.push(...t.guardElements.map(e => describeCondition(e, logic)).filter(p => !(t.viaVariable && /^the candidate answers/.test(p))));
  // "the candidate answers Q" is implied by any other condition about Q.
  const pruned = parts.filter(p => {
    const m = p.match(/^the candidate answers (.+)$/);
    return !m || !parts.some(o => o !== p && o.includes(m[1]));
  });
  const body = pruned.join(' and ');
  if (t.otherwise) return body ? `Otherwise, when ${body}` : 'In all other cases';
  return body ? capitalize(`when ${body}`) : 'Always';
}

export function humanize(value: string): string {
  if (value === 'NULL') return 'Start';
  return capitalize(
    value
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/([a-zA-Z])(\d)/g, '$1 $2')
      .replace(/[_-]+/g, ' ')
      .toLowerCase()
  );
}

// -----------------------------------------------------------------------------------------------
// Frames
// -----------------------------------------------------------------------------------------------

/** `a` is executed whenever `b` is: a's path is a prefix of b's path. */
function isPrefix(a: PathCondition[], b: PathCondition[]): boolean {
  return a.length <= b.length && a.every((p, i) => p.element === b[i].element && p.negated === b[i].negated);
}

function constantOf(a: Assignment): string | undefined {
  const m = a.xml.match(/^<qti-set-(?:outcome|template)-value[^>]*>\s*<qti-base-value[^>]*>([^<]*)<\/qti-base-value>/);
  if (m) return m[1].trim();
  if (/^<qti-set-(?:outcome|template)-value[^>]*>\s*<qti-null\s*\/>/.test(a.xml)) return 'NULL';
  return undefined;
}

function pickPrimary(logic: ItemLogic): StateMachine | undefined {
  let best: StateMachine | undefined;
  let bestScore = -1;
  for (const m of logic.machines) {
    const fb = logic.feedback.filter(f => f.outcomeIdentifier === m.variable);
    const score = fb.filter(f => f.kind === 'block').length * 3 + fb.length + m.transitions.length * 2;
    if (score > bestScore) {
      best = m;
      bestScore = score;
    }
  }
  return best;
}

export function buildStoryboard(logic: ItemLogic): Storyboard {
  const primary = pickPrimary(logic);
  const notes: string[] = [];
  const containers = new Set(logic.variables.filter(v => v.cardinality !== 'single').map(v => v.identifier));
  const secondary = logic.machines.filter(m => m !== primary);
  const adaptive = logic.item.adaptive;

  const defaults: Record<string, string> = {};
  for (const v of logic.variables) if (v.cardinality === 'single') defaults[v.identifier] = v.defaultValue ?? 'NULL';
  const containerDefault = (id: string) => (logic.variables.find(v => v.identifier === id)?.defaultValue ?? '').split(/,\s*/).filter(Boolean);

  // Visibility of one feedback element given frame values.
  const shown = (f: FeedbackElement, values: Record<string, string>, touched: Set<string>): 'yes' | 'no' | 'progressive' => {
    if (containers.has(f.outcomeIdentifier)) {
      if (touched.has(f.outcomeIdentifier)) return 'progressive';
      return isShown(f, containerDefault(f.outcomeIdentifier)) ? 'yes' : 'no';
    }
    const value = values[f.outcomeIdentifier] ?? 'NULL';
    return isShown(f, value === 'NULL' ? null : value) ? 'yes' : 'no';
  };

  if (!primary) {
    const frame = makeFrame('frame:start', 0, 'Item', 'NULL', { ...defaults }, new Set(), true);
    notes.push('This item has no state variables: the storyboard shows a single frame.');
    return { frames: [frame], arrows: [], notes };
  }

  function makeFrame(id: string, index: number, title: string, state: string, values: Record<string, string>, touched: Set<string>, initial: boolean): StoryFrame {
    const visible: string[] = [];
    const progressive: string[] = [];
    const modals: string[] = [];
    for (const f of logic.feedback) {
      const s = shown(f, values, touched);
      if (s === 'no') continue;
      if (f.kind === 'modal') {
        if (s === 'yes') modals.push(f.id);
        continue;
      }
      visible.push(f.id);
      if (s === 'progressive') progressive.push(f.id);
    }
    const visibleSet = new Set(visible);
    const interactions = logic.interactions.filter(i => i.insideOf.every(x => visibleSet.has(x))).map(i => i.responseIdentifier);
    return { id, origin: 'item', index, title, state, values, visible, added: [], progressive, modals, interactions, followUps: [], loops: [], initial, terminal: false };
  }

  // Order states by their longest route from the initial state, so a story reads left to right
  // (briefing → investigating → accuse) even when shortcuts exist.
  const initialState = primary.states.find(s => s.initial)?.value ?? 'NULL';
  const rank = new Map<string, number>([[initialState, 0]]);
  const edges = primary.transitions.flatMap(t => (t.from.includes('*') ? [initialState] : t.from).map(f => [f, t.to] as const)).filter(([f, to]) => f !== to);
  for (let round = 0; round < primary.states.length; round++) {
    let changed = false;
    for (const [f, to] of edges) {
      const r = rank.get(f);
      if (r === undefined || to === initialState) continue;
      if ((rank.get(to) ?? -1) < r + 1) {
        rank.set(to, r + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const declOrder = primary.states.map(s => s.value);
  const order = [...declOrder].sort((a, b) => (rank.get(a) ?? 99) - (rank.get(b) ?? 99) || declOrder.indexOf(a) - declOrder.indexOf(b));

  const frameId = (state: string) => `frame:${primary.variable}=${state}`;
  const frames = new Map<string, StoryFrame>();
  const touchedOf = new Map<string, Set<string>>();
  const entering = new Map<string, StateTransition>();

  // Initial frame uses default values.
  const initValues = { ...defaults, [primary.variable]: initialState };
  frames.set(initialState, makeFrame(frameId(initialState), 0, humanize(initialState === 'NULL' ? 'NULL' : initialState), initialState, initValues, new Set(), true));
  touchedOf.set(initialState, new Set());

  for (const state of order.slice(1)) {
    // Enter from the most "recent" earlier frame (highest rank), e.g. accuse via investigating.
    const candidates = primary.transitions
      .filter(x => x.to === state)
      .flatMap(x => (x.from.includes('*') ? [initialState] : x.from).filter(f => frames.has(f)).map(f => ({ t: x, f })));
    candidates.sort((a, b) => (rank.get(b.f) ?? 0) - (rank.get(a.f) ?? 0));
    const t = candidates[0]?.t ?? primary.transitions.find(x => x.to === state);
    const source = candidates[0]?.f ?? initialState;
    const srcFrame = frames.get(source) ?? frames.get(initialState)!;
    const values = { ...srcFrame.values, [primary.variable]: state };
    const touched = new Set(touchedOf.get(source) ?? []);
    if (t) {
      entering.set(state, t);
      for (const a of logic.assignments) {
        if (!isPrefix(a.path, t.assignment.path) || a === t.assignment) continue;
        if (containers.has(a.target)) touched.add(a.target);
        else if (secondary.some(m => m.variable === a.target)) {
          const c = constantOf(a);
          if (c !== undefined) values[a.target] = c;
        }
      }
    }
    touchedOf.set(state, touched);
    frames.set(state, makeFrame(frameId(state), frames.size, humanize(state), state, values, touched, false));
  }

  // Arrows (self-transitions become frame loops).
  const arrows: StoryArrow[] = [];
  for (const t of primary.transitions) {
    const label = transitionLabel(t, logic);
    const sources = t.from.includes('*') ? [initialState] : t.from;
    for (const f of sources) {
      if (!frames.has(f) || !frames.has(t.to)) continue;
      if (f === t.to) {
        frames.get(f)!.loops.push(label);
        continue;
      }
      arrows.push({
        id: `arrow:${t.id}:${f}`,
        origin: 'item',
        from: frameId(f),
        to: frameId(t.to),
        label: t.from.includes('*') && adaptive ? `${label} (at any point)` : label,
        detail: t.guard,
        transition: t.id,
        fromAny: t.from.includes('*')
      });
    }
  }

  // Added content relative to the entering frame's source.
  for (const [state, frame] of frames) {
    const t = entering.get(state);
    if (!t) continue;
    const srcState = (t.from.includes('*') ? [initialState] : t.from).filter(f => frames.has(f) && f !== state).sort((a, b) => (rank.get(b) ?? 0) - (rank.get(a) ?? 0))[0] ?? initialState;
    const src = frames.get(srcState);
    const before = new Set(src?.visible ?? []);
    frame.added = frame.visible.filter(id => !before.has(id) || frame.progressive.includes(id) && !src?.progressive.includes(id));
  }
  for (const frame of frames.values()) frame.terminal = !arrows.some(a => a.from === frame.id);

  // Follow-ups: secondary transitions that do not coincide with a change of the main state.
  for (const m of secondary) {
    for (const t of m.transitions) {
      const coincides = primary.transitions.some(p => isPrefix(t.assignment.path, p.assignment.path) || isPrefix(p.assignment.path, t.assignment.path));
      if (coincides) continue;
      const fb = logic.feedback.filter(f => f.outcomeIdentifier === m.variable && isShown(f, t.to)).map(f => f.id);
      const follow: FollowUp = {
        id: `follow:${t.id}`,
        label: transitionLabel(t, logic),
        detail: t.guard,
        variable: m.variable,
        value: t.to,
        feedback: fb
      };
      for (const frame of frames.values()) {
        const applies = t.from.includes('*') ? !frame.terminal : t.from.includes(frame.values[m.variable] ?? 'NULL');
        if (applies) frame.followUps.push(follow);
      }
    }
  }

  if (containers.size && logic.feedback.some(f => containers.has(f.outcomeIdentifier))) {
    notes.push('Feedback keyed on multiple-cardinality variables changes per answer; it is marked “per answer” once processing starts changing that variable.');
  }
  if (primary.transitions.some(t => t.from.includes('*')) && adaptive) {
    notes.push('Rules that apply in any state are drawn from the start frame.');
  }
  return { primary: primary.variable, frames: [...frames.values()].sort((a, b) => a.index - b.index), arrows, notes };
}

// -----------------------------------------------------------------------------------------------
// Render-only XML per frame
// -----------------------------------------------------------------------------------------------

const STYLES = {
  base: 'display:block;border-left:3px solid #14b8a6;background:#f0fdfa;padding:6px 10px;margin:6px 0;border-radius:6px;',
  added: 'display:block;outline:2px solid #7c3aed;background:#faf5ff;padding:6px 10px;margin:8px 0;border-radius:8px;',
  progressive: 'display:block;outline:2px dashed #f59e0b;background:#fffbeb;padding:6px 10px;margin:8px 0;border-radius:8px;',
  inlineBase: 'background:#ccfbf1;border-radius:4px;padding:0 3px;',
  inlineAdded: 'background:#ede9fe;outline:1.5px solid #7c3aed;border-radius:4px;padding:0 3px;',
  inlineProgressive: 'background:#fef3c7;outline:1.5px dashed #f59e0b;border-radius:4px;padding:0 3px;',
  tag: 'display:inline-block;font:600 11px/16px system-ui,sans-serif;padding:0 6px;border-radius:99px;margin-bottom:4px;color:#fff;',
  chip: 'display:inline-block;font:600 0.85em/1.4 ui-monospace,monospace;padding:0 5px;border-radius:5px;background:#e0f2fe;color:#0369a1;'
};

/**
 * Builds a render-only copy of the item for one frame: hidden feedback is removed, visible
 * feedback is unwrapped (so it shows regardless of runtime outcome values) and outlined, modal
 * feedback is removed (the board shows it as a card), and printed variables become chips with
 * sample values. The package file is never modified.
 */
export function frameXml(logic: ItemLogic, frame: StoryFrame, samples: Record<string, string | string[] | null> = {}): string {
  const doc = parseXml(logic.item.xml, logic.item.file);
  const root = doc.documentElement;
  const ns = root.namespaceURI;
  const el = (name: string) => (ns ? doc.createElementNS(ns, name) : doc.createElement(name));
  const visible = new Set(frame.visible);
  const added = new Set(frame.added);
  const progressive = new Set(frame.progressive);

  const kinds: [string, FeedbackElement['kind']][] = [
    ['qti-feedback-block', 'block'],
    ['qti-feedback-inline', 'inline'],
    ['qti-modal-feedback', 'modal']
  ];
  // Resolve ids exactly as the logic analysis assigns them (kind + document order).
  const targets: { node: Element; fb: FeedbackElement }[] = [];
  for (const [ln, kind] of kinds) {
    const fbs = logic.feedback.filter(f => f.kind === kind);
    descendants(root, ln).forEach((node, i) => fbs[i] && targets.push({ node, fb: fbs[i] }));
  }
  for (const { node, fb } of targets) {
    if (!node.parentNode) continue;
    if (fb.kind === 'modal' || !visible.has(fb.id)) {
      node.parentNode.removeChild(node);
      continue;
    }
    const isAdded = added.has(fb.id);
    const isProg = progressive.has(fb.id);
    const wrapper = el(fb.kind === 'inline' ? 'span' : 'div');
    wrapper.setAttribute(
      'style',
      fb.kind === 'inline'
        ? isProg ? STYLES.inlineProgressive : isAdded ? STYLES.inlineAdded : STYLES.inlineBase
        : isProg ? STYLES.progressive : isAdded ? STYLES.added : STYLES.base
    );
    wrapper.setAttribute('data-feedback', fb.id);
    if (isAdded) wrapper.setAttribute('data-sb-new', '');
    if (fb.kind !== 'inline' && (isAdded || isProg)) {
      const tag = el('span');
      tag.setAttribute('style', STYLES.tag + `background:${isAdded ? '#7c3aed' : '#d97706'};`);
      tag.textContent = isAdded ? '✚ new' : '↻ per answer';
      wrapper.appendChild(tag);
    }
    const body = children(node).find(c => c.localName === 'qti-content-body');
    const content = body ? Array.from(body.childNodes) : Array.from(node.childNodes);
    content.forEach(c => wrapper.appendChild(c));
    node.parentNode.replaceChild(wrapper, node);
  }
  for (const pv of descendants(root, 'qti-printed-variable')) {
    const id = attr(pv, 'identifier') ?? '?';
    const value = samples[id];
    const chip = el('span');
    chip.setAttribute('style', STYLES.chip);
    chip.setAttribute('title', id);
    chip.textContent = value === undefined || value === null ? `⟨${id}⟩` : Array.isArray(value) ? value.join(', ') : value;
    pv.parentNode?.replaceChild(chip, pv);
  }
  // Template processing would draw new random values per frame; printed values come from samples.
  children(root, 'qti-template-processing').forEach(n => root.removeChild(n));
  return new XMLSerializer().serializeToString(doc);
}

/** Plain text of a feedback element with printed variables filled in (for modal cards). */
export function feedbackSampleText(fb: FeedbackElement, samples: Record<string, string | string[] | null>): string {
  return fb.text.replace(/⟨([^⟩]+)⟩/g, (m, id) => {
    const v = samples[id];
    return v === undefined || v === null ? m : Array.isArray(v) ? v.join(', ') : v;
  });
}
