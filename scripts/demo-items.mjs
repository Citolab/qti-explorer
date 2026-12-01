/**
 * Synthetic single-item QTI 3 demo packages for the item logic view: adaptive story states,
 * template variables, and a hint ladder with an end-attempt interaction.
 * All content is written for QTI Explorer.
 */

const NS = 'http://www.imsglobal.org/xsd/imsqtiasi_v3p0';
const SCHEMA = `xmlns="${NS}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="${NS} https://purl.imsglobal.org/spec/qti/v3p0/schema/xsd/imsqti_asiv3p0_v1p0.xsd"`;

const v = id => `<qti-variable identifier="${id}"/>`;
const bv = (type, val) => `<qti-base-value base-type="${type}">${val}</qti-base-value>`;
const set = (id, expr) => `<qti-set-outcome-value identifier="${id}">${expr}</qti-set-outcome-value>`;
const match = (a, b) => `<qti-match>${a}${b}</qti-match>`;
const notNull = id => `<qti-not><qti-is-null>${v(id)}</qti-is-null></qti-not>`;
const pv = id => `<qti-printed-variable identifier="${id}"/>`;

function manifest(id, title, itemHref, itemId, files) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest xmlns="http://www.imsglobal.org/xsd/qti/qtiv3p0/imscp_v1p1" xmlns:imsmd="http://ltsc.ieee.org/xsd/LOM" identifier="${id}">
  <metadata>
    <schema>QTI Package</schema>
    <schemaversion>3.0.0</schemaversion>
    <imsmd:lom><imsmd:general><imsmd:title><imsmd:string language="en">${title}</imsmd:string></imsmd:title></imsmd:general></imsmd:lom>
  </metadata>
  <organizations/>
  <resources>
    <resource identifier="RES-${itemId}" type="imsqti_item_xmlv3p0" href="${itemHref}">
      <file href="${itemHref}"/>
${files.map(f => `      <file href="${f}"/>`).join('\n')}
    </resource>
  </resources>
</manifest>
`;
}

// ---------------------------------------------------------------------------------------------
// SVG artwork (synthetic)
// ---------------------------------------------------------------------------------------------

const avatar = (bg, face, extra) => `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <circle cx="32" cy="32" r="31" fill="${bg}"/>
  <circle cx="32" cy="36" r="17" fill="${face}"/>
  <circle cx="26" cy="34" r="2.2" fill="#1f2937"/><circle cx="38" cy="34" r="2.2" fill="#1f2937"/>
  <path d="M26 42 q6 4 12 0" stroke="#1f2937" stroke-width="2" fill="none" stroke-linecap="round"/>
  ${extra}
</svg>
`;
const ART = {
  baker: avatar('#fde68a', '#fcd9b6', '<path d="M18 22 q-4 -12 8 -10 q4 -8 12 0 q12 -2 8 10 z" fill="#fff" stroke="#d1d5db"/>'),
  cat: `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <circle cx="32" cy="32" r="31" fill="#e0e7ff"/>
  <path d="M16 26 l4 -14 l10 9 h4 l10 -9 l4 14 q4 22 -16 24 q-20 -2 -16 -24z" fill="#9ca3af"/>
  <circle cx="25" cy="32" r="2.4" fill="#065f46"/><circle cx="39" cy="32" r="2.4" fill="#065f46"/>
  <path d="M29 39 l3 2 l3 -2 M14 38 h10 M40 38 h10" stroke="#374151" stroke-width="1.5" fill="none"/>
