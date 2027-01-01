import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  copyOutline,
  ellipsisHorizontal,
  optionsOutline,
  shareOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { closeWhenGone } from '../../classes/angular/close-when-gone';
import { storedOrReported } from '../../classes/storedOrReported';
import {
  ActionsPopoverComponent,
  popoverAction,
} from '../../components/actions-popover/actions-popover.component';
import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
import { DetailGroupComponent } from '../../components/ui/detail/detail-group.component';
import { OpenRowComponent } from '../../components/ui/open-row/open-row.component';
import { SaveLineComponent } from '../../components/ui/save-line/save-line.component';
import { Sentence } from '../../interfaces/i18n/sentence';
import { appLanguage } from '../../services/i18n/app-language';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIToast } from '../../services/uiToast';
import { numberText } from '../../stores/core/number-text';
import { ownProfileRecipe } from '../../stores/sanremo/own-profile-rules';
import {
  SANREMO_MAX_STAGES,
  SanremoProfileStage,
} from '../../stores/sanremo/profile-codec';
import {
  addStage,
  editBounds,
  PROFILE_FIELD_BOUNDS,
  profileFieldValue,
  removeStage,
  SanremoProfileField,
  withProfileField,
  withStage,
} from '../../stores/sanremo/profile-edit-rules';
import {
  builtinPlacements,
  shippedCeilingLoweredFrom,
  shippedRecipe,
} from '../../stores/sanremo/profile-list-rules';
import { SanremoRecipe } from '../../stores/sanremo/profile-share';
import {
  fieldText,
  slotName,
  stageLine,
  stageTitle,
} from '../../stores/sanremo/profile-text-rules';
import { SanremoLibraryStore } from '../../stores/sanremo/sanremo-library.store';
import {
  SanremoMachine,
  SanremoMachines,
} from '../../stores/sanremo/sanremo-machines.service';
import { SanremoProfileCommands } from '../../stores/sanremo/sanremo-profile-commands';
import { SanremoProfileStore } from '../../stores/sanremo/sanremo-profile.store';
import {
  machineSlots,
  profilePlacements,
  SanremoSlotRecord,
} from '../../stores/sanremo/slot-journal-rules';
import { machineWay } from '../preparation/machine/machine-way';
import { sanremoProfilePath, sanremoProfilesPath } from './sanremo-paths';
import { SrConfirmSheetComponent } from './sr-confirm-sheet.component';
import { SrProfileCurveComponent } from './sr-profile-curve.component';
import { SrShareSheetComponent } from './sr-share-sheet.component';
import { openSrSheet, SR_APPLY, SR_DELETE } from './sr-sheet';
import { SrStageSheetComponent } from './sr-stage-sheet.component';
import { srLine, srText } from './sr-text';
import { SrUploadSheetComponent } from './sr-upload-sheet.component';
import { SrValue, SrValueSheetComponent } from './sr-value-sheet.component';

/** A value of the profile in its row. */
interface FieldRow {
  readonly field: SanremoProfileField | 'name';
  readonly label: string;
  readonly value: Sentence;
  /** The value in plain words, as it is read. */
  readonly text: string;
  readonly hint: string;
}

const FIELDS: readonly {
  readonly field: SanremoProfileField;
  readonly label: string;
  readonly unit: string;
  readonly unitName: string;
  readonly canSwitchOff: boolean;
}[] = [
  {
    field: 'maxVolume',
    label: 'SANREMO_PROFILE_STOP_VOLUME',
    unit: 'ml',
    unitName: 'SANREMO_PROFILE_UNIT_ML_SAID',
    canSwitchOff: true,
  },
  {
    field: 'maxTime',
    label: 'SANREMO_PROFILE_MAX_TIME',
    unit: 's',
    unitName: 'SANREMO_PROFILE_UNIT_S_SAID',
    canSwitchOff: true,
  },
  {
    field: 'pmax',
    label: 'SANREMO_PROFILE_CEILING',
    unit: 'bar',
    unitName: 'SANREMO_PROFILE_UNIT_BAR_SAID',
    canSwitchOff: false,
  },
  {
    field: 'finalWeight',
    label: 'SANREMO_PROFILE_FINAL_WEIGHT',
    unit: 'g',
    unitName: 'SANREMO_PROFILE_UNIT_G_SAID',
    canSwitchOff: true,
  },
];

