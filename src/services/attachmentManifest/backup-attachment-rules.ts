import { collectAttachmentRefs } from '../../classes/changeTracking/attachmentRefs';
import { ATTACHMENT_KIND } from '../../interfaces/changeTracking/iAttachmentManifest';
import { photoPathCandidates } from '../photoPath/photo-path';

/** A file an imported entry refers to, and where a backup may hold it. */
export interface BackupAttachment {
  /** The path as the entry names it; the app looks for the file there. */
  path: string;
  /** Where to copy the file to in the app, without a leading slash. */
  target: string;
  /** The places in the folder of the backup to try, in order. */
  candidates: string[];
}

/** The folder older exports wrote each kind of flow profile into, by uuid. */
const UUID_FOLDER: Partial<Record<ATTACHMENT_KIND, string>> = {
  brew_flow_profile: 'brews',
  graph_flow_profile: 'graphs',
  baristamode_flow_profile: 'baristamode',
};

/**
 * The photos and flow profiles of a stored entry of `_collection`, with the
 * places a backup folder may hold each one:
 * - an export of this version writes it under the path the entry names;
 * - an iOS app folder holds a photo named 'Cloud/…' without that part;
 * - exports before the attachment manifest wrote a flow profile under the
 *   uuid of its entry, whatever path the entry names.
 * A file:// URI of early iOS versions has no place in a backup.
 */
export function backupAttachments(
  _collection: string,
  _entry: unknown,
): BackupAttachment[] {
  const uuid = (_entry as { config?: { uuid?: unknown } } | null)?.config?.uuid;
  return collectAttachmentRefs(_collection, _entry).map(({ path, kind }) => {
    if (path.startsWith('file://')) {
      // Where early iOS versions kept it: no backup holds it under that name.
      return { path, target: path, candidates: [] };
    }
    const candidates = photoPathCandidates(path, false);
    const folder = UUID_FOLDER[kind];
    if (folder !== undefined && typeof uuid === 'string') {
      candidates.push(`${folder}/${uuid}_flow_profile.json`);
    }
    return {
      path,
      target: candidates[0],
      candidates: [...new Set(candidates)],
    };
  });
}
