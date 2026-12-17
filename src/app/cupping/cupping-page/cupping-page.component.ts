import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronForwardOutline,
  closeOutline,
  informationCircleOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { appTextScale } from '../../../classes/angular/text-scale';
import { windowSizes } from '../../../classes/angular/window-size';
import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderButtonComponent } from '../../../components/header/header-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import { CuppingNetComponent } from '../../../components/ui/cupping-net/cupping-net.component';
import { FlavorListComponent } from '../../../components/ui/flavor-list/flavor-list.component';
import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { StepperComponent } from '../../../components/ui/stepper/stepper.component';
import { TooltipDirective } from '../../../directive/tooltip.directive';
import { IFlavor } from '../../../interfaces/flavor/iFlavor';
import { injectDiscardGuard } from '../../../services/discardGuard/discard-guard';
import { appLanguage } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewCommands } from '../../../stores/brews/brew-commands';
import { BrewListStore } from '../../../stores/brews/brew-list.store';
import { numberText } from '../../../stores/core/number-text';
import {
  CUPPING_FEATURES,
  CUPPING_MAX,
  CUPPING_START,
  CUPPING_STEP,
  CUPPING_VALUES,
  cuppingChanged,
  cuppingRated,
  cuppingSetCount,
  CuppingValue,
  cuppingWork,
  cuppingWorkScore,
  mergedCupping,
  StoredCupping,
} from '../../../stores/cupping/cupping-rules';
import { announceStep } from '../../settings/group/open-choice';
import { CuppingFlavorSheetComponent } from '../cupping-flavor-sheet/cupping-flavor-sheet.component';
import { cuppingBig, lastWordApart, shownFlavors } from '../cupping-texts';
import { CuppingViewSheetComponent } from '../cupping-view-sheet/cupping-view-sheet.component';

/** Whose cupping the page edits. */
export interface CuppingTarget {
  readonly kind: 'brew' | 'bean';
  readonly uuid: string;
  /** What is cupped, one line: "Kiambu AA · V60" or "Kiambu AA · Bean". */
  readonly context: string;
}

const EMPTY_FLAVOR: IFlavor = { predefined_flavors: {}, custom_flavors: [] };
const EMPTY_STORED: StoredCupping = {
  cupping: undefined,
  flavor: EMPTY_FLAVOR,
};

function sameFlavor(a: IFlavor, b: IFlavor): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The cupping of a brew or a bean on one page: its aromas, the sheet of
 * eleven values with the score, and the note. A value is set with − and +
 * by half a point or typed in its field; a feature not set shows "–" and
 * counts as not set, not as 0. Values the page did not touch are saved as
 * stored. Leaving with changes asks first.
 */
@Component({
  selector: 'app-cupping-page',
  templateUrl: './cupping-page.component.html',
  styleUrl: './cupping-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonHeader,
    IonContent,
    IonButton,
    IonIcon,
    HeaderComponent,
    HeaderButtonComponent,
    StepperComponent,
    TooltipDirective,
    CuppingNetComponent,
    FlavorListComponent,
  ],
})
export class CuppingPageComponent {
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiToast = inject(UIToast);
  private readonly brewCommands = inject(BrewCommands);
  private readonly beanCommands = inject(BeanCommands);
  private readonly brewRows = inject(BrewListStore).rows;
  private readonly beans = inject(BeanStore).byUuid;
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly announce = announceStep();
  protected readonly language = appLanguage();

  public static readonly COMPONENT_ID = 'cupping-page';

  public readonly target = input.required<CuppingTarget>();

  protected readonly tablet = this.tabletLayout.tablet;
  private readonly textScale = appTextScale();
  /** Large text: no small net, every stepper below its name. */
  private readonly windowSize = windowSizes();
  protected readonly big = computed(() => {
    this.windowSize();
    return cuppingBig(this.textScale(), window.innerWidth);
  });
  protected readonly max = CUPPING_MAX;
  protected readonly step = CUPPING_STEP;