/** The name fits the link format, 32 bytes, also in other scripts. */
const NAME_MAX = 32;

const MENU_DUPLICATE = 'duplicate';
const MENU_DELETE = 'delete';

/** What the page shows: an own profile to edit, or a shipped one to read. */
interface Shown {
  readonly id: string;
  readonly recipe: SanremoRecipe;
  readonly own: boolean;
  readonly data: string;
  /** bar × 10 of a ceiling that was lowered to 9 bar. */
  readonly ceilingLoweredFrom: number | null;
  /** Slot of a built-in profile. */
  readonly builtinSlot: number | null;
}

/**
 * One profile: its preview, where it lies on the
 * machine, its values and stages. An own profile is edited here and saved
 * with each confirmed change; a shipped one is read and copied with "Save as
 * own". Loading onto the machine is offered once the custom firmware has
 * reported itself.
 */
@Component({
  selector: 'app-sanremo-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderButtonComponent,
    HeaderComponent,
    SrProfileCurveComponent,
    IonButton,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    DetailGroupComponent,
    OpenRowComponent,
    SaveLineComponent,
  ],
  styleUrls: ['./sanremo-page.scss', './sanremo-profile.page.scss'],
  templateUrl: './sanremo-profile.page.html',
})
export class SanremoProfilePage {
  private readonly translate = inject(TranslateService);
  protected readonly way = machineWay();
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly store = inject(SanremoProfileStore);
  private readonly library = inject(SanremoLibraryStore);
  private readonly commands = inject(SanremoProfileCommands);
  private readonly toast = inject(UIToast);
  private readonly alert = inject(UIAlert);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly language = appLanguage();
  protected readonly machineUuid = this.way.uuid ?? '';
  private readonly id = this.way.profile;
  private readonly machine: SanremoMachine | undefined = inject(
    SanremoMachines,
  ).use(this.machineUuid, this.destroyRef);
  protected readonly detected = computed(
    () => this.machine?.detected() ?? false,
  );
  protected readonly menuOpen = signal(false);

  private readonly own = computed(() =>
    this.store.profiles().find((p) => p.config.uuid === this.id),
  );
  /** Its data does not read; it can still be deleted. */
  protected readonly damaged = computed(() => {
    const own = this.own();
    return own !== undefined && ownProfileRecipe(own) === null;
  });

  protected readonly shown = computed<Shown | undefined>(() => {
    const own = this.own();
    if (own) {
      const recipe = ownProfileRecipe(own);
      return recipe
        ? {
            id: this.id,
            recipe,
            own: true,
            data: own.data,
            ceilingLoweredFrom: own.ceilingLoweredFrom,
            builtinSlot: null,
          }
        : undefined;
    }
    const shipped = this.library.find(this.id);
    if (!shipped) {
      return undefined;
    }
    return {
      id: this.id,
      recipe: shippedRecipe(shipped),
      own: false,
      data: '',
      ceilingLoweredFrom: shippedCeilingLoweredFrom(shipped),
      builtinSlot:
        shipped.group === 'builtin'
          ? this.library.builtins().indexOf(shipped)
          : null,
    };
  });

  private readonly slots = computed(() =>
    machineSlots(
      this.store.slots() as readonly SanremoSlotRecord[],
      this.machineUuid,
    ),
  );

  /** "Auf der Maschine: P1 · Platz 1" with "seit dem Laden geändert". */
  protected readonly placement = computed(() => {
    const shown = this.shown();
    if (!shown) {
      return null;
    }
    const placed =
      shown.builtinSlot === null
        ? profilePlacements(this.slots(), shown.id, shown.data)
        : builtinPlacements(shown.builtinSlot, this.slots());
    if (placed.length === 0) {
      return null;
    }
    const where = placed
      .map(({ slot }) => srText(this.translate, slotName(slot)))
      .join(', ');
    return {
      where: this.translate.instant('SANREMO_PROFILE_ON_MACHINE', {
        where,
      }) as string,
      changed: placed.some(({ changed }) => changed),
    };
  });

