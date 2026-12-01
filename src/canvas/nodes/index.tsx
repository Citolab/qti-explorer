import { memo, type ReactNode } from 'react';
import { Handle, Position, useViewport, type Node, type NodeProps } from '@xyflow/react';
import type { PositionedNode } from '../../model/layout/elk';
import type { AssessmentItem } from '../../model/types';
import { QtiPreview } from '../../qti/QtiPreview';
import { useExplorer } from '../context';
import { isShown } from '../../model/item/logic';
import {
  IconBranch,
  IconChevron,
  IconCode,
  IconDoc,
  IconError,
  IconEyeOff,
  IconGate,
  IconImage,
  IconLayers,
  IconMedia,
  IconPin,
  IconShuffle,
  IconSigma,
  IconWarning
} from '../icons';

/** Items render at this virtual width and are zoomed to fit the card. */
const PREVIEW_WIDTH = 420;

export type GraphNodeData = { g: PositionedNode; vertical: boolean };
export type FlowNode = Node<GraphNodeData>;

/** Invisible handles: edges are routed by ELK, handles only satisfy React Flow's edge model. */
function Handles({ vertical }: { vertical: boolean }) {
  return (
    <>
      <Handle type="target" position={vertical ? Position.Top : Position.Left} className="qe-handle" isConnectable={false} />
      <Handle type="source" position={vertical ? Position.Bottom : Position.Right} className="qe-handle" isConnectable={false} />
    </>
  );
}

function Badge({ children, tone = 'neutral', title }: { children: ReactNode; tone?: string; title?: string }) {
  return (
    <span className={`qe-badge tone-${tone}`} title={title}>
      {children}
    </span>
  );
}

function badgeTone(b: string): string {
  if (b.startsWith('select') || b === 'shuffle') return 'pool';
  if (b.includes('branch')) return 'branch';
  if (b === 'pre-condition') return 'gate';
  if (b.startsWith('#')) return 'category';
  if (b === 'linear' || b === 'nonlinear') return 'nav';
  return 'neutral';
}

function badgeIcon(b: string) {
  if (b === 'shuffle') return <IconShuffle />;
  if (b.startsWith('select')) return <IconLayers />;
  if (b.includes('branch')) return <IconBranch />;
  if (b === 'pre-condition') return <IconGate />;
  if (b === 'fixed') return <IconPin />;
  if (b === 'invisible') return <IconEyeOff />;
  return null;
}

function Badges({ list, max = 8 }: { list: string[]; max?: number }) {
  const shown = list.filter(Boolean).slice(0, max);
  return (
    <div className="qe-badges">
      {shown.map(b => (
        <Badge key={b} tone={badgeTone(b)}>
          {badgeIcon(b)}
          {b}
        </Badge>
      ))}
      {list.length > max && <Badge>+{list.length - max}</Badge>}
    </div>
  );
}

const INTERACTION_LABEL: Record<string, string> = {
  choice: 'Choice',
  'text-entry': 'Text entry',
  'extended-text': 'Extended text',
  'inline-choice': 'Inline choice',
  order: 'Order',
  match: 'Match',
  'gap-match': 'Gap match',
  hotspot: 'Hotspot',
  slider: 'Slider',
  associate: 'Associate',
  hottext: 'Hot text',
  'graphic-gap-match': 'Graphic gap match',
  'select-point': 'Select point',
  'portable-custom': 'PCI',
  upload: 'Upload',
  media: 'Media',
  drawing: 'Drawing'
};

function interactionSummary(item?: AssessmentItem): string {
  if (!item) return '';
  if (!item.interactions.length) return 'No interactions';
  const counts = new Map<string, number>();
  item.interactions.forEach(i => counts.set(i.type, (counts.get(i.type) ?? 0) + 1));
  return [...counts].map(([t, n]) => `${n > 1 ? `${n}× ` : ''}${INTERACTION_LABEL[t] ?? t}`).join(' · ');
}

function useItem(ref: string): AssessmentItem | undefined {
  const { index } = useExplorer();
  if (ref.startsWith('unref:')) return index.pkg.items.get(ref.slice(6));
  const e = index.entities.get(ref);
  return e?.kind === 'itemRef' ? e.item : undefined;
}