  /**
   * The cupping and aromas as stored when the page opened. Read once: a
   * write elsewhere meanwhile (a sync, another screen) must not replace what
   * is being typed.
   */
  private readonly stored = computed(() => {
    this.target();
    return untracked(() => this.readStored() ?? EMPTY_STORED);
  });
  private readonly start = computed(() => cuppingWork(this.stored().cupping));
  protected readonly work = linkedSignal(() => this.start());
  private readonly startFlavor = computed(
    () => this.stored().flavor as IFlavor,
  );
  protected readonly flavor = linkedSignal(() => this.startFlavor());
  private saving = false;

  protected readonly rows = CUPPING_VALUES.map((key) => {
    const label = `CUPPING_SCORE_${key.toUpperCase()}`;
    return {
      key,
      label,
      tooltip: `${label}_TOOLTIP`,
      start: key === 'cuppers_correction' ? null : CUPPING_START,
      // Typed, a feature may be 0.1; − stops at half a point.
      min: key === 'cuppers_correction' ? 0 : 0.1,
      stepMin: key === 'cuppers_correction' ? null : CUPPING_STEP,
    };
  });
  /** The names of the rows, their last word apart for the (i) after it. */
  protected readonly names = this.rows.map((row) =>
    lastWordApart(this.translate.instant(row.label) as string),
  );

  protected readonly flavors = computed(() =>
    shownFlavors(this.flavor(), this.translate),
  );
  protected readonly rated = computed(() => cuppingRated(this.work()));
  protected readonly setCount = computed(() => cuppingSetCount(this.work()));
  protected readonly score = computed(() =>
    numberText(cuppingWorkScore(this.work()), this.language(), {
      min: 1,
      max: 1,
    }),
  );
  protected readonly netValues = computed(() =>
    CUPPING_FEATURES.map((key) => this.work()[key]),
  );
  /** The score as a screen reader says it, with the features set. */
  protected readonly scoreSaid = computed((): string => {
    const key = this.rated() ? 'CUPPING.SCORE_SAID' : 'CUPPING.SCORE_NONE_SAID';
    const said: string = this.translate.instant(key, {
      score: this.score(),
      count: this.setCount(),
    });
    return said;
  });

  private readonly changed = computed(
    () =>
      cuppingChanged(this.start(), this.work()) ||
      !sameFlavor(this.startFlavor(), this.flavor()),
  );

  public readonly guard = injectDiscardGuard({
    question: 'CUPPING.DISCARD_CONFIRM',
    changed: () => {
      // A typed value counts once its field is left; Escape and back leave
      // it without a blur, so it is taken here before asking.
      this.commitTyped();
      return this.changed();
    },
    close: () =>
      this.modalController.dismiss(
        undefined,
        'cancel',
        CuppingPageComponent.COMPONENT_ID,
      ),
    saving: () => this.saving,
  });

  constructor() {
    addIcons({
      chevronForwardOutline,
      closeOutline,
      informationCircleOutline,
    });
  }

