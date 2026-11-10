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
  openShading(): void;
  upload(file: File, folder: string): Promise<string>;
};
