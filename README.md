# QTI Explorer

A visual exploration and debugging environment for complete **QTI 3** assessments, in the style of Figma and node-based editors.

Drop a QTI 3 content package (`.zip`) onto the canvas to see the whole assessment at once. Test parts and nested sections appear as containers, and items appear as their **actual rendered content**. The canvas also shows branch rules, pre-conditions, randomized pools, shared stimuli and scoring dependencies.

Everything runs in your browser. The package is never uploaded.

> Status: working MVP. See [Limitations](#limitations-and-unsupported-constructs).

## Features

- **Drag & drop or file picker** for QTI 3 content packages (`.zip`, or a single `.xml` file). ZIP and XML processing is client-side.
- **Package resolution:** reads `imsmanifest.xml`, assessment tests, `qti-assessment-section-ref` includes, items, stimuli and assets. If the manifest is incomplete or missing, files are classified by their XML root element and a diagnostic is reported.
- **Rendered items as nodes:** items are rendered with the QTI 3 web components from [`@citolab/qti-components`](https://github.com/citolab/qti-components). Images, media and CSS from the package are served through `blob:` URLs.
- **Containers:** test parts and nested sections are drawn as collapsible containers. Collapsing a container reroutes its connections to it and merges duplicates (`×n`).
- **Four visualization modes:**
  - **Structure:** test → parts → sections → items, in authored order.
  - **Navigation & branching:** sequential routes, free navigation in nonlinear parts, conditional `qti-branch-rule` routes, pre-condition skip routes, `EXIT_*` targets, start/end terminals, and inactive or invalid rules.
  - **Shared stimuli & resources:** stimuli and assets as nodes, with shared ones highlighted.
  - **Scoring & outcome dependencies:** test outcomes, item scores feeding them (also through `qti-test-variables` with section and category filters), outcome-to-outcome dependencies, and the variables that branch rules and pre-conditions read.
- **Clear visual grammar:** solid grey for sequence, orange for conditional branches, dashed violet for pre-condition skips, dashed grey for free navigation, struck-through for inactive rules and red for invalid ones. Randomized pools (`qti-selection` / `qti-ordering shuffle`) are amber dashed containers whose children are stacked as a "deck" without sequence edges.
- **Canvas:** pan, zoom, minimap, fit to view, automatic hierarchical layout (ELK, orthogonal routing), left→right or top→down direction.
- **Semantic zoom:** node geometry never changes. Only the level of detail does:
  - *overview* (zoom < 0.45): identity cards with large identifiers and a text summary.
  - *thumbnail*: an inert, scaled rendering of the actual item.
  - *full* (zoom ≥ 1.1): the interactive item.
  - Container titles and edge labels are counter-scaled so they stay readable when zoomed out.
  - The *Detail* menu can pin a level.
- **Inspector:** for any node or connection it shows identifiers, files, attributes, interactions, variables, response and outcome processing, readable branch or pre-condition expressions, the read-only source XML, a full interactive preview, and links to connected nodes.
- **Issues panel:** every unsupported, invalid or unreachable construct is listed with a stable code. Clicking an entry locates it on the canvas.
- **Item logic view:** open any item, or drop a single item `.xml`, to see what happens *inside* it, including a **Storyboard** prototype for authors. Details under [Item logic view](#item-logic-view).
- **Unreachable-item detection:** based on constant-folded conditions, for example an always-true branch or a constant-false pre-condition.

## Item logic view

Use *Explore item logic →* in the inspector, or open a package that contains a single item. The view explains items whose behaviour depends on events, such as adaptive items, feedback that appears after certain answers, and template variables.

- **States & feedback.** Every outcome or template variable that drives visible content, or that processing sets to constant values, becomes a **state machine**. An example is `STORY: openingGambit → tempter → goat | prize`.
  - Transitions come from response or template processing, labelled with their guard, for example `DOOR ≠ NULL`, `otherwise`, or `RESPONSE = switchStrategy`.
  - Source states are read from conditions such as `STAGE = accuse` or `STAGE = briefing or STAGE = investigating`. Without such a condition the source is "any state".
  - Each state links to the feedback blocks, inline feedback and modal feedback (and template blocks or inlines) it shows or hides.
  - Interactions placed inside feedback are drawn as *revealed* by it.
  - Variables with multiple cardinality, such as `REMAINING ∋ TOM`, are shown as "contains" groups.
- **Variables & data flow.** Template variables, responses and outcomes, connected by value flows, condition reads and template-set correct responses. Template constraints and printed variables are listed.
- **Simulator.** The item is rendered with `@citolab/qti-components`.
  - *Submit attempt* runs the item's response processing in the renderer, and end-attempt buttons work too.
  - The canvas highlights the current state of every machine and the feedback that is visible, and animates the transition just taken.
  - An attempt log lists every outcome change.
- **Inspector.** For each state you see its entering and leaving transitions. For each transition you see the full evaluation path, including the negated earlier branches. Feedback shows its visibility condition and content, and every variable shows which rules read and write it. The item summary lists all template and response processing rules in evaluation order.

### Storyboard (prototype)

The third item tab is a design prototype. It sketches how adaptivity could be shown to item authors who don't read QTI.

- **Frames.** Each frame is one moment for the candidate, one per state of the item's main state variable (e.g. `STAGE`), rendered with qti-components as the candidate sees it then.
  - Content that is new in that moment is outlined and tagged **✚ new**, and the frame scrolls to it.
  - Feedback that changes per answer (multiple-cardinality variables) is tagged **↻ per answer**.
  - Modal feedback appears as a **pops up** card.
  - Self-transitions and reactions that don't change the main state are listed under the frame.
- **Plain-language arrows.** Conditions are written in the candidate's terms, using the item's own prompts, choice texts and button titles, e.g. *When the answer to “Who took the cookie?” is correct (“Tom”)*. The original QTI expression is kept in the tooltip and the inspector.
- **Sample values.** Printed variables are filled with the simulator's current template values, so frames and simulator show the same numbers.
- **Sketching.** Move frames, add blocks from the palette (moment, feedback, hint button, follow-up question, end screen, sticky note), draw arrows between frames, and rewrite any arrow label (double-click). Sketches are kept per item in the browser (`localStorage`) and never change the item; *Reset sketch* removes them.
- **Next steps (not built).** Turn an item into a template by marking content as named blanks, and fill templates in on the board. Sketch elements already carry an `origin` and a reserved `slot` field for this.

The derivation lives in `src/model/item/storyboard.ts` (framework-independent, unit-tested). The board is `src/canvas/storyboard/`. Render copies per frame remove hidden feedback, unwrap visible feedback, and replace printed variables; the package file is never modified.

This analysis lives in `src/model/item/` (`logic.ts`, `graph.ts`). Like the rest of the model layer it is framework-independent and has its own unit tests.

## Getting started

```bash
pnpm install
pnpm dev          # builds demo zips, starts Vite on http://localhost:5173
pnpm test         # parser / model / layout tests (Vitest + jsdom)
pnpm test:e2e     # Playwright browser tests against the production build
pnpm build        # type check + production build in dist/
```

The first time you run `pnpm test:e2e`, install a browser with `pnpm exec playwright install chromium`. Alternatively, point `PW_CHROMIUM_PATH` at an existing Chromium binary.

Deep links: `?demo=<id>&mode=structure|navigation|resources|scoring`.

## Demo packages

Three synthetic QTI 3 packages live in [`demos/`](demos). The XML is committed so it can be read and reviewed directly. `scripts/generate-demo-sources.mjs` regenerates them, and `scripts/build-demos.mjs` zips them into `public/demos/` at dev/build time.

| Demo | What it exercises |
| --- | --- |
| `math-adaptive-screening` | Routing item with a branch rule, nested sections (`S-CORE` → `S-ALGEBRA`, `S-GEOMETRY`), a `select 2` + shuffle pool, a section-level branch rule using `qti-test-variables`, an always-true `EXIT_TESTPART`, a pre-condition, two test parts (linear + nonlinear), 8 interaction types, SVG assets, outcome processing. |
| `reading-shared-stimuli` | Three stimuli shared by several items (one with its own image), a shared stylesheet, a selection pool and a shuffle pool with a `fixed` item, time limits, category-based scoring, a pre-condition in a linear part. |
| `diagnostics-showcase` | Deliberately broken: a backward branch, an unknown target, a custom operator, an always-true branch that makes items unreachable, a constant-false pre-condition, a missing item file, a QTI 2.2 resource, an unknown vendor element, a branch rule in a nonlinear part, selection with replacement from an included section, an undeclared outcome, an unreferenced item. |

Three synthetic **single-item** demos show the item logic view:

| Demo | What it exercises |
| --- | --- |
| `item-detective-adaptive` | Adaptive story: `STAGE` moves through briefing → investigating → accuse → solved or wrong. Inline feedback uses `show-hide="hide"` on a shrinking `REMAINING` container (`qti-delete`, `qti-container-size`). The accusation is a choice interaction nested in a feedback block. Modal verdict feedback. |
| `item-train-template` | Template variables (`qti-random-integer` with `step`, a random string), a `qti-template-constraint`, a correct response set by template processing, printed variables in the body and in feedback, and misconception feedback (multiplied instead of divided, answered with the distance). |
| `item-fraction-hints` | Randomized fractions with a hint ladder. A `qti-end-attempt-interaction` moves `STAGE` working → hint1 → hint2 → revealed, and `solved` is reachable from three states. The score is `3 − HINTS`. Inline feedback appears for a wrong answer. |

All demo content is synthetic and written for this project.

## Architecture

```
src/
  model/                 framework-independent — no React, no React Flow, no web components
    types.ts             Assessment Model types (tests, parts, sections, item refs, items, stimuli, diagnostics)
    package/files.ts     ZIP → in-memory read-only file map, path resolution
    parser/              manifest, test (incl. section-ref includes), item, stimulus, expressions/rules
    analysis/            navigation semantics (routes, pools, reachability) and validation
    index.ts             lookup tables shared by graph generation and the inspector
    graph/               Assessment Graph: renderer-agnostic nodes/edges per visualization mode
    layout/elk.ts        ELK layout → positioned graph (relative node positions, absolute edge routes)
  qti/                   bridge to @citolab/qti-components (lazy registration, blob-URL assets)
  canvas/                React Flow rendering: custom nodes, routed edges, semantic zoom context
  inspector/             inspector sidebar
  app/                   shell: upload, toolbar, modes, issues panel, welcome screen
```

The pipeline has four separate stages, and each one can be tested on its own:

1. **Parse.** `loadPackage(name, files)` builds an `AssessmentPackage` (the Assessment Model) and its diagnostics.
2. **Analyze.** `analyzeNavigation(test)` turns QTI sequencing semantics into navigation units and transitions. `validatePackage` adds diagnostics.
3. **Generate graph.** `buildGraph(index, mode, { collapsed })` produces an `AssessmentGraph` for one visualization mode, with no coordinates.
4. **Layout.** `layoutGraph(graph, direction)` adds coordinates and orthogonal routes.

Only the canvas knows about React Flow.

### The original package is the source of truth

- Package files are kept as the original bytes in a read-only map. Parsers only read them.
- Every model entity keeps a `SourceRef` (file, element, original XML), which the inspector shows read-only.
- Item previews use a **render-only copy** of the item XML. In that copy, relative asset URLs are rewritten to `blob:` URLs, and `<script>` elements and inline event handlers are removed. The package itself is never changed, and nothing writes back to it.
- Shared stimuli are inserted into the preview by the explorer. It intercepts `qti-assessment-stimulus-ref-connected` rather than letting the component fetch the href. The stimulus goes into the item's `data-stimulus-idref` placeholder if there is one. Otherwise it is shown above the item body, because QTI leaves stimulus placement to the delivery system.

### Navigation semantics

The explorer only draws routes that QTI defines:

- In a linear test part, items follow document order. Nonlinear parts show the authored order as dashed "free navigation" edges.
- A section with `qti-selection` or `qti-ordering shuffle="true"` is a **randomized pool**. The delivered subset and order are decided at runtime, so no sequence is drawn inside it. The pool is a single navigation unit.
- `qti-pre-condition` creates a gated entry (`if …`) and a **skip** route around the element.
- `qti-branch-rule` routes are evaluated in order after completion. Targets resolve to items, sections, test parts, `EXIT_SECTION`, `EXIT_TESTPART` or `EXIT_TEST`.
  - Rules on items and sections in **nonlinear** parts are shown as *inactive*, because QTI applies branch rules only in linear parts.
  - Backward targets, unknown targets, targets in another test part and targets inside pools are shown as *invalid*.
- Anything else, such as unknown operators, custom operators or unrecognized elements, is reported in the issues panel and shown verbatim. It is not interpreted.

### Key technical decisions

| Decision | Rationale |
| --- | --- |
| **`@citolab/qti-components@10.0.0-next.36`** (npm `next` tag, built from the `next` branch) | The `next` branch is where active development happens (`latest` is 9.6.2). It is published as an ESM package with `<qti-item>` / `<item-container>` hosts that accept an item XML string, which is what a client-side explorer needs. The other options were vendoring the monorepo or using the CDN build. Both would make upgrades harder and the CDN breaks offline/privacy guarantees. The version is pinned exactly because pre-releases can change APIs. |
| Web components are loaded **lazily** | The canvas, parser and layout load first, and the renderer (~880 kB) is fetched when the first item preview appears. ELK (~1.5 MB) is also lazy-loaded. |
| **React Flow (`@xyflow/react` 13)** with sub-flows | Parent-relative node positions map directly onto ELK's hierarchical output. |
| **ELK layered**, `INCLUDE_CHILDREN`, orthogonal routing, model-order aware | Cross-hierarchy edges such as branches leaving nested sections are laid out globally, and ELK's bend points are drawn as rounded orthogonal paths. Edge labels get reserved space. Invalid backward edges are reversed for layout so they cannot reorder the authored sequence. |
| **Nodes are not draggable** | Positions come from automatic layout and edges use ELK's routes. Free dragging would invalidate routes and invite "fixing" the picture instead of the content. Re-layout, collapse and direction are the editing controls. |
| **Fixed node geometry for semantic zoom** | Changing detail never re-runs layout, so the canvas stays stable while zooming. Item renders are produced at a virtual width of 420 px and scaled with CSS `zoom`, so scrolling still works in full mode. |
| **fflate** for ZIP | Small, fast and synchronous, and works in the browser and Node (tests, demo build). |
| **jsdom** in unit tests | The parsers use the standard DOM (`DOMParser`) in the browser and in tests. No separate XML library is needed. |
| **GPL-3.0-only** license | The app bundles `@citolab/qti-components`, which is GPL-3.0-only. |

## Extension points

The model layer was built with these follow-up features in mind:

- **Interactive simulation.** `analyzeNavigation` exposes navigation units and ordered, typed transitions with their conditions (`Expression` with `variables`). A simulator can evaluate conditions against item session results from the rendered `<qti-item>` elements and walk the transitions.
- **Route highlighting.** The canvas already highlights the connections of the selected or hovered node. A route is a list of transition ids, and `GraphEdge.ref` maps every navigation edge back to its transition.
- **Validation.** Add validators to `src/model/analysis/validate.ts`. Diagnostics carry `code`, `severity`, `file` and `entityId`, and the issues panel locates them automatically.
- **Unreachable-item detection.** `computeUnreachable` already handles constant conditions. It can be extended with value-range analysis of outcome variables.
- **Visual comparison of versions.** Model ids are derived from file paths plus QTI identifiers (`assessment-test.xml#M03`), so they stay stable across versions. Diffing two `AssessmentGraph`s by id gives added, removed and changed nodes and edges, which the canvas can style.

## Limitations and unsupported constructs

These are reported in the issues panel rather than guessed:

- QTI 2.x content is detected and reported. Only QTI 3 is interpreted.
- `qti-variable-mapping` and `qti-template-default` are shown in the inspector but not applied.
- `selection with-replacement` is shown, but repeated instances are not expanded.
- Expressions outside the supported operator set and `qti-custom-operator` are shown verbatim.
- Reachability only uses constant conditions. Score-dependent routes are always considered possible.
- Item-level adaptivity, time limits and attempts are displayed, not simulated.
- The simulator uses the renderer's own response processing, so it inherits renderer behaviour. Known issue in `@citolab/qti-components@10.0.0-next.36`: `qti-multiple` does not flatten container arguments, so `multiple(QUESTIONED, SUSPECT)` produces `["TESS,TOM", "BAKER"]` (the flattening in `packages/qti-processing/src/components/qti-multiple/qti-multiple.ts` is commented out). `qti-template-block` and `qti-template-inline` are not rendered. The explorer's analysis handles both.
- The item analysis summarizes standard response-processing templates (`match_correct`, `map_response`) without expanding their rules.
- Previews depend on `@citolab/qti-components`. PCIs and `qti-custom-interaction` may not render.
- Packages are untrusted input. Render copies strip scripts and inline event handlers, but you should only open packages you are willing to render in your browser.

## Deployment

`.github/workflows/ci.yml` runs type checking, Vitest and Playwright on every push and pull request. Pushes to `main` build with `BASE_PATH=/<repo>/` and deploy `dist/` to **GitHub Pages**. Enable Pages with *Source: GitHub Actions* in the repository settings.

## License

GPL-3.0-only. See [LICENSE](LICENSE).