  /** Opens the page for a brew or a bean and waits until it closes. */
  public static async open(
    modalController: ModalController,
    target: CuppingTarget,
  ): Promise<void> {
    const modal = await modalController.create({
      component: CuppingPageComponent,
      id: CuppingPageComponent.COMPONENT_ID,
      componentProps: { target },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  protected value(key: CuppingValue): number | null {
    return this.work()[key];
  }

  protected setValue(key: CuppingValue, value: number | null): void {
    this.work.update((work) => ({
      ...work,
      [key]: key === 'cuppers_correction' ? (value ?? 0) : value,
    }));
  }

  protected said(message: string): void {
    this.announce(`${message}. ${this.scoreSaid()}`);
  }

  protected setNotes(event: Event): void {
    const notes = (event.target as HTMLTextAreaElement).value;
    this.work.update((work) => ({ ...work, notes }));
  }

  /** Enter in a field goes on to the next value, as the keyboard's "next". */
  protected next(event: Event, index: number): void {
    event.preventDefault();
    const fields = [
      ...this.host.nativeElement.querySelectorAll<HTMLInputElement>(
        '.feature input',
      ),
    ];
    const following = fields[index + 1];
    if (following) {
      following.focus();
      following.select();
    } else {
      // "Done" on the last value: it counts, and the focus stays.
      (event.target as HTMLInputElement).dispatchEvent(new Event('change'));
    }
  }

  /** Tapping a value marks it, so typing replaces it. */
  protected selectAll(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      event.target.select();
    }
  }

  protected async openFlavors(): Promise<void> {
    await openSheet(this.modalController, {
      component: CuppingFlavorSheetComponent,
      props: {
        flavor: this.flavor(),
        flavorChange: (flavor: IFlavor) => this.flavor.set(flavor),
      },
      tablet: this.tablet(),
      tall: true,
    });
  }

  protected async openChart(): Promise<void> {
    await openSheet(this.modalController, {
      component: CuppingViewSheetComponent,
      props: { work: this.work(), chartOnly: true },
      tablet: this.tablet(),
    });
  }

  /**
   * Stays open when it could not be saved, so nothing of it is lost. What
   * changed elsewhere since opening (a sync) is kept; a value changed in
   * both places is saved only after asking.
   */
  protected async save(): Promise<void> {
    if (this.saving) {
      return;
    }
    this.commitTyped();
    this.saving = true;
    try {
      const merged = await this.mergedOrAsked();
      if (!merged) {
        return;
      }
      const { kind, uuid } = this.target();
      const commands = kind === 'brew' ? this.brewCommands : this.beanCommands;
      const saved = await storedOrReported(this.uiAlert, () =>
        commands.setCupping(uuid, merged.cupping, merged.flavor),
      );
      if (!saved) {
        return;
      }
    } finally {
      this.saving = false;
    }
    void this.uiToast.showInfoToast('CUPPING.SAVED');
    await this.modalController.dismiss(
      undefined,
      'saved',
      CuppingPageComponent.COMPONENT_ID,
    );
  }

  /**
   * What to save onto what is stored now, or undefined when the entry is gone
   * or the user keeps the other change. A sync while it asks is merged in;
   * it asks again only when that sync changed what it asked about.
   */
  private async mergedOrAsked(): Promise<
    ReturnType<typeof mergedCupping> | undefined
  > {
    let asked = '';
    for (;;) {
      const current = this.readStored();
      if (!current) {
        await this.uiAlert.showMessage(
          'CUPPING.GONE',
          'CUPPING_BREW',
          undefined,
          true,
        );
        return undefined;
      }
      const merged = mergedCupping(
        this.stored(),
        current,
        this.work(),
        this.flavor(),
      );
      const conflicts = merged.conflicts.join('\n');
      if (conflicts === '' || conflicts === asked) {
        return merged;
      }
      if (
        (await this.uiAlert.showConfirm(
          'CUPPING.CHANGED_MEANWHILE',
          'SURE_QUESTION',
          true,
        )) !== 'YES'
      ) {
        return undefined;
      }
      asked = conflicts;
    }
  }

  /** The cupping as stored now; undefined once the entry is deleted. */
  private readStored(): StoredCupping | undefined {
    const { kind, uuid } = this.target();
    const entry =
      kind === 'brew'
        ? this.brewRows().find((row) => row.uuid === uuid)?.raw
        : this.beans().get(uuid);
    return entry
      ? {
          cupping: entry.cupping,
          flavor: entry.cupped_flavor ?? EMPTY_FLAVOR,
        }
      : undefined;
  }

  private commitTyped(): void {
    const active = document.activeElement;
    if (
      active instanceof HTMLInputElement &&
      this.host.nativeElement.contains(active)
    ) {
      active.blur();
    }
  }
}