  protected readonly fields = computed(() => {
    const shown = this.shown();
    if (!shown) {
      return [];
    }
    const { profile } = shown.recipe;
    const rows: FieldRow[] = [
      {
        field: 'name',
        label: this.translate.instant('SANREMO_PROFILE_NAME') as string,
        value: shown.recipe.name,
        text: shown.recipe.name,
        hint: '',
      },
      ...FIELDS.map(({ field, label, unit }) => {
        const shownValue = fieldText(profile, field, this.language());
        const isLowered = field === 'pmax' && shown.ceilingLoweredFrom !== null;
        let text = srText(this.translate, shownValue);
        if (isLowered) {
          text = this.translate.instant('SANREMO_PROFILE_CEILING_LOWERED', {
            from: numberText(shown.ceilingLoweredFrom / 10, this.language(), {
              max: 1,
            }),
          }) as string;
        }
        // What a dot parts from the number goes below the name, where it is about this profile.
        const [word, ...more] = text.split(' · ');
        const number = shownValue.params?.['value'];
        return {
          field,
          label: this.translate.instant(label) as string,
          value: typeof number === 'string' ? [{ number, unit }] : word,
          text,
          hint: field === 'pmax' && !isLowered ? '' : more.join(' · '),
        };
      }),
    ];
    return rows.map((row) => ({ ...row, said: `${row.label}, ${row.text}` }));
  });

  protected readonly stages = computed(() => {
    const profile = this.shown()?.recipe.profile;
    if (!profile) {
      return [];
    }
    return profile.stages.map((stage, index) => {
      const title = stageTitle(stage, index, this.language());
      const line = srLine(
        this.translate,
        stageLine(
          stage,
          index,
          index === profile.stages.length - 1,
          this.language(),
        ),
      );
      return {
        index,
        title: srText(this.translate, title.shown),
        line,
        said: `${srText(this.translate, title.said)}, ${line}`,
      };
    });
  });

  protected readonly stageCount = computed(
    () =>
      this.translate.instant('SANREMO_PROFILE_STAGE_COUNT', {
        count: this.stages().length,
        max: SANREMO_MAX_STAGES,
      }) as string,
  );
  protected readonly canAddStage = computed(
    () => this.stages().length < SANREMO_MAX_STAGES,
  );
  protected readonly moreSaid = computed(
    () =>
      this.translate.instant('A11Y.OPTIONS_FOR', {
        name: this.own()?.name ?? '',
      }) as string,
  );

  public constructor() {
    addIcons({
      copyOutline,
      ellipsisHorizontal,
      optionsOutline,
      shareOutline,
      trashOutline,
    });
    // Deleted, here or by Undo elsewhere: nothing is left to show.
    closeWhenGone(
      () => this.shown() || this.damaged(),
      () => this.back(),
    );
  }

  /** To the list of profiles, also when the page was opened from elsewhere. */
  protected back(): void {
    void this.way.back(sanremoProfilesPath(this.machineUuid));
  }

  private save(recipe: SanremoRecipe): Promise<boolean> {
    return storedOrReported(this.alert, () =>
      this.commands.saveRecipe(this.id, recipe),
    );
  }

  protected async editField(
    field: SanremoProfileField | 'name',
  ): Promise<void> {
    const shown = this.shown();
    if (!shown?.own) {
      return;
    }
    const { recipe } = shown;
    const spec = FIELDS.find((entry) => entry.field === field);
    const value: SrValue = spec
      ? {
          kind: 'number',
          value: profileFieldValue(recipe.profile, spec.field),
          bounds: editBounds(
            PROFILE_FIELD_BOUNDS[spec.field],
            profileFieldValue(recipe.profile, spec.field),
          ),
          unit: spec.unit,
          unitName: this.translate.instant(spec.unitName) as string,
          canSwitchOff: spec.canSwitchOff,
        }
      : { kind: 'text', value: recipe.name, maxLength: NAME_MAX };
    const title = this.translate.instant(
      spec?.label ?? 'SANREMO_PROFILE_NAME',
    ) as string;
    const { data, role } = await openSrSheet<number | string>(
      this.modalController,
      this.tablet(),
      SrValueSheetComponent,
      {
        title,
        field: value,
        note:
          field === 'pmax'
            ? (this.translate.instant('SANREMO_PROFILE_CEILING_NOTE') as string)
            : field === 'finalWeight'
              ? (this.translate.instant(
                  'SANREMO_PROFILE_WEIGHT_NOTE',
                ) as string)
              : '',
      },
      title,
    );
    if (role !== SR_APPLY || data === undefined) {
      return;
    }
    await this.save(
      typeof data === 'string'
        ? { ...recipe, name: data }
        : {
            ...recipe,
            profile: withProfileField(
              recipe.profile,
              field as SanremoProfileField,
              data,
            ),
          },
    );
  }

