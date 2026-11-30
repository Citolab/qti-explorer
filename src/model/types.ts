/**
 * Assessment Model — the framework-independent, read-only interpretation of a QTI 3 package.
 *
 * Nothing in `src/model` imports React, React Flow or the QTI web components. The model is
 * derived from the original package files, which remain the single source of truth: every
 * entity keeps a pointer (`source`) back to the file and XML element it was read from, and
 * no parser step ever writes back into those files.
 */

export type Severity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  /** Stable machine-readable code, e.g. `branch-rule.nonlinear`. */
  code: string;
  severity: Severity;
  message: string;
  /** Package-relative path of the file the diagnostic refers to. */
  file?: string;
  /** Id of the model entity (see `AssessmentEntity.id`) the diagnostic is attached to. */
  entityId?: string;
}

/** Location of an entity in the original package. */
export interface SourceRef {
  file: string;
  /** Local element name, e.g. `qti-assessment-item-ref`. */
  element: string;
  /** Serialized original XML of the element (read-only, for inspection). */
  xml: string;
}

/** A virtual, read-only file system built from the uploaded package. */
export interface PackageFile {
  path: string;
  bytes: Uint8Array;
  mimeType: string;
}

export interface ManifestResource {
  identifier: string;
  type: string;
  href?: string;
  files: string[];
  dependencies: string[];
}

export interface Manifest {
  file: string;
  identifier?: string;
  title?: string;
  resources: ManifestResource[];
}

// ---------------------------------------------------------------------------------------------
// Expressions & rules
// ---------------------------------------------------------------------------------------------

/** A reference to a variable from an expression, e.g. `Q1.SCORE` or test-level `TOTAL`. */
export interface VariableRef {
  /** Item (or other) identifier prefix when the variable is `ITEM.VAR`, otherwise undefined. */
  scope?: string;
  identifier: string;
  /** Element the reference came from, e.g. `qti-variable`, `qti-test-variables`. */
  via: string;
  /** For aggregate operators (`qti-test-variables`, `qti-outcome-maximum`, ...). */
  sectionIdentifier?: string;
  includeCategories?: string[];
  excludeCategories?: string[];
}

export interface Expression {
  /** Human-readable rendering, e.g. `Q1.SCORE ≥ 1`. */
  text: string;
  /** Original XML of the expression. */
  xml: string;
  variables: VariableRef[];
  /** Operator element names that could not be rendered as text. */
  unsupported: string[];
  /** Constant boolean value if the expression is a literal `true`/`false`, else undefined. */
  constant?: boolean;
}

export type SpecialBranchTarget = 'EXIT_SECTION' | 'EXIT_TESTPART' | 'EXIT_TEST';

export interface BranchRule {
  target: string;
  condition: Expression;
  /** Position among sibling branch rules (evaluated in order, first true wins). */
  order: number;
  source: SourceRef;
}

export interface PreCondition {
  condition: Expression;
  source: SourceRef;
}

export interface ItemSessionControl {
  maxAttempts?: number;
  showFeedback?: boolean;
  allowReview?: boolean;
  showSolution?: boolean;
  allowComment?: boolean;
  allowSkipping?: boolean;
  validateResponses?: boolean;
}

export interface TimeLimits {
  minTime?: number;
  maxTime?: number;
  allowLateSubmission?: boolean;
}

// ---------------------------------------------------------------------------------------------
// Test structure
// ---------------------------------------------------------------------------------------------

export interface EntityBase {
  /** Stable model id, unique within a package. Derived from QTI identifiers + file path. */
  id: string;
  identifier: string;
  title?: string;
  source: SourceRef;
  preConditions: PreCondition[];
  branchRules: BranchRule[];
  itemSessionControl?: ItemSessionControl;
  timeLimits?: TimeLimits;
  /** Unrecognized child elements, kept so they can be reported and inspected. */
  unrecognized: string[];
}

export interface AssessmentTest extends EntityBase {
  kind: 'test';
  file: string;
  testParts: TestPart[];
  outcomes: VariableDeclaration[];
  outcomeProcessing: OutcomeRule[];
  testFeedback: { identifier: string; outcomeIdentifier: string; access: string; showHide: string }[];
}

