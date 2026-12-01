import { memo } from 'react';
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, useViewport, type Edge, type EdgeProps } from '@xyflow/react';
import type { PositionedEdge, Point } from '../../model/layout/elk';
import { edgeLabelText } from '../../model/layout/elk';

export type RoutedEdgeData = { e: PositionedEdge; dimmed: boolean; highlighted: boolean; active?: boolean };
export type FlowEdge = Edge<RoutedEdgeData>;

/** Orthogonal polyline through ELK's bend points with rounded corners. */
function roundedPath(points: Point[], radius = 8): string {
  if (points.length < 2) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const d2 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    const a = { x: p1.x - ((p1.x - p0.x) / (d1 || 1)) * r, y: p1.y - ((p1.y - p0.y) / (d1 || 1)) * r };
    const b = { x: p1.x + ((p2.x - p1.x) / (d2 || 1)) * r, y: p1.y + ((p2.y - p1.y) / (d2 || 1)) * r };
    d += ` L ${a.x} ${a.y} Q ${p1.x} ${p1.y} ${b.x} ${b.y}`;
  }
  const last = points[points.length - 1];
  return d + ` L ${last.x} ${last.y}`;
}

export const RoutedEdge = memo(function RoutedEdge(props: EdgeProps<FlowEdge>) {
  const { data, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected, markerEnd } = props;
  const e = data!.e;
  // Labels keep a readable on-screen size when zoomed out (like frame labels in Figma).
  const { zoom } = useViewport();
  // Only when far out: ELK reserved label space at 1×, so enlarging earlier would overlap nodes.
  const labelScale = Math.min(1.8, Math.max(1, 0.5 / zoom));
  let path: string;
  let labelX: number;
  let labelY: number;
  if (e.points && e.points.length >= 2) {
    path = roundedPath(e.points);
    const mid = e.labelPos ?? midpoint(e.points);
    labelX = mid.x;
    labelY = mid.y;
  } else {
    [path, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 8 });
  }
  const cls = [
    'qe-edge',
    `kind-${e.kind}`,
    e.flags.inactive ? 'is-inactive' : '',
    e.flags.invalid ? 'is-invalid' : '',
    data!.dimmed ? 'is-dimmed' : '',
    data!.highlighted || selected ? 'is-highlighted' : '',
    data!.active ? 'is-active' : ''
  ].join(' ');
  const label = e.label ? edgeLabelText(e.label) : undefined;
  const showLabel = label && !['free', 'part', 'uses-asset', 'uses-stimulus', 'score', 'outcome-dependency', 'flow', 'flow-condition'].includes(e.kind);
  return (
    <>
      <BaseEdge id={props.id} path={path} className={cls} markerEnd={markerEnd} interactionWidth={14} />
      {(showLabel || (e.flags.merged ?? 0) > 1) && (
        <EdgeLabelRenderer>
          <div
            className={`qe-edge-label kind-${e.kind} ${e.flags.inactive ? 'is-inactive' : ''} ${e.flags.invalid ? 'is-invalid' : ''} ${data!.dimmed ? 'is-dimmed' : ''} ${data!.highlighted || selected ? 'is-highlighted' : ''}`}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px) scale(${labelScale})` }}
            title={e.note ? `${e.label}\n${e.note}` : e.label}
            data-testid={`edge-label-${e.kind}`}
          >
            {showLabel ? label : ''}
            {(e.flags.merged ?? 0) > 1 && <span className="qe-merged">×{e.flags.merged}</span>}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

function midpoint(points: Point[]): Point {
  // Middle of the longest segment reads best for orthogonal routes.
  let best = 0;
  let at = { x: points[0].x, y: points[0].y };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const l = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    if (l > best) {
      best = l;
      at = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  }
  return at;
}

export const edgeTypes = { routed: RoutedEdge };
