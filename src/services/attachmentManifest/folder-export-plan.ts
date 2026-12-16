/**
 * Lists every file an export into a folder the user picked is going to
 * write there; it is written before the first file and removed after the
 * last. The name is SafExportPlan.MARKER_NAME of the Android app.
 */
export const UNFINISHED_EXPORT_MARKER = 'Beanconqueror_unfinished_export.txt';

export type FolderExportPlan =
  | { conflict: string }
  | {
      /** The files to write, in this order. */
      order: string[];
      /** What the marker lists while they are written. */
      marked: string[];
      /**
       * A marker that lists all already stays as it is, so a restart that
       * is cut off while writing it cannot shorten it.
       */
      writeMarker: boolean;
    };

/**
 * Decides how an export is written into a folder the user picked, as
 * SafExportPlan does on Android: a file of the folder with the name of one of
 * the export is written over only when an unfinished export of this app
 * wrote it, so when the marker lists it. Any other is the user's and stops the
 * export before anything is written. `_lastFile` comes last, so the folder
 * holds it only when all other files are there.
 */
export function planFolderExport(
  _files: string[],
  _taken: string[],
  _marked: string[],
  _lastFile: string,
): FolderExportPlan {
  const marked = new Set(_marked);
  const conflict = [..._taken].sort().find((_path) => !marked.has(_path));
  if (conflict !== undefined) {
    return { conflict };
  }
  const order = _files.filter((_path) => _path !== _lastFile);
  if (order.length < _files.length) {
    order.push(_lastFile);
  }
  const before = marked.size;
  _files.forEach((_path) => marked.add(_path));
  return {
    order,
    marked: [...marked].sort(),
    writeMarker: marked.size !== before,
  };
}
