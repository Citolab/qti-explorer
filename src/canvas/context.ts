import { createContext, useContext } from 'react';
import type { ModelIndex } from '../model/index';
import type { AssetResolver } from '../qti/assets';
import type { ItemLogic } from '../model/item/logic';

/** Live variable values of a simulated item (from the rendered qti-assessment-item). */
export type SimValues = Record<string, string | string[] | null>;

/**
 * Semantic zoom levels. Node geometry never changes with zoom (so the layout stays stable);
 * only the level of detail inside nodes does.
 *  - overview:  section structure, items as compact identity cards
 *  - thumbnail: inert, scaled rendering of the actual item
 *  - full:      interactive, full-size rendering of the item
 */
export type DetailLevel = 'overview' | 'thumbnail' | 'full';

export const ZOOM_THRESHOLDS = { thumbnail: 0.45, full: 1.1 };

export function detailForZoom(zoom: number): DetailLevel {
  if (zoom >= ZOOM_THRESHOLDS.full) return 'full';
  if (zoom >= ZOOM_THRESHOLDS.thumbnail) return 'thumbnail';
  return 'overview';
}

export interface ExplorerContextValue {
  index: ModelIndex;
  assets: AssetResolver;
  detail: DetailLevel;
  toggleCollapsed: (id: string) => void;
  selectedId?: string;
  focusNode: (id: string) => void;
  /** Item views only. */
  itemLogic?: ItemLogic;
  /** Opens the item-level view for an item file. */
  openItem?: (path: string) => void;
  sim?: SimValues;
}

export const ExplorerContext = createContext<ExplorerContextValue | null>(null);

export function useExplorer(): ExplorerContextValue {
  const v = useContext(ExplorerContext);
  if (!v) throw new Error('ExplorerContext missing');
  return v;
}
