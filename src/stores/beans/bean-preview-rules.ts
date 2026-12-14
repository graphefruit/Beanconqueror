import { IBean } from '../../interfaces/bean/iBean';
import { IBeanInformation } from '../../interfaces/bean/iBeanInformation';
import { DeepReadonly } from '../core/read-only';

type PreviewCandidate = Pick<DeepReadonly<IBean>, 'finished'> & {
  readonly config: { readonly uuid: string; readonly unix_timestamp: number };
};

/**
 * The bean the preview of the card shows: of the open beans the one brewed
 * last, else the one added last; only without an open bean an archived one,
 * chosen the same way. Undefined without a bean.
 */
export function previewBean<T extends PreviewCandidate>(
  beans: readonly T[],
  usage: ReadonlyMap<string, { readonly lastBrewAt: number | undefined }>,
): T | undefined {
  const open = beans.filter((bean) => !bean.finished);
  const from = open.length > 0 ? open : beans;
  const brewed = (bean: T) =>
    usage.get(bean.config.uuid)?.lastBrewAt ?? -Infinity;
  const added = (bean: T) => Number(bean.config.unix_timestamp) || 0;
  return from.reduce<T | undefined>((best, bean) => {
    if (!best) {
      return bean;
    }
    const later =
      brewed(bean) !== brewed(best)
        ? brewed(bean) > brewed(best)
        : added(bean) > added(best);
    return later ? bean : best;
  }, undefined);
}

/** The days between the example roast and today. */
const SAMPLE_AGE_DAYS = 12;

/** The words of the example bean, translated by the page. */
export interface SampleWords {
  readonly name: string;
  readonly roaster: string;
  readonly country: string;
  readonly processing: string;
  readonly aromatics: string;
}

/**
 * A bean of example values for the preview without a bean, in its stored
 * form: one value for most values of the card, so each view shows some.
 */
export function sampleBean(
  words: SampleWords,
  now: number,
): Omit<Partial<IBean>, 'bean_information'> & {
  bean_information: Partial<IBeanInformation>[];
} {
  const day = 24 * 60 * 60 * 1000;
  const date = (days: number) => new Date(now - days * day).toISOString();
  return {
    name: words.name,
    roaster: words.roaster,
    weight: 250,
    rating: 4,
    roastingDate: date(SAMPLE_AGE_DAYS),
    buyDate: date(SAMPLE_AGE_DAYS - 2),
    roast: 'CITY_ROAST' as IBean['roast'],
    roast_range: 3,
    bean_roasting_type: 'FILTER' as IBean['bean_roasting_type'],
    beanMix: 'SINGLE_ORIGIN' as IBean['beanMix'],
    cost: 16.9,
    aromatics: words.aromatics,
    bean_information: [
      {
        country: words.country,
        region: 'Kiambu',
        farm: 'Gatomboya',
        elevation: '1800 m',
        variety: 'SL28',
        processing: words.processing,
      },
    ],
  };
}
