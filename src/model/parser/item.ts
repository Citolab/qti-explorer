import type { AssessmentItem, AssessmentStimulus, Diagnostic, Interaction, VariableDeclaration } from '../types';
import { isExternalUrl, resolveHref } from '../package/files';
import { parseRules } from './expressions';
import { attr, boolAttr, child, children, descendants, isQti3Namespace, numAttr, parseXml, rootNamespace, textOf } from './xml';

const ASSET_ATTRS = ['src', 'href', 'data', 'poster'];

/** Collects package-relative asset paths referenced from the given element. */
export function collectAssets(root: Element, file: string): string[] {
  const out = new Set<string>();
  const all = root.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    const ln = el.localName;
    // Item/stimulus references are tracked separately, not as assets.
    if (ln === 'qti-assessment-stimulus-ref' || ln === 'qti-assessment-item-ref') continue;
    if (ln === 'a') continue; // hyperlinks are navigation, not embedded assets
    for (const a of ASSET_ATTRS) {
      const v = el.getAttribute(a);
      if (v && !isExternalUrl(v) && !v.startsWith('#') && !v.startsWith('data:')) out.add(resolveHref(file, v));
    }
  }
  return [...out];
}

function parseDeclarations(root: Element): VariableDeclaration[] {
  const out: VariableDeclaration[] = [];
  const map: [string, VariableDeclaration['kind']][] = [
    ['qti-response-declaration', 'response'],
    ['qti-outcome-declaration', 'outcome'],
    ['qti-template-declaration', 'template'],
    ['qti-context-declaration', 'context']
  ];
  for (const [ln, kind] of map) {
    for (const d of children(root, ln)) out.push(parseDeclaration(d, kind));
  }
  return out;
}

export function parseDeclaration(d: Element, kind: VariableDeclaration['kind']): VariableDeclaration {
  const values = (container?: Element) =>
    container
      ? children(container, 'qti-value')
          .map(v => v.textContent?.trim() ?? '')
          .join(', ')
      : undefined;
  return {
    identifier: attr(d, 'identifier') ?? '?',
    kind,
    cardinality: attr(d, 'cardinality') ?? 'single',
    baseType: attr(d, 'base-type'),
    defaultValue: values(child(d, 'qti-default-value')),
    correctResponse: values(child(d, 'qti-correct-response')),
    normalMaximum: numAttr(d, 'normal-maximum')
  };
}

const CHOICE_CHILDREN = [
  'qti-simple-choice',
  'qti-inline-choice',
  'qti-hottext',
  'qti-hotspot-choice',
  'qti-simple-associable-choice',
  'qti-gap-text',
  'qti-gap-img',
  'qti-associable-hotspot'
];

function parseInteractions(body: Element | undefined): Interaction[] {
  if (!body) return [];
  const out: Interaction[] = [];
  const all = body.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (!el.localName.endsWith('-interaction')) continue;
    let choiceCount = 0;
    for (const c of CHOICE_CHILDREN) choiceCount += descendants(el, c).length;
    out.push({
      type: el.localName.replace(/^qti-/, '').replace(/-interaction$/, ''),
      responseIdentifier: attr(el, 'response-identifier'),
      prompt: textOf(child(el, 'qti-prompt'), 160) || undefined,
      choiceCount: choiceCount || undefined
    });
  }
  return out;
}

/** Plain-text preview of an item body, without prompts' interaction scaffolding noise. */
function bodyPreview(body: Element | undefined): string {
  if (!body) return '';
  const clone = body.cloneNode(true) as Element;
  // Drop choices so the preview reads as the stem/prompt.
  for (const c of CHOICE_CHILDREN) descendants(clone, c).forEach(n => n.parentNode?.removeChild(n));
  descendants(clone, 'qti-feedback-block').forEach(n => n.parentNode?.removeChild(n));
  descendants(clone, 'qti-feedback-inline').forEach(n => n.parentNode?.removeChild(n));
  return textOf(clone, 220);
}

export function parseItem(xml: string, file: string, diagnostics: Diagnostic[]): AssessmentItem {
  const doc = parseXml(xml, file);
  const root = doc.documentElement;
  const ns = rootNamespace(doc);
  if (root.localName !== 'qti-assessment-item') {
    diagnostics.push({
      code: 'item.not-qti3',
      severity: 'error',
      file,
      message:
        root.localName === 'assessmentItem'
          ? `${file} is a QTI 2.x item (<assessmentItem>). Only QTI 3 is supported.`
          : `${file}: expected <qti-assessment-item> but found <${root.localName}>.`
    });
  } else if (ns && !isQti3Namespace(ns)) {
    diagnostics.push({ code: 'item.namespace', severity: 'warning', file, message: `${file}: unexpected namespace ${ns}` });
  }

  const body = child(root, 'qti-item-body');
  const rp = child(root, 'qti-response-processing');
  const stimulusRefs = children(root, 'qti-assessment-stimulus-ref').map(s => {
    const href = attr(s, 'href') ?? '';
    return { identifier: attr(s, 'identifier') ?? '?', href, resolvedPath: resolveHref(file, href) };
  });
  const interactions = parseInteractions(body);

  const item: AssessmentItem = {
    file,
    identifier: attr(root, 'identifier') ?? file,
    title: attr(root, 'title'),
    adaptive: boolAttr(root, 'adaptive', false),
    timeDependent: boolAttr(root, 'time-dependent', false),
    language: attr(root, 'xml:lang') ?? attr(root, 'lang'),
    interactions,
    variables: parseDeclarations(root),
    responseProcessing: {
      template: rp ? attr(rp, 'template') : undefined,
      rules: parseRules(rp)
    },
    stimulusRefs,
    assets: collectAssets(root, file),
    textPreview: bodyPreview(body),
    xml,
    hasFeedback: descendants(root, 'qti-modal-feedback').length + descendants(root, 'qti-feedback-block').length > 0,
    hasPci: descendants(root, 'qti-portable-custom-interaction').length > 0
  };

  if (item.adaptive) {
    diagnostics.push({
      code: 'item.adaptive',
      severity: 'info',
      file,
      message: `${item.identifier} is adaptive; multi-attempt item-level adaptivity is not simulated.`
    });
  }
  if (item.hasPci) {
    diagnostics.push({
      code: 'item.pci',
      severity: 'info',
      file,
      message: `${item.identifier} contains a portable custom interaction; previews may be incomplete.`
    });
  }
  if (descendants(root, 'qti-custom-interaction').length) {
    diagnostics.push({
      code: 'item.custom-interaction',
      severity: 'warning',
      file,
      message: `${item.identifier} uses qti-custom-interaction, which cannot be previewed.`
    });
  }
  return item;
}

export function parseStimulus(xml: string, file: string, diagnostics: Diagnostic[]): AssessmentStimulus {
  const doc = parseXml(xml, file);
  const root = doc.documentElement;
  if (root.localName !== 'qti-assessment-stimulus') {
    diagnostics.push({
      code: 'stimulus.unexpected-root',
      severity: 'error',
      file,
      message: `${file}: expected <qti-assessment-stimulus> but found <${root.localName}>.`
    });
  }
  return {
    file,
    identifier: attr(root, 'identifier') ?? file,
    title: attr(root, 'title'),
    textPreview: textOf(child(root, 'qti-stimulus-body'), 260),
    assets: collectAssets(root, file),
    xml
  };
}