// ---------------------------------------------------------------------------------------------

export const ItemNode = memo(function ItemNode({ data, selected }: NodeProps<FlowNode>) {
  const { g, vertical } = data;
  const { detail, index, assets } = useExplorer();
  const item = useItem(g.ref);
  const flags = g.flags;
  return (
    <div
      className={`qe-node qe-item detail-${detail} ${selected ? 'is-selected' : ''} ${flags.unreachable ? 'is-unreachable' : ''} ${flags.error ? 'is-error' : ''}`}
      data-testid="item-node"
      data-identifier={g.sublabel}
      style={{ width: g.width, height: g.height }}
    >
      <Handles vertical={vertical} />
      <header className="qe-item-header">
        {g.order !== undefined && <span className="qe-order">{g.order}</span>}
        <div className="qe-item-titles">
          <div className="qe-item-title" title={g.label}>
            {g.label}
          </div>
          <div className="qe-item-sub">
            <code>{g.sublabel}</code>
            <span className="qe-dot">·</span>
            <span>{interactionSummary(item)}</span>
          </div>
        </div>
        {flags.unreachable && (
          <span className="qe-flag tone-warning" title="No route from the start of the test reaches this item">
            <IconWarning /> unreachable
          </span>
        )}
      </header>
      <div className="qe-item-body">
        {!item ? (
          <div className="qe-item-missing">
            <IconError /> Item file not found in package
          </div>
        ) : detail === 'overview' ? (
          <div className="qe-item-overview">
            <div className="qe-item-bigid">{g.sublabel}</div>
            <p className="qe-item-preview-text">{item.textPreview || 'No text content'}</p>
          </div>
        ) : (
          <div className="qe-item-render" style={{ ['--qe-scale' as string]: String((g.width - 16) / PREVIEW_WIDTH) }}>
            <div className="qe-item-render-inner">
              <QtiPreview item={item} pkg={index.pkg} assets={assets} interactive={detail === 'full'} />
            </div>
          </div>
        )}
      </div>
      {g.badges.length > 0 && (
        <footer className="qe-item-footer">
          <Badges list={g.badges} max={4} />
        </footer>
      )}
    </div>
  );
});

export const ContainerNode = memo(function ContainerNode({ data, selected }: NodeProps<FlowNode>) {
  const { g, vertical } = data;
  const { toggleCollapsed } = useExplorer();
  const { zoom } = useViewport();
  const f = g.flags;
  // Counter-scale the header when zoomed out so section names stay readable (max 1.9×,
  // which still fits in the container's top padding).
  const hs = Math.min(1.9, Math.max(1, 0.75 / zoom));
  const kindLabel = { test: 'Assessment test', testPart: 'Test part', section: f.pool ? 'Randomized pool' : 'Section', group: 'Group', machine: g.id.startsWith('machine:') ? 'Variable' : 'Group' }[g.kind as string] ?? g.kind;
  return (
    <div
      className={`qe-node qe-container kind-${g.kind} ${f.pool ? 'is-pool' : ''} ${f.nonlinear ? 'is-nonlinear' : ''} ${f.hidden ? 'is-invisible' : ''} ${f.unreachable ? 'is-unreachable' : ''} ${f.collapsed ? 'is-collapsed' : ''} ${selected ? 'is-selected' : ''}`}
      data-testid={`container-${g.kind}`}
      data-identifier={g.sublabel}
      style={{ width: g.width, height: g.height }}
    >
      <Handles vertical={vertical} />
      <header className="qe-container-header" style={hs > 1 ? { transform: `scale(${hs})`, transformOrigin: '0 0', width: g.width / hs } : undefined}>
        {f.collapsible && (
          <button
            className="qe-collapse nodrag"
            aria-label={f.collapsed ? `Expand ${g.label}` : `Collapse ${g.label}`}
            title={f.collapsed ? 'Expand' : 'Collapse'}
            onClick={e => {
              e.stopPropagation();
              toggleCollapsed(g.id);
            }}
          >
            <IconChevron open={!f.collapsed} />
          </button>
        )}
        <div className="qe-container-titles">
          <div className="qe-container-kind">
            {f.pool && <IconShuffle />}
            {kindLabel}
            {g.sublabel && g.kind !== 'test' && <code>{g.sublabel}</code>}
          </div>
          <div className="qe-container-title">{g.label}</div>
        </div>
        {f.unreachable && (
          <span className="qe-flag tone-warning">
            <IconWarning /> unreachable
          </span>
        )}
      </header>
      {hs < 1.1 && (
        <div className="qe-container-badges">
          <Badges list={g.badges} />
        </div>
      )}
      {f.collapsed && (
        <div className="qe-collapsed-summary">
          {g.hiddenCount} hidden node{g.hiddenCount === 1 ? '' : 's'}
        </div>
      )}
    </div>
  );
});

