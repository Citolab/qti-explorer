import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const demoZip = (name: string) => join(process.cwd(), 'public', 'demos', `${name}.zip`);

async function openDemo(page: Page, id: string, mode?: string) {
  await page.goto(`./?demo=${id}${mode ? `&mode=${mode}` : ''}`);
  await expect(page.getByTestId('canvas')).toBeVisible();
  await expect(page.locator('.react-flow__node').first()).toBeVisible();
}

test('start screen offers demo packages and an upload area', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: /Explore a QTI 3 assessment/ })).toBeVisible();
  await expect(page.getByTestId('demo-math-adaptive-screening')).toBeVisible();
  await expect(page.getByTestId('demo-reading-shared-stimuli')).toBeVisible();
  await expect(page.getByTestId('demo-diagnostics-showcase')).toBeVisible();
  await page.getByTestId('demo-math-adaptive-screening').click();
  await expect(page.getByTestId('item-node')).toHaveCount(14);
});

test('navigation view shows containers, branches, pre-condition skips and pools', async ({ page }) => {
  await openDemo(page, 'math-adaptive-screening');
  await expect(page.getByTestId('item-node')).toHaveCount(14);
  await expect(page.getByTestId('container-testPart')).toHaveCount(2);
  await expect(page.locator('.qe-container.is-pool')).toHaveCount(1);
  await expect(page.getByTestId('edge-label-branch')).toHaveCount(3);
  await expect(page.getByTestId('edge-label-skip')).toHaveCount(1);
  await expect(page.getByTestId('terminal-node')).toHaveCount(2);
  await expect(page.getByTestId('edge-label-branch').filter({ hasText: 'M03.SCORE < 1' })).toBeVisible();
});

test('renders actual items with qti-components at full detail', async ({ page }) => {
  await openDemo(page, 'math-adaptive-screening');
  await page.getByTestId('detail-select').selectOption('full');
  await expect(page.getByTestId('canvas')).toHaveAttribute('data-detail', 'full');
  const m01 = page.locator('[data-testid=item-node][data-identifier=M01]');
  // Shadow DOM is pierced by Playwright locators.
  await expect(m01.locator('qti-choice-interaction')).toBeVisible();
  await expect(m01.locator('qti-simple-choice')).toHaveCount(4);
  // Package assets are served from blob: URLs.
  const img = page.locator('[data-testid=item-node][data-identifier=M07] img').first();
  await expect(img).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
});

test('semantic zoom switches detail level', async ({ page }) => {
  await openDemo(page, 'math-adaptive-screening');
  await expect(page.getByTestId('canvas')).toHaveAttribute('data-detail', 'overview');
  await page.locator('[data-testid=item-node][data-identifier=M03]').dblclick();
  await expect(page.getByTestId('canvas')).toHaveAttribute('data-detail', 'full');
  await page.getByTestId('fit-view').click();
  await expect(page.getByTestId('canvas')).toHaveAttribute('data-detail', 'overview');
});

test('inspector shows item details and branch rules', async ({ page }) => {
  await openDemo(page, 'math-adaptive-screening');
  await expect(page.getByTestId('inspector-summary')).toContainText('14');
  await page.locator('[data-testid=item-node][data-identifier=M03]').click();
  const insp = page.getByTestId('inspector-node');
  await expect(insp).toContainText('Routing: solving equations');
  await expect(insp).toContainText('S-SUPPORT');
  await expect(insp).toContainText('M03.SCORE < 1');
  await expect(page.getByTestId('inspector-preview').locator('qti-choice-interaction')).toBeVisible();
});

test('selecting a connection shows the branch condition', async ({ page }) => {
  await openDemo(page, 'math-adaptive-screening');
  await page.getByTestId('edge-label-branch').filter({ hasText: 'M03.SCORE' }).click();
  const insp = page.getByTestId('inspector-edge');
  await expect(insp).toContainText('Connection · branch');
  await expect(insp).toContainText('Branch rule #1');
});

test('sections collapse and expand', async ({ page }) => {
  await openDemo(page, 'math-adaptive-screening');
  await page.getByRole('button', { name: 'Collapse Core module' }).click();
  await expect(page.getByTestId('item-node')).toHaveCount(9);
  await expect(page.locator('.qe-container.is-collapsed')).toContainText('7 hidden nodes');
  await page.getByTestId('expand-all').click();
  await expect(page.getByTestId('item-node')).toHaveCount(14);
  await page.getByTestId('collapse-all').click();
  await expect(page.getByTestId('item-node')).toHaveCount(0);
});

