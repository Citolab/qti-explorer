import { IconBranch, IconDoc, IconLayers, IconSigma, IconUpload } from '../canvas/icons';

export const DEMOS = [
  {
    id: 'math-adaptive-screening',
    title: 'Adaptive mathematics screening',
    description: 'Routing item with branch rules, nested sections, a randomized algebra pool, a pre-condition and two test parts.',
    tags: ['branching', 'nested sections', 'selection + shuffle']
  },
  {
    id: 'reading-shared-stimuli',
    title: 'Reading comprehension — Ocean life',
    description: 'Three shared reading passages used across items, category-based scoring, a nonlinear part and time limits.',
    tags: ['shared stimuli', 'shared assets', 'nonlinear']
  },
  {
    id: 'diagnostics-showcase',
    title: 'Diagnostics showcase',
    description: 'Deliberately broken: backward and unknown branch targets, unreachable items, QTI 2 content and unknown elements.',
    tags: ['validation', 'unsupported constructs']
  }
];

export const ITEM_DEMOS = [
  {
    id: 'item-detective-adaptive',
    title: 'The case of the missing cookie',
    description: 'Adaptive detective story: question suspects, collect statements, then accuse. Story states drive feedback blocks, inline feedback and a nested interaction.',
    tags: ['adaptive', 'story states', 'nested interaction']
  },
  {
    id: 'item-train-template',
    title: 'Train journey (randomized)',
    description: 'Template variables generate a new distance and time for every candidate. Correct response, printed variables and misconception feedback are computed.',
    tags: ['template variables', 'constraint', 'printed variables']
  },
  {
    id: 'item-fraction-hints',
    title: 'Fraction workshop with hints',
    description: 'Randomized fractions with a hint ladder: an end-attempt button moves through hint states and lowers the maximum score.',
    tags: ['adaptive', 'end-attempt', 'templates + states']
  }
];

interface Props {
  onOpenFile: () => void;
  onDemo: (id: string) => void;
  loading: boolean;
}

export function Welcome({ onOpenFile, onDemo, loading }: Props) {
  return (
    <div className="qe-welcome" data-testid="welcome">
      <div className="qe-welcome-card">
        <h1>
          Explore a <span>QTI 3</span> assessment
        </h1>
        <p className="qe-welcome-lead">
          Drop a complete QTI 3 content package (.zip) anywhere on the canvas to see its test parts, sections, rendered items, branching, shared stimuli and
          scoring dependencies.
        </p>
        <button className="qe-dropzone" onClick={onOpenFile} disabled={loading} data-testid="open-file">
          <IconUpload width={22} height={22} />
          <strong>Drop a .zip package or click to browse</strong>
          <span>Processed entirely in your browser — nothing is uploaded.</span>
        </button>
        <div className="qe-welcome-features">
          <span>
            <IconLayers /> Structure
          </span>
          <span>
            <IconBranch /> Navigation &amp; branching
          </span>
          <span>
            <IconDoc /> Shared resources
          </span>
          <span>
            <IconSigma /> Scoring dependencies
          </span>
        </div>
        <h2>Or open a demo assessment</h2>
        <div className="qe-demo-grid">
          {DEMOS.map(d => (
            <button key={d.id} className="qe-demo" onClick={() => onDemo(d.id)} disabled={loading} data-testid={`demo-${d.id}`}>
              <strong>{d.title}</strong>
              <span>{d.description}</span>
              <span className="qe-demo-tags">
                {d.tags.map(t => (
                  <em key={t}>{t}</em>
                ))}
              </span>
            </button>
          ))}
        </div>
        <h2>Explore a single QTI 3 item</h2>
        <p className="qe-welcome-sub">Item logic view: states, feedback that appears on certain events, template variables and a live simulator.</p>
        <div className="qe-demo-grid">
          {ITEM_DEMOS.map(d => (
            <button key={d.id} className="qe-demo is-item" onClick={() => onDemo(d.id)} disabled={loading} data-testid={`demo-${d.id}`}>
              <strong>{d.title}</strong>
              <span>{d.description}</span>
              <span className="qe-demo-tags">
                {d.tags.map(t => (
                  <em key={t}>{t}</em>
                ))}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
