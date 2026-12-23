import type { AssetIndex } from './asset-index.ts';
import type { AssetSheet } from './asset-sheet.ts';
import type { LibraryFile } from './library-file.ts';

/** What an exam may ask for. Blocks do not know each other, so the steps before the one examined are done for it. */
export interface ExamGiven {
  readonly files: LibraryFile[];
  /** What asset.index and asset.sheet make of a library file. */
  look(id: string): Promise<{ index: AssetIndex; sheet: AssetSheet }>;
}
