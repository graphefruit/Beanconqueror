import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import moment from 'moment';

import type { IMill } from '../../../interfaces/mill/iMill';
import type { EntityChoice } from '../../../services/entity-chooser';
import { UIMillHelper } from '../../../services/uiMillHelper';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { grindUnitOf } from '../../../stores/brews/field-view-rules';
import { addedBy } from '../../../stores/core/added-entry';
import { AppClock } from '../../../stores/core/app-clock';
import { listPicture } from '../../../stores/core/list-picture';
import type { DeepReadonly } from '../../../stores/core/read-only';
import { millSpeedText } from '../../../stores/core/value-text';
import {
  burrChoices,
  burrIdOfBrew,
  burrLabel,
  type BurrChoice,
} from '../../../stores/mills/burr-rules';
import {
  grindScaleOf,
  hearGrind,
  parseGrind,
  shownGrind,
} from '../../../stores/mills/grind-scale';
import { withoutMerged } from '../../../stores/mills/merge-rules';
import {
  isLongGrind,
  millCardFacts,
  millIllustration,
  millPickSubline,
} from '../../../stores/mills/mill-card-rules';
import { millKeyOf, millOfKey } from '../../../stores/mills/mill-key';
import {
  millChoices,
  millPickSections,
  millsUsedWith,
} from '../../../stores/mills/mill-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import {
  preparationLastUsed,
  spokenName,
} from '../../../stores/preparations/preparation-card-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { EquipmentWording } from '../../equipment/equipment-wording';
import { PickSheetComponent } from '../../equipment/pick-sheet/pick-sheet.component';
import type {
  PickBlock,
  PickRow,
  PickView,
} from '../../equipment/pick-sheet/pick-view';

type Mill = DeepReadonly<IMill>;

/** The grind size set last, as shown and as heard, with the speed of the grinder then. */
interface LastGrind {
  readonly shown: string;
  /** Undefined for one that is no setting of the grinder. */
  readonly heard: string | undefined;
  readonly speed: number | undefined;
}

/**
 * The grinder of a brew: those last used with its method on top, below all others by use, each
 * with its last grind size. In the form of a brew a grinder with two active burrs or more has a
 * row for each of them; the choice is for the brew alone and leaves the installed ones in place.
 */
@Component({
  selector: 'mill-modal-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PickSheetComponent],
  template: `
    <app-pick-sheet
      [view]="view"
      [picked]="picked()"
      [add]="addNew"
      [answer]="choiceOf"
    />
  `,
})
export class MillModalSelectComponent {
  private readonly mills = inject(MillStore).entries;
  private readonly usage = inject(BrewUsageStore);
  private readonly settings = inject(SettingsStore).settings;
  private readonly today = inject(AppClock).today;
  private readonly helper = inject(UIMillHelper);
  private readonly words = inject(EquipmentWording);

  public static readonly COMPONENT_ID = 'mill-modal-select';

  public readonly selectedValues = input<readonly string[]>([]);
  public readonly showFinished = input(false);
  /** The brew form: a grinder with two active burrs or more is a row per burrs. */
  public readonly withBurrs = input(false);
  public readonly selectedBurr = input<string | undefined>(undefined);
  /** An edited brew: its burrs stay offered and chosen, even when archived. */
  public readonly keepsBurr = input(false);
  /** The brew form: the method, whose grinders are offered first. */
  public readonly preparationId = input<string | undefined>(undefined);

  /** The grinders of the brews of the method, with their last use there. */
  private readonly usedWith = computed(() => {
    const method = this.preparationId();
    return millsUsedWith(
      method ? this.usage.storedBrewsOf('method_of_preparation', method) : [],
    );
  });
  protected readonly view = computed((): PickView => {
    const { t } = this.words;
    const { recent, all, archive } = millPickSections(
      millChoices(withoutMerged(this.mills()), this.usage.byMill()),
      this.usedWith(),
      { showArchive: this.showFinished(), chosen: this.selectedValues()[0] },
    );
    const blocksOf = (choices: readonly { readonly mill: Mill }[]) =>
      choices.map(({ mill }) => this.blockOf(mill));
    return {
      title: t('CHOOSE_MILL'),
      recent: blocksOf(recent),
      blocks: blocksOf(all),
      archive: blocksOf(archive),
      add: t('ADD_MILL'),
      search: t('MILL_SEARCH'),
      nothing: (query) => t('MILL_SEARCH_NONE', { query }),
    };
  });
  /** The row of the burrs of the brew, else of the installed ones, else of the grinder. */
  protected readonly picked = computed(() => {
    const [uuid = ''] = this.selectedValues();
    const mill = this.mills().find(({ config }) => config.uuid === uuid);
    const burrs = mill ? this.burrsOf(mill) : [];
    const wanted = (mill && this.keptBurr(mill)) ?? this.selectedBurr();
    const burr =
      burrs.find((row) => row.burr === wanted) ??
      burrs.find((row) => row.installed) ??
      burrs[0];
    return millKeyOf(uuid, burr?.burr);
  });

