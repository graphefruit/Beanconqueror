import { inject, Service } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

import { countKey } from '../../../stores/core/count-key';
import { numberText } from '../../../stores/core/number-text';
import { field } from '../../../stores/core/stored-entry-fields';
import {
  preparationLastUsed,
  spokenFormats,
} from '../../../stores/preparations/preparation-card-rules';
import {
  WATER_UNIT_KEYS,
  WaterAmount,
  WaterWords,
} from '../../../stores/waters/water-card-rules';

/**
 * The words of the water screens in the language of the app: values with
 * their units as shown and as said, brews and the last use. Reading the
 * language, a computed value that uses it follows a change of the language.
 */
@Service()
export class WaterWording {
  private readonly translate = inject(TranslateService);
  public readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );

  public t(key: string, params?: Record<string, unknown>): string {
    this.language();
    return this.translate.instant(key, params) as string;
  }

  public number(value: number): string {
    return numberText(value, this.language(), { max: 2 });
  }

  /** The short name of a unit: "ppm", "mg/L", "°dH"; dissolved solids are ppm. */
  public unit(unit: string): string {
    return unit === 'TDS' || unit === 'PPM'
      ? this.t('WATER_UNIT_PPM_SHORT')
      : this.t(`WATER_SECTION.WATER.WATER_UNIT.${unit}`);
  }

  /** "150 ppm", or "150" without a known unit. */
  public amount(amount: WaterAmount): string {
    const value = this.number(amount.value);
    return amount.unit ? `${value}\u00a0${this.unit(amount.unit)}` : value;
  }

  /** "150 parts per million as calcium carbonate", as a screen reader says it. */
  public amountSaid(amount: WaterAmount): string {
    const value = this.number(amount.value);
    return amount.unit
      ? `${value} ${this.t(`WATER_UNIT_SAY_${amount.unit}`)}`
      : value;
  }

  /**
   * "Minerals · mg/L", said "Minerals in milligrams per litre", with the unit
   * all minerals share (V4 K3); "Minerals" while it is unknown or differs.
   */
  public mineralsTitle(unit: string | undefined): {
    shown: string;
    said: string;
  } {
    const title = this.t('WATER_MINERALS');
    return unit !== undefined && WATER_UNIT_KEYS.includes(unit)
      ? {
          shown: `${title}\u00a0· ${this.unit(unit)}`,
          said: this.t('WATER_MINERALS_IN', {
            unit: this.t(`WATER_UNIT_SAY_${unit}`),
          }),
        }
      : { shown: title, said: title };
  }

  /** "13 brews". */
  public brews(count: number): string {
    const text = countKey('PREPARATION_LIST_BREWS', count, this.language());
    return this.t(text.key, {
      count: numberText(count, this.language(), { max: 0 }),
    });
  }

  /** The parts of the line below a name, as shown (V5 3.2). */
  public shown(): WaterWords {
    return {
      gh: this.t('WATER_GH_SHORT'),
      kh: this.t('WATER_KH_SHORT'),
      amount: (value, unit) => this.amount({ value, unit }),
      unit: (unit) => this.unit(unit),
      brews: (count) => this.brews(count),
      shareUnit: true,
    };
  }

  /** The same parts in words, for a screen reader. */
  public said(): WaterWords {
    return {
      gh: this.t('WATER_SECTION.WATER.GENERAL_HARDNESS'),
      kh: this.t('WATER_SECTION.WATER.TOTAL_ALKALINITY'),
      amount: (value, unit) => this.amountSaid({ value, unit }),
      unit: (unit) => this.t(`WATER_UNIT_SAY_${unit}`),
      brews: (count) => this.brews(count),
      shareUnit: false,
    };
  }

  /** When the water was last used, as shown and as said; undefined without a brew. */
  public lastUsed(
    lastBrew: Record<string, unknown> | undefined,
  ): { readonly shown: string; readonly said: string } | undefined {
    if (!lastBrew) {
      return undefined;
    }
    const config = field(lastBrew, 'config', null) as {
      unix_timestamp?: number;
    } | null;
    const at = config?.unix_timestamp ?? -1;
    const formats = {
      date: this.t('PREPARATION_LIST_DATE'),
      withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
    };
    const say = (key: string) => this.t(key);
    const shown = preparationLastUsed(at, say, formats);
    const said = preparationLastUsed(at, say, spokenFormats(formats));
    return shown && said ? { shown, said } : undefined;
  }
}