</svg>
`,
  tess: avatar('#fbcfe8', '#f5d0b5', '<path d="M15 34 q0 -22 17 -22 q17 0 17 22 q-4 -12 -17 -14 q-13 2 -17 14z" fill="#92400e"/>'),
  tom: avatar('#bae6fd', '#f5d0b5', '<path d="M16 30 q2 -18 16 -18 q14 0 16 18 q-6 -8 -16 -8 q-10 0 -16 8z" fill="#92400e"/><circle cx="44" cy="46" r="2" fill="#78350f"/><circle cx="47" cy="49" r="1.4" fill="#78350f"/>'),
  jar: `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="150" viewBox="0 0 220 150">
  <rect width="220" height="150" rx="12" fill="#f8fafc"/>
  <rect x="70" y="30" width="80" height="12" rx="4" fill="#b45309"/>
  <path d="M74 42 h72 v80 q0 12 -12 12 h-48 q-12 0 -12 -12z" fill="#e0f2fe" stroke="#7dd3fc" stroke-width="3"/>
  <circle cx="98" cy="118" r="5" fill="#a16207"/><circle cx="118" cy="122" r="3" fill="#a16207"/>
  <text x="110" y="92" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#0369a1">empty!</text>
</svg>
`,
  train: `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120" viewBox="0 0 320 120">
  <rect width="320" height="120" fill="#f0f9ff"/>
  <line x1="0" y1="100" x2="320" y2="100" stroke="#64748b" stroke-width="3"/>
  ${Array.from({ length: 16 }, (_, i) => `<line x1="${i * 20 + 4}" y1="104" x2="${i * 20 + 14}" y2="104" stroke="#94a3b8" stroke-width="3"/>`).join('')}
  <rect x="40" y="44" width="170" height="48" rx="10" fill="#2563eb"/>
  <path d="M210 44 h30 q24 0 30 48 h-60z" fill="#1d4ed8"/>
  ${[60, 100, 140, 180].map(x => `<rect x="${x - 12}" y="54" width="24" height="16" rx="3" fill="#bfdbfe"/>`).join('')}
  ${[70, 120, 170, 230].map(x => `<circle cx="${x}" cy="94" r="7" fill="#0f172a"/>`).join('')}
  <path d="M20 60 h14 M10 72 h24 M24 84 h10" stroke="#93c5fd" stroke-width="3" stroke-linecap="round"/>
