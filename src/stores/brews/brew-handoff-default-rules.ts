import type { IHandoffEnvelope } from '../../interfaces/brew/IHandoff';
import { asText } from '../core/stored-entry-fields';
import {
  beanDetails,
  knownPreparationType,
  matchByName,
  methodsOfType,
  millMatch,
  preparationMatch,
  usableEntries,
  type HandoffChoice,
  type HandoffStock,
  type HandoffTarget,
  type NameMatch,
} from './brew-handoff-rules';

/**
 * What is chosen for brews of another app as long as the user is only asked
 * whether to create what is missing, as pure functions: a bean or method that
 * does not match is replaced by the first by name, and the note of the brew
 * says so in English.
 */

interface NamedEntry {
  readonly name: string;
  readonly finished?: boolean;
  readonly config: { readonly uuid: string };
}

/** `exact`: a name that only begins like that of an entry is missing as well. */
export type NameRule = 'single' | 'exact';

/** Whether to offer creating an entry that a brew names. */
export const CREATABLE: Readonly<
  Record<
    HandoffChoice['of'],
    (
      { bean, brew }: IHandoffEnvelope,
      stock: HandoffStock,
      nameRule: NameRule,
    ) => boolean
  >
> = {
  bean: ({ bean }, { beans }, nameRule) => {
    if (beanDetails(bean).length === 0) {
      return false;
    }
    // Several of the name count as having the coffee: a further one would not
    // tell them apart either.
    const match = matchByName(beans, bean?.name);
    return (
      match.kind === 'none' ||
      match.kind === 'nameless' ||
      (nameRule === 'exact' &&
        (match.kind === 'similar' ||
          (match.kind === 'several' && match.by === 'similarName')))
    );
  },
  preparation: (
    { brew: { preparationMethod, preparationType } },
    { preparations },
  ) =>
    preparationMethod.trim() !== '' &&
    knownPreparationType(preparationType) !== undefined &&
    methodsOfType(preparations, preparationType).length === 0,
  mill: ({ brew }, { mills }) =>
    millMatch(mills, brew.grinderName).kind === 'none',
};

interface Linked {
  readonly uuid?: string;
  readonly burr?: string;
  readonly note?: string;
}

function reasonOf(match: NameMatch<NamedEntry>, sent: string): string {
  if (!sent) {
    return 'missing name';
  }
  return match.kind === 'several' && match.by !== 'type'
    ? 'multiple matches'
    : 'no match';
}

/** The match, with a note when the name differs or nothing was linked. */
function linkedOrNone(
  match: NameMatch<NamedEntry>,
  name: unknown,
  label: string,
): Linked {
  const sent = asText(name).trim();
  switch (match.kind) {
    case 'exact':
      return { uuid: match.entry.config.uuid };
    case 'similar':
      return {
        uuid: match.entry.config.uuid,
        note: `${label} linked to "${match.entry.name}" from "${sent}".`,
      };
    case 'nameless':
      return {};
    default:
      return {
        note: `${label} not linked: "${sent}" (${reasonOf(match, sent)}).`,
      };
  }
}

/** The match, else the first entry by name with a note that says so. */
function linkedOrFirst(
  match: NameMatch<NamedEntry>,
  entries: readonly NamedEntry[],
  name: unknown,
  label: string,
): Linked {
  if (match.kind === 'exact' || match.kind === 'similar') {
    return linkedOrNone(match, name, label);
  }
  const [first] = usableEntries(entries).sort((a, b) =>
    asText(a.name).localeCompare(asText(b.name)),
  );
  if (!first) {
    return {};
  }
  const sent = asText(name).trim();
  const hint = sent ? `"${sent}"` : 'no name supplied';
  return {
    uuid: first.config.uuid,
    note: `${label} not linked: ${hint} (${reasonOf(match, sent)}). Using "${first.name}".`,
  };
}

function linkedBean(
  { beans }: HandoffStock,
  { bean }: IHandoffEnvelope,
): Linked {
  const name = typeof bean?.name === 'string' ? bean.name : '';
  return linkedOrFirst(matchByName(beans, name), beans, name, 'Bean');
}

function linkedMill(
  { mills }: HandoffStock,
  { brew }: IHandoffEnvelope,
): Linked {
  const match = millMatch(mills, brew.grinderName);
  return {
    ...linkedOrNone(match, brew.grinderName, 'Grinder'),
    burr: match.burr,
  };
}

function linkedPreparation(
  { preparations }: HandoffStock,
  { brew: { preparationMethod, preparationType } }: IHandoffEnvelope,
): Linked {
  const ofType = methodsOfType(preparations, preparationType);
  return linkedOrFirst(
    preparationMatch(preparations, preparationMethod, preparationType),
    ofType.length > 0 ? ofType : preparations,
    preparationMethod,
    'Preparation',
  );
}

export interface DefaultTakeover {
  /** The brews, their notes with a sentence for each name that did not match. */
  readonly envelopes: readonly IHandoffEnvelope[];
  readonly choices: readonly HandoffChoice[];
}

/**
 * The entries the brews go to without a further question. `stock` ends with
 * those the user agreed to create, under uuids that stand for them; `planned`
 * tells by these which brew each is created from.
 */
export function defaultTakeover(
  envelopes: readonly IHandoffEnvelope[],
  stock: HandoffStock,
  planned: ReadonlyMap<string, number>,
): DefaultTakeover {
  const linked = envelopes.map((envelope) => ({
    bean: linkedBean(stock, envelope),
    mill: linkedMill(stock, envelope),
    preparation: linkedPreparation(stock, envelope),
  }));
  const choicesOf = (
    of: HandoffChoice['of'],
    entries: readonly NamedEntry[],
  ): HandoffChoice[] => {
    const known = new Set(entries.map(({ config }) => config.uuid));
    const targetOf = ({ uuid, burr }: Linked): HandoffTarget | undefined => {
      const createFrom = planned.get(uuid ?? '');
      if (createFrom !== undefined) {
        return { createFrom, known };
      }
      return uuid ? { uuid, burr } : undefined;
    };
    const lines = new Map<string, { to?: HandoffTarget; brews: number[] }>();
    linked.forEach(({ [of]: link }, at) => {
      const key = [of, link.uuid, link.burr].join('|');
      const line = lines.get(key) ?? { to: targetOf(link), brews: [] };
      line.brews.push(at);
      lines.set(key, line);
    });
    return [...lines].map(([key, line]) => ({ key, of, ...line }));
  };
  return {
    envelopes: envelopes.map((envelope, at) => {
      const { bean, mill, preparation } = linked[at];
      return {
        ...envelope,
        brew: {
          ...envelope.brew,
          note: [envelope.brew.note, bean.note, mill.note, preparation.note]
            .filter(Boolean)
            .join('\n\n'),
        },
      };
    }),
    choices: [
      ...choicesOf('bean', stock.beans),
      ...choicesOf('preparation', stock.preparations),
      ...choicesOf('mill', stock.mills),
    ],
  };
}
