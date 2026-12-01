import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { AssessmentItem, AssessmentPackage, Diagnostic } from '../model/types';
import type { Assignment, ItemLogic, StateTransition } from '../model/item/logic';
import type { Storyboard } from '../model/item/storyboard';
import { isShown } from '../model/item/logic';
import type { PositionedGraph } from '../model/layout/elk';
import type { AssetResolver } from '../qti/assets';
import { QtiPreview, type RenderedItem } from '../qti/QtiPreview';
import type { SimValues } from '../canvas/context';
import { IconClose, IconError, IconInfo, IconWarning } from '../canvas/icons';
import { prettyXml } from './Inspector';

type Selection = { type: 'node' | 'edge'; id: string } | undefined;

interface Props {
  item: AssessmentItem;
  pkg: AssessmentPackage;
  logic: ItemLogic;
  graph: PositionedGraph;
  assets: AssetResolver;
  selected: Selection;
  onSelect: (s: Selection) => void;
  tab: 'simulate' | 'inspect';
  onTab: (t: 'simulate' | 'inspect') => void;
  onSim: (values: SimValues | undefined) => void;
  sim?: SimValues;
  onClose: () => void;
  /** Set in the storyboard tab. */
  storyboard?: Storyboard;
}

export function fmt(v: string | string[] | null | undefined): string {
  if (v === undefined) return '—';
  if (v === null || v === '' || (Array.isArray(v) && !v.length)) return 'NULL';
  return Array.isArray(v) ? `[${v.join(', ')}]` : v;
}

export function ItemPanel(props: Props) {
  const { tab, onTab, onClose } = props;
  return (
    <aside className="qe-inspector qe-item-panel" aria-label="Item panel" data-testid="item-panel">
      <div className="qe-panel-header">
        <div className="qe-seg" role="tablist">
          <button role="tab" aria-selected={tab === 'simulate'} className={`qe-seg-btn ${tab === 'simulate' ? 'is-on' : ''}`} onClick={() => onTab('simulate')} data-testid="tab-simulate">
            Simulate
          </button>
          <button role="tab" aria-selected={tab === 'inspect'} className={`qe-seg-btn ${tab === 'inspect' ? 'is-on' : ''}`} onClick={() => onTab('inspect')} data-testid="tab-inspect">
            Inspect
          </button>
        </div>
        <button className="qe-icon-btn" onClick={onClose} aria-label="Close panel">
          <IconClose />
        </button>
      </div>
      {/* The simulator stays mounted while inspecting so its state survives tab switches. */}
      <div className="qe-inspector-body" hidden={tab !== 'simulate'}>
        <Simulator {...props} />
      </div>
      <div className="qe-inspector-body" hidden={tab !== 'inspect'} data-testid="item-inspector">
        <ItemInspector {...props} />
      </div>
    </aside>
  );
}

// -----------------------------------------------------------------------------------------------
// Simulator
// -----------------------------------------------------------------------------------------------

interface LogEntry {
  attempt: number;
  changes: { variable: string; from: string; to: string }[];
}

