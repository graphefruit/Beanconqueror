import { computed } from '@angular/core';

import { CardRating } from '../../../components/ui/card-marks/card-marks.component';
import { DetailHeadPart } from '../../../components/ui/detail/detail-head.component';
import { IBeanParameter } from '../../../interfaces/parameter/iBeanParameter';
import {
  bagFrozenDate,
  beanRemaining,
  gramsLeft,
  signOf,
  withStates,
} from '../../../stores/beans/bean-card-rules';
import { beanDetailHead } from '../../../stores/beans/bean-detail-rules';
import {
  hasPhotos,
  isFrozen,
  storedTime,
} from '../../../stores/beans/bean-rules';
import {
  packCount,
  packsAsOne,
  packState,
  packSum,
} from '../../../stores/beans/pack-card-rules';
import { PackSections } from '../../../stores/beans/pack-page-rules';
import { positiveDecimal } from '../../../stores/core/number-text';
import { pluralKey } from '../../../stores/core/plural-key';
import { DeepReadonly } from '../../../stores/core/read-only';
import { beanRating, beanRestLine } from '../bean-card/bean-card-texts';
import {
  ageWords,
  frozenPacksLine,
  packLine,
} from '../bean-card/pack-card-texts';
import { partText } from '../beans-detail/bean-detail-values';
import { PacksPageContext } from './bean-packs-texts';

/**
 * The head of the page: the bags it stands for as on their card, those in stock, else the
 * frozen ones, else the archived; of a bag in portions these together.
 */
export class PacksHead {
  public constructor(
    private readonly sections: () => PackSections,
    private readonly grouped: () => boolean,
    private readonly texts: () => PacksPageContext,
    private readonly parameters: () => DeepReadonly<IBeanParameter>,
  ) {}

  /** The bag the head stands for; its key brews with it. */
  public readonly first = computed(() => this.sections().lead[0]);
  /** What the bags of the head share, as their card does. */
  public readonly shared = computed(() => {
    const { lead } = this.sections();
    const [first] = lead;
    const one = packsAsOne(lead);
    const isBag = !this.grouped();
    return lead.every((bean) => isFrozen(bean) === isFrozen(first)) &&
      (isBag || isFrozen(first))
      ? {
          ...one,
          frozenDate: first.frozenDate,
          unfrozenDate: first.unfrozenDate,
        }
      : one;
  });
  public readonly frozen = computed(
    () => !this.first().finished && isFrozen(this.first()),
  );
  public readonly allArchived = computed(() => !!this.first().finished);
  public readonly photo = computed(() =>
    hasPhotos(this.first()) ? this.first().attachments[0] : undefined,
  );
  public readonly photosSaid = computed(() => {
    const { attachments, name } = this.first();
    const count = attachments?.length ?? 0;
    return this.texts().t(
      pluralKey(
        'BEAN_DETAIL_PHOTOS_SCREEN_READER',
        count,
        this.texts().language,
      ),
      { count, beanName: name },
    );
  });
  public readonly degree = computed(
    () => positiveDecimal(this.shared().roast_range) || 0,
  );
  public readonly lines = computed((): DetailHeadPart[][] => {
    // That all are archived stands in the place of the rest.
    const bean = { ...this.shared(), finished: false };
    const parts = withStates(bean, beanDetailHead(bean).parts).map((part) => ({
      text: partText(part, this.texts().t),
      sign: signOf(part),
    }));
    return parts.length > 0 ? [parts] : [];
  });
  public readonly rating = computed((): CardRating | undefined => {
    const rating = this.parameters().rating
      ? beanRating(
          this.shared().rating,
          this.texts().rating,
          this.texts().language,
          this.texts().t,
        )
      : undefined;
    return rating && { label: this.texts().t('BREW_DATA_RATING'), ...rating };
  });
  /** "3 Packungen · 678 g" of the bags in stock or in the archive. */
  public readonly counted = computed(() => {
    const { lead } = this.sections();
    return !this.grouped() || this.frozen()
      ? undefined
      : packLine({ beans: lead, total: packCount(lead) }, this.texts());
  });
  /** In the place of the rest: that all are archived, or what the freezer holds. */
  public readonly instead = computed(() =>
    this.allArchived()
      ? { shown: this.texts().t('BEAN_PACK_ALL_ARCHIVED'), spoken: '' }
      : this.grouped() && this.frozen()
        ? frozenPacksLine(this.sections().lead, this.texts())
        : undefined,
  );
  /** What is left of the first bag, or of all portions of a bag, with its age or since when it is frozen. */
  public readonly rest = computed(() => {
    if (!this.parameters().weight) {
      return undefined;
    }
    const { lead } = this.sections();
    const [bean] = lead;
    const usageOf = this.texts().usageOf;
    const isGroup = this.grouped();
    const line = beanRestLine({
      weight: bean.weight,
      remaining: beanRemaining(bean, usageOf(bean.config.uuid)),
      compact: false,
      portions: isGroup
        ? undefined
        : lead.map((one) => gramsLeft(one, usageOf(one.config.uuid).grams)),
      pack: isGroup
        ? {
            state: packState(bean, usageOf),
            last: packSum(lead.slice(1), usageOf) === 0,
          }
        : undefined,
      frozen: this.frozen(),
      language: this.texts().language,
      t: this.texts().t,
    });
    const side = this.restSide();
    return side ? { ...line, side: side.shown } : line;
  });
  public readonly restSide = computed(() => {
    const at = this.frozen()
      ? storedTime(bagFrozenDate(this.sections().lead))
      : undefined;
    if (at !== undefined) {
      const date = this.texts().day(at / 1000);
      return {
        shown: this.texts().t('BEAN_PACK_FROZEN_SINCE', { date: date.shown }),
        spoken: this.texts().t('BEAN_DETAIL_FROZEN_SINCE_SCREEN_READER', {
          frozenOn: date.spoken,
        }),
      };
    }
    // As on the card of the bags, which has the age of an empty one, too.
    const age = this.frozen() ? '' : ageWords(this.first(), this.texts());
    return age ? { shown: age, spoken: age } : undefined;
  });
}