test('resources view shows shared stimuli and assets', async ({ page }) => {
  await openDemo(page, 'reading-shared-stimuli', 'resources');
  await expect(page.getByTestId('stimulus-node')).toHaveCount(3);
  await expect(page.locator('[data-testid=stimulus-node].is-shared')).toHaveCount(3);
  await expect(page.locator('[data-testid=asset-node].is-shared')).toHaveCount(1); // reading.css
  await page.getByTestId('stimulus-node').filter({ hasText: 'Cities under the sea' }).click();
  await expect(page.getByTestId('inspector-node')).toContainText('R01, R02, R03, R04');
});

test('shared stimulus is rendered inside items', async ({ page }) => {
  await openDemo(page, 'reading-shared-stimuli');
  await page.getByTestId('detail-select').selectOption('full');
  await expect(page.locator('[data-testid=item-node][data-identifier=R08] .qe-stim-inline')).toContainText('Reading a tide chart');
});

test('scoring view shows outcome dependencies', async ({ page }) => {
  await openDemo(page, 'math-adaptive-screening', 'scoring');
  await expect(page.getByTestId('outcome-node')).toHaveCount(5);
  await page.getByTestId('outcome-node').filter({ hasText: 'PASSED' }).click();
  await expect(page.getByTestId('inspector-node')).toContainText('PASSED ← SCORE_TOTAL ≥ 8');
});

test('structure view hides branching', async ({ page }) => {
  await openDemo(page, 'math-adaptive-screening');
  await page.getByTestId('mode-structure').click();
  await expect(page.getByTestId('terminal-node')).toHaveCount(0);
  await expect(page.getByTestId('edge-label-branch')).toHaveCount(0);
  await expect(page.getByTestId('item-node')).toHaveCount(14);
});

test('reports unsupported constructs and locates them', async ({ page }) => {
  await openDemo(page, 'diagnostics-showcase');
  const issues = page.getByTestId('issues-panel');
  await expect(issues).toBeVisible();
  await expect(issues).toContainText('Only QTI 3 is supported');
  await expect(issues).toContainText('does not follow D02');
  await expect(issues).toContainText('can never be presented');
  await expect(page.locator('.qe-edge-label.is-invalid')).toHaveCount(2);
  await expect(page.locator('.qe-edge-label.is-inactive')).toHaveCount(1);
  await expect(page.locator('[data-testid=item-node].is-unreachable')).not.toHaveCount(0);
  await issues.getByRole('button', { name: /Branch rule on D02: unknown target/ }).click();
  await expect(page.getByTestId('inspector-node')).toContainText('Colours');
});

test('uploads a package through the file picker without network traffic', async ({ page }) => {
  await page.goto('./');
  const external: string[] = [];
  page.on('request', r => {
    const u = new URL(r.url());
    if (!['localhost', ''].includes(u.hostname) && !u.protocol.startsWith('blob') && !u.protocol.startsWith('data')) external.push(r.url());
  });
  await page.getByTestId('file-input').setInputFiles(demoZip('reading-shared-stimuli'));
  await expect(page.getByTestId('item-node')).toHaveCount(11);
  await page.getByTestId('detail-select').selectOption('full');
  await expect(page.locator('[data-testid=item-node][data-identifier=R01] qti-choice-interaction')).toBeVisible();
  expect(external).toEqual([]);
});

test('accepts a package dropped onto the canvas', async ({ page }) => {
  await page.goto('./');
  const bytes = readFileSync(demoZip('math-adaptive-screening')).toString('base64');
  await page.evaluate(async b64 => {
    const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bin], 'dropped.zip', { type: 'application/zip' }));
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, bytes);
  await expect(page.getByTestId('item-node')).toHaveCount(14);
  await expect(page.locator('.qe-docname-file')).toHaveText('dropped.zip');
});

test('rejects a file that is not a ZIP package', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('file-input').setInputFiles({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('not a zip') });
  await expect(page.getByRole('alert')).toContainText('not a readable ZIP archive');
});

// ---------------------------------------------------------------------------------------------
// Item logic view
// ---------------------------------------------------------------------------------------------

const simItem = (page: Page) => page.getByTestId('sim-item');
const itemVar = (page: Page, id: string) =>
  page.evaluate(id => {
    const it = document.querySelector('[data-testid=sim-item] item-container')!.shadowRoot!.querySelector('qti-assessment-item') as unknown as { variables: { identifier: string; value: unknown }[] };
    return it.variables.find(v => v.identifier === id)?.value;
  }, id);

