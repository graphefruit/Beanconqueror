/** A file of a picked folder that an import may need, as both copiers take it. */
export interface FolderFileItem {
  /** Paths below the picked folder to try, in order. */
  readonly candidates: readonly string[];
  /** Its path below the folder `to` and below the folder of the app. */
  readonly target: string;
  /**
   * When the file the app has at `target` counts as unchanged, so that it
   * is not copied: with the same size, the same size and bytes, or never.
   */
  readonly compare: 'size' | 'content' | 'never';
}

/**
 * Copied into the folder `to`; the same as the app's file; in none of the
 * candidates; or not readable, as on iCloud Drive without a connection.
 */
export type FolderFileResult = 'copied' | 'unchanged' | 'absent' | 'failed';

/** What both copiers take besides the items. */
export interface CopyFolderFilesOptions {
  /** The file URI of the folder to copy into, through a `.part` file each. */
  readonly to: string;
  /** The file URI of the folder of the app, to compare with. */
  readonly existing: string;
  readonly items: readonly FolderFileItem[];
}

/** Copies the items out of the picked folder; one result for each. */
export type FolderCopier = (
  items: readonly FolderFileItem[],
) => Promise<FolderFileResult[]>;
