import type { IPreparation } from '../../../interfaces/preparation/iPreparation';
import type { SourceWords } from '../../../stores/brews/brew-entry-source-rules';
import type { EquipmentUsage } from '../../../stores/brews/brew-usage-rules';
import { listPicture } from '../../../stores/core/list-picture';
import type { DeepReadonly } from '../../../stores/core/read-only';
import { preparationLastUsed } from '../../../stores/preparations/preparation-card-rules';
import { styleKey } from '../../../stores/preparations/preparation-list-rules';
import { preparationPicture } from '../../../stores/preparations/preparation-rules';
import { methodName } from '../../../stores/preparations/preparation-type-rules';
import type { PickBlock, PickView } from '../../equipment/pick-sheet/pick-view';

type Method = DeepReadonly<IPreparation>;

export interface MethodPickFacts {
  /** In the order of their list. */
  readonly open: readonly Method[];
  /** Only for a brew that is stored. */
  readonly archive: readonly Method[];
  readonly chosen: string;
  readonly usage: ReadonlyMap<string, Pick<EquipmentUsage, 'lastBrew'>>;
  /** The name of the machine of a method; '' for none. */
  readonly machineOf: (method: Method) => string;
  /** How the machine of the chosen one stands. */
  readonly stands?: { readonly text: string; readonly isThere: boolean };
  readonly words: SourceWords;
}

/** The methods to choose from: each with its style, when it was used, and what becomes of its machine. */
export function methodPicks(facts: MethodPickFacts): PickView {
  const { t } = facts.words;
  const blocksOf = (methods: readonly Method[]) =>
    methods.map((method) => blockOf(method, facts));
  return {
    title: t('BREW_HEAD.CHOOSE_METHOD'),
    blocks: blocksOf(facts.open),
    archive: blocksOf(facts.archive),
    add: t('BREW_PICK.NEW_METHOD'),
    search: t('BREW_PICK.SEARCH_METHODS'),
  };
}

function lastUseOf(brew: unknown): number | undefined {
  const last = brew as
    { readonly config?: { readonly unix_timestamp?: number } } | undefined;
  return last?.config?.unix_timestamp;
}

function blockOf(
  method: Method,
  { chosen, usage, machineOf, stands, words }: MethodPickFacts,
): PickBlock {
  const { t, formats, now } = words;
  const { uuid } = method.config;
  const at = lastUseOf(usage.get(uuid)?.lastBrew);
  const when = at ? preparationLastUsed(at, t, formats, now) : '';
  const machine = machineOf(method);
  const style = method.style_type ? t(styleKey(method.style_type)) : '';
  const isChosen = uuid === chosen;
  const standing = stands && `${machine} ${stands.text}`;
  const ofMachine = isChosen ? standing : t('BREW_PICK.CONNECTS', { machine });
  const isLive = isChosen && stands?.isThere === true;
  return {
    rows: [
      {
        key: uuid,
        name: methodName(method, t),
        picture: listPicture(preparationPicture(method.type), method),
        notes: [
          [style, when && t('PREPARATION_DETAIL_LAST', { when })]
            .filter((text) => text)
            .join(' · '),
          ...(machine && ofMachine && !isLive ? [ofMachine] : []),
        ].filter((text) => text),
        ...(machine && isLive && { live: standing }),
      },
    ],
  };
}
