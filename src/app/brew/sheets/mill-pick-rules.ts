import type { AppText } from '../../../interfaces/i18n/appText';
import type { ValueFigure } from '../../../interfaces/i18n/sentence';
import type { IMill } from '../../../interfaces/mill/iMill';
import type { DeepReadonly } from '../../../stores/core/read-only';
import {
  activeBurrs,
  burrOfBrew,
  burrsOf,
  burrText,
  installedBurr,
} from '../../../stores/mills/burr-rules';
import { writtenGrind } from '../../../stores/mills/grind-scale';
import { millView } from '../brew-form/plate/chosen-view-rules';
import type { PickBlock, PickRow, PickView } from './pick-view';

type Mill = DeepReadonly<IMill>;

export interface MillPickFacts {
  /** Those of the method first, each group by its last use. */
  readonly open: readonly Mill[];
  /** Only for a brew that is stored. */
  readonly archive: readonly Mill[];
  /** What the brew has. */
  readonly chosen: { readonly mill: string; readonly burr?: string };
  /** The burrs of a brew that is stored stay on offer, also from the archive. */
  readonly keepsBurr: boolean;
  /** The last grind size with the bean and the method of the brew, as it is shown; '' for none. */
  readonly lastGrind: (mill: Mill, burr: string | undefined) => string;
  /** Their names; '' where none is chosen. */
  readonly bean: string;
  readonly method: string;
  /** The burrs of the brew where others are in the grinder. */
  readonly installs?: string;
  readonly t: AppText;
}

/** A grinder, with its burrs where it has a choice of them. */
export function millKeyOf(mill: string, burr = ''): string {
  return `${mill}|${burr}`;
}

export function millOfKey(key: string): {
  readonly mill: string;
  readonly mill_burr?: string;
} {
  const [mill, mill_burr] = key.split('|');
  return { mill, ...(mill_burr && { mill_burr }) };
}

/** The key of what the brew has among the rows. */
export function pickedMill({ open, archive, chosen }: MillPickFacts): string {
  const mill = [...open, ...archive].find(
    ({ config }) => config.uuid === chosen.mill,
  );
  const burr = mill && burrOfBrew(mill, { mill_burr: chosen.burr });
  return millKeyOf(
    chosen.mill,
    mill && burrRowsOf(mill, chosen.burr).length > 0 ? burr?.config.uuid : '',
  );
}

/** None where the burrs are set without asking; `kept` from the archive is one of them. */
function burrRowsOf(mill: Mill, kept: string | undefined) {
  const active = activeBurrs(mill);
  const rows = burrsOf(mill).filter(
    (burr) => burr.archived !== true || burr.config.uuid === kept,
  );
  return active.length >= 2 || rows.length > active.length ? rows : [];
}

/** The grinders to choose from, with what was ground with last; several burrs have a row each. */
export function millPicks(facts: MillPickFacts): PickView {
  const { open, archive, bean, method, installs, t } = facts;
  const [blocks, archived] = [open, archive].map((mills) =>
    mills.map((mill) => blockOf(mill, facts)),
  );
  const hasBurrs = blocks.some(({ head }) => head);
  const foot = [
    ...(bean && method ? [t('BREW_PICK.GRINDS_OF', { bean, method })] : []),
    ...(hasBurrs && !facts.keepsBurr ? [t('BREW_PICK.BURRS_ONCE')] : []),
  ].join(' ');
  return {
    title: t('BREW_HEAD.CHOOSE_MILL'),
    blocks,
    archive: archived,
    ...(foot && { foot }),
    ...(installs && { act: t('BREW_BURR.INSTALL_NAMED', { burr: installs }) }),
    add: t('MILL_FORM_NEW'),
    search: t('MILL_SEARCH'),
  };
}

function blockOf(mill: Mill, facts: MillPickFacts): PickBlock {
  const { t, chosen, keepsBurr, lastGrind } = facts;
  const { uuid } = mill.config;
  const { name, picture } = millView(mill, undefined);
  const kept = keepsBurr && chosen.mill === uuid ? chosen.burr : undefined;
  const burrs = burrRowsOf(mill, kept);
  const endOf = (burr?: string) => endText(lastGrind(mill, burr), t);
  if (burrs.length === 0) {
    return {
      rows: [{ key: millKeyOf(uuid), name, picture, notes: [], end: endOf() }],
    };
  }
  const builtIn = installedBurr(mill)?.config.uuid;
  return {
    head: { name, picture, note: t('BREW_PICK.CHOOSE_BURRS') },
    rows: burrs.map((burr): PickRow => ({
      key: millKeyOf(uuid, burr.config.uuid),
      name: burrText(burr, t),
      notes: burr.archived === true ? [t('TAB_ARCHIVE')] : [],
      ...(burr.config.uuid === builtIn && { mark: t('MILL_BURR_INSTALLED') }),
      end: endOf(burr.config.uuid),
    })),
  };
}

function endText(grind: string, t: AppText): PickRow['end'] {
  if (!grind) {
    return { label: t('BREW_PICK.NEVER') };
  }
  const written = writtenGrind(grind);
  const value: ValueFigure = written
    ? { number: written.number, unit: written.unit.trim() }
    : { number: grind, unit: '' };
  return { label: t('BREW_GRIND.LAST'), value };
}
