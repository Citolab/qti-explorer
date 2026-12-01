import type { Expression, OutcomeRule, VariableRef } from '../types';
import { attr, children, serialize } from './xml';

/**
 * Renders QTI expressions as readable text and collects the variables they read.
 *
 * Only a well-defined subset is rendered as text; every operator outside that subset is
 * reported in `Expression.unsupported` and displayed verbatim as `‹qti-xyz›` — the explorer
 * never guesses what an unknown operator means.
 */

const INFIX: Record<string, string> = {
  'qti-and': ' and ',
  'qti-or': ' or ',
  'qti-equal': ' = ',
  'qti-not-equal': ' ≠ ',
  'qti-lt': ' < ',
  'qti-lte': ' ≤ ',
  'qti-gt': ' > ',
  'qti-gte': ' ≥ ',
  'qti-sum': ' + ',
  'qti-subtract': ' − ',
  'qti-product': ' × ',
  'qti-divide': ' ÷ ',
  'qti-match': ' = ',
  'qti-member': ' ∈ ',
  'qti-contains': ' contains ',
  'qti-string-match': ' ≈ ',
  'qti-power': ' ^ ',
  'qti-integer-divide': ' div ',
  'qti-integer-modulus': ' mod ',
  'qti-equal-rounded': ' ≈ ',
  'qti-duration-lt': ' < ',
  'qti-duration-gte': ' ≥ ',
  'qti-delete': ' without ',
  'qti-inside': ' inside '
};

const FUNCTION: Record<string, string> = {
  'qti-not': 'not',
  'qti-is-null': 'isNull',
  'qti-max': 'max',
  'qti-min': 'min',
  'qti-round': 'round',
  'qti-truncate': 'truncate',
  'qti-integer-to-float': 'float',
  'qti-multiple': 'multiple',
  'qti-ordered': 'ordered',
  'qti-container-size': 'size',
  'qti-random': 'random',
  'qti-index': 'index',
  'qti-field-value': 'field',
  'qti-pattern-match': 'pattern',
  'qti-substring': 'substring',
  'qti-gcd': 'gcd',
  'qti-lcm': 'lcm',
  'qti-repeat': 'repeat',
  'qti-round-to': 'roundTo',
  'qti-stats-operator': 'stats',
  'qti-math-operator': 'math',
  'qti-any-n': 'anyN',
  'qti-map-response': 'mapResponse',
  'qti-map-response-point': 'mapResponsePoint'
};

const AGGREGATES: Record<string, string> = {
  'qti-test-variables': 'Σ',
  'qti-outcome-maximum': 'max Σ',
  'qti-outcome-minimum': 'min Σ',
  'qti-number-correct': '#correct',
  'qti-number-incorrect': '#incorrect',
  'qti-number-presented': '#presented',
  'qti-number-responded': '#responded',
  'qti-number-selected': '#selected'
};

interface Ctx {
  variables: VariableRef[];
  unsupported: Set<string>;
}

function splitId(id: string): { scope?: string; identifier: string } {
  const dot = id.indexOf('.');
  if (dot > 0) return { scope: id.slice(0, dot), identifier: id.slice(dot + 1) };
  return { identifier: id };
}

function categories(el: Element, name: string): string[] | undefined {
  const v = attr(el, name);
  return v ? v.split(/\s+/).filter(Boolean) : undefined;
}

function render(el: Element, ctx: Ctx, depth: number): string {
  const name = el.localName;
  const kids = children(el);
  const wrap = (s: string) => (depth > 0 ? `(${s})` : s);

  switch (name) {
    case 'qti-base-value':
      return attr(el, 'base-type') === 'string' ? `"${el.textContent?.trim()}"` : (el.textContent?.trim() ?? '');
    case 'qti-variable': {
      const id = attr(el, 'identifier') ?? '?';
      ctx.variables.push({ ...splitId(id), via: name });
      return id;
    }
    case 'qti-correct': {
      const id = attr(el, 'identifier') ?? '?';
      ctx.variables.push({ ...splitId(id), via: name });
      return `correct(${id})`;
    }
    case 'qti-default': {
      const id = attr(el, 'identifier') ?? '?';
      ctx.variables.push({ ...splitId(id), via: name });
      return `default(${id})`;
    }
    case 'qti-null':
      return 'NULL';
    case 'qti-math-constant':
      return attr(el, 'name') ?? 'const';
    case 'qti-random-integer':
      return `randomInt(${attr(el, 'min') ?? 0}..${attr(el, 'max') ?? '?'})`;
    case 'qti-random-float':
      return `randomFloat(${attr(el, 'min') ?? 0}..${attr(el, 'max') ?? '?'})`;
  }

  if (name in AGGREGATES) {
    const variableIdentifier = attr(el, 'variable-identifier') ?? attr(el, 'outcome-identifier');
    const sectionIdentifier = attr(el, 'section-identifier');
    const include = categories(el, 'include-category');
    const exclude = categories(el, 'exclude-category');
    ctx.variables.push({
      identifier: variableIdentifier ?? '*',
      via: name,
      sectionIdentifier,
      includeCategories: include,
      excludeCategories: exclude
    });
    const filters = [
      sectionIdentifier && `section ${sectionIdentifier}`,
      include && `category ${include.join('|')}`,
      exclude && `not ${exclude.join('|')}`
    ].filter(Boolean);
    const label = AGGREGATES[name];
    const subject = variableIdentifier ?? 'items';
    return `${label}${variableIdentifier ? ` ${subject}` : ''}${filters.length ? ` [${filters.join(', ')}]` : ''}`;
  }

  if (name in INFIX) {
    let op = INFIX[name];
    // Comparisons read better with the variable first: `STORY = tempter`, not `tempter = STORY`.
    if ((name === 'qti-match' || name === 'qti-equal') && kids.length === 2 && kids[0].localName === 'qti-base-value' && kids[1].localName !== 'qti-base-value') {
      return wrap([kids[1], kids[0]].map(k => render(k, ctx, depth + 1)).join(op));
    }
    if (name === 'qti-string-match' && attr(el, 'case-sensitive') === 'false') op = ' ≈ⁱ ';
    return wrap(kids.map(k => render(k, ctx, depth + 1)).join(op));
  }

  // not(isNull(X)) reads better as "X ≠ NULL".
  if (name === 'qti-not' && kids.length === 1 && kids[0].localName === 'qti-is-null' && children(kids[0]).length === 1) {
    return `${render(children(kids[0])[0], ctx, depth + 1)} ≠ NULL`;
  }

  if (name in FUNCTION) {
    const extras: string[] = [];
    if (name === 'qti-math-operator' || name === 'qti-stats-operator') extras.push(attr(el, 'name') ?? '');
    if (name === 'qti-map-response' || name === 'qti-map-response-point') {
      const id = attr(el, 'identifier') ?? '?';
      ctx.variables.push({ ...splitId(id), via: name });
      return `${FUNCTION[name]}(${id})`;
    }
    if (name === 'qti-pattern-match') extras.push(`/${attr(el, 'pattern') ?? ''}/`);
    if (name === 'qti-any-n') extras.push(`${attr(el, 'min')}..${attr(el, 'max')}`);
    return `${FUNCTION[name]}(${[...extras, ...kids.map(k => render(k, ctx, 0))].filter(Boolean).join(', ')})`;
  }

  if (name === 'qti-custom-operator') {
    ctx.unsupported.add(name);
    return `‹custom-operator ${attr(el, 'class') ?? attr(el, 'definition') ?? ''}›`;
  }

  ctx.unsupported.add(name);
  // Still collect variables read inside unknown operators so dependencies are not lost.
  kids.forEach(k => render(k, ctx, depth + 1));
  return `‹${name}›`;
}