  protected readonly addNew = async (): Promise<string | undefined> => {
    const added = await addedBy(this.mills, () => this.helper.addMill());
    return added && millKeyOf(added.config.uuid);
  };

  protected readonly choiceOf = (key: string): EntityChoice => {
    const { mill, mill_burr } = millOfKey(key);
    return { uuids: [mill], burr: mill_burr };
  };

  private keptBurr(mill: Mill): string | undefined {
    return this.keepsBurr() && this.selectedValues()[0] === mill.config.uuid
      ? burrIdOfBrew(mill, { mill_burr: this.selectedBurr() })
      : undefined;
  }

  private burrsOf(mill: Mill): readonly BurrChoice[] {
    return this.withBurrs()
      ? burrChoices(
          mill,
          this.usage.storedBrewsOf('mill', mill.config.uuid),
          this.keptBurr(mill),
        )
      : [];
  }

  private blockOf(mill: Mill): PickBlock {
    const { t, language } = this.words;
    const { uuid } = mill.config;
    const { name } = mill;
    const facts = millCardFacts(
      mill,
      this.usage.byMill().get(uuid),
      () => this.usage.storedBrewsOf('mill', uuid),
      language(),
    );
    const picture = listPicture({ icon: millIllustration(facts.kind) }, mill);
    const when = this.lastUse(facts.lastAt);
    const about = [
      millPickSubline(mill, facts.brews, t, (brews) => this.words.brews(brews)),
      ...(when ? [t('PREPARATION_DETAIL_LAST', { when })] : []),
      ...(mill.finished === true && !this.showFinished()
        ? [t('TAB_ARCHIVE')]
        : []),
    ];
    const burrs = this.burrsOf(mill);
    if (burrs.length > 0) {
      return {
        head: { name, picture, note: about.join(' · ') },
        rows: burrs.map((burr) => this.burrRow(mill, burr)),
      };
    }
    const { lastGrind = '', lastGrindHeard: heard, lastSpeed } = facts;
    const grind = {
      shown: lastGrind,
      heard: heard && t(heard.key, heard.params),
      speed: lastSpeed,
    };
    return {
      rows: [
        this.rowOf(
          { key: millKeyOf(uuid), name, picture, notes: about },
          [name, ...about],
          mill,
          grind,
        ),
      ],
    };
  }

  private burrRow(mill: Mill, burr: BurrChoice): PickRow {
    const { t, language } = this.words;
    const scale = grindScaleOf(mill);
    const value = parseGrind(burr.lastGrind, scale);
    const heard =
      value === undefined ? undefined : hearGrind(value, scale, language());
    const notes = [
      ...(burr.brews > 0 ? [this.words.brews(burr.brews)] : []),
      ...(burr.archived ? [t('TAB_ARCHIVE')] : []),
    ];
    const mark = burr.installed ? t('MILL_BURR_INSTALLED') : undefined;
    return this.rowOf(
      {
        key: millKeyOf(mill.config.uuid, burr.burr),
        name: burr.name,
        notes,
        ...(mark && { mark }),
      },
      [burrLabel(mill.name, burr.name), ...notes, mark],
      mill,
      {
        shown: shownGrind(burr.lastGrind, scale, language()),
        heard: heard && t(heard.key, heard.params),
        speed: burr.lastSpeed,
      },
    );
  }

  /** The row with its last grind size at the end, or in a line of its own where that is long. */
  private rowOf(
    row: PickRow,
    said: readonly (string | undefined)[],
    mill: Mill,
    { shown, heard, speed }: LastGrind,
  ): PickRow {
    const { t, language } = this.words;
    const turning = millSpeedText(speed ?? 0, language(), t);
    const spoken = spokenName([
      ...said,
      shown && t('MILL_DETAIL_LAST', { grind: heard ?? shown }),
      shown && turning?.spoken,
    ]);
    if (!shown) {
      return { ...row, said: spoken };
    }
    if (isLongGrind(shown)) {
      const last = t('EQUIPMENT_CHOICE_LAST_GRIND', { grind: shown });
      return {
        ...row,
        notes: [...row.notes, last, ...(turning ? [turning.shown] : [])],
        said: spoken,
      };
    }
    const grindScale = grindScaleOf(mill);
    const unit = heard && grindUnitOf(shown, { t, grindScale });
    return {
      ...row,
      end: {
        label: t('BREW_GRIND.LAST'),
        value: { number: shown, unit: unit ?? '' },
        ...(turning && { note: turning.shown }),
      },
      said: spoken,
    };
  }

  private lastUse(at: number | undefined): string | undefined {
    const format = this.settings().date_format;
    return preparationLastUsed(
      at,
      this.words.t,
      { date: format, withYear: format },
      moment(this.today()),
    );
  }
}