export const StimulusNode = memo(function StimulusNode({ data, selected }: NodeProps<FlowNode>) {
  const { g, vertical } = data;
  const { index, detail } = useExplorer();
  const s = index.pkg.stimuli.get(g.ref.replace(/^stimulus:/, ''));
  return (
    <div className={`qe-node qe-stimulus ${g.flags.shared ? 'is-shared' : ''} ${g.flags.error ? 'is-error' : ''} ${selected ? 'is-selected' : ''}`} data-testid="stimulus-node" style={{ width: g.width, height: g.height }}>
      <Handles vertical={vertical} />
      <header>
        <span className="qe-kind-chip tone-stimulus">
          <IconDoc /> Stimulus
        </span>
        <Badges list={g.badges} />
      </header>
      <div className="qe-stimulus-title">{g.label}</div>
      <code className="qe-path">{g.sublabel}</code>
      {detail !== 'overview' && <p className="qe-stimulus-text">{s?.textPreview ?? 'Stimulus file not found.'}</p>}
    </div>
  );
});

export const AssetNode = memo(function AssetNode({ data, selected }: NodeProps<FlowNode>) {
  const { g, vertical } = data;
  const { assets, detail, index } = useExplorer();
  const path = g.ref.replace(/^asset:/, '');
  const file = index.pkg.files.get(path);
  const isImage = file?.mimeType.startsWith('image/');
  const icon = !file ? <IconError /> : isImage ? <IconImage /> : /audio|video/.test(file.mimeType) ? <IconMedia /> : <IconCode />;
  return (
    <div className={`qe-node qe-asset ${g.flags.shared ? 'is-shared' : ''} ${g.flags.error ? 'is-error' : ''} ${selected ? 'is-selected' : ''}`} data-testid="asset-node" style={{ width: g.width, height: g.height }}>
      <Handles vertical={vertical} />
      {isImage && detail !== 'overview' ? <img className="qe-asset-thumb" src={assets.url(path)} alt="" /> : <span className="qe-asset-icon">{icon}</span>}
      <div className="qe-asset-text">
        <div className="qe-asset-name" title={g.sublabel}>
          {g.label}
        </div>
        <div className="qe-asset-meta">{file ? `${file.mimeType} · ${formatBytes(file.bytes.length)}` : 'missing'}</div>
      </div>
      {g.badges[0] && <span className="qe-asset-count">{g.badges[0]}</span>}
    </div>
  );
});

export const OutcomeNode = memo(function OutcomeNode({ data, selected }: NodeProps<FlowNode>) {
  const { g, vertical } = data;
  return (
    <div className={`qe-node qe-outcome ${selected ? 'is-selected' : ''}`} data-testid="outcome-node" style={{ width: g.width, height: g.height }}>
      <Handles vertical={vertical} />
      <span className="qe-outcome-icon">
        <IconSigma />
      </span>
      <div>
        <div className="qe-outcome-name">{g.label}</div>
        <div className="qe-outcome-meta">
          {g.sublabel} · {g.badges.join(' · ')}
        </div>
      </div>
    </div>
  );
});

export const TerminalNode = memo(function TerminalNode({ data, selected }: NodeProps<FlowNode>) {
  const { g, vertical } = data;
  return (
    <div className={`qe-node qe-terminal ${g.flags.error ? 'is-error' : ''} ${selected ? 'is-selected' : ''}`} data-testid="terminal-node" style={{ width: g.width, height: g.height }}>
      <Handles vertical={vertical} />
      {g.label}
    </div>
  );
});

function formatBytes(n: number) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} kB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------------------------
// Item-level views
// ---------------------------------------------------------------------------------------------