</svg>
`,
  pizza: `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
  <circle cx="90" cy="90" r="84" fill="#f59e0b"/>
  <circle cx="90" cy="90" r="72" fill="#fde68a"/>
  ${Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    return `<line x1="90" y1="90" x2="${(90 + 84 * Math.cos(a)).toFixed(1)}" y2="${(90 + 84 * Math.sin(a)).toFixed(1)}" stroke="#b45309" stroke-width="2"/>`;
  }).join('')}
  ${[[60, 60], [118, 70], [75, 120], [120, 118], [92, 92], [50, 95]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#dc2626"/>`).join('')}
</svg>
`
};

// ---------------------------------------------------------------------------------------------
// 1. Adaptive detective story
// ---------------------------------------------------------------------------------------------

function detective() {
  const suspects = [
    ['BAKER', 'Bram the baker', 'images/baker.svg', 'I was icing a birthday cake all morning. My hands were covered in pink frosting — and look, the jar has no pink fingerprints.'],
    ['CAT', 'Mochi, the office cat', 'images/cat.svg', 'Mochi blinks slowly from the radiator. No crumbs in her whiskers. Cats cannot open screw-top jars anyway.'],
    ['TESS', 'Tess', 'images/tess.svg', 'I saw my twin brother Tom walk into the kitchen at ten. He said he was going to "check the fridge".'],
    ['TOM', 'Tom', 'images/tom.svg', 'Me? I was in the meeting room all morning. (You notice a few chocolate crumbs on his sleeve.)']
  ];
  const choice = (rid, withStatements) =>
    suspects
      .map(
        ([id, name, img, statement]) => `        <qti-simple-choice identifier="${id}">
          <img src="${img}" alt="${name}" width="48" height="48"/> <strong>${name}</strong>${
            withStatements
              ? `
          <qti-feedback-inline outcome-identifier="REMAINING" show-hide="hide" identifier="${id}"> — <em>“${statement}”</em></qti-feedback-inline>`
              : ''
          }
        </qti-simple-choice>`
      )
      .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-item ${SCHEMA}
  identifier="detective-cookie" title="The Case of the Missing Cookie" adaptive="true" time-dependent="false" xml:lang="en">
  <qti-response-declaration identifier="SUSPECT" cardinality="single" base-type="identifier"/>
  <qti-response-declaration identifier="ACCUSE" cardinality="single" base-type="identifier">
    <qti-correct-response><qti-value>TOM</qti-value></qti-correct-response>
  </qti-response-declaration>
  <qti-outcome-declaration identifier="STAGE" cardinality="single" base-type="identifier">
    <qti-default-value><qti-value>briefing</qti-value></qti-default-value>
  </qti-outcome-declaration>
  <!-- Suspects not questioned yet. A statement is hidden while its suspect is still in this list. -->
  <qti-outcome-declaration identifier="REMAINING" cardinality="multiple" base-type="identifier">
    <qti-default-value><qti-value>BAKER</qti-value><qti-value>CAT</qti-value><qti-value>TESS</qti-value><qti-value>TOM</qti-value></qti-default-value>
  </qti-outcome-declaration>
  <qti-outcome-declaration identifier="VERDICT" cardinality="single" base-type="identifier"/>
  <qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float" normal-maximum="2">
    <qti-default-value><qti-value>0</qti-value></qti-default-value>
  </qti-outcome-declaration>
  <qti-outcome-declaration identifier="MAXSCORE" cardinality="single" base-type="float">
    <qti-default-value><qti-value>2</qti-value></qti-default-value>
  </qti-outcome-declaration>
  <qti-item-body>
    <p>Someone took the last chocolate-chip cookie from the jar in the staff kitchen. Four suspects were nearby.</p>
    <p><img src="images/cookie-jar.svg" alt="An empty cookie jar with a few crumbs" width="220" height="150"/></p>
    <qti-feedback-block outcome-identifier="STAGE" show-hide="show" identifier="briefing">
      <qti-content-body><p><strong>Detective's notebook:</strong> question the suspects one at a time. Pick a suspect and submit to hear their statement.</p></qti-content-body>
    </qti-feedback-block>
    <qti-feedback-block outcome-identifier="STAGE" show-hide="show" identifier="investigating">
      <qti-content-body><p>Good. Keep going — question at least three suspects before you make an accusation.</p></qti-content-body>
    </qti-feedback-block>
    <qti-choice-interaction response-identifier="SUSPECT" shuffle="false" max-choices="1">
      <qti-prompt>Who do you want to question?</qti-prompt>
${choice('SUSPECT', true)}
    </qti-choice-interaction>
    <qti-feedback-block outcome-identifier="STAGE" show-hide="show" identifier="accuse">
      <qti-content-body>
        <p>You have heard enough. Time to name the culprit.</p>
        <qti-choice-interaction response-identifier="ACCUSE" shuffle="false" max-choices="1">
          <qti-prompt>Who took the cookie?</qti-prompt>
${choice('ACCUSE', false)}
        </qti-choice-interaction>
      </qti-content-body>
    </qti-feedback-block>
    <qti-feedback-block outcome-identifier="STAGE" show-hide="show" identifier="solved">
      <qti-content-body><p>🔎 <strong>Case closed!</strong> Tom's alibi fell apart: Tess saw him enter the kitchen, and the crumbs on his sleeve did the rest.</p></qti-content-body>
    </qti-feedback-block>
    <qti-feedback-block outcome-identifier="STAGE" show-hide="show" identifier="wrong">
      <qti-content-body><p>The accused looks offended — and somewhere down the corridor, someone brushes crumbs off a sleeve…</p></qti-content-body>
    </qti-feedback-block>
  </qti-item-body>
  <qti-response-processing>
    ${set('completionStatus', bv('identifier', 'incomplete'))}
    <qti-response-condition>
      <qti-response-if>
        <!-- Final step: the accusation -->
        <qti-and>${match(v('STAGE'), bv('identifier', 'accuse'))}${notNull('ACCUSE')}</qti-and>
        <qti-response-condition>
          <qti-response-if>
            ${match(v('ACCUSE'), '<qti-correct identifier="ACCUSE"/>')}
            ${set('SCORE', bv('float', '2'))}
            ${set('STAGE', bv('identifier', 'solved'))}
            ${set('VERDICT', bv('identifier', 'correct'))}
          </qti-response-if>
          <qti-response-else>
            ${set('SCORE', bv('float', '0'))}
            ${set('STAGE', bv('identifier', 'wrong'))}
            ${set('VERDICT', bv('identifier', 'incorrect'))}
          </qti-response-else>
        </qti-response-condition>
        ${set('completionStatus', bv('identifier', 'completed'))}
      </qti-response-if>
      <qti-response-else-if>
        <!-- Investigation: cross the questioned suspect off the list -->
        <qti-and>
          ${notNull('SUSPECT')}
          <qti-or>${match(v('STAGE'), bv('identifier', 'briefing'))}${match(v('STAGE'), bv('identifier', 'investigating'))}</qti-or>
        </qti-and>
        ${set('REMAINING', `<qti-delete>${v('SUSPECT')}${v('REMAINING')}</qti-delete>`)}
        <qti-response-condition>
          <qti-response-if>
            <qti-lte><qti-container-size>${v('REMAINING')}</qti-container-size>${bv('integer', '1')}</qti-lte>
            ${set('STAGE', bv('identifier', 'accuse'))}
          </qti-response-if>
          <qti-response-else>
            ${set('STAGE', bv('identifier', 'investigating'))}
          </qti-response-else>
        </qti-response-condition>
      </qti-response-else-if>
    </qti-response-condition>
  </qti-response-processing>
  <qti-modal-feedback outcome-identifier="VERDICT" show-hide="show" identifier="correct">
    <qti-content-body><p>Well reasoned! Tom claimed an alibi that his own sister contradicted. Score: 2 points.</p></qti-content-body>
  </qti-modal-feedback>
  <qti-modal-feedback outcome-identifier="VERDICT" show-hide="show" identifier="incorrect">
    <qti-content-body><p>Not quite. Compare the statements again: whose story is contradicted by someone else?</p></qti-content-body>
  </qti-modal-feedback>
</qti-assessment-item>
`;
  const images = { 'images/baker.svg': ART.baker, 'images/cat.svg': ART.cat, 'images/tess.svg': ART.tess, 'images/tom.svg': ART.tom, 'images/cookie-jar.svg': ART.jar };
  return {
    'item.xml': xml,
    ...images,
    'imsmanifest.xml': manifest('MANIFEST-DETECTIVE', 'The Case of the Missing Cookie', 'item.xml', 'detective-cookie', Object.keys(images))
  };
}

// ---------------------------------------------------------------------------------------------
// 2. Template variables: randomized train journey
// ---------------------------------------------------------------------------------------------

function train() {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-item ${SCHEMA}
  identifier="train-journey" title="Train Journey (randomized)" adaptive="false" time-dependent="false" xml:lang="en">
  <qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="integer"/>
  <qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float" normal-maximum="1">
    <qti-default-value><qti-value>0</qti-value></qti-default-value>
  </qti-outcome-declaration>
  <qti-outcome-declaration identifier="FEEDBACK" cardinality="single" base-type="identifier"/>
  <qti-template-declaration identifier="TIME" cardinality="single" base-type="integer" math-variable="true" param-variable="true"/>
  <qti-template-declaration identifier="SPEED" cardinality="single" base-type="integer" math-variable="true" param-variable="true"/>
  <qti-template-declaration identifier="DIST" cardinality="single" base-type="integer" math-variable="true" param-variable="true"/>
  <qti-template-declaration identifier="CITY" cardinality="single" base-type="string" param-variable="true"/>
  <qti-template-processing>
    <qti-set-template-value identifier="TIME"><qti-random-integer min="2" max="5"/></qti-set-template-value>
    <qti-set-template-value identifier="SPEED"><qti-random-integer min="60" max="140" step="10"/></qti-set-template-value>
    <qti-set-template-value identifier="DIST"><qti-product>${v('SPEED')}${v('TIME')}</qti-product></qti-set-template-value>
    <!-- Keep journeys realistic: never more than 500 km. -->
    <qti-template-constraint><qti-lte>${v('DIST')}${bv('integer', '500')}</qti-lte></qti-template-constraint>
    <qti-set-template-value identifier="CITY">
      <qti-random><qti-multiple>${bv('string', 'Amsterdam')}${bv('string', 'Utrecht')}${bv('string', 'Groningen')}${bv('string', 'Arnhem')}</qti-multiple></qti-random>
    </qti-set-template-value>
    <qti-set-correct-response identifier="RESPONSE">${v('SPEED')}</qti-set-correct-response>
  </qti-template-processing>
  <qti-item-body>
    <p><img src="images/train.svg" alt="A blue train on a track" width="320" height="120"/></p>
    <p>A train leaves ${pv('CITY')} and travels ${pv('DIST')} km in ${pv('TIME')} hours without stopping.</p>
    <p>What is its average speed? <qti-text-entry-interaction response-identifier="RESPONSE" expected-length="4"/> km/h</p>
    <qti-feedback-block outcome-identifier="FEEDBACK" show-hide="show" identifier="empty">
      <qti-content-body><p>Type a whole number first.</p></qti-content-body>
    </qti-feedback-block>
  </qti-item-body>
  <qti-response-processing>
    <qti-response-condition>
      <qti-response-if>
        <qti-is-null>${v('RESPONSE')}</qti-is-null>
        ${set('SCORE', bv('float', '0'))}
        ${set('FEEDBACK', bv('identifier', 'empty'))}
      </qti-response-if>
      <qti-response-else-if>
        ${match(v('RESPONSE'), '<qti-correct identifier="RESPONSE"/>')}
        ${set('SCORE', bv('float', '1'))}
        ${set('FEEDBACK', bv('identifier', 'correct'))}
      </qti-response-else-if>
      <qti-response-else-if>
        <!-- Misconception: multiplied distance and time -->
        ${match(v('RESPONSE'), `<qti-product>${v('DIST')}${v('TIME')}</qti-product>`)}
        ${set('SCORE', bv('float', '0'))}
        ${set('FEEDBACK', bv('identifier', 'multiplied'))}
      </qti-response-else-if>
      <qti-response-else-if>
        <!-- Misconception: answered with the distance -->
        ${match(v('RESPONSE'), v('DIST'))}
        ${set('SCORE', bv('float', '0'))}
        ${set('FEEDBACK', bv('identifier', 'distance'))}
      </qti-response-else-if>
      <qti-response-else>
        ${set('SCORE', bv('float', '0'))}
        ${set('FEEDBACK', bv('identifier', 'incorrect'))}
      </qti-response-else>
    </qti-response-condition>
  </qti-response-processing>
  <qti-modal-feedback outcome-identifier="FEEDBACK" show-hide="show" identifier="correct">
    <qti-content-body><p>Correct: ${pv('DIST')} km ÷ ${pv('TIME')} h = ${pv('SPEED')} km/h.</p></qti-content-body>
  </qti-modal-feedback>
  <qti-modal-feedback outcome-identifier="FEEDBACK" show-hide="show" identifier="multiplied">
    <qti-content-body><p>You multiplied distance and time. Speed is distance <em>divided</em> by time: ${pv('DIST')} ÷ ${pv('TIME')}.</p></qti-content-body>
  </qti-modal-feedback>
  <qti-modal-feedback outcome-identifier="FEEDBACK" show-hide="show" identifier="distance">
    <qti-content-body><p>That is the distance, not the speed. How many kilometres does the train cover in one hour?</p></qti-content-body>
  </qti-modal-feedback>
  <qti-modal-feedback outcome-identifier="FEEDBACK" show-hide="show" identifier="incorrect">
    <qti-content-body><p>Not quite. Average speed = distance ÷ time = ${pv('DIST')} ÷ ${pv('TIME')}.</p></qti-content-body>
  </qti-modal-feedback>
</qti-assessment-item>
`;
  return {
    'item.xml': xml,
    'images/train.svg': ART.train,
    'imsmanifest.xml': manifest('MANIFEST-TRAIN', 'Train Journey (randomized)', 'item.xml', 'train-journey', ['images/train.svg'])
  };
}

// ---------------------------------------------------------------------------------------------
// 3. Hint ladder: adaptive + end-attempt + template variables
// ---------------------------------------------------------------------------------------------

function fractions() {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-item ${SCHEMA}
  identifier="fraction-workshop" title="Fraction Workshop with Hints" adaptive="true" time-dependent="false" xml:lang="en">
  <qti-response-declaration identifier="NUM" cardinality="single" base-type="integer"/>
  <qti-response-declaration identifier="DEN" cardinality="single" base-type="integer"/>
  <qti-response-declaration identifier="HINT" cardinality="single" base-type="boolean"/>
  <qti-outcome-declaration identifier="STAGE" cardinality="single" base-type="identifier">
    <qti-default-value><qti-value>working</qti-value></qti-default-value>
  </qti-outcome-declaration>
  <qti-outcome-declaration identifier="HINTS" cardinality="single" base-type="integer">
    <qti-default-value><qti-value>0</qti-value></qti-default-value>
  </qti-outcome-declaration>
  <qti-outcome-declaration identifier="CHECK" cardinality="single" base-type="identifier"/>
  <qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float" normal-maximum="3">
    <qti-default-value><qti-value>0</qti-value></qti-default-value>
  </qti-outcome-declaration>
  <qti-outcome-declaration identifier="MAXSCORE" cardinality="single" base-type="float">
    <qti-default-value><qti-value>3</qti-value></qti-default-value>
  </qti-outcome-declaration>
  <qti-template-declaration identifier="D" cardinality="single" base-type="integer" math-variable="true" param-variable="true"/>
  <qti-template-declaration identifier="A" cardinality="single" base-type="integer" math-variable="true" param-variable="true"/>
  <qti-template-declaration identifier="B" cardinality="single" base-type="integer" math-variable="true" param-variable="true"/>
  <qti-template-declaration identifier="SUM" cardinality="single" base-type="integer" math-variable="true" param-variable="true"/>
  <qti-template-processing>
    <qti-set-template-value identifier="D"><qti-random-integer min="5" max="9"/></qti-set-template-value>
    <qti-set-template-value identifier="A"><qti-random-integer min="1" max="4"/></qti-set-template-value>
    <qti-set-template-value identifier="B"><qti-random-integer min="1" max="4"/></qti-set-template-value>
    <!-- Together they must not eat the whole pizza. -->
    <qti-template-constraint><qti-lt><qti-sum>${v('A')}${v('B')}</qti-sum>${v('D')}</qti-lt></qti-template-constraint>
    <qti-set-template-value identifier="SUM"><qti-sum>${v('A')}${v('B')}</qti-sum></qti-set-template-value>
    <qti-set-correct-response identifier="NUM">${v('SUM')}</qti-set-correct-response>
    <qti-set-correct-response identifier="DEN">${v('D')}</qti-set-correct-response>
  </qti-template-processing>
  <qti-item-body>
    <p><img src="images/pizza.svg" alt="A pizza cut into equal slices" width="160" height="160"/></p>
    <p>Lena ate ${pv('A')}/${pv('D')} of a pizza and Sam ate ${pv('B')}/${pv('D')} of the same pizza.</p>
    <p>Which fraction of the pizza did they eat together?
      <qti-text-entry-interaction response-identifier="NUM" expected-length="2"/> /
      <qti-text-entry-interaction response-identifier="DEN" expected-length="2"/>
      <qti-feedback-inline outcome-identifier="CHECK" show-hide="show" identifier="wrong"> ✗ Not yet — check the numerator and the denominator.</qti-feedback-inline>
    </p>
    <qti-end-attempt-interaction response-identifier="HINT" title="Give me a hint"/>
    <qti-feedback-block outcome-identifier="STAGE" show-hide="show" identifier="hint1">
      <qti-content-body><p>💡 <strong>Hint 1:</strong> all slices are the same size, so the denominator stays ${pv('D')}.</p></qti-content-body>
    </qti-feedback-block>
    <qti-feedback-block outcome-identifier="STAGE" show-hide="show" identifier="hint2">
      <qti-content-body><p>💡 <strong>Hint 2:</strong> add the numerators: ${pv('A')} + ${pv('B')}.</p></qti-content-body>
    </qti-feedback-block>
    <qti-feedback-block outcome-identifier="STAGE" show-hide="show" identifier="revealed">
      <qti-content-body><p>The answer is ${pv('SUM')}/${pv('D')}. Study it — this attempt scores no points.</p></qti-content-body>
    </qti-feedback-block>
    <qti-feedback-block outcome-identifier="STAGE" show-hide="show" identifier="solved">
      <qti-content-body><p>✅ Correct! ${pv('A')}/${pv('D')} + ${pv('B')}/${pv('D')} = ${pv('SUM')}/${pv('D')}. Hints used: ${pv('HINTS')}.</p></qti-content-body>
    </qti-feedback-block>
  </qti-item-body>
  <qti-response-processing>
    <qti-response-condition>
      <qti-response-if>
        <!-- The candidate pressed "Give me a hint" (end-attempt interaction). -->
        ${match(v('HINT'), bv('boolean', 'true'))}
        ${set('HINTS', `<qti-sum>${v('HINTS')}${bv('integer', '1')}</qti-sum>`)}
        <qti-response-condition>
          <qti-response-if>
            ${match(v('STAGE'), bv('identifier', 'working'))}
            ${set('STAGE', bv('identifier', 'hint1'))}
          </qti-response-if>
          <qti-response-else-if>
            ${match(v('STAGE'), bv('identifier', 'hint1'))}
            ${set('STAGE', bv('identifier', 'hint2'))}
          </qti-response-else-if>
          <qti-response-else-if>
            ${match(v('STAGE'), bv('identifier', 'hint2'))}
            ${set('STAGE', bv('identifier', 'revealed'))}
            ${set('SCORE', bv('float', '0'))}
            ${set('completionStatus', bv('identifier', 'completed'))}
          </qti-response-else-if>
        </qti-response-condition>
      </qti-response-if>
      <qti-response-else-if>
        <!-- A correct answer while still working: score depends on hints used. -->
        <qti-and>
          <qti-or>${match(v('STAGE'), bv('identifier', 'working'))}${match(v('STAGE'), bv('identifier', 'hint1'))}${match(v('STAGE'), bv('identifier', 'hint2'))}</qti-or>
          ${match(v('NUM'), '<qti-correct identifier="NUM"/>')}
          ${match(v('DEN'), '<qti-correct identifier="DEN"/>')}
        </qti-and>
        ${set('STAGE', bv('identifier', 'solved'))}
        ${set('SCORE', `<qti-integer-to-float><qti-subtract>${bv('integer', '3')}${v('HINTS')}</qti-subtract></qti-integer-to-float>`)}
        ${set('CHECK', '<qti-null/>')}
        ${set('completionStatus', bv('identifier', 'completed'))}
      </qti-response-else-if>
      <qti-response-else>
        ${set('CHECK', bv('identifier', 'wrong'))}
      </qti-response-else>
    </qti-response-condition>
  </qti-response-processing>
</qti-assessment-item>
`;
  return {
    'item.xml': xml,
    'images/pizza.svg': ART.pizza,
    'imsmanifest.xml': manifest('MANIFEST-FRACTIONS', 'Fraction Workshop with Hints', 'item.xml', 'fraction-workshop', ['images/pizza.svg'])
  };
}

export const itemPackages = {
  'item-detective-adaptive': detective(),
  'item-train-template': train(),
  'item-fraction-hints': fractions()
};