test('item demos are offered on the start screen and open in the item view', async ({ page }) => {
  await page.goto('./');
  await page.getByTestId('demo-item-detective-adaptive').click();
  await expect(page.getByTestId('item-title')).toHaveText('The Case of the Missing Cookie');
  await expect(page.getByTestId('canvas')).toHaveAttribute('data-mode', 'item-states');
  await expect(page.locator('[data-testid=state-node][data-state="STAGE=briefing"]')).toBeVisible();
  await expect(page.getByTestId('feedback-node')).toHaveCount(11);
  await expect(page.getByTestId('edge-label-reveals')).toHaveCount(1);
});

test('simulates an adaptive story through its states', async ({ page }) => {
  await page.goto('./?demo=item-detective-adaptive');
  await expect(simItem(page).locator('qti-simple-choice').first()).toBeVisible();
  await expect(page.getByTestId('sim-state-STAGE')).toHaveText('briefing');
  const ask = async (who: string) => {
    await simItem(page).locator(`qti-choice-interaction[response-identifier=SUSPECT] qti-simple-choice[identifier=${who}]`).click();
    await page.getByTestId('sim-submit').click();
  };
  await ask('TESS');
  await expect(page.getByTestId('sim-state-STAGE')).toHaveText('investigating');
  await expect(page.locator('[data-testid=state-node][data-state="STAGE=investigating"]')).toHaveAttribute('data-active', 'true');
  // show-hide="hide": Tess's statement appears once she is crossed off REMAINING.
  await expect(page.locator('[data-testid=feedback-node][data-feedback="REMAINING=TESS"]')).toHaveAttribute('data-visible', 'true');
  await ask('TOM');
  await ask('BAKER');
  await expect(page.getByTestId('sim-state-STAGE')).toHaveText('accuse');
  const accuse = simItem(page).locator('qti-choice-interaction[response-identifier=ACCUSE] qti-simple-choice[identifier=TOM]');
  await expect(accuse).toBeVisible();
  await accuse.click();
  await page.getByTestId('sim-submit').click();
  await expect(page.getByTestId('sim-state-STAGE')).toHaveText('solved');
  await expect(page.locator('[data-testid=feedback-node][data-feedback="STAGE=solved"]')).toHaveAttribute('data-visible', 'true');
  await expect(page.locator('.qe-edge.is-active')).not.toHaveCount(0);
  await expect(page.getByTestId('sim-log')).toContainText('STAGE accuse → solved');
  expect(await itemVar(page, 'SCORE')).toBe('2');
});

test('template variables are generated, printed and drive the correct response', async ({ page }) => {
  await page.goto('./?demo=item-train-template');
  await expect(simItem(page).locator('qti-text-entry-interaction')).toBeVisible();
  await expect.poll(() => itemVar(page, 'DIST')).not.toBeNull();
  const dist = Number(await itemVar(page, 'DIST'));
  const time = Number(await itemVar(page, 'TIME'));
  expect(dist).toBeLessThanOrEqual(500); // qti-template-constraint
  await expect(simItem(page)).toContainText(`${dist} km in ${time} hours`);
  await simItem(page).locator('qti-text-entry-interaction input').fill(String(dist / time));
  await page.getByTestId('sim-submit').click();
  await expect(page.getByTestId('sim-state-FEEDBACK')).toHaveText('correct');
  await page.keyboard.press('Escape');
  await page.getByTestId('mode-item-dataflow').click();
  await expect(page.getByTestId('edge-label-correct-response')).toHaveCount(1);
  await expect(page.locator('[data-testid=variable-node][data-variable=SPEED] [data-testid=variable-value]')).toHaveText(String(dist / time));
});

test('an end-attempt hint button walks the hint ladder', async ({ page }) => {
  await page.goto('./?demo=item-fraction-hints');
  const hint = simItem(page).locator('qti-end-attempt-interaction');
  await expect(hint).toBeVisible();
  await hint.click();
  await expect(page.getByTestId('sim-state-STAGE')).toHaveText('hint1');
  await hint.click();
  await expect(page.getByTestId('sim-state-STAGE')).toHaveText('hint2');
  await expect(page.locator('[data-testid=state-node][data-state="STAGE=hint2"]')).toHaveAttribute('data-active', 'true');
  const sum = String(await itemVar(page, 'SUM'));
  const d = String(await itemVar(page, 'D'));
  const inputs = simItem(page).locator('qti-text-entry-interaction input');
  await inputs.nth(0).fill(sum);
  await inputs.nth(1).fill(d);
  await page.getByTestId('sim-submit').click();
  await expect(page.getByTestId('sim-state-STAGE')).toHaveText('solved');
  expect(await itemVar(page, 'SCORE')).toBe('1');
});