function Simulator({ item, pkg, logic, assets, onSim, sim }: Props) {
  const [run, setRun] = useState(0);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [error, setError] = useState<string>();
  const rendered = useRef<RenderedItem | null>(null);
  const before = useRef<SimValues | undefined>(undefined);
  const attempt = useRef(0);

  const onVariables = useCallback(
    (vars: { identifier: string; value: string | string[] | null }[]) => {
      const values: SimValues = {};
      vars.forEach(v => (values[v.identifier] = v.value));
      onSim(values);
    },
    [onSim]
  );

  const submit = () => {
    const el = rendered.current;
    if (!el) return;
    setError(undefined);
    before.current = Object.fromEntries(el.variables.map(v => [v.identifier, v.value]));
    try {
      el.processResponse();
    } catch (e) {
      setError(`Response processing failed: ${(e as Error).message}`);
    }
    attempt.current++;
    // Collect state changes after the renderer applied the outcomes.
    requestAnimationFrame(() => {
      const after = Object.fromEntries(el.variables.map(v => [v.identifier, v.value]));
      const watch = new Set([...logic.machines.map(m => m.variable), ...logic.variables.filter(v => v.kind === 'outcome').map(v => v.identifier)]);
      const changes = [...watch]
        .filter(id => fmt(before.current?.[id]) !== fmt(after[id]))
        .map(id => ({ variable: id, from: fmt(before.current?.[id]), to: fmt(after[id]) }));
      setLog(l => [{ attempt: attempt.current, changes }, ...l]);
      onVariables(el.variables);
    });
  };

  const restart = () => {
    attempt.current = 0;
    setLog([]);
    setError(undefined);
    onSim(undefined);
    rendered.current = null;
    setRun(r => r + 1);
  };

  const visibleFeedback = sim ? logic.feedback.filter(f => isShown(f, sim[f.outcomeIdentifier])) : [];
  const watched = logic.variables.filter(v => v.kind !== 'response' || logic.interactions.some(i => i.responseIdentifier === v.identifier));

  return (
    <div data-testid="simulator">
      <div className="qe-insp-kind">Simulation · {item.adaptive ? 'adaptive item' : 'non-adaptive item'}</div>
      <h3 className="qe-insp-title">{item.title ?? item.identifier}</h3>
      <p className="qe-muted">
        Answer the item, then submit an attempt. Response processing runs in @citolab/qti-components; the canvas highlights the current states and the feedback that is visible.
      </p>
      <div className="qe-sim-actions">
        <button className="qe-btn qe-btn-primary" onClick={submit} data-testid="sim-submit">
          Submit attempt
        </button>
        <button className="qe-btn" onClick={restart} data-testid="sim-restart">
          Restart
        </button>
        <span className="qe-muted">attempts: {fmt(sim?.numAttempts ?? '0')}</span>
      </div>
      {error && (
        <div className="qe-note tone-error">
          <IconError /> {error}
        </div>
      )}
      <div className="qe-sim-item" data-testid="sim-item">
        <QtiPreview key={run} item={item} pkg={pkg} assets={assets} interactive onItemElement={el => (rendered.current = el)} onVariables={onVariables} />
      </div>

      <Section title="State">
        {logic.machines.length === 0 && <p className="qe-muted">No state variables in this item.</p>}
        <dl className="qe-props">
          {logic.machines.map(m => (
            <div key={m.variable}>
              <dt>{m.variable}</dt>
              <dd>
                <code className="qe-state-chip" data-testid={`sim-state-${m.variable}`}>
                  {fmt(sim?.[m.variable])}
                </code>
              </dd>
            </div>
          ))}
        </dl>
        <p className="qe-muted">Visible feedback: {visibleFeedback.length ? visibleFeedback.map(f => `${f.outcomeIdentifier}=${f.identifier}`).join(', ') : 'none'}</p>
      </Section>

      <Section title={`Attempt log (${log.length})`}>
        {log.length === 0 && <p className="qe-muted">No attempts yet.</p>}
        <ol className="qe-sim-log" data-testid="sim-log">
          {log.map(e => (
            <li key={e.attempt}>
              <strong>Attempt {e.attempt}</strong>
              {e.changes.length === 0 ? (
                <span className="qe-muted"> — no outcome changes</span>
              ) : (
                <ul>
                  {e.changes.map(c => (
                    <li key={c.variable}>
                      <code>{c.variable}</code> {c.from} → <strong>{c.to}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Variables" defaultOpen={false}>
        <table className="qe-table">
          <tbody>
            {watched.map(v => (
              <tr key={v.identifier}>
                <td>
                  <code>{v.identifier}</code>
                </td>
                <td className="qe-muted">{v.kind}</td>
                <td>{fmt(sim?.[v.identifier])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </div>
  );
}

// -----------------------------------------------------------------------------------------------
// Inspector
// -----------------------------------------------------------------------------------------------

function Section({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="qe-insp-section">
      <button className="qe-insp-section-title" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{title}</span>
        <span className="qe-caret">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="qe-insp-section-body">{children}</div>}
    </section>
  );
}

function Xml({ xml }: { xml: string }) {
  return <pre className="qe-xml">{prettyXml(xml)}</pre>;
}

function PathView({ a }: { a: Assignment }) {
  if (!a.path.length) return <p className="qe-muted">Unconditional.</p>;
  return (
    <ol className="qe-path-list">
      {a.path.map((p, i) => (
        <li key={i} style={{ paddingLeft: p.level * 12 }} className={p.negated ? 'is-negated' : ''}>
          <code>{p.negated ? `not (${p.expression.text})` : p.expression.text}</code>
        </li>
      ))}
    </ol>
  );
}

function AssignmentView({ a }: { a: Assignment }) {
  return (
    <div className="qe-rule">
      <code>{a.summary}</code>
      <div className="qe-muted">
        {a.processing} processing · rule #{a.order + 1}
      </div>
      <details>
        <summary>Conditions &amp; source XML</summary>
        <PathView a={a} />
        <Xml xml={a.xml} />
      </details>
    </div>
  );
}

function Diags({ list }: { list: Diagnostic[] }) {
  if (!list.length) return null;
  return (
    <ul className="qe-diag-list">
      {list.map((d, i) => (
        <li key={i} className={`sev-${d.severity}`}>
          {d.severity === 'error' ? <IconError /> : d.severity === 'warning' ? <IconWarning /> : <IconInfo />}
          <span>{d.message}</span>
        </li>
      ))}
    </ul>
  );
}

function StoryboardDetails({ storyboard, logic, selected, onSelect }: { storyboard: Storyboard; logic: ItemLogic; selected: NonNullable<Selection>; onSelect: Props['onSelect'] }) {
  const frame = storyboard.frames.find(f => f.id === selected.id);
  const arrow = storyboard.arrows.find(a => a.id === selected.id);
  const name = (fid: string) => storyboard.frames.find(f => f.id === fid)?.title ?? fid;
  const fb = (id: string) => logic.feedback.find(f => f.id === id);
  if (frame) {
    const incoming = storyboard.arrows.filter(a => a.to === frame.id);
    const outgoing = storyboard.arrows.filter(a => a.from === frame.id);
    return (
      <div data-testid="sb-inspector-frame">
        <div className="qe-insp-kind">Storyboard frame {frame.index + 1}</div>
        <h3 className="qe-insp-title">{frame.title}</h3>
        {storyboard.primary && (
          <p className="qe-muted">
            The candidate is here while <code>{`${storyboard.primary} = ${frame.state}`}</code>.
          </p>
        )}
        <Section title={`What the candidate sees (${frame.visible.length + frame.modals.length})`}>
          <ul className="qe-list">
            {frame.visible.map(id => (
              <li key={id}>
                {frame.added.includes(id) && <span className="qe-tag kind-transition">new</span>} {frame.progressive.includes(id) && <span className="qe-tag">per answer</span>} {fb(id)?.text}
              </li>
            ))}
            {frame.modals.map(id => (
              <li key={id}>
                <span className="qe-tag">pops up</span> {fb(id)?.text}
              </li>
            ))}
            {!frame.visible.length && !frame.modals.length && <li className="qe-muted">Only the item body and its interactions.</li>}
          </ul>
          <p className="qe-muted">Interactions: {frame.interactions.join(', ') || '—'}</p>
        </Section>
        <Section title={`Arrives from (${incoming.length})`}>
          {incoming.map(a => (
            <div key={a.id} className="qe-transition">
              <button className="qe-link" onClick={() => onSelect({ type: 'edge', id: a.id })}>
                {name(a.from)} →
              </button>
              <div>{a.label}</div>
            </div>
          ))}
          {!incoming.length && <p className="qe-muted">The first moment of the item.</p>}
        </Section>
        <Section title={`Leads to (${outgoing.length})`}>
          {outgoing.map(a => (
            <div key={a.id} className="qe-transition">
              <button className="qe-link" onClick={() => onSelect({ type: 'edge', id: a.id })}>
                → {name(a.to)}
              </button>
              <div>{a.label}</div>
            </div>
          ))}
          {frame.loops.map((l, i) => (
            <div key={i} className="qe-transition">
              ↺ stays here: {l}
            </div>
          ))}
          {!outgoing.length && !frame.loops.length && <p className="qe-muted">An end of the story.</p>}
        </Section>
        {frame.followUps.length > 0 && (
          <Section title={`Reactions in this moment (${frame.followUps.length})`}>
            {frame.followUps.map(f => (
              <div key={f.id} className="qe-transition">
                <div>{f.label}</div>
                <div className="qe-muted">
                  sets <code>{`${f.variable} = ${f.value}`}</code>
                  {f.feedback.length ? ` → ${f.feedback.map(id => fb(id)?.text).join(' / ')}` : ''}
                </div>
              </div>
            ))}
          </Section>
        )}
      </div>
    );
  }
  if (arrow) {
    const t = logic.machines.flatMap(m => m.transitions).find(x => x.id === arrow.transition);
    return (
      <div data-testid="sb-inspector-arrow">
        <div className="qe-insp-kind">Storyboard arrow</div>
        <h3 className="qe-insp-title">
          {name(arrow.from)} → {name(arrow.to)}
        </h3>
        <p>{arrow.label}</p>
        {arrow.fromAny && <p className="qe-muted">This rule applies in any state; it is drawn from the start frame.</p>}
        {t && <TransitionView t={t} />}
      </div>
    );
  }
  return (
    <div>
      <div className="qe-insp-kind">Sketch element</div>
      <p className="qe-muted">Sketched on the board. It is not part of the item and is only kept in this browser.</p>
    </div>
  );
}

function ItemInspector({ item, pkg, logic, graph, selected, onSelect, storyboard }: Props) {
  if (storyboard && selected) return <StoryboardDetails storyboard={storyboard} logic={logic} selected={selected} onSelect={onSelect} />;
  const node = selected?.type === 'node' ? graph.nodes.find(n => n.id === selected.id) : undefined;
  const edge = selected?.type === 'edge' ? graph.edges.find(e => e.id === selected.id) : undefined;
  const transitions = logic.machines.flatMap(m => m.transitions);
  const link = (id: string, label: ReactNode) => (
    <button className="qe-link" onClick={() => onSelect({ type: 'node', id })}>
      {label}
    </button>
  );

  if (edge) {
    const t = transitions.find(x => x.id === edge.ref);
    const flow = logic.flows.find(f => f.id === edge.ref);
    return (
      <div data-testid="item-inspector-edge">
        <div className="qe-insp-kind">Connection · {edge.kind}</div>
        <h3 className="qe-insp-title">{edge.label ?? edge.kind}</h3>
        {t && <TransitionView t={t} />}
        {flow && (
          <Section title={`Rules (${flow.assignments.length})`}>
            <p className="qe-muted">
              {flow.role === 'condition' ? `${flow.from} is read in a condition guarding ${flow.to}.` : flow.role === 'correct' ? `${flow.from} sets the correct response of ${flow.to}.` : `${flow.from} flows into the value of ${flow.to}.`}
            </p>
            {flow.assignments.map(id => {
              const a = logic.assignments.find(x => x.id === id)!;
              return <AssignmentView key={id} a={a} />;
            })}
          </Section>
        )}
        {(edge.kind === 'shows' || edge.kind === 'hides') && <p className="qe-muted">{edge.kind === 'shows' ? 'The feedback is visible while the variable has this value.' : 'The feedback is hidden while the variable has this value.'}</p>}
        {edge.kind === 'reveals' && <p className="qe-muted">The interaction is inside this feedback, so it only appears while the feedback is visible.</p>}
        <Section title="Endpoints">
          <ul className="qe-list">
            <li>From: {link(edge.source, graph.nodes.find(n => n.id === edge.source)?.label)}</li>
            <li>To: {link(edge.target, graph.nodes.find(n => n.id === edge.target)?.label)}</li>
          </ul>
        </Section>
      </div>
    );
  }

  if (node?.kind === 'state') {
    const [, variable, ...rest] = node.ref.split(':');
    const value = rest.join(':');
    const m = logic.machines.find(x => x.variable === variable)!;
    const incoming = m.transitions.filter(t => t.to === value);
    const outgoing = m.transitions.filter(t => t.from.includes(value) || (value === '*' && t.from.includes('*')));
    const shows = logic.feedback.filter(f => f.outcomeIdentifier === variable && isShown(f, value));
    return (
      <div data-testid="item-inspector-node">
        <div className="qe-insp-kind">State of {variable}</div>
        <h3 className="qe-insp-title">{node.flags.any ? 'Any state' : value}</h3>
        {node.flags.initial && <p className="qe-muted">Initial value ({m.declaration.defaultValue ? 'default value' : 'no default: NULL'}).</p>}
        <Section title={`Entered by (${incoming.length})`}>
          {incoming.length ? incoming.map(t => <TransitionView key={t.id} t={t} compact />) : <p className="qe-muted">No rule assigns this value.</p>}
        </Section>
        <Section title={`Leaves via (${outgoing.length})`}>
          {outgoing.length ? outgoing.map(t => <TransitionView key={t.id} t={t} compact />) : <p className="qe-muted">Final state.</p>}
        </Section>
        {!node.flags.any && (
          <Section title={`Visible feedback (${shows.length})`}>
            <ul className="qe-list">
              {shows.map(f => (
                <li key={f.id}>{link(f.id, `${f.kind} · ${f.identifier}`)}</li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    );
  }

  if (node?.kind === 'feedback') {
    const f = logic.feedback.find(x => x.id === node.ref);
    const t = logic.templateElements.find(x => x.id === node.ref);
    const el = f ?? t!;
    const key = f?.outcomeIdentifier ?? t!.templateIdentifier;
    const decl = logic.variables.find(v => v.identifier === key);
    const op = decl?.cardinality === 'single' ? '=' : 'contains';
    return (
      <div data-testid="item-inspector-node">
        <div className="qe-insp-kind">{f ? `${f.kind} feedback` : t!.kind}</div>
        <h3 className="qe-insp-title">{el.identifier}</h3>
        <p>
          {el.showHide === 'show' ? 'Shown' : 'Hidden'} when <code>{`${key} ${op} ${el.identifier}`}</code>
        </p>
        <Section title="Content">
          <p>{el.text}</p>
          {f && <p className="qe-muted">Location: {f.location}</p>}
          {f?.printed.length ? <p className="qe-muted">Prints: {f.printed.join(', ')}</p> : null}
          {f?.interactions.length ? <p className="qe-muted">Contains interaction(s): {f.interactions.join(', ')}</p> : null}
        </Section>
        <Section title="Source XML (read-only)" defaultOpen={false}>
          <Xml xml={el.xml} />
        </Section>
      </div>
    );
  }

  if (node?.kind === 'variable' || (node?.kind === 'machine' && node.id.startsWith('machine:'))) {
    const id = node.ref.replace(/^(var|machine):/, '');
    const v = logic.variables.find(x => x.identifier === id);
    const writes = logic.assignments.filter(a => a.target === id);
    const reads = logic.assignments.filter(a => a.expression.variables.some(r => r.identifier === id) || a.path.some(p => p.expression.variables.some(r => r.identifier === id)));
    const interaction = logic.interactions.find(i => i.responseIdentifier === id);
    return (
      <div data-testid="item-inspector-node">
        <div className="qe-insp-kind">{v?.kind ?? 'undeclared'} variable</div>
        <h3 className="qe-insp-title">{id}</h3>
        <dl className="qe-props">
          <div>
            <dt>Type</dt>
            <dd>
              {v?.cardinality} {v?.baseType}
            </dd>
          </div>
          {v?.defaultValue && (
            <div>
              <dt>Default</dt>
              <dd>{v.defaultValue}</dd>
            </div>
          )}
          {v?.correctResponse && (
            <div>
              <dt>Correct</dt>
              <dd>{v.correctResponse}</dd>
            </div>
          )}
          {interaction && (
            <div>
              <dt>Interaction</dt>
              <dd>
                {interaction.type}
                {interaction.choices.length ? ` · ${interaction.choices.join(', ')}` : ''}
                {interaction.insideOf.length ? ' · only visible inside feedback' : ''}
              </dd>
            </div>
          )}
        </dl>
        <Section title={`Written by (${writes.length})`}>{writes.length ? writes.map(a => <AssignmentView key={a.id} a={a} />) : <p className="qe-muted">Not assigned by processing.</p>}</Section>
        <Section title={`Read by (${reads.length})`}>{reads.length ? reads.map(a => <AssignmentView key={a.id} a={a} />) : <p className="qe-muted">Not read by processing.</p>}</Section>
      </div>
    );
  }

  // Item summary with the full rule outline.
  const diags = [...pkg.diagnostics.filter(d => d.file === item.file), ...logic.diagnostics];
  const tp = logic.assignments.filter(a => a.processing === 'template');
  const rp = logic.assignments.filter(a => a.processing === 'response');
  return (
    <div data-testid="item-inspector-summary">
      <div className="qe-insp-kind">Item logic</div>
      <h3 className="qe-insp-title">{item.title ?? item.identifier}</h3>
      <dl className="qe-props">
        {(
          [
            ['Identifier', item.identifier],
            ['File', item.file],
            ['Adaptive', item.adaptive ? 'yes' : 'no'],
            ['State variables', logic.machines.map(m => m.variable).join(', ') || '—'],
            ['Feedback', `${logic.feedback.length} (${['block', 'inline', 'modal'].map(k => `${logic.feedback.filter(f => f.kind === k).length} ${k}`).join(', ')})`],
            ['Template vars', logic.variables.filter(v => v.kind === 'template').map(v => v.identifier).join(', ') || '—'],
            ['Interactions', logic.interactions.map(i => `${i.responseIdentifier} (${i.type})`).join(', ')]
          ] as [string, string][]
        ).map(([k, val]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>
      <Diags list={diags} />
      {tp.length > 0 && (
        <Section title={`Template processing (${tp.length} rules)`}>
          {tp.map(a => (
            <AssignmentView key={a.id} a={a} />
          ))}
          {logic.constraints.map((c, i) => (
            <div key={i} className="qe-rule">
              <code>constraint: {c.expression.text}</code>
            </div>
          ))}
        </Section>
      )}
      <Section title={`Response processing (${rp.length} rules)`}>
        {item.responseProcessing.template && <p className="qe-muted">Template {item.responseProcessing.template.split('/').pop()}</p>}
        {rp.map(a => (
          <AssignmentView key={a.id} a={a} />
        ))}
      </Section>
      <Section title="Item XML (read-only)" defaultOpen={false}>
        <Xml xml={item.xml} />
      </Section>
    </div>
  );
}

function TransitionView({ t, compact }: { t: StateTransition; compact?: boolean }) {
  return (
    <div className="qe-transition" data-testid="transition-view">
      <div>
        <code>{t.from.map(f => (f === '*' ? 'any' : f)).join(' | ')}</code> → <code>{t.to}</code>
      </div>
      <div className="qe-expr-text">{t.viaVariable ? `${t.viaVariable} = ${t.to}${t.guard !== 'always' ? ` · ${t.guard}` : ''}` : t.guard}</div>
      {!compact && (
        <Section title="Evaluation path">
          <PathView a={t.assignment} />
        </Section>
      )}
      {!compact ? <AssignmentView a={t.assignment} /> : <div className="qe-muted">{t.assignment.summary}</div>}
    </div>
  );
}
