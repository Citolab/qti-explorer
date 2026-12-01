import { useState, type ReactNode } from 'react';
import type { ModelIndex } from '../model/index';
import type { PositionedEdge, PositionedGraph, PositionedNode } from '../model/layout/elk';
import type { AssessmentItem, Diagnostic, Expression, StructureEntity, VariableDeclaration } from '../model/types';
import type { AssetResolver } from '../qti/assets';
import { QtiPreview } from '../qti/QtiPreview';
import { IconClose, IconError, IconInfo, IconWarning } from '../canvas/icons';

interface Props {
  index: ModelIndex;
  graph: PositionedGraph;
  assets: AssetResolver;
  selected?: { type: 'node' | 'edge'; id: string };
  onSelect: (s?: { type: 'node' | 'edge'; id: string }) => void;
  onClose: () => void;
  onOpenItem?: (path: string) => void;
}

const EDGE_EXPLANATION: Record<string, string> = {
  sequential: 'Default next step: items in a linear test part are presented in document order.',
  free: 'Authored order in a nonlinear test part. Candidates may navigate freely between items.',
  part: 'Transition from one test part to the next.',
  branch: 'qti-branch-rule: evaluated after the source is completed; the first rule whose condition is true jumps to the target.',
  skip: 'qti-pre-condition: if the condition is false when the element is reached, it is skipped and this route is taken.',
  'uses-stimulus': 'The item includes this stimulus with qti-assessment-stimulus-ref.',
  'uses-asset': 'The source references this file (src/href/data).',
  score: 'Test outcome processing reads item outcome variables (directly or via an aggregate such as qti-test-variables).',
  'outcome-dependency': 'Test outcome computed from another test outcome.',
  'condition-dependency': 'A branch rule or pre-condition reads this variable.'
};

export function Inspector({ index, graph, assets, selected, onSelect, onClose, onOpenItem }: Props) {
  const node = selected?.type === 'node' ? graph.nodes.find(n => n.id === selected.id) : undefined;
  const edge = selected?.type === 'edge' ? graph.edges.find(e => e.id === selected.id) : undefined;
  return (
    <aside className="qe-inspector" aria-label="Inspector" data-testid="inspector">
      <div className="qe-panel-header">
        <h2>Inspector</h2>
        <button className="qe-icon-btn" onClick={onClose} aria-label="Close inspector">
          <IconClose />
        </button>
      </div>
      <div className="qe-inspector-body">
        {!node && !edge && <PackageSummary index={index} />}
        {node && <NodeDetails node={node} index={index} graph={graph} assets={assets} onSelect={onSelect} onOpenItem={onOpenItem} />}
        {edge && <EdgeDetails edge={edge} index={index} graph={graph} onSelect={onSelect} />}
      </div>
    </aside>
  );
}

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

