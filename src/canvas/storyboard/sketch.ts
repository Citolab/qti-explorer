import { useCallback, useEffect, useState } from 'react';

/**
 * Sketch layer of the storyboard: everything the author adds or changes on the board.
 *
 * It never touches the item. It is kept per item in the browser (localStorage) so it survives
 * a reload, and it is shaped so later phases can add template blanks (`slot`) to elements.
 */

export type SketchKind = 'frame' | 'feedback' | 'hint' | 'question' | 'end';

export interface SketchFrame {
  id: string;
  kind: SketchKind;
  title: string;
  body: string;
  x: number;
  y: number;
  /** Reserved for templates: the name of the blank this element represents. */
  slot?: string;
}

export interface SketchNote {
  id: string;
  text: string;
  x: number;
  y: number;
}

export interface SketchArrow {
  id: string;
  from: string;
  to: string;
  label: string;
}

export interface Sketch {
  version: 1;
  /** Positions of moved frames (generated or sketched), by node id. */
  positions: Record<string, { x: number; y: number }>;
  frames: SketchFrame[];
  notes: SketchNote[];
  arrows: SketchArrow[];
  /** Label overrides for generated arrows, by arrow id. */
  labels: Record<string, string>;
}

export const EMPTY_SKETCH: Sketch = { version: 1, positions: {}, frames: [], notes: [], arrows: [], labels: {} };

function read(key: string): Sketch {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return EMPTY_SKETCH;
    const parsed = JSON.parse(raw) as Sketch;
    return parsed?.version === 1 ? { ...EMPTY_SKETCH, ...parsed } : EMPTY_SKETCH;
  } catch {
    return EMPTY_SKETCH;
  }
}

let counter = 0;
export const sketchId = (prefix: string) => `sk:${prefix}:${Date.now().toString(36)}${(counter++).toString(36)}`;

export function useSketch(key: string) {
  const [sketch, setSketch] = useState<Sketch>(() => read(key));
  useEffect(() => setSketch(read(key)), [key]);
  const update = useCallback(
    (fn: (s: Sketch) => Sketch) =>
      setSketch(prev => {
        const next = fn(prev);
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          // Storage unavailable (private mode): the sketch still works for this session.
        }
        return next;
      }),
    [key]
  );
  const reset = useCallback(() => update(() => EMPTY_SKETCH), [update]);
  return { sketch, update, reset };
}