test('opens the item view from a test and returns', async ({ page }) => {
  await openDemo(page, 'math-adaptive-screening');
  await page.locator('[data-testid=item-node][data-identifier=M03]').click();
  await page.getByTestId('open-item-logic').click();
  await expect(page.getByTestId('item-title')).toHaveText('Routing: solving equations');
  await page.getByTestId('tab-inspect').click();
  await expect(page.getByTestId('item-inspector-summary')).toContainText('match_correct');
  await page.getByTestId('back-to-package').click();
  await expect(page.getByTestId('item-node')).toHaveCount(14);
});

// ---------------------------------------------------------------------------------------------
// Storyboard
// ---------------------------------------------------------------------------------------------

test('storyboard shows the moments of an adaptive item as rendered frames', async ({ page }) => {
  await page.goto('./?demo=item-detective-adaptive');
  await page.getByTestId('mode-item-storyboard').click();
  const frames = page.getByTestId('sb-frame');
  await expect(frames).toHaveCount(5);
  await expect(frames.first()).toContainText('Briefing');
  // Frames render the real item, with the content of that moment.
  const accuse = page.locator('[data-testid=sb-frame][data-state=accuse]');
  await expect(accuse.locator('qti-choice-interaction[response-identifier=ACCUSE]')).toHaveCount(1);
  await expect(page.locator('[data-testid=sb-frame][data-state=briefing] qti-choice-interaction[response-identifier=ACCUSE]')).toHaveCount(0);
  await expect(page.locator('[data-testid=sb-frame][data-state=solved]')).toContainText('pops up');
  await expect(page.getByTestId('sb-label').filter({ hasText: 'is correct (“Tom”)' })).toHaveCount(1);
  // The simulator's current state is marked on the board.
  await expect(page.locator('[data-testid=sb-frame][data-state=briefing]')).toContainText('candidate is here');
});

test('storyboard sketching: add, edit, persist and reset', async ({ page }) => {
  await page.goto('./?demo=item-fraction-hints&mode=item-storyboard');
  await expect(page.getByTestId('sb-frame')).toHaveCount(5);
  await page.getByTestId('sb-add-note').click();
  await page.getByTestId('sb-note').locator('textarea').fill('Should hint 2 show a picture?');
  await page.getByTestId('sb-add-hint').click();
  await expect(page.getByTestId('sb-sketch')).toHaveCount(1);
  // Rewrite a generated arrow label in plain language.
  const label = page.getByTestId('sb-label').filter({ hasText: 'presses “Give me a hint”' }).first();
  await label.dblclick();
  await page.locator('.qe-sb-label-input').fill('Candidate asks for help');
  await page.locator('.qe-sb-label-input').press('Enter');
  await expect(page.getByTestId('sb-label').filter({ hasText: 'Candidate asks for help' })).toHaveCount(1);
  // The sketch survives a reload, and the item itself is unchanged.
  await page.reload();
  await expect(page.getByTestId('sb-note').locator('textarea')).toHaveValue('Should hint 2 show a picture?');
  await expect(page.getByTestId('sb-sketch')).toHaveCount(1);
  await expect(page.getByTestId('sb-label').filter({ hasText: 'Candidate asks for help' })).toHaveCount(1);
  page.once('dialog', d => d.accept());
  await page.getByTestId('sb-reset').click();
  await expect(page.getByTestId('sb-note')).toHaveCount(0);
  await expect(page.getByTestId('sb-label').filter({ hasText: 'presses “Give me a hint”' })).toHaveCount(3);
});

test('storyboard frames can be inspected', async ({ page }) => {
  await page.goto('./?demo=item-train-template&mode=item-storyboard');
  await page.locator('[data-testid=sb-frame][data-state=multiplied]').click();
  const insp = page.getByTestId('sb-inspector-frame');
  await expect(insp).toContainText('Multiplied');
  await expect(insp).toContainText('equals DIST × TIME');
  await expect(insp).toContainText('pops up');
});