function Props({ rows }: { rows: [string, ReactNode][] }) {
  const filtered = rows.filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (!filtered.length) return null;
  return (
    <dl className="qe-props">
      {filtered.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Xml({ xml }: { xml: string }) {
  return <pre className="qe-xml">{prettyXml(xml)}</pre>;
}

function ExpressionView({ e }: { e: Expression }) {
  return (
    <div className="qe-expr">
      <code className="qe-expr-text">{e.text}</code>
      {e.unsupported.length > 0 && (
        <div className="qe-note tone-warning">
          <IconWarning /> Not interpreted: {e.unsupported.map(u => `<${u}>`).join(', ')}
        </div>
      )}
      <details>
        <summary>Source XML</summary>
        <Xml xml={e.xml} />
      </details>
    </div>
  );
}

function DiagnosticsList({ list }: { list: Diagnostic[] }) {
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

function Variables({ vars }: { vars: VariableDeclaration[] }) {
  if (!vars.length) return <p className="qe-muted">None declared.</p>;
  return (
    <table className="qe-table">
      <thead>
        <tr>
          <th>Identifier</th>
          <th>Kind</th>
          <th>Type</th>
          <th>Correct / default</th>
        </tr>
      </thead>
      <tbody>
        {vars.map(v => (
          <tr key={v.kind + v.identifier}>
            <td>
              <code>{v.identifier}</code>
            </td>
            <td>{v.kind}</td>
            <td>
              {v.cardinality} {v.baseType}
            </td>
            <td>{v.correctResponse ?? v.defaultValue ?? ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ItemDetails({ item, index, assets }: { item: AssessmentItem; index: ModelIndex; assets: AssetResolver }) {
  return (
    <>
      <Section title="Item">
        <Props
          rows={[
            ['Identifier', <code>{item.identifier}</code>],
            ['Title', item.title],
            ['File', <code>{item.file}</code>],
            ['Language', item.language],
            ['Adaptive', item.adaptive ? 'yes' : 'no'],
            ['Time dependent', item.timeDependent ? 'yes' : 'no']
          ]}
        />
      </Section>
      <Section title="Preview">
        <div className="qe-insp-preview" data-testid="inspector-preview">
          <QtiPreview item={item} pkg={index.pkg} assets={assets} interactive />
        </div>
        <p className="qe-muted">Rendered with @citolab/qti-components from a render-only copy; the package file is unchanged.</p>
      </Section>
      <Section title={`Interactions (${item.interactions.length})`}>
        {item.interactions.length ? (
          <ul className="qe-list">
            {item.interactions.map((i, n) => (
              <li key={n}>
                <strong>{i.type}</strong> → <code>{i.responseIdentifier}</code>
                {i.choiceCount ? ` · ${i.choiceCount} choices` : ''}
                {i.prompt && <div className="qe-muted">{i.prompt}</div>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="qe-muted">No interactions.</p>
        )}
      </Section>
      <Section title="Variables">
        <Variables vars={item.variables} />
      </Section>
      <Section title="Response processing">
        {item.responseProcessing.template ? (
          <p>
            Template <code>{item.responseProcessing.template.split('/').pop()}</code>
          </p>
        ) : null}
        {item.responseProcessing.rules.map((r, i) => (
          <div key={i} className="qe-rule">
            <code>{r.summary}</code>
          </div>
        ))}
        {!item.responseProcessing.template && !item.responseProcessing.rules.length && <p className="qe-muted">No response processing (externally scored or survey).</p>}
      </Section>
      {(item.stimulusRefs.length > 0 || item.assets.length > 0) && (
        <Section title="Resources">
          <ul className="qe-list">
            {item.stimulusRefs.map(s => (
              <li key={s.identifier}>
                Stimulus <code>{s.identifier}</code> → <code>{s.resolvedPath}</code>
              </li>
            ))}
            {item.assets.map(a => (
              <li key={a}>
                <code>{a}</code> {index.pkg.files.has(a) ? '' : <span className="qe-tag tone-error">missing</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="Item XML (read-only)" defaultOpen={false}>
        <Xml xml={item.xml} />
      </Section>
    </>
  );
}

function EntityRules({ entity }: { entity: StructureEntity }) {
  return (
    <>
      {entity.preConditions.length > 0 && (
        <Section title={`Pre-conditions (${entity.preConditions.length})`}>
          {entity.preConditions.map((p, i) => (
            <ExpressionView key={i} e={p.condition} />
          ))}
        </Section>
      )}
      {entity.branchRules.length > 0 && (
        <Section title={`Branch rules (${entity.branchRules.length})`}>
          <ol className="qe-list">
            {entity.branchRules.map((b, i) => (
              <li key={i}>
                <div>
                  → <code>{b.target}</code>
                </div>
                <ExpressionView e={b.condition} />
              </li>
            ))}
          </ol>
        </Section>
      )}
      {(entity.itemSessionControl || entity.timeLimits) && (
        <Section title="Session control & time limits">
          <Props
            rows={[
              ['Max attempts', entity.itemSessionControl?.maxAttempts?.toString()],
              ['Allow review', fmtBool(entity.itemSessionControl?.allowReview)],
              ['Show feedback', fmtBool(entity.itemSessionControl?.showFeedback)],
              ['Allow skipping', fmtBool(entity.itemSessionControl?.allowSkipping)],
              ['Validate responses', fmtBool(entity.itemSessionControl?.validateResponses)],
              ['Max time', entity.timeLimits?.maxTime !== undefined ? `${entity.timeLimits.maxTime} s` : undefined],
              ['Min time', entity.timeLimits?.minTime !== undefined ? `${entity.timeLimits.minTime} s` : undefined]
            ]}
          />
        </Section>
      )}
    </>
  );
}

function fmtBool(b?: boolean) {
  return b === undefined ? undefined : b ? 'yes' : 'no';
}

function Connections({ id, graph, onSelect }: { id: string; graph: PositionedGraph; onSelect: Props['onSelect'] }) {
  const name = (nid: string) => graph.nodes.find(n => n.id === nid)?.sublabel ?? graph.nodes.find(n => n.id === nid)?.label ?? nid;
  const inc = graph.edges.filter(e => e.target === id && !e.flags.layoutOnly);
  const out = graph.edges.filter(e => e.source === id && !e.flags.layoutOnly);
  if (!inc.length && !out.length) return null;
  const row = (e: PositionedEdge, other: string, dir: string) => (
    <li key={e.id}>
      <button className="qe-link" onClick={() => onSelect({ type: 'edge', id: e.id })}>
        {dir} <span className={`qe-tag kind-${e.kind}`}>{e.kind}</span> {name(other)}
        {e.flags.inactive && <span className="qe-tag tone-muted">inactive</span>}
        {e.flags.invalid && <span className="qe-tag tone-error">invalid</span>}
      </button>
    </li>
  );
  return (
    <Section title={`Connections (${inc.length + out.length})`}>
      <ul className="qe-list">
        {inc.map(e => row(e, e.source, '←'))}
        {out.map(e => row(e, e.target, '→'))}
      </ul>
    </Section>
  );
}

function NodeDetails({ node, index, graph, assets, onSelect, onOpenItem }: { node: PositionedNode; index: ModelIndex; graph: PositionedGraph; assets: AssetResolver; onSelect: Props['onSelect']; onOpenItem?: (path: string) => void }) {
  const entity = index.entities.get(node.ref);
  const diags = index.pkg.diagnostics.filter(d => d.entityId === node.ref || (entity?.kind === 'itemRef' && entity.item && d.file === entity.item.file && !d.entityId));
  const kindTitle: Record<string, string> = {
    test: 'Assessment test',
    testPart: 'Test part',
    section: node.flags.pool ? 'Section · randomized pool' : 'Section',
    item: 'Item reference',
    stimulus: 'Stimulus',
    asset: 'Asset',
    outcome: 'Test outcome',
    terminal: 'Route terminal',
    group: 'Group'
  };
  return (
    <div data-testid="inspector-node">
      <div className="qe-insp-kind">{kindTitle[node.kind]}</div>
      <h3 className="qe-insp-title">{node.label}</h3>
      {node.kind === 'item' && onOpenItem && itemPathOf(node, index) && (
        <button className="qe-btn qe-btn-primary qe-open-item" onClick={() => onOpenItem(itemPathOf(node, index)!)} data-testid="open-item-logic">
          Explore item logic →
        </button>
      )}
      {node.flags.unreachable && (
        <div className="qe-note tone-warning">
          <IconWarning /> No route from the start of the test reaches this element (constant conditions only).
        </div>
      )}
      <DiagnosticsList list={diags} />

      {entity?.kind === 'test' && (
        <Section title="Test">
          <Props
            rows={[
              ['Identifier', <code>{entity.identifier}</code>],
              ['File', <code>{entity.file}</code>],
              ['Test parts', entity.testParts.length],
              ['Outcomes', entity.outcomes.map(o => o.identifier).join(', ')],
              ['Test feedback', entity.testFeedback.map(f => `${f.identifier} (${f.outcomeIdentifier}, ${f.access})`).join(', ')]
            ]}
          />
        </Section>
      )}
      {entity?.kind === 'testPart' && (
        <Section title="Test part">
          <Props
            rows={[
              ['Identifier', <code>{entity.identifier}</code>],
              ['Navigation mode', entity.navigationMode],
              ['Submission mode', entity.submissionMode]
            ]}
          />
          <p className="qe-muted">
            {entity.navigationMode === 'linear'
              ? 'Linear: candidates proceed in order; branch rules and pre-conditions are applied.'
              : 'Nonlinear: candidates may visit items in any order; QTI applies branch rules only in linear parts.'}
          </p>
        </Section>
      )}
      {entity?.kind === 'section' && (
        <Section title="Section">
          <Props
            rows={[
              ['Identifier', <code>{entity.identifier}</code>],
              ['Visible', fmtBool(entity.visible)],
              ['Fixed', fmtBool(entity.fixed)],
              ['Required', fmtBool(entity.required)],
              ['Keep together', fmtBool(entity.keepTogether)],
              ['Selection', entity.selection ? `select ${entity.selection.select} of ${entity.children.length}${entity.selection.withReplacement ? ', with replacement' : ''}` : undefined],
              ['Ordering', entity.ordering ? (entity.ordering.shuffle ? 'shuffle' : 'fixed order') : undefined],
              ['Included from', entity.includedFrom && <code>{entity.includedFrom}</code>],
              ['Children', entity.children.length]
            ]}
          />
          {(entity.selection || entity.ordering?.shuffle) && (
            <p className="qe-muted">The delivered order and subset are decided at runtime, so the explorer shows the pool without a sequence.</p>
          )}
          {entity.rubricBlocks.map((r, i) => (
            <div key={i} className="qe-rubric">
              <span className="qe-tag">rubric · {r.view}</span> {r.text}
            </div>
          ))}
        </Section>
      )}
      {entity?.kind === 'itemRef' && (
        <Section title="Item reference">
          <Props
            rows={[
              ['Identifier', <code>{entity.identifier}</code>],
              ['href', <code>{entity.href}</code>],
              ['Resolved', <code>{entity.resolvedPath}</code>],
              ['Categories', entity.categories.join(', ')],
              ['Required', fmtBool(entity.required)],
              ['Fixed', fmtBool(entity.fixed)],
              ['Weights', entity.weights.map(w => `${w.identifier}=${w.value}`).join(', ')]
            ]}
          />
        </Section>
      )}
      {entity && <EntityRules entity={entity} />}
      {entity?.kind === 'itemRef' && entity.item && <ItemDetails item={entity.item} index={index} assets={assets} />}
      {node.ref.startsWith('unref:') && index.pkg.items.get(node.ref.slice(6)) && <ItemDetails item={index.pkg.items.get(node.ref.slice(6))!} index={index} assets={assets} />}
      {node.kind === 'stimulus' && <StimulusDetails path={node.ref.replace(/^stimulus:/, '')} index={index} assets={assets} />}
      {node.kind === 'asset' && <AssetDetails path={node.ref.replace(/^asset:/, '')} index={index} assets={assets} />}
      {node.kind === 'outcome' && <OutcomeDetails node={node} index={index} />}
      {entity && entity.kind !== 'itemRef' && (
        <Section title="Source XML (read-only)" defaultOpen={false}>
          <p className="qe-muted">
            <code>{entity.source.file}</code>
          </p>
          <Xml xml={entity.source.xml} />
        </Section>
      )}
      <Connections id={node.id} graph={graph} onSelect={onSelect} />
    </div>
  );
}

function StimulusDetails({ path, index, assets }: { path: string; index: ModelIndex; assets: AssetResolver }) {
  const s = index.pkg.stimuli.get(path);
  const users = index.stimulusUsers.get(path) ?? [];
  if (!s) return <p className="qe-muted">Stimulus file not found: {path}</p>;
  const html = new DOMParser().parseFromString(assets.rewrite(s.xml, s.file), 'application/xml').getElementsByTagNameNS('*', 'qti-stimulus-body')[0];
  return (
    <>
      <Section title="Stimulus">
        <Props
          rows={[
            ['Identifier', <code>{s.identifier}</code>],
            ['File', <code>{s.file}</code>],
            ['Used by', users.map(u => index.entities.get(u)?.identifier ?? u.replace(/^unref:/, '')).join(', ')]
          ]}
        />
      </Section>
      <Section title="Preview">
        <div className="qe-insp-preview qe-stimulus-preview" dangerouslySetInnerHTML={{ __html: html ? new XMLSerializer().serializeToString(html).replace(/\sxmlns="[^"]*"/g, '') : '' }} />
      </Section>
      <Section title="Stimulus XML (read-only)" defaultOpen={false}>
        <Xml xml={s.xml} />
      </Section>
    </>
  );
}

function AssetDetails({ path, index, assets }: { path: string; index: ModelIndex; assets: AssetResolver }) {
  const f = index.pkg.files.get(path);
  const users = index.assetUsers.get(path) ?? [];
  return (
    <Section title="Asset">
      <Props
        rows={[
          ['Path', <code>{path}</code>],
          ['Type', f?.mimeType ?? 'missing from package'],
          ['Size', f ? `${f.bytes.length.toLocaleString()} bytes` : undefined],
          ['Used by', users.map(u => index.entities.get(u)?.identifier ?? u.replace(/^(unref|stimulus):/, '')).join(', ')]
        ]}
      />
      {f?.mimeType.startsWith('image/') && <img className="qe-insp-image" src={assets.url(path)} alt={path} />}
    </Section>
  );
}

function OutcomeDetails({ node, index }: { node: PositionedNode; index: ModelIndex }) {
  const [, testId, id] = node.ref.match(/^outcome:(.*):([^:]+)$/) ?? [];
  const test = index.testOf.get(testId);
  const decl = test?.outcomes.find(o => o.identifier === id);
  const rules = test?.outcomeProcessing.filter(r => r.writes.includes(id)) ?? [];
  const readers = test?.outcomeProcessing.filter(r => r.reads.some(v => !v.scope && v.identifier === id)) ?? [];
  return (
    <>
      <Section title="Declaration">
        <Props
          rows={[
            ['Identifier', <code>{id}</code>],
            ['Cardinality', decl?.cardinality],
            ['Base type', decl?.baseType],
            ['Default', decl?.defaultValue],
            ['Normal maximum', decl?.normalMaximum?.toString()]
          ]}
        />
      </Section>
      <Section title={`Computed by (${rules.length})`}>
        {rules.length ? rules.map((r, i) => (
          <div key={i} className="qe-rule">
            <code>{r.summary}</code>
            <details>
              <summary>Source XML</summary>
              <Xml xml={r.xml} />
            </details>
          </div>
        )) : <p className="qe-muted">Not set by outcome processing (keeps its default or is set externally).</p>}
      </Section>
      {readers.length > 0 && (
        <Section title={`Read by (${readers.length})`}>
          {readers.map((r, i) => (
            <div key={i} className="qe-rule">
              <code>{r.summary}</code>
            </div>
          ))}
        </Section>
      )}
    </>
  );
}

function EdgeDetails({ edge, index, graph, onSelect }: { edge: PositionedEdge; index: ModelIndex; graph: PositionedGraph; onSelect: Props['onSelect'] }) {
  const t = edge.ref ? index.transitions.get(edge.ref) : undefined;
  const n = (id: string) => graph.nodes.find(x => x.id === id);
  const src = n(edge.source);
  const tgt = n(edge.target);
  return (
    <div data-testid="inspector-edge">
      <div className="qe-insp-kind">Connection · {edge.kind}</div>
      <h3 className="qe-insp-title">
        {src?.sublabel ?? src?.label} → {tgt?.sublabel ?? tgt?.label}
      </h3>
      <p className="qe-muted">{EDGE_EXPLANATION[edge.kind]}</p>
      {edge.flags.invalid && (
        <div className="qe-note tone-error">
          <IconError /> Invalid: {edge.note}
        </div>
      )}
      {edge.flags.inactive && (
        <div className="qe-note tone-warning">
          <IconWarning /> Inactive: {edge.note}
        </div>
      )}
      {(edge.flags.merged ?? 0) > 1 && <p className="qe-muted">{edge.flags.merged} connections are merged because a container is collapsed.</p>}
      <Section title="Endpoints">
        <ul className="qe-list">
          <li>
            <button className="qe-link" onClick={() => onSelect({ type: 'node', id: edge.source })}>
              From: {src?.label}
            </button>
          </li>
          <li>
            <button className="qe-link" onClick={() => onSelect({ type: 'node', id: edge.target })}>
              To: {tgt?.label}
            </button>
          </li>
        </ul>
      </Section>
      {t?.rule && (
        <Section title={`Branch rule #${t.rule.order + 1}`}>
          <Props rows={[['Target', <code>{t.rule.target}</code>]]} />
          <ExpressionView e={t.rule.condition} />
        </Section>
      )}
      {t?.precondition && (
        <Section title="Pre-condition">
          <ExpressionView e={t.precondition.condition} />
        </Section>
      )}
      {t?.gatedBy && (
        <Section title="Entering requires">
          {t.gatedBy.map((g, i) => (
            <ExpressionView key={i} e={g.condition} />
          ))}
        </Section>
      )}
      {!t && edge.label && (
        <Section title="Label">
          <code>{edge.label}</code>
        </Section>
      )}
    </div>
  );
}

function PackageSummary({ index }: { index: ModelIndex }) {
  const { pkg } = index;
  const count = (s: string) => pkg.diagnostics.filter(d => d.severity === s).length;
  return (
    <div data-testid="inspector-summary">
      <div className="qe-insp-kind">Package</div>
      <h3 className="qe-insp-title">{pkg.manifest?.title ?? pkg.tests[0]?.title ?? pkg.name}</h3>
      <Props
        rows={[
          ['File', pkg.name],
          ['Files', pkg.files.size],
          ['Tests', pkg.tests.length],
          ['Items', pkg.items.size],
          ['Stimuli', pkg.stimuli.size],
          ['Unreferenced items', pkg.unreferencedItems.length || undefined],
          ['Diagnostics', `${count('error')} errors · ${count('warning')} warnings · ${count('info')} notes`]
        ]}
      />
      <p className="qe-muted">Select a node or connection on the canvas to inspect it. Double-click a node to zoom to it.</p>
      <p className="qe-muted">The package is processed entirely in this browser tab. Nothing is uploaded.</p>
    </div>
  );
}

function itemPathOf(node: PositionedNode, index: ModelIndex): string | undefined {
  if (node.ref.startsWith('unref:')) return node.ref.slice(6);
  const e = index.entities.get(node.ref);
  return e?.kind === 'itemRef' && e.item ? e.item.file : undefined;
}

/** Minimal XML pretty printer for display only. */
export function prettyXml(xml: string): string {
  if (xml.includes('\n')) return xml.replace(/\sxmlns(:\w+)?="[^"]*"/g, '').trim();
  let depth = 0;
  return xml
    .replace(/\sxmlns(:\w+)?="[^"]*"/g, '')
    .replace(/>\s*</g, '><')
    .replace(/(<[^>]+>)/g, '\n$1\n')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => {
      if (s.startsWith('</')) depth = Math.max(0, depth - 1);
      const line = '  '.repeat(depth) + s;
      if (s.startsWith('<') && !s.startsWith('</') && !s.endsWith('/>') && !s.startsWith('<?') && !s.startsWith('<!--')) depth++;
      return line;
    })
    .join('\n');
}
