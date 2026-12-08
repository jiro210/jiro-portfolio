import type { Layout } from '../lib/layout';
import type { LayoutRuntime } from '../scripts/layout-runtime';

export type Ctx = {
  rt: LayoutRuntime;
  readonly layout: Layout;
  /** Change the layout. `geo` = fast path (only positions); default re-applies everything. `coalesce` merges rapid edits into one undo step. */
  commit(fn: (l: Layout) => void, o?: { geo?: boolean; coalesce?: string }): void;
  rerender(): void;
  status(message: string, error?: boolean): void;
  scene(): string;
  seedWorks(): import('../lib/layout').WorkItem[];
  seedPricing(): import('../lib/layout').PriceItem[];
  select(target: { kind: 'work' | 'gallery' | 'projects' | 'price' | 'space' | 'char' | 'skills' | 'breakdown'; index?: number }): void;
  upload(file: File, folder: string, onProgress?: (fraction: number) => void): Promise<string>;
};
