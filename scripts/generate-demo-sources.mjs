#!/usr/bin/env node
/**
 * Generates the synthetic QTI 3 demo packages in ./demos.
 *
 * The output is committed so the XML can be read and reviewed directly; this script only
 * exists to keep the three packages consistent when they are edited. Run:
 *   node scripts/generate-demo-sources.mjs
 *
 * All content is synthetic and written for this project.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { itemPackages } from './demo-items.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'demos');

const NS = 'http://www.imsglobal.org/xsd/imsqtiasi_v3p0';
const SCHEMA = `xmlns="${NS}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="${NS} https://purl.imsglobal.org/spec/qti/v3p0/schema/xsd/imsqti_asiv3p0_v1p0.xsd"`;
const RP = t => `https://purl.imsglobal.org/spec/qti/v3p0/rptemplates/${t}.xml`;

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ------------------------------------------------------------------------------------------
// Item builders
// ------------------------------------------------------------------------------------------

const scoreDecls = (max = 1) => `  <qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float" normal-maximum="${max}">
    <qti-default-value><qti-value>0</qti-value></qti-default-value>
  </qti-outcome-declaration>
  <qti-outcome-declaration identifier="MAXSCORE" cardinality="single" base-type="float">
    <qti-default-value><qti-value>${max}</qti-value></qti-default-value>
  </qti-outcome-declaration>`;

function item({ id, title, decls, body, rp, stimuli = [], css = [], lang = 'en' }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-item ${SCHEMA}
  identifier="${id}" title="${esc(title)}" adaptive="false" time-dependent="false" xml:lang="${lang}">
${decls}
${stimuli.map(s => `  <qti-assessment-stimulus-ref identifier="${s.id}" href="${s.href}" title="${esc(s.title)}"/>`).join('\n')}
${css.map(h => `  <qti-stylesheet href="${h}" type="text/css"/>`).join('\n')}
  <qti-item-body>
${body}
  </qti-item-body>
  ${rp}
</qti-assessment-item>
`.replace(/\n\n+/g, '\n');
}

function choiceItem({ id, title, stem, choices, correct, multiple = false, shuffle = true, stimuli, css, extra = '', img }) {
  const card = multiple ? 'multiple' : 'single';
  return item({
    id,
    title,
    stimuli,
    css,
    decls: `  <qti-response-declaration identifier="RESPONSE" cardinality="${card}" base-type="identifier">
    <qti-correct-response>${[].concat(correct).map(c => `<qti-value>${c}</qti-value>`).join('')}</qti-correct-response>
  </qti-response-declaration>
${scoreDecls()}`,
    body: `${stimuli?.length ? stimuli.map(s => `    <div data-stimulus-idref="${s.id}"></div>\n`).join('') : ''}    <p>${stem}</p>
${img ? `    <p><img src="${img.src}" alt="${esc(img.alt)}" width="${img.width ?? 280}"/></p>\n` : ''}${extra}    <qti-choice-interaction response-identifier="RESPONSE" shuffle="${shuffle}" max-choices="${multiple ? 0 : 1}">
      <qti-prompt>${multiple ? 'Select all that apply.' : 'Select one answer.'}</qti-prompt>
${choices.map(([k, t]) => `      <qti-simple-choice identifier="${k}">${t}</qti-simple-choice>`).join('\n')}
    </qti-choice-interaction>`,
    rp: `<qti-response-processing template="${RP('match_correct')}"/>`
  });
}

function textEntryItem({ id, title, before, after, correct, baseType = 'string', stimuli, css, img }) {
  return item({
    id,
    title,
    stimuli,
    css,
    decls: `  <qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="${baseType}">
    <qti-correct-response><qti-value>${correct}</qti-value></qti-correct-response>
  </qti-response-declaration>
${scoreDecls()}`,
    body: `${stimuli?.length ? stimuli.map(s => `    <div data-stimulus-idref="${s.id}"></div>\n`).join('') : ''}${img ? `    <p><img src="${img.src}" alt="${esc(img.alt)}" width="${img.width ?? 300}"/></p>\n` : ''}    <p>${before} <qti-text-entry-interaction response-identifier="RESPONSE" expected-length="6"/> ${after}</p>`,
    rp: `<qti-response-processing template="${RP('match_correct')}"/>`
  });
}

function inlineChoiceItem({ id, title, before, after, options, correct, css }) {
  return item({
    id,
    title,
    css,
    decls: `  <qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="identifier">
    <qti-correct-response><qti-value>${correct}</qti-value></qti-correct-response>
  </qti-response-declaration>
${scoreDecls()}`,
    body: `    <p>${before}
      <qti-inline-choice-interaction response-identifier="RESPONSE" shuffle="false">
${options.map(([k, t]) => `        <qti-inline-choice identifier="${k}">${t}</qti-inline-choice>`).join('\n')}
      </qti-inline-choice-interaction>
      ${after}</p>`,
    rp: `<qti-response-processing template="${RP('match_correct')}"/>`
  });
}

function orderItem({ id, title, prompt, choices, correct, stimuli, css }) {
  return item({
    id,
    title,
    stimuli,
    css,
    decls: `  <qti-response-declaration identifier="RESPONSE" cardinality="ordered" base-type="identifier">
    <qti-correct-response>${correct.map(c => `<qti-value>${c}</qti-value>`).join('')}</qti-correct-response>
  </qti-response-declaration>
${scoreDecls()}`,
    body: `${stimuli?.length ? stimuli.map(s => `    <div data-stimulus-idref="${s.id}"></div>\n`).join('') : ''}    <qti-order-interaction response-identifier="RESPONSE" shuffle="true">
      <qti-prompt>${prompt}</qti-prompt>
${choices.map(([k, t]) => `      <qti-simple-choice identifier="${k}">${t}</qti-simple-choice>`).join('\n')}
    </qti-order-interaction>`,
    rp: `<qti-response-processing template="${RP('match_correct')}"/>`
  });
}

function matchItem({ id, title, prompt, left, right, pairs, css }) {
  return item({
    id,
    title,
    css,
    decls: `  <qti-response-declaration identifier="RESPONSE" cardinality="multiple" base-type="directedPair">
    <qti-correct-response>${pairs.map(p => `<qti-value>${p}</qti-value>`).join('')}</qti-correct-response>
    <qti-mapping default-value="0" lower-bound="0">
${pairs.map(p => `      <qti-map-entry map-key="${p}" mapped-value="1"/>`).join('\n')}
    </qti-mapping>
  </qti-response-declaration>
${scoreDecls(pairs.length)}`,
    body: `    <qti-match-interaction response-identifier="RESPONSE" shuffle="true" max-associations="${pairs.length}">
      <qti-prompt>${prompt}</qti-prompt>
      <qti-simple-match-set>
${left.map(([k, t]) => `        <qti-simple-associable-choice identifier="${k}" match-max="1">${t}</qti-simple-associable-choice>`).join('\n')}
      </qti-simple-match-set>
      <qti-simple-match-set>
${right.map(([k, t]) => `        <qti-simple-associable-choice identifier="${k}" match-max="1">${t}</qti-simple-associable-choice>`).join('\n')}
      </qti-simple-match-set>
    </qti-match-interaction>`,
    rp: `<qti-response-processing template="${RP('map_response')}"/>`
  });
}

function gapMatchItem({ id, title, prompt, gaps, texts, pairs, css }) {
  return item({
    id,
    title,
    css,
    decls: `  <qti-response-declaration identifier="RESPONSE" cardinality="multiple" base-type="directedPair">
    <qti-correct-response>${pairs.map(p => `<qti-value>${p}</qti-value>`).join('')}</qti-correct-response>
    <qti-mapping default-value="0">
${pairs.map(p => `      <qti-map-entry map-key="${p}" mapped-value="1"/>`).join('\n')}
    </qti-mapping>
  </qti-response-declaration>
${scoreDecls(pairs.length)}`,
    body: `    <qti-gap-match-interaction response-identifier="RESPONSE" shuffle="false">
      <qti-prompt>${prompt}</qti-prompt>
${texts.map(([k, t]) => `      <qti-gap-text identifier="${k}" match-max="1">${t}</qti-gap-text>`).join('\n')}
      <p>${gaps}</p>
    </qti-gap-match-interaction>`,
    rp: `<qti-response-processing template="${RP('map_response')}"/>`
  });
}

function extendedTextItem({ id, title, prompt, css, stimuli }) {
  return item({
    id,
    title,
    css,
    stimuli,
    decls: `  <qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="string"/>
  <qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float" external-scored="human" normal-maximum="2">
    <qti-default-value><qti-value>0</qti-value></qti-default-value>
  </qti-outcome-declaration>`,
    body: `${stimuli?.length ? stimuli.map(s => `    <div data-stimulus-idref="${s.id}"></div>\n`).join('') : ''}    <qti-extended-text-interaction response-identifier="RESPONSE" expected-lines="5">
      <qti-prompt>${prompt}</qti-prompt>
    </qti-extended-text-interaction>`,
    rp: ''
  });
}

function sliderItem({ id, title, prompt, css }) {
  return item({
    id,
    title,
    css,
    decls: `  <qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="integer"/>
  <qti-outcome-declaration identifier="CONFIDENCE" cardinality="single" base-type="integer"/>`,
    body: `    <qti-slider-interaction response-identifier="RESPONSE" lower-bound="0" upper-bound="10" step="1">
      <qti-prompt>${prompt}</qti-prompt>
    </qti-slider-interaction>`,
    rp: `<qti-response-processing>
    <qti-set-outcome-value identifier="CONFIDENCE"><qti-variable identifier="RESPONSE"/></qti-set-outcome-value>
  </qti-response-processing>`
  });
}

function hotspotItem({ id, title, prompt, img, spots, correct, css }) {
  return item({
    id,
    title,
    css,
    decls: `  <qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="identifier">
    <qti-correct-response><qti-value>${correct}</qti-value></qti-correct-response>
  </qti-response-declaration>
${scoreDecls()}`,
    body: `    <qti-hotspot-interaction response-identifier="RESPONSE" max-choices="1">
      <qti-prompt>${prompt}</qti-prompt>
      <img src="${img.src}" alt="${esc(img.alt)}" width="${img.width}" height="${img.height}"/>
${spots.map(([k, shape, coords]) => `      <qti-hotspot-choice identifier="${k}" shape="${shape}" coords="${coords}"/>`).join('\n')}
    </qti-hotspot-interaction>`,
    rp: `<qti-response-processing template="${RP('match_correct')}"/>`
  });
}

function stimulus({ id, title, body, css = [] }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-stimulus ${SCHEMA}
  identifier="${id}" title="${esc(title)}" xml:lang="en">
${css.map(h => `  <qti-stylesheet href="${h}" type="text/css"/>`).join('\n')}
  <qti-stimulus-body>
${body}
  </qti-stimulus-body>
</qti-assessment-stimulus>
`;
}

// ------------------------------------------------------------------------------------------
// Test XML helpers
// ------------------------------------------------------------------------------------------

const v = id => `<qti-variable identifier="${id}"/>`;
const bv = (type, val) => `<qti-base-value base-type="${type}">${val}</qti-base-value>`;
const branch = (target, cond) => `<qti-branch-rule target="${target}">${cond}</qti-branch-rule>`;
const pre = cond => `<qti-pre-condition>${cond}</qti-pre-condition>`;
const ref = (id, href, attrs = '', inner = '') =>
  inner ? `<qti-assessment-item-ref identifier="${id}" href="${href}"${attrs ? ' ' + attrs : ''}>${inner}</qti-assessment-item-ref>` : `<qti-assessment-item-ref identifier="${id}" href="${href}"${attrs ? ' ' + attrs : ''}/>`;

function indent(xml, n) {
  return xml
    .split('\n')
    .map(l => (l.trim() ? ' '.repeat(n) + l : l))
    .join('\n');
}

function test({ id, title, outcomes, parts, outcomeProcessing, feedback = '' }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-test ${SCHEMA}
  identifier="${id}" title="${esc(title)}">
${indent(outcomes, 2)}
${indent(parts, 2)}
  <qti-outcome-processing>
${indent(outcomeProcessing, 4)}
  </qti-outcome-processing>
${feedback ? indent(feedback, 2) : ''}
</qti-assessment-test>
`.replace(/\n\n+/g, '\n');
}

const outcome = (id, baseType = 'float', extra = '', def = '0') =>
  `<qti-outcome-declaration identifier="${id}" cardinality="single" base-type="${baseType}"${extra ? ' ' + extra : ''}>${def !== null ? `<qti-default-value><qti-value>${def}</qti-value></qti-default-value>` : ''}</qti-outcome-declaration>`;

function manifest({ id, title, test: testHref, items, stimuli = [], files = [], extraResources = '' }) {
  const fileRes = files.map((f, i) => `    <resource identifier="RES-FILE-${i + 1}" type="webcontent" href="${f}">
      <file href="${f}"/>
    </resource>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest xmlns="http://www.imsglobal.org/xsd/qti/qtiv3p0/imscp_v1p1"
  xmlns:imsmd="http://ltsc.ieee.org/xsd/LOM"
  identifier="${id}">
  <metadata>
    <schema>QTI Package</schema>
    <schemaversion>3.0.0</schemaversion>
    <imsmd:lom><imsmd:general><imsmd:title><imsmd:string language="en">${esc(title)}</imsmd:string></imsmd:title></imsmd:general></imsmd:lom>
  </metadata>
  <organizations/>
  <resources>
    <resource identifier="RES-TEST" type="imsqti_test_xmlv3p0" href="${testHref}">
      <file href="${testHref}"/>
${items.map(i => `      <dependency identifierref="RES-${i.id}"/>`).join('\n')}
    </resource>
${items
  .map(
    i => `    <resource identifier="RES-${i.id}" type="imsqti_item_xmlv3p0" href="${i.href}">
      <file href="${i.href}"/>
${(i.deps ?? []).map(d => `      <dependency identifierref="${d}"/>`).join('\n')}
    </resource>`
  )
  .join('\n')}
${stimuli
  .map(
    s => `    <resource identifier="RES-${s.id}" type="imsqti_stimulus_xmlv3p0" href="${s.href}">
      <file href="${s.href}"/>
    </resource>`
  )
  .join('\n')}
${fileRes.join('\n')}
${extraResources}
  </resources>
</manifest>
`.replace(/\n\n+/g, '\n');
}

// ------------------------------------------------------------------------------------------
// SVG assets (synthetic)
// ------------------------------------------------------------------------------------------

const svgTriangle = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220" viewBox="0 0 320 220">
  <rect width="320" height="220" fill="#f8fafc"/>
  <polygon points="40,190 280,190 40,40" fill="#dbeafe" stroke="#1d4ed8" stroke-width="3"/>
  <rect x="40" y="172" width="18" height="18" fill="none" stroke="#1d4ed8" stroke-width="2"/>
  <text x="150" y="210" font-family="sans-serif" font-size="16" fill="#0f172a">8 cm</text>
  <text x="8" y="120" font-family="sans-serif" font-size="16" fill="#0f172a">6 cm</text>
  <text x="170" y="105" font-family="sans-serif" font-size="16" fill="#0f172a">?</text>
</svg>
`;

const svgNumberLine = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="80" viewBox="0 0 420 80">
  <rect width="420" height="80" fill="#ffffff"/>
  <line x1="20" y1="40" x2="400" y2="40" stroke="#334155" stroke-width="2"/>
  ${Array.from({ length: 11 }, (_, i) => `<line x1="${20 + i * 38}" y1="32" x2="${20 + i * 38}" y2="48" stroke="#334155" stroke-width="2"/><text x="${16 + i * 38}" y="68" font-family="sans-serif" font-size="13" fill="#334155">${i - 5}</text>`).join('\n  ')}
  <circle cx="134" cy="40" r="7" fill="#dc2626"/>
</svg>
`;

const svgShapes = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="160" viewBox="0 0 360 160">
  <rect width="360" height="160" fill="#f8fafc"/>
  <rect x="20" y="30" width="90" height="90" fill="#fde68a" stroke="#b45309" stroke-width="3"/>
  <circle cx="180" cy="75" r="46" fill="#bbf7d0" stroke="#15803d" stroke-width="3"/>
  <polygon points="250,120 340,120 295,30" fill="#fecaca" stroke="#b91c1c" stroke-width="3"/>
</svg>
`;

const svgCoral = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="180" viewBox="0 0 360 180">
  <defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7dd3fc"/><stop offset="1" stop-color="#0369a1"/></linearGradient></defs>
  <rect width="360" height="180" fill="url(#sea)"/>
  <path d="M40 180 C 50 120, 30 100, 60 70 M60 180 C 70 130, 90 110, 80 80" stroke="#fb7185" stroke-width="10" fill="none" stroke-linecap="round"/>
  <path d="M150 180 C 150 140, 120 120, 140 90 M160 180 C 170 140, 200 130, 190 95" stroke="#f97316" stroke-width="12" fill="none" stroke-linecap="round"/>
  <path d="M260 180 C 270 140, 240 110, 270 80 M280 180 C 300 150, 320 120, 300 90" stroke="#facc15" stroke-width="10" fill="none" stroke-linecap="round"/>
  <ellipse cx="220" cy="60" rx="16" ry="8" fill="#fde047"/><polygon points="236,60 248,52 248,68" fill="#fde047"/>
</svg>
`;

const svgTide = `<svg xmlns="http://www.w3.org/2000/svg" width="380" height="200" viewBox="0 0 380 200">
  <rect width="380" height="200" fill="#ffffff"/>
  <line x1="40" y1="170" x2="360" y2="170" stroke="#94a3b8"/><line x1="40" y1="20" x2="40" y2="170" stroke="#94a3b8"/>
  <path d="M40 95 C 80 20, 120 20, 160 95 S 240 170, 280 95 S 340 20, 360 40" stroke="#0284c7" stroke-width="3" fill="none"/>
  <text x="44" y="190" font-family="sans-serif" font-size="12" fill="#475569">00:00</text>
  <text x="180" y="190" font-family="sans-serif" font-size="12" fill="#475569">12:00</text>
  <text x="320" y="190" font-family="sans-serif" font-size="12" fill="#475569">24:00</text>
  <text x="2" y="30" font-family="sans-serif" font-size="12" fill="#475569">2 m</text>
  <text x="2" y="168" font-family="sans-serif" font-size="12" fill="#475569">0 m</text>
</svg>
`;

const readingCss = `/* Shared presentation styles for the reading package (synthetic). */
.passage { font-family: Georgia, 'Times New Roman', serif; line-height: 1.6; }
.passage h3 { font-family: system-ui, sans-serif; margin-top: 0; }
.source { color: #64748b; font-size: 0.85em; }
`;

// ------------------------------------------------------------------------------------------
// Package 1 — Adaptive mathematics screening
// ------------------------------------------------------------------------------------------

function mathPackage() {
  const files = {};
  const I = (n, xml) => (files[`items/${n}.xml`] = xml);

  I('M01', choiceItem({ id: 'M01', title: 'Place value', stem: 'What is the value of the digit <strong>7</strong> in 4<strong>7</strong>2?', choices: [['A', '7'], ['B', '70'], ['C', '700'], ['D', '0.7']], correct: 'B' }));
  I('M02', textEntryItem({ id: 'M02', title: 'Number line', before: 'The red dot on the number line marks the number', after: '.', correct: '-2', baseType: 'integer', img: { src: '../images/number-line.svg', alt: 'Number line from -5 to 5 with a red dot', width: 380 } }));
  I('M03', choiceItem({ id: 'M03', title: 'Routing: solving equations', stem: 'Solve for <em>x</em>: 3<em>x</em> + 5 = 20', choices: [['A', 'x = 3'], ['B', 'x = 5'], ['C', 'x = 15'], ['D', 'x = 25/3']], correct: 'B' }));
  I('M04', textEntryItem({ id: 'M04', title: 'Simplify an expression', before: 'Simplify 4a + 3b − 2a + b. Answer:', after: '', correct: '2a+4b' }));
  I('M05', choiceItem({ id: 'M05', title: 'Linear patterns', stem: 'Which rule describes the sequence 3, 7, 11, 15, …?', choices: [['A', '4n − 1'], ['B', 'n + 4'], ['C', '3n + 1'], ['D', '4n + 3']], correct: 'A' }));
  I('M06', inlineChoiceItem({ id: 'M06', title: 'Inequalities', before: 'If <em>x</em> = −3, then 2<em>x</em> + 1', after: '−4.', options: [['LT', '&lt;'], ['EQ', '='], ['GT', '&gt;']], correct: 'LT' }));
  I('M07', textEntryItem({ id: 'M07', title: 'Pythagoras', before: 'The length of the hypotenuse is', after: 'cm.', correct: '10', baseType: 'integer', img: { src: '../images/right-triangle.svg', alt: 'Right triangle with legs 6 cm and 8 cm', width: 300 } }));
  I('M08', hotspotItem({ id: 'M08', title: 'Identify the triangle', prompt: 'Click the shape that has exactly three sides.', img: { src: '../images/shapes.svg', alt: 'A square, a circle and a triangle', width: 360, height: 160 }, spots: [['SQ', 'rect', '20,30,110,120'], ['CI', 'circle', '180,75,46'], ['TR', 'poly', '250,120,340,120,295,30']], correct: 'TR' }));
  I('M09', choiceItem({ id: 'M09', title: 'Support: adding fractions', stem: 'What is ½ + ¼?', choices: [['A', '2/6'], ['B', '3/4'], ['C', '1/6'], ['D', '2/4']], correct: 'B' }));
  I('M10', orderItem({ id: 'M10', title: 'Support: ordering numbers', prompt: 'Put the numbers in order from smallest to largest.', choices: [['A', '0.5'], ['B', '−1'], ['C', '¾'], ['D', '0.05']], correct: ['B', 'D', 'A', 'C'] }));
  I('M11', choiceItem({ id: 'M11', title: 'Extension: quadratic roots', stem: 'Which values solve <em>x</em>² − 5<em>x</em> + 6 = 0?', choices: [['A', '2 and 3'], ['B', '−2 and −3'], ['C', '1 and 6'], ['D', '−1 and 6']], correct: ['A'], multiple: true }));
  I('M12', matchItem({ id: 'M12', title: 'Extension: functions and graphs', prompt: 'Match each function to the description of its graph.', left: [['F1', 'y = 2x'], ['F2', 'y = x²'], ['F3', 'y = −x + 1']], right: [['G1', 'Straight line through the origin'], ['G2', 'Parabola opening upwards'], ['G3', 'Decreasing straight line']], pairs: ['F1 G1', 'F2 G2', 'F3 G3'] }));
  I('M13', extendedTextItem({ id: 'M13', title: 'Reflection: explain your strategy', prompt: 'Describe how you solved the equation in the routing question. Which steps did you take?' }));
  I('M14', sliderItem({ id: 'M14', title: 'Reflection: confidence', prompt: 'How confident do you feel about algebra? (0 = not at all, 10 = very confident)' }));

  files['images/number-line.svg'] = svgNumberLine;
  files['images/right-triangle.svg'] = svgTriangle;
  files['images/shapes.svg'] = svgShapes;

  const score = (item, op, val) => `<${op}>${v(`${item}.SCORE`)}${bv('float', val)}</${op}>`;
  files['assessment-test.xml'] = test({
    id: 'MATH-SCREENING-G7',
    title: 'Adaptive Mathematics Screening — Grade 7',
    outcomes: [
      outcome('SCORE_TOTAL', 'float', 'normal-maximum="16"'),
      outcome('SCORE_ALGEBRA', 'float'),
      outcome('SCORE_GEOMETRY', 'float'),
      outcome('PASSED', 'boolean', '', 'false'),
      outcome('ROUTE', 'identifier', '', null)
    ].join('\n'),
    parts: `<qti-test-part identifier="P-SCREENING" title="Screening" navigation-mode="linear" submission-mode="individual">
  <qti-item-session-control max-attempts="1" allow-review="false" show-feedback="false" allow-skipping="true" validate-responses="false"/>
  <qti-assessment-section identifier="S-WARMUP" title="Warm-up" visible="true">
    ${ref('M01', 'items/M01.xml', 'category="number"')}
    ${ref('M02', 'items/M02.xml', 'category="number"')}
  </qti-assessment-section>
  <qti-assessment-section identifier="S-ROUTING" title="Routing" visible="true">
    ${ref('M03', 'items/M03.xml', 'category="algebra routing"', `
      ${branch('S-SUPPORT', score('M03', 'qti-lt', '1'))}`)}
  </qti-assessment-section>
  <qti-assessment-section identifier="S-CORE" title="Core module" visible="true">
    ${branch('S-EXTENSION', `<qti-gte><qti-test-variables section-identifier="S-ALGEBRA" variable-identifier="SCORE"/>${bv('float', '2')}</qti-gte>`)}
    <qti-assessment-section identifier="S-ALGEBRA" title="Algebra pool" visible="true">
      <qti-selection select="2"/>
      <qti-ordering shuffle="true"/>
      ${ref('M04', 'items/M04.xml', 'category="algebra"')}
      ${ref('M05', 'items/M05.xml', 'category="algebra"')}
      ${ref('M06', 'items/M06.xml', 'category="algebra"')}
    </qti-assessment-section>
    <qti-assessment-section identifier="S-GEOMETRY" title="Geometry" visible="true">
      ${ref('M07', 'items/M07.xml', 'category="geometry"')}
      ${ref('M08', 'items/M08.xml', 'category="geometry"')}
    </qti-assessment-section>
  </qti-assessment-section>
  <qti-assessment-section identifier="S-SUPPORT" title="Support module" visible="true">
    ${branch('EXIT_TESTPART', bv('boolean', 'true'))}
    <qti-rubric-block view="candidate" use="instructions"><p>Take your time. These questions revisit the basics.</p></qti-rubric-block>
    ${ref('M09', 'items/M09.xml', 'category="number support"')}
    ${ref('M10', 'items/M10.xml', 'category="number support"')}
  </qti-assessment-section>
  <qti-assessment-section identifier="S-EXTENSION" title="Extension module" visible="true">
    ${ref('M11', 'items/M11.xml', 'category="algebra extension"', `
      ${pre(score('M07', 'qti-gte', '1'))}`)}
    ${ref('M12', 'items/M12.xml', 'category="algebra extension"')}
  </qti-assessment-section>
</qti-test-part>
<qti-test-part identifier="P-REFLECTION" title="Reflection" navigation-mode="nonlinear" submission-mode="simultaneous">
  <qti-assessment-section identifier="S-REFLECT" title="Looking back" visible="true">
    ${ref('M13', 'items/M13.xml', 'category="reflection"')}
    ${ref('M14', 'items/M14.xml', 'category="survey"')}
  </qti-assessment-section>
</qti-test-part>`,
    outcomeProcessing: `<qti-set-outcome-value identifier="SCORE_ALGEBRA">
  <qti-test-variables variable-identifier="SCORE" include-category="algebra"/>
</qti-set-outcome-value>
<qti-set-outcome-value identifier="SCORE_GEOMETRY">
  <qti-test-variables section-identifier="S-GEOMETRY" variable-identifier="SCORE"/>
</qti-set-outcome-value>
<qti-set-outcome-value identifier="SCORE_TOTAL">
  <qti-sum><qti-test-variables variable-identifier="SCORE" exclude-category="survey"/></qti-sum>
</qti-set-outcome-value>
<qti-set-outcome-value identifier="PASSED">
  <qti-gte>${v('SCORE_TOTAL')}${bv('float', '8')}</qti-gte>
</qti-set-outcome-value>
<qti-outcome-condition>
  <qti-outcome-if>
    <qti-gte>${v('SCORE_ALGEBRA')}${bv('float', '2')}</qti-gte>
    <qti-set-outcome-value identifier="ROUTE">${bv('identifier', 'EXTENSION')}</qti-set-outcome-value>
  </qti-outcome-if>
  <qti-outcome-else>
    <qti-set-outcome-value identifier="ROUTE">${bv('identifier', 'SUPPORT')}</qti-set-outcome-value>
  </qti-outcome-else>
</qti-outcome-condition>`,
    feedback: `<qti-test-feedback identifier="PASSED_FB" outcome-identifier="PASSED" access="atEnd" show-hide="show" title="Well done">
  <qti-content-body><p>You passed the screening.</p></qti-content-body>
</qti-test-feedback>`
  });

  const items = Array.from({ length: 14 }, (_, i) => {
    const id = `M${String(i + 1).padStart(2, '0')}`;
    return { id, href: `items/${id}.xml` };
  });
  files['imsmanifest.xml'] = manifest({
    id: 'MANIFEST-MATH-SCREENING',
    title: 'Adaptive Mathematics Screening — Grade 7',
    test: 'assessment-test.xml',
    items,
    files: ['images/number-line.svg', 'images/right-triangle.svg', 'images/shapes.svg']
  });
  return files;
}

// ------------------------------------------------------------------------------------------
// Package 2 — Reading comprehension with shared stimuli
// ------------------------------------------------------------------------------------------

function readingPackage() {
  const files = {};
  const css = ['../css/reading.css'];
  const coral = { id: 'STIM-CORAL', href: '../stimuli/coral-reefs.xml', title: 'Cities under the sea' };
  const octo = { id: 'STIM-OCTOPUS', href: '../stimuli/octopus.xml', title: 'The clever octopus' };
  const tide = { id: 'STIM-TIDES', href: '../stimuli/tides.xml', title: 'Reading a tide chart' };

  files['stimuli/coral-reefs.xml'] = stimulus({
    id: 'STIM-CORAL',
    title: 'Cities under the sea',
    css: ['../css/reading.css'],
    body: `    <div class="passage">
      <h3>Cities under the sea</h3>
      <img src="../images/coral-reef.svg" alt="Illustration of a colourful coral reef" width="320"/>
      <p>Coral reefs cover less than one percent of the ocean floor, yet about a quarter of all
      marine species live on or around them. A reef is built by tiny animals called polyps, which
      take calcium from sea water to grow hard skeletons. Over thousands of years, those skeletons
      pile up into enormous structures.</p>
      <p>Reefs need clear, warm and shallow water. When the water becomes too warm, polyps push out
      the algae living inside them. Without the algae the coral turns white — a process known as
      <em>bleaching</em>. Bleached coral can recover, but only if temperatures drop again quickly.</p>
      <p class="source">Synthetic passage written for QTI Explorer.</p>
    </div>`
  });
  files['stimuli/octopus.xml'] = stimulus({
    id: 'STIM-OCTOPUS',
    title: 'The clever octopus',
    css: ['../css/reading.css'],
    body: `    <div class="passage">
      <h3>The clever octopus</h3>
      <p>An octopus has no bones, which lets it squeeze through any gap larger than its beak. Two
      thirds of its neurons are not in its head but in its eight arms, so each arm can taste, touch
      and even make simple decisions on its own.</p>
      <p>In aquariums, octopuses have been seen unscrewing jar lids, escaping from their tanks at
      night and returning before morning. Researchers think this curiosity helps them find food in
      the rocky places where they live.</p>
      <p class="source">Synthetic passage written for QTI Explorer.</p>
    </div>`
  });
  files['stimuli/tides.xml'] = stimulus({
    id: 'STIM-TIDES',
    title: 'Reading a tide chart',
    body: `    <div class="passage">
      <h3>Reading a tide chart</h3>
      <p>The chart shows the water level in a harbour over one day.</p>
      <img src="../images/tide-chart.svg" alt="Line chart of water level over 24 hours with two high tides" width="360"/>
    </div>`
  });
  files['images/coral-reef.svg'] = svgCoral;
  files['images/tide-chart.svg'] = svgTide;
  files['css/reading.css'] = readingCss;

  const I = (n, xml) => (files[`items/${n}.xml`] = xml);
  I('R01', choiceItem({ id: 'R01', title: 'Coral: main idea', stimuli: [coral], css, stem: 'What is the passage mainly about?', choices: [['A', 'How coral reefs are formed and what threatens them'], ['B', 'Why fish prefer warm water'], ['C', 'How to protect beaches'], ['D', 'The history of ocean exploration']], correct: 'A' }));
  I('R02', choiceItem({ id: 'R02', title: 'Coral: vocabulary in context', stimuli: [coral], css, stem: 'In the passage, <em>bleaching</em> means that coral…', choices: [['A', 'is cleaned by fish'], ['B', 'turns white after losing its algae'], ['C', 'grows faster in summer'], ['D', 'is covered in sand']], correct: 'B' }));
  I('R03', textEntryItem({ id: 'R03', title: 'Coral: locate a detail', stimuli: [coral], css, before: 'About what fraction of marine species live on or around reefs? A', after: '.', correct: 'quarter' }));
  I('R04', extendedTextItem({ id: 'R04', title: 'Coral: explain a cause', stimuli: [coral], css, prompt: 'Explain why warm water is a risk for coral reefs. Use information from the passage.' }));
  I('R05', choiceItem({ id: 'R05', title: 'Octopus: inference', stimuli: [octo], css, stem: 'Why might an octopus escape from its tank at night?', choices: [['A', 'It is curious and looking for food'], ['B', 'It needs colder water'], ['C', 'It is afraid of light'], ['D', 'It wants to lay eggs']], correct: 'A' }));
  I('R06', choiceItem({ id: 'R06', title: 'Octopus: facts', stimuli: [octo], css, stem: 'Which statements are supported by the passage?', multiple: true, choices: [['A', 'Octopuses have no bones'], ['B', 'Most neurons are in the arms'], ['C', 'Octopuses live only in aquariums'], ['D', 'Octopuses cannot taste']], correct: ['A', 'B'] }));
  I('R07', orderItem({ id: 'R07', title: 'Octopus: sequence', stimuli: [octo], css, prompt: 'Put the aquarium observations in the order described.', choices: [['A', 'Returns before morning'], ['B', 'Escapes at night'], ['C', 'Unscrews jar lids']], correct: ['C', 'B', 'A'] }));
  I('R08', textEntryItem({ id: 'R08', title: 'Tides: read the chart', stimuli: [tide], css, before: 'How many high tides are shown on the chart?', after: '', correct: '2', baseType: 'integer' }));
  I('R09', choiceItem({ id: 'R09', title: 'Tides: interpret', stimuli: [tide], css, stem: 'At around 12:00 the water level is…', choices: [['A', 'at its highest'], ['B', 'about halfway'], ['C', 'close to its lowest'], ['D', 'not shown']], correct: 'B' }));
  I('R10', inlineChoiceItem({ id: 'R10', title: 'Vocabulary: synonyms', css, before: 'A word with the same meaning as <em>enormous</em> is', after: '.', options: [['TINY', 'tiny'], ['HUGE', 'huge'], ['QUICK', 'quick']], correct: 'HUGE' }));
  I('R11', gapMatchItem({ id: 'R11', title: 'Vocabulary: complete the sentence', css, prompt: 'Drag the words into the gaps.', texts: [['W1', 'polyps'], ['W2', 'algae'], ['W3', 'tides']], gaps: 'Reefs are built by <qti-gap identifier="G1"/>, and coral gets its colour from <qti-gap identifier="G2"/>.', pairs: ['W1 G1', 'W2 G2'] }));

  files['assessment-test.xml'] = test({
    id: 'READING-OCEAN-LIFE',
    title: 'Reading Comprehension — Ocean Life',
    outcomes: [outcome('SCORE_LITERAL'), outcome('SCORE_INFERENCE'), outcome('SCORE_VOCAB'), outcome('SCORE_TOTAL', 'float', 'normal-maximum="14"')].join('\n'),
    parts: `<qti-test-part identifier="P-READING" title="Reading" navigation-mode="nonlinear" submission-mode="simultaneous">
  <qti-item-session-control allow-review="true" show-feedback="false"/>
  <qti-time-limits max-time="2400" allow-late-submission="false"/>
  <qti-assessment-section identifier="S-CORAL" title="Text 1 — Coral reefs" visible="true" keep-together="true">
    <qti-selection select="3"/>
    ${ref('R01', 'items/R01.xml', 'category="literal" required="true"')}
    ${ref('R02', 'items/R02.xml', 'category="vocabulary"')}
    ${ref('R03', 'items/R03.xml', 'category="literal"')}
    ${ref('R04', 'items/R04.xml', 'category="inference"')}
  </qti-assessment-section>
  <qti-assessment-section identifier="S-OCTOPUS" title="Text 2 — The octopus" visible="true">
    <qti-ordering shuffle="true"/>
    ${ref('R05', 'items/R05.xml', 'category="inference"')}
    ${ref('R06', 'items/R06.xml', 'category="literal"')}
    ${ref('R07', 'items/R07.xml', 'category="literal" fixed="true"')}
  </qti-assessment-section>
  <qti-assessment-section identifier="S-TIDES" title="Text 3 — Tides" visible="true">
    ${ref('R08', 'items/R08.xml', 'category="literal"')}
    ${ref('R09', 'items/R09.xml', 'category="inference"')}
  </qti-assessment-section>
</qti-test-part>
<qti-test-part identifier="P-VOCAB" title="Vocabulary" navigation-mode="linear" submission-mode="individual">
  <qti-assessment-section identifier="S-VOCAB" title="Word knowledge" visible="true">
    ${ref('R10', 'items/R10.xml', 'category="vocabulary"')}
    ${ref('R11', 'items/R11.xml', 'category="vocabulary"', `
      ${pre(`<qti-gt>${v('R10.SCORE')}${bv('float', '0')}</qti-gt>`)}`)}
  </qti-assessment-section>
</qti-test-part>`,
    outcomeProcessing: `<qti-set-outcome-value identifier="SCORE_LITERAL"><qti-test-variables variable-identifier="SCORE" include-category="literal"/></qti-set-outcome-value>
<qti-set-outcome-value identifier="SCORE_INFERENCE"><qti-test-variables variable-identifier="SCORE" include-category="inference"/></qti-set-outcome-value>
<qti-set-outcome-value identifier="SCORE_VOCAB"><qti-test-variables variable-identifier="SCORE" include-category="vocabulary"/></qti-set-outcome-value>
<qti-set-outcome-value identifier="SCORE_TOTAL"><qti-sum>${v('SCORE_LITERAL')}${v('SCORE_INFERENCE')}${v('SCORE_VOCAB')}</qti-sum></qti-set-outcome-value>`
  });

  const items = Array.from({ length: 11 }, (_, i) => {
    const id = `R${String(i + 1).padStart(2, '0')}`;
    const n = i + 1;
    const deps = n <= 4 ? ['RES-STIM-CORAL'] : n <= 7 ? ['RES-STIM-OCTOPUS'] : n <= 9 ? ['RES-STIM-TIDES'] : [];
    return { id, href: `items/${id}.xml`, deps };
  });
  files['imsmanifest.xml'] = manifest({
    id: 'MANIFEST-READING-OCEAN',
    title: 'Reading Comprehension — Ocean Life',
    test: 'assessment-test.xml',
    items,
    stimuli: [
      { id: 'STIM-CORAL', href: 'stimuli/coral-reefs.xml' },
      { id: 'STIM-OCTOPUS', href: 'stimuli/octopus.xml' },
      { id: 'STIM-TIDES', href: 'stimuli/tides.xml' }
    ],
    files: ['images/coral-reef.svg', 'images/tide-chart.svg', 'css/reading.css']
  });
  return files;
}

// ------------------------------------------------------------------------------------------
// Package 3 — Diagnostics showcase (deliberately contains unsupported and invalid constructs)
// ------------------------------------------------------------------------------------------

function diagnosticsPackage() {
  const files = {};
  const I = (n, xml) => (files[`items/${n}.xml`] = xml);
  const yesNo = (id, title, stem) => choiceItem({ id, title, stem, choices: [['Y', 'Yes'], ['N', 'No']], correct: 'Y', shuffle: false });
  I('D01', yesNo('D01', 'Consent', 'Do you agree to take part in this practice session?'));
  I('D02', choiceItem({ id: 'D02', title: 'Colours', stem: 'Which colour do you get by mixing blue and yellow?', choices: [['A', 'Green'], ['B', 'Purple'], ['C', 'Orange']], correct: 'A' }));
  I('D03', textEntryItem({ id: 'D03', title: 'Capital city', before: 'The capital of the Netherlands is', after: '.', correct: 'Amsterdam' }));
  I('D04', choiceItem({ id: 'D04', title: 'Never shown', stem: 'This item sits behind an unconditional branch and can never be reached.', choices: [['A', 'OK']], correct: 'A' }));
  I('D05', choiceItem({ id: 'D05', title: 'Disabled by pre-condition', stem: 'The pre-condition of this item is the constant <code>false</code>.', choices: [['A', 'OK']], correct: 'A' }));
  I('D06', yesNo('D06', 'Free navigation', 'Branch rules in this nonlinear part have no effect.'));
  I('D07', yesNo('D07', 'Free navigation 2', 'A second item in the nonlinear part.'));
  I('D08', choiceItem({ id: 'D08', title: 'Bonus 1 (included section)', stem: 'This item comes from a section included with qti-assessment-section-ref.', choices: [['A', 'OK']], correct: 'A' }));
  I('D09', choiceItem({ id: 'D09', title: 'Bonus 2 (with replacement)', stem: 'Selected with replacement.', choices: [['A', 'OK']], correct: 'A' }));
  I('D10', choiceItem({ id: 'D10', title: 'Orphan item', stem: 'This item is in the package but no test references it.', choices: [['A', 'OK']], correct: 'A' }));
  files['legacy/qti2-item.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<assessmentItem xmlns="http://www.imsglobal.org/xsd/imsqti_v2p2" identifier="LEGACY" title="QTI 2.2 item" adaptive="false" timeDependent="false">
  <itemBody><p>This is a QTI 2.2 item and is reported as unsupported.</p></itemBody>
</assessmentItem>
`;
  files['sections/bonus-section.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-section ${SCHEMA}
  identifier="S-BONUS" title="Bonus (included)" visible="true">
  <qti-selection select="3" with-replacement="true"/>
  ${ref('D08', '../items/D08.xml')}
  ${ref('D09', '../items/D09.xml')}
</qti-assessment-section>
`;

  files['assessment-test.xml'] = test({
    id: 'DIAGNOSTICS-SHOWCASE',
    title: 'Diagnostics Showcase',
    outcomes: [outcome('SCORE_TOTAL')].join('\n'),
    parts: `<qti-test-part identifier="P-LINEAR" title="Linear part" navigation-mode="linear" submission-mode="individual">
  <qti-assessment-section identifier="S-MAIN" title="Main" visible="true">
    ${ref('D01', 'items/D01.xml', '', `
      ${branch('D03', `<qti-match>${v('D01.RESPONSE')}${bv('identifier', 'N')}</qti-match>`)}`)}
    ${ref('D02', 'items/D02.xml', '', `
      ${branch('D01', `<qti-custom-operator class="com.example.isFriday"/>`)}
      ${branch('S-NOWHERE', `<qti-gt>${v('D02.SCORE')}${bv('float', '0')}</qti-gt>`)}`)}
    ${ref('D03', 'items/D03.xml', '', `
      ${branch('S-AFTER', bv('boolean', 'true'))}`)}
    ${ref('D04', 'items/D04.xml')}
    ${ref('DMISSING', 'items/does-not-exist.xml')}
  </qti-assessment-section>
  <qti-assessment-section identifier="S-AFTER" title="After the jump" visible="false">
    <ext:review-note xmlns:ext="urn:example:authoring">Vendor-specific element</ext:review-note>
    ${ref('D05', 'items/D05.xml', '', `
      ${pre(bv('boolean', 'false'))}`)}
    <qti-assessment-section-ref identifier="S-BONUS" href="sections/bonus-section.xml"/>
  </qti-assessment-section>
</qti-test-part>
<qti-test-part identifier="P-FREE" title="Nonlinear part" navigation-mode="nonlinear" submission-mode="individual">
  <qti-assessment-section identifier="S-FREE" title="Free order" visible="true">
    ${ref('D06', 'items/D06.xml', '', `
      ${branch('EXIT_TEST', `<qti-match>${v('D06.RESPONSE')}${bv('identifier', 'N')}</qti-match>`)}`)}
    ${ref('D07', 'items/D07.xml')}
  </qti-assessment-section>
</qti-test-part>`,
    outcomeProcessing: `<qti-set-outcome-value identifier="SCORE_TOTAL"><qti-sum><qti-test-variables variable-identifier="SCORE"/></qti-sum></qti-set-outcome-value>
<qti-set-outcome-value identifier="UNDECLARED"><qti-number-correct/></qti-set-outcome-value>`
  });

  const items = ['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07', 'D08', 'D09', 'D10'].map(id => ({ id, href: `items/${id}.xml` }));
  files['imsmanifest.xml'] = manifest({
    id: 'MANIFEST-DIAGNOSTICS',
    title: 'Diagnostics Showcase',
    test: 'assessment-test.xml',
    items,
    files: ['sections/bonus-section.xml'],
    extraResources: `    <resource identifier="RES-LEGACY" type="imsqti_item_xmlv2p2" href="legacy/qti2-item.xml">
      <file href="legacy/qti2-item.xml"/>
    </resource>`
  });
  return files;
}

// ------------------------------------------------------------------------------------------

const packages = {
  'math-adaptive-screening': mathPackage(),
  'reading-shared-stimuli': readingPackage(),
  'diagnostics-showcase': diagnosticsPackage(),
  ...itemPackages
};

for (const [name, files] of Object.entries(packages)) {
  const dir = join(root, name);
  rmSync(dir, { recursive: true, force: true });
  for (const [path, content] of Object.entries(files)) {
    const full = join(dir, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  console.log(`demos/${name}: ${Object.keys(files).length} files`);
}