export type NavigationMode = 'linear' | 'nonlinear';
export type SubmissionMode = 'individual' | 'simultaneous';

export interface TestPart extends EntityBase {
  kind: 'testPart';
  navigationMode: NavigationMode;
  submissionMode: SubmissionMode;
  children: SectionChild[];
}

export interface Selection {
  select: number;
  withReplacement: boolean;
}

export interface Ordering {
  shuffle: boolean;
}

export interface AssessmentSection extends EntityBase {
  kind: 'section';
  visible: boolean;
  fixed: boolean;
  required: boolean;
  keepTogether: boolean;
  selection?: Selection;
  ordering?: Ordering;
  /** Set when the section was included through `qti-assessment-section-ref`. */
  includedFrom?: string;
  children: SectionChild[];
  rubricBlocks: { view: string; text: string }[];
}

export interface AssessmentItemRef extends EntityBase {
  kind: 'itemRef';
  href: string;
  /** Resolved, package-relative path of the item file (may not exist; see diagnostics). */
  resolvedPath: string;
  categories: string[];
  required: boolean;
  fixed: boolean;
  weights: { identifier: string; value: number }[];
  /** Parsed item, if the file was found and parsed. */
  item?: AssessmentItem;
}

export type SectionChild = AssessmentSection | AssessmentItemRef;
export type StructureEntity = AssessmentTest | TestPart | AssessmentSection | AssessmentItemRef;

// ---------------------------------------------------------------------------------------------
// Items, stimuli, variables
// ---------------------------------------------------------------------------------------------

export interface VariableDeclaration {
  identifier: string;
  kind: 'response' | 'outcome' | 'template' | 'context';
  cardinality: string;
  baseType?: string;
  defaultValue?: string;
  correctResponse?: string;
  normalMaximum?: number;
}

export interface OutcomeRule {
  /** Variable written by this rule (for `qti-set-outcome-value`, `qti-lookup-outcome-value`). */
  target?: string;
  /** `set`, `lookup`, `condition`, `exit-test`, `unsupported`. */
  kind: string;
  expression?: Expression;
  /** For conditions: readable summary of branches. */
  summary: string;
  /** All variables read by this rule (including nested conditions). */
  reads: VariableRef[];
  /** All variables written by this rule (including nested conditions). */
  writes: string[];
  xml: string;
}

export interface Interaction {
  type: string;
  responseIdentifier?: string;
  prompt?: string;
  choiceCount?: number;
}

export interface AssessmentItem {
  file: string;
  identifier: string;
  title?: string;
  adaptive: boolean;
  timeDependent: boolean;
  language?: string;
  interactions: Interaction[];
  variables: VariableDeclaration[];
  responseProcessing: {
    template?: string;
    rules: OutcomeRule[];
  };
  stimulusRefs: { identifier: string; href: string; resolvedPath: string }[];
  /** Package-relative paths of assets (images, media, stylesheets) referenced by the item. */
  assets: string[];
  /** Short plain-text summary of the item body for low-zoom display. */
  textPreview: string;
  /** Original item XML, untouched. */
  xml: string;
  hasFeedback: boolean;
  hasPci: boolean;
}

export interface AssessmentStimulus {
  file: string;
  identifier: string;
  title?: string;
  textPreview: string;
  assets: string[];
  xml: string;
}

// ---------------------------------------------------------------------------------------------
// Package model
// ---------------------------------------------------------------------------------------------

export interface AssessmentPackage {
  /** Display name, e.g. the uploaded file name. */
  name: string;
  files: Map<string, PackageFile>;
  manifest?: Manifest;
  tests: AssessmentTest[];
  /** Every parsed item keyed by package path (also those not referenced by a test). */
  items: Map<string, AssessmentItem>;
  stimuli: Map<string, AssessmentStimulus>;
  /** Item files present in the manifest/package but not referenced by any test. */
  unreferencedItems: string[];
  diagnostics: Diagnostic[];
}
