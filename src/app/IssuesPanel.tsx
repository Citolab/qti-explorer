import { useMemo, useState } from 'react';
import type { Diagnostic, Severity } from '../model/types';
import { IconClose, IconError, IconInfo, IconWarning } from '../canvas/icons';

interface Props {
  diagnostics: Diagnostic[];
  onPick: (d: Diagnostic) => void;
  onClose: () => void;
  canLocate: (d: Diagnostic) => boolean;
}

const ICON = { error: <IconError />, warning: <IconWarning />, info: <IconInfo /> };

export function IssuesPanel({ diagnostics, onPick, onClose, canLocate }: Props) {
  const [filter, setFilter] = useState<Record<Severity, boolean>>({ error: true, warning: true, info: true });
  const counts = useMemo(() => {
    const c = { error: 0, warning: 0, info: 0 };
    diagnostics.forEach(d => c[d.severity]++);
    return c;
  }, [diagnostics]);
  const order = { error: 0, warning: 1, info: 2 };
  const list = diagnostics.filter(d => filter[d.severity]).sort((a, b) => order[a.severity] - order[b.severity]);
  return (
    <section className="qe-issues" aria-label="Issues" data-testid="issues-panel">
      <div className="qe-panel-header">
        <h2>Issues</h2>
        <div className="qe-seg">
          {(['error', 'warning', 'info'] as Severity[]).map(s => (
            <button key={s} className={`qe-seg-btn sev-${s} ${filter[s] ? 'is-on' : ''}`} aria-pressed={filter[s]} onClick={() => setFilter({ ...filter, [s]: !filter[s] })}>
              {ICON[s]} {counts[s]} {s === 'info' ? 'notes' : `${s}s`}
            </button>
          ))}
        </div>
        <span className="qe-muted qe-issues-hint">Unsupported or invalid QTI constructs are reported here — the explorer never invents navigation behaviour.</span>
        <button className="qe-icon-btn" onClick={onClose} aria-label="Close issues">
          <IconClose />
        </button>
      </div>
      <ul className="qe-issues-list">
        {list.length === 0 && <li className="qe-muted">No issues.</li>}
        {list.map((d, i) => (
          <li key={i} className={`sev-${d.severity}`}>
            <button className="qe-issue" onClick={() => onPick(d)} disabled={!canLocate(d)} title={canLocate(d) ? 'Show on canvas' : undefined}>
              {ICON[d.severity]}
              <span className="qe-issue-msg">{d.message}</span>
              <code className="qe-issue-code">{d.code}</code>
              {d.file && <code className="qe-issue-file">{d.file}</code>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
