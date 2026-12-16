import {
  beanPartsOfBrew,
  BrewBeanFields,
  BrewBeans,
  hasBeanParts,
  KnownBeans,
  normalizeBeanParts,
} from './brews/brew-bean-rules';
import { pluralKey } from './core/plural-key';

/**
 * What is deleted along with an entry, as pure functions of the stored
 * entries: building a Brew for each of 30,000 entries would take longer than
 * the deletion.
 */

/** The entries whose deletion takes brews along. */
export type Owner = 'bean' | 'mill' | 'preparation' | 'greenBean';

export type StoredEntry = Record<string, unknown> & {
  config?: { uuid?: string };
};
type Entries = readonly (StoredEntry | null)[];

const BREW_FIELD = {
  mill: 'mill',
  preparation: 'method_of_preparation',
} as const;

export function uuidsWhere(
  _entries: Entries,
  _matches: (_entry: StoredEntry) => boolean,
): string[] {
  const uuids: string[] = [];
  for (const entry of _entries) {
    if (entry && _matches(entry) && entry.config?.uuid) {
      uuids.push(entry.config.uuid);
    }
  }
  return uuids;
}

export function beansRoastedFrom(
  _beans: Entries,
  _greenBean: string,
): string[] {
  return uuidsWhere(
    _beans,
    (_bean) =>
      (_bean.bean_roast_information as { bean_uuid?: unknown } | undefined)
        ?.bean_uuid === _greenBean,
  );
}

/**
 * For a green bean, the brews of the beans roasted from it. A brew with
 * another bean that stays is not deleted with a bean (`brewsAfterBeanDeleted`).
 */
export function brewsDeletedWith(
  _owner: Owner,
  _uuid: string,
  _stored: { beans: Entries; brews: Entries },
): string[] {
  if (_owner === 'bean' || _owner === 'greenBean') {
    return brewsAfterBeanDeleted(_owner, _uuid, _stored).deleteBrews;
  }
  const field = BREW_FIELD[_owner];
  return uuidsWhere(_stored.brews, (_brew) => _brew[field] === _uuid);
}

/**
 * What deleting a bean, or a green bean with the beans roasted from it, does
 * to the brews (`brewsAfterDeletedBeans`).
 */
export function brewsAfterBeanDeleted(
  _owner: 'bean' | 'greenBean',
  _uuid: string,
  _stored: { beans: Entries; brews: Entries },
): BrewsAfterDeletedBeans {
  const deleted =
    _owner === 'greenBean' ? beansRoastedFrom(_stored.beans, _uuid) : [_uuid];
  return brewsAfterDeletedBeans(
    _stored.brews,
    deleted,
    new Set(uuidsWhere(_stored.beans, () => true)),
  );
}

export interface BrewsAfterDeletedBeans {
  /** Brews left without any bean. */
  deleteBrews: string[];
  /** Brews that keep another bean, with what they store from then on. */
  rewriteBrews: { uuid: string; beans: BrewBeans }[];
}

/**
 * What deleting beans does to the brews: a brew left without a bean goes
 * with them, as always. A brew with another bean stays with its dose; the
 * part of a deleted bean becomes one without a bean, and the next bean moves
 * to the front when the first one is deleted. For a green bean, pass the
 * beans roasted from it. A part whose bean is not in `_storedBeans` counts as
 * gone too (deleted by an older app version or missing from a restored
 * backup), so such a uuid never moves up into `brew.bean`.
 */
export function brewsAfterDeletedBeans(
  _brews: Entries,
  _deletedBeans: readonly string[],
  _storedBeans: KnownBeans,
): BrewsAfterDeletedBeans {
  const deleted = new Set(_deletedBeans);
  const remains = (_uuid: string) =>
    !deleted.has(_uuid) && _storedBeans.has(_uuid);
  const result: BrewsAfterDeletedBeans = { deleteBrews: [], rewriteBrews: [] };
  for (const brew of _brews) {
    const uuid = brew?.config?.uuid;
    if (!brew || !uuid) {
      continue;
    }
    const fields = brew as BrewBeanFields;
    if (!hasBeanParts(fields)) {
      // A single bean, without building parts for each of 30,000 brews.
      if (deleted.has(fields.bean as string)) {
        result.deleteBrews.push(uuid);
      }
      continue;
    }
    const parts = beanPartsOfBrew(fields);
    if (!parts.some((_part) => deleted.has(_part.bean))) {
      continue;
    }
    const left = parts.map((_part) =>
      remains(_part.bean) ? _part : { ..._part, bean: '' },
    );
    if (left.every((_part) => _part.bean === '')) {
      result.deleteBrews.push(uuid);
    } else {
      result.rewriteBrews.push({ uuid, beans: normalizeBeanParts(left) });
    }
  }
  return result;
}

/** A text to translate, with its parameters. */
export interface TranslatedText {
  readonly key: string;
  readonly params: Record<string, unknown>;
}

/**
 * The question before deleting a bean or a green bean: the brews that go
 * along, then, if there are any, the brews that keep their other beans.
 */
export function deleteBeanQuestion(
  _question: 'DELETE_BEAN_QUESTION' | 'DELETE_GREEN_BEAN_QUESTION',
  _brews: { deleted: number; kept: number },
  _language: string,
): TranslatedText[] {
  const texts: TranslatedText[] = [
    {
      key: deleteQuestion(_question, _brews.deleted, _language),
      params: { count: _brews.deleted },
    },
  ];
  if (_brews.kept > 0) {
    texts.push({
      key: pluralKey('DELETE_BEAN_KEEPS_BREWS', _brews.kept, _language),
      params: { count: _brews.kept },
    });
  }
  return texts;
}

/** The texts of the delete sheet of a bean with brews. */
export interface BeanDeleteSheet {
  /** The count the plural forms of the texts follow. */
  readonly brews: number;
  readonly titlePlural: 'BEAN_DELETE_SHEET_TITLE';
  readonly textPlural: string;
  readonly deletePlural: string;
  /** The sentence about the brews that keep their other beans, if any. */
  readonly kept?: TranslatedText;
}

/**
 * The delete sheet of a bean with brews: it counts the brews that go along
 * and names those that keep their other beans. When none goes along, it
 * counts the brews that stay instead, so no text says "0 brews".
 */
export function deleteBeanSheet(
  _brews: { deleted: number; kept: number },
  _language: string,
): BeanDeleteSheet {
  const titlePlural = 'BEAN_DELETE_SHEET_TITLE';
  if (_brews.deleted === 0) {
    return {
      brews: _brews.kept,
      titlePlural,
      textPlural: 'BEAN_DELETE_SHEET_TEXT_KEPT',
      deletePlural: 'BEAN_DELETE_SHEET_DELETE_KEPT',
    };
  }
  return {
    brews: _brews.deleted,
    titlePlural,
    textPlural: 'BEAN_DELETE_SHEET_TEXT',
    deletePlural: 'BEAN_DELETE_SHEET_DELETE',
    ...(_brews.kept > 0 && {
      kept: {
        key: pluralKey('DELETE_BEAN_KEEPS_BREWS', _brews.kept, _language),
        params: { count: _brews.kept },
      },
    }),
  };
}

/**
 * The translation key of the question before deleting, by the number of
 * brews deleted along: `_NONE` without any (French counts 0 as one), else
 * the plural form of `_language`.
 */
export function deleteQuestion(
  _question: string,
  _brews: number,
  _language: string,
): string {
  return _brews === 0
    ? `${_question}_NONE`
    : pluralKey(_question, _brews, _language);
}
