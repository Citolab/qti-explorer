import type { ViewMode } from '../model/graph/types';

const ITEMS: Record<ViewMode, { cls: string; label: string }[]> = {
  structure: [
    { cls: 'line kind-sequential', label: 'Authored order' },
    { cls: 'box pool', label: 'Randomized pool (selection / shuffle)' },
    { cls: 'box nonlinear', label: 'Nonlinear test part' }
  ],
  navigation: [
    { cls: 'line kind-sequential', label: 'Sequential (linear)' },
    { cls: 'line kind-free', label: 'Free navigation (nonlinear)' },
    { cls: 'line kind-branch', label: 'Conditional branch rule' },
    { cls: 'line kind-skip', label: 'Skip when pre-condition is false' },
    { cls: 'line is-inactive', label: 'Inactive rule' },
    { cls: 'line is-invalid', label: 'Invalid rule' },
    { cls: 'box pool', label: 'Randomized pool' }
  ],
  resources: [
    { cls: 'line kind-uses-stimulus', label: 'Uses stimulus' },
    { cls: 'line kind-uses-asset', label: 'Uses asset' },
    { cls: 'box shared', label: 'Shared by several items' }
  ],
  'item-states': [
    { cls: 'line kind-transition', label: 'State transition (response processing)' },
    { cls: 'line kind-shows', label: 'State shows feedback' },
    { cls: 'line kind-reveals', label: 'Feedback reveals interaction' },
    { cls: 'box state-active', label: 'Current state (simulation)' }
  ],
  'item-storyboard': [],
  'item-dataflow': [
    { cls: 'line kind-flow', label: 'Value flows into' },
    { cls: 'line kind-flow-condition', label: 'Read in a condition' },
    { cls: 'line kind-correct-response', label: 'Sets correct response' }
  ],
  scoring: [
    { cls: 'line kind-score', label: 'Item score → test outcome' },
    { cls: 'line kind-outcome-dependency', label: 'Outcome → outcome' },
    { cls: 'line kind-condition-dependency', label: 'Read by branch / pre-condition' }
  ]
};

export function Legend({ mode }: { mode: ViewMode }) {
  return (
    <div className="qe-legend" data-testid="legend">
      {ITEMS[mode].map(i => (
        <span key={i.label} className="qe-legend-item">
          <i className={`qe-legend-swatch ${i.cls}`} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