  protected async editStage(index: number): Promise<void> {
    const shown = this.shown();
    if (!shown?.own) {
      return;
    }
    const { recipe } = shown;
    const title = this.translate.instant('SANREMO_PROFILE_STAGE_TITLE', {
      n: index + 1,
    }) as string;
    const { data, role } = await openSrSheet<SanremoProfileStage>(
      this.modalController,
      this.tablet(),
      SrStageSheetComponent,
      {
        stage: recipe.profile.stages[index],
        index,
        count: recipe.profile.stages.length,
        language: this.language(),
      },
      title,
    );
    if (role === SR_APPLY && data) {
      await this.save({
        ...recipe,
        profile: withStage(recipe.profile, index, data),
      });
    } else if (role === SR_DELETE) {
      await this.save({
        ...recipe,
        profile: removeStage(recipe.profile, index),
      });
    }
  }

  protected async addStage(): Promise<void> {
    const shown = this.shown();
    if (!shown?.own) {
      return;
    }
    const profile = addStage(shown.recipe.profile);
    if (await this.save({ ...shown.recipe, profile })) {
      await this.editStage(profile.stages.length - 1);
    }
  }

  protected async share(): Promise<void> {
    const shown = this.shown();
    if (shown) {
      await openSrSheet(
        this.modalController,
        this.tablet(),
        SrShareSheetComponent,
        { recipe: shown.recipe },
        this.translate.instant('SANREMO_PROFILE_SHARE_TITLE') as string,
      );
    }
  }

  protected async saveAsOwn(): Promise<void> {
    const shipped = this.library.find(this.id);
    const uuid = shipped && (await this.commands.copyShipped(shipped));
    if (uuid) {
      void this.way.forward(sanremoProfilePath(this.machineUuid, uuid));
    }
  }

  protected async upload(): Promise<void> {
    const shown = this.shown();
    if (!shown?.own || !this.machine) {
      return;
    }
    await openSrSheet(
      this.modalController,
      this.tablet(),
      SrUploadSheetComponent,
      {
        machineUuid: this.machineUuid,
        machine: this.machine,
        profileId: shown.id,
        name: shown.recipe.name,
        profile: shown.recipe.profile,
        data: shown.data,
      },
      this.translate.instant('SANREMO_PROFILE_UPLOAD_TITLE') as string,
    );
  }

  protected async more(event: MouseEvent): Promise<void> {
    this.menuOpen.set(true);
    const role = await ActionsPopoverComponent.pick(this.modalController, {
      id: 'sanremo-profile-actions',
      openedBy: event,
      items: [
        // A damaged profile has nothing to copy.
        ...(this.damaged()
          ? []
          : [
              popoverAction({
                role: MENU_DUPLICATE,
                translationKey: 'SANREMO_PROFILE_DUPLICATE',
                icon: 'copy-outline',
              }),
            ]),
        popoverAction({
          role: MENU_DELETE,
          translationKey: 'DELETE',
          icon: 'trash-outline',
        }),
      ],
      breakpoints: [0, 0.5, 1],
      initialBreakpoint: 0.5,
    });
    this.menuOpen.set(false);
    if (role === MENU_DUPLICATE) {
      const uuid = await this.commands.duplicate(this.id);
      if (uuid) {
        void this.way.forward(sanremoProfilePath(this.machineUuid, uuid));
      }
    } else if (role === MENU_DELETE) {
      await this.remove();
    }
  }

  /** Asked first; Undo brings it back under its uuid, so its slots still know it. */
  private async remove(): Promise<void> {
    const name = this.own()?.name ?? '';
    const confirmed = await SrConfirmSheetComponent.ask(
      this.modalController,
      this.tablet(),
      {
        title: this.translate.instant('SANREMO_PROFILE_DELETE_TITLE', {
          name,
        }) as string,
        text: this.translate.instant('SANREMO_PROFILE_DELETE_TEXT') as string,
        confirm: this.translate.instant('DELETE') as string,
      },
    );
    if (!confirmed) {
      return;
    }
    const removed = await this.commands.remove(this.id);
    if (
      removed &&
      (await this.toast.showUndoToast('SANREMO_PROFILE_DELETED', { name }))
    ) {
      await this.commands.restore(removed);
    }
  }
}

export default SanremoProfilePage;