function constantOf(el: Element): boolean | undefined {
  if (el.localName === 'qti-base-value' && attr(el, 'base-type') === 'boolean') {
    const v = el.textContent?.trim().toLowerCase();
    if (v === 'true' || v === '1') return true;
    if (v === 'false' || v === '0') return false;
  }
  return undefined;
}

export function parseExpression(el: Element | undefined): Expression {
  if (!el) return { text: '(missing expression)', xml: '', variables: [], unsupported: ['(missing)'] };
  const ctx: Ctx = { variables: [], unsupported: new Set() };
  const text = render(el, ctx, 0);
  return {
    text,
    xml: serialize(el),
    variables: ctx.variables,
    unsupported: [...ctx.unsupported],
    constant: constantOf(el)
  };
}

/** Parses outcome/response processing rules (`qti-set-outcome-value`, conditions, ...). */
export function parseRules(container: Element | undefined): OutcomeRule[] {
  if (!container) return [];
  return children(container).map(parseRule);
}

function parseRule(el: Element): OutcomeRule {
  const name = el.localName;
  const xml = serialize(el);
  switch (name) {
    case 'qti-set-outcome-value':
    case 'qti-set-template-value':
    case 'qti-set-correct-response':
    case 'qti-set-default-value': {
      const target = attr(el, 'identifier');
      const expression = parseExpression(children(el)[0]);
      return {
        kind: 'set',
        target,
        expression,
        summary: `${target} ← ${expression.text}`,
        reads: expression.variables,
        writes: target ? [target] : [],
        xml
      };
    }
    case 'qti-lookup-outcome-value': {
      const target = attr(el, 'identifier');
      const expression = parseExpression(children(el)[0]);
      return {
        kind: 'lookup',
        target,
        expression,
        summary: `${target} ← lookup(${expression.text})`,
        reads: expression.variables,
        writes: target ? [target] : [],
        xml
      };
    }
    case 'qti-outcome-condition':
    case 'qti-response-condition':
    case 'qti-template-condition': {
      const reads: VariableRef[] = [];
      const writes: string[] = [];
      const parts: string[] = [];
      for (const branch of children(el)) {
        const kids = children(branch);
        const isElse = branch.localName.endsWith('-else');
        const cond = isElse ? undefined : parseExpression(kids[0]);
        if (cond) reads.push(...cond.variables);
        const nested = (isElse ? kids : kids.slice(1)).map(parseRule);
        nested.forEach(r => {
          reads.push(...r.reads);
          writes.push(...r.writes);
        });
        const label = isElse ? 'else' : branch.localName.endsWith('-else-if') ? `else if ${cond!.text}` : `if ${cond!.text}`;
        parts.push(`${label}: ${nested.map(n => n.summary).join('; ') || '—'}`);
      }
      return { kind: 'condition', summary: parts.join(' · '), reads, writes: [...new Set(writes)], xml };
    }
    case 'qti-exit-test':
    case 'qti-exit-response':
    case 'qti-exit-template':
      return { kind: 'exit', summary: name.replace('qti-', ''), reads: [], writes: [], xml };
    case 'qti-response-processing-fragment':
    case 'qti-outcome-processing-fragment': {
      const nested = children(el).map(parseRule);
      return {
        kind: 'fragment',
        summary: nested.map(n => n.summary).join('; '),
        reads: nested.flatMap(n => n.reads),
        writes: nested.flatMap(n => n.writes),
        xml
      };
    }
    default:
      return { kind: 'unsupported', summary: `‹${name}› (not interpreted)`, reads: [], writes: [], xml };
  }
}