function formatValue(v: string | string[] | null | undefined): string {
  if (v === undefined) return '—';
  if (v === null || v === '' || (Array.isArray(v) && !v.length)) return 'NULL';
  return Array.isArray(v) ? `[${v.join(', ')}]` : v;
}

export const StateNodeView = memo(function StateNodeView({ data, selected }: NodeProps<FlowNode>) {
  const { g, vertical } = data;
  const { sim } = useExplorer();
  const [, variable, ...rest] = g.ref.split(':');
  const value = rest.join(':');
  const current = sim ? sim[variable] : undefined;
  const active = !!sim && !g.flags.any && formatValue(current) === value;
  return (
    <div
      className={`qe-node qe-state ${g.flags.initial ? 'is-initial' : ''} ${g.flags.any ? 'is-any' : ''} ${active ? 'is-active' : ''} ${selected ? 'is-selected' : ''}`}
      data-testid="state-node"
      data-state={`${variable}=${value}`}
      data-active={active || undefined}
      style={{ width: g.width, height: g.height }}
    >
      <Handles vertical={vertical} />
      {g.flags.initial && <span className="qe-state-initial" title="Initial value" />}
      <span className="qe-state-label">{g.label}</span>
      {g.flags.initial && <span className="qe-state-sub">initial</span>}
    </div>
  );
});

export const FeedbackNodeView = memo(function FeedbackNodeView({ data, selected }: NodeProps<FlowNode>) {
  const { g, vertical } = data;
  const { itemLogic, sim } = useExplorer();
  const fb = itemLogic?.feedback.find(f => f.id === g.ref);
  const tpl = itemLogic?.templateElements.find(t => t.id === g.ref);
  const el = fb ?? tpl;
  const key = fb?.outcomeIdentifier ?? tpl?.templateIdentifier ?? '';
  const visible = !!sim && !!el && isShown(el, sim[key]);
  return (
    <div
      className={`qe-node qe-feedback kind-${fb?.kind ?? tpl?.kind} ${visible ? 'is-visible' : ''} ${sim && !visible ? 'is-hidden-now' : ''} ${selected ? 'is-selected' : ''}`}
      data-testid="feedback-node"
      data-feedback={el ? `${key}=${el.identifier}` : undefined}
      data-visible={visible || undefined}
      style={{ width: g.width, height: g.height }}
    >
      <Handles vertical={vertical} />
      <header>
        <span className="qe-kind-chip tone-feedback">{fb ? `${fb.kind} feedback` : tpl?.kind}</span>
        <code>{el?.identifier}</code>
        {visible && <span className="qe-visible-pill">visible</span>}
      </header>
      <p className="qe-feedback-text">{el?.text || '(empty)'}</p>
      <footer>
        <span className="qe-path">{g.sublabel}</span>
        {g.badges.length > 0 && <Badges list={g.badges} max={2} />}
      </footer>
    </div>
  );
});

export const VariableNodeView = memo(function VariableNodeView({ data, selected }: NodeProps<FlowNode>) {
  const { g, vertical } = data;
  const { sim } = useExplorer();
  const id = g.ref.replace(/^var:/, '');
  const value = sim ? sim[id] : undefined;
  return (
    <div className={`qe-node qe-variable ${g.flags.error ? 'is-error' : ''} ${selected ? 'is-selected' : ''}`} data-testid="variable-node" data-variable={id} style={{ width: g.width, height: g.height }}>
      <Handles vertical={vertical} />
      <div className="qe-variable-top">
        <span className="qe-variable-name">{g.label}</span>
        {sim && (
          <span className="qe-variable-value" data-testid="variable-value" title={formatValue(value)}>
            {formatValue(value)}
          </span>
        )}
      </div>
      <div className="qe-variable-meta">{g.sublabel}</div>
      {g.badges.length > 0 && <Badges list={g.badges} max={3} />}
    </div>
  );
});

export const nodeTypes = {
  state: StateNodeView,
  feedback: FeedbackNodeView,
  variable: VariableNodeView,
  item: ItemNode,
  container: ContainerNode,
  stimulus: StimulusNode,
  asset: AssetNode,
  outcome: OutcomeNode,
  terminal: TerminalNode
};
