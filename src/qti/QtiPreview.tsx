import { memo, useEffect, useRef, useState } from 'react';
import type { AssessmentItem, AssessmentPackage } from '../model/types';
import { resolveHref } from '../model/package/files';
import type { AssetResolver } from './assets';

/**
 * Renders an assessment item with the QTI 3 web components from
 * `@citolab/qti-components` (Lit custom elements: <qti-item> + <item-container>).
 *
 * The component library is imported lazily the first time a preview is shown, so the canvas,
 * parser and layout load fast and the renderer is only fetched when actual items are visible.
 */

let registration: Promise<unknown> | undefined;
export function ensureQtiComponents(): Promise<unknown> {
  registration ??= import('@citolab/qti-components');
  return registration;
}

interface StimulusRefEvent extends Event {
  element?: HTMLElement & { identifier: string; href: string };
  item?: HTMLElement;
}

interface Props {
  item: AssessmentItem;
  pkg: AssessmentPackage;
  assets: AssetResolver;
  /** When false, the preview is inert (pointer-events disabled) — used for thumbnails. */
  interactive?: boolean;
  /** Simulation: receives the rendered <qti-assessment-item> once it is connected. */
  onItemElement?: (el: RenderedItem) => void;
  /** Simulation: receives variable values whenever the item context changes. */
  onVariables?: (vars: { identifier: string; value: string | string[] | null; type?: string }[]) => void;
}

/** The parts of the qti-components <qti-assessment-item> API the explorer uses. */
export interface RenderedItem extends HTMLElement {
  processResponse(countNumAttempts?: boolean, reportValidity?: boolean): boolean;
  variables: { identifier: string; value: string | string[] | null; type?: string }[];
}

export const QtiPreview = memo(function QtiPreview({ item, pkg, assets, interactive = false, onItemElement, onVariables }: Props) {
  const host = useRef<HTMLDivElement>(null);
  // Callbacks in refs so changing them never re-renders the item.
  const cb = useRef({ onItemElement, onVariables });
  cb.current = { onItemElement, onVariables };
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    const el = host.current;
    if (!el) return;
    setState('loading');
    ensureQtiComponents()
      .then(() => {
        if (cancelled) return;
        el.innerHTML = '';
        const qtiItem = document.createElement('qti-item');
        const container = document.createElement('item-container') as HTMLElement & { itemXML: string | null };
        qtiItem.appendChild(container);
        // Shared stimuli: insert the stimulus (with its own assets resolved) ourselves instead
        // of letting the component fetch the href.
        qtiItem.addEventListener('qti-assessment-stimulus-ref-connected', (ev: Event) => {
          const e = ev as StimulusRefEvent;
          const ref = e.element;
          const itemEl = e.item;
          if (!ref || !itemEl) return;
          e.preventDefault();
          // Resolve from the parsed (original) item, not from the attribute the renderer may
          // already have rewritten.
          const identifier = ref.getAttribute('identifier') ?? '';
          const declared = item.stimulusRefs.find(s => s.identifier === identifier);
          const stim = pkg.stimuli.get(declared?.resolvedPath ?? resolveHref(item.file, ref.getAttribute('href') ?? ''));
          if (!stim) return;
          // QTI leaves stimulus placement to the delivery system. Use the item's
          // data-stimulus-idref placeholder when present; otherwise show it above the item body.
          let target = itemEl.querySelector(`[data-stimulus-idref="${CSS.escape(identifier)}"]`);
          if (!target) {
            const body = itemEl.querySelector('qti-item-body');
            if (!body) return;
            target = document.createElement('div');
            body.prepend(target);
          }
          const doc = new DOMParser().parseFromString(assets.rewrite(stim.xml, stim.file), 'application/xml');
          const body = doc.getElementsByTagNameNS('*', 'qti-stimulus-body')[0];
          if (!body) return;
          const wrapper = document.createElement('div');
          wrapper.className = 'qe-stim-inline';
          // Import as HTML (strip the QTI namespace so plain HTML elements render normally).
          wrapper.innerHTML = new XMLSerializer().serializeToString(body).replace(/\sxmlns="[^"]*"/g, '');
          target.replaceChildren(wrapper);
        });
        // Set the XML before connecting: <item-container> parses `itemXML` in connectedCallback;
        // its change watcher only runs after the first update.
        container.itemXML = assets.rewrite(item.xml, item.file);
        // Simulation hooks: report the rendered item and every context change.
        const findItem = () => container.shadowRoot?.querySelector('qti-assessment-item') as RenderedItem | null;
        const report = () => {
          const rendered = findItem();
          if (rendered && cb.current.onVariables) cb.current.onVariables(rendered.variables);
        };
        qtiItem.addEventListener('qti-assessment-item-connected', () => {
          const rendered = findItem();
          if (rendered) cb.current.onItemElement?.(rendered);
          // Template processing finishes asynchronously after connecting.
          requestAnimationFrame(report);
          setTimeout(report, 250);
        });
        for (const ev of ['qti-item-context-updated', 'qti-interaction-changed', 'qti-outcome-changed']) {
          qtiItem.addEventListener(ev, () => requestAnimationFrame(report));
        }
        el.appendChild(qtiItem);
        setState('ready');
      })
      .catch(err => {
        if (cancelled) return;
        setError(String(err?.message ?? err));
        setState('error');
      });
    return () => {
      cancelled = true;
      el.innerHTML = '';
    };
  }, [item, pkg, assets]);

  return (
    <div className={`qe-preview ${interactive ? 'is-interactive nodrag nowheel nopan' : 'is-inert'}`}>
      <div ref={host} className="qe-preview-host" />
      {state === 'loading' && <div className="qe-preview-status">Rendering item…</div>}
      {state === 'error' && <div className="qe-preview-status is-error">Preview failed: {error}</div>}
    </div>
  );
});
