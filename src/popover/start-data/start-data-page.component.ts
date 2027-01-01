import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkCircleOutline, checkmarkOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { openSupportMail, supportMailUrl } from '../../app/info/app-version';
import {
  STATE_KEYS,
  STEP_KEYS,
} from '../../app/profile/data/import-sheet.component';
import { windowSizes } from '../../classes/angular/window-size';
import { ButtonHintComponent } from '../../components/ui/button-hint/button-hint.component';
import { NARROW_SCREEN } from '../../components/ui/cell-grid/cell-grid-layout';
import { largeTextOf } from '../../components/ui/cell-grid/large-text';
import { footFlowsOf } from '../../components/ui/page-foot/page-foot';
import {
  StepListComponent,
  StepRow,
} from '../../components/ui/step-list/step-list.component';
import { AppNumberPipe } from '../../pipes/app-number';
import { focusAfterRender } from '../../services/a11y/focus-when-shown';
import { nameDialogAfterTitle } from '../../services/a11y/overlay-stack-a11y.service';
import { appLanguage } from '../../services/i18n/app-language';
import { UIAlert } from '../../services/uiAlert';
import { UILog } from '../../services/uiLog';
import { languageTag } from '../../stores/core/number-text';
import { stepStates } from '../../stores/settings/import-sheet-rules';
import {
  BackupDate,
  EntryCounts,
  START_COUNTED,
  StartAnswer,
} from '../../stores/settings/start-data-rules';
import type { StartPageFlow } from './start-page';

/** "12.12.2026, 08:14" in the language of the app. */
function startTimeText(time: number, language: string): string {
  return new Intl.DateTimeFormat(languageTag(language), {
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
  }).format(time);
}

/** The collections with their numbers, in the order the start lists them. */
function countRows(
  counts: EntryCounts,
): readonly { readonly labelKey: string; readonly count: number }[] {
  return START_COUNTED.map(({ collection, labelKey }) => ({
    labelKey,
    count: counts[collection],
  }));
}

/**
 * The page of the start that StartPage shows: what the start found, the
 * steps of an import it runs and how that ended. Every view has one h1,
 * which takes the focus when the view changes. Hardware back does nothing:
 * each view asks for a choice.
 */
@Component({
  selector: 'app-start-data-page',
  templateUrl: './start-data-page.component.html',
  styleUrl: './start-data-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-large]': 'large()' },
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    AppNumberPipe,
    ButtonHintComponent,
    StepListComponent,
    IonContent,
    IonFooter,
    IonButton,
    IonIcon,
    IonList,
    IonItem,
    IonLabel,
  ],
})
export class StartDataPageComponent {
  private readonly uiAlert = inject(UIAlert);
  private readonly uiLog = inject(UILog);
  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly language = appLanguage();

  public readonly flow = input.required<StartPageFlow>();
  protected readonly view = computed(() => this.flow().view());
  /** Only on iOS the Files app shows the folder of the app, with photos and graphs. */
  protected readonly rescueHintKey = inject(Platform).is('ios')
    ? 'START_DATA.RESCUE_HINT_IOS'
    : 'START_DATA.RESCUE_HINT';
  private readonly foot = viewChild<ElementRef<HTMLElement>>('foot');
  /** Import and keep in a fixed foot, from 200 % after the comparison. */
  protected readonly footFlows = footFlowsOf(
    () => this.foot()?.nativeElement,
    true,
  );
  protected readonly large = largeTextOf(() => this.host);
  private readonly windowSize = windowSizes();
  /** What import and keep do, above the foot on a 320 pt phone or at large text. */
  protected readonly hintsAbove = computed(() => {
    this.windowSize();
    return window.innerWidth < NARROW_SCREEN || this.large();
  });

  /** The line below the title of the comparison. */
  protected readonly backupDate = computed(() => {
    const view = this.view();
    return view?.kind === 'loss' ? this.dateLine(view.date) : undefined;
  });

  /** The backup a new database starts with. */
  protected readonly renewal = computed(() => {
    const view = this.view();
    return view?.kind === 'renew' && view.backup
      ? {
          date: this.dateLine(view.backup.date)?.date,
          rows: countRows(view.backup.counts),
        }
      : undefined;
  });

  protected readonly steps = computed((): StepRow[] => {
    const view = this.view();
    if (view?.kind !== 'running') {
      return [];
    }
    const states = stepStates(view.steps, view.current);
    return view.steps.map((step, index) => ({
      key: STEP_KEYS[step],
      state: states[index],
      stateKey: STATE_KEYS[states[index]],
    }));
  });

  /** What the device holds after the import, and as of when. */
  protected readonly result = computed(() => {
    const view = this.view();
    if (view?.kind !== 'done') {
      return undefined;
    }
    return {
      asOf:
        view.asOf === undefined
          ? undefined
          : startTimeText(view.asOf, this.language()),
      rows: countRows(view.counts),
    };
  });

  public constructor() {
    addIcons({ checkmarkCircleOutline, checkmarkOutline });
    const hardwareBack = inject(Platform).backButton.subscribeWithPriority(
      9999,
      () => undefined,
    );
    inject(DestroyRef).onDestroy(() => hardwareBack.unsubscribe());
    // The reader starts at the title of each view; the first one once Ionic
    // has shown the page. The modal stays open from view to view, so its
    // dialog takes the name of each new title.
    effect(() => {
      if (this.view()) {
        focusAfterRender(this.injector, () => {
          const modal = this.host.closest<HTMLElement>('ion-modal');
          if (modal) {
            nameDialogAfterTitle(modal, true);
          }
          return this.host.querySelector<HTMLElement>('h1');
        });
      }
    });
  }

  private dateLine(
    date: BackupDate,
  ): { readonly date: string; readonly older: boolean } | undefined {
    return date.kind === 'unknown'
      ? undefined
      : {
          date: startTimeText(date.time, this.language()),
          older: date.older,
        };
  }

  protected give(answer: StartAnswer): void {
    this.flow().give(answer);
  }

  protected reload(): void {
    window.location.reload();
  }

  /** The contact text, with the way to write to the support. */
  protected async contact(): Promise<void> {
    const choice = await this.uiAlert.showConfirmWithYesNoTranslation(
      'DATA_CORRUPTION_FOUND.CONTACT',
      'START_DATA.UNSURE_TITLE',
      'INFO_HELP.EMAIL_SUPPORT',
      'CLOSE',
      true,
    );
    if (choice === 'YES') {
      await openSupportMail(
        supportMailUrl(undefined),
        this.uiLog,
        this.uiAlert,
      );
    }
  }
}
