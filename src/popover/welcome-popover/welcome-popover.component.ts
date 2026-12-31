import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonToolbar,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { focusControl } from '../../app/settings/group/focus-setting';
import { storedOrReported } from '../../classes/storedOrReported';
import { ButtonHintComponent } from '../../components/ui/button-hint/button-hint.component';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../services/uiAlert';
import { UIBeanHelper } from '../../services/uiBeanHelper';
import { UIMillHelper } from '../../services/uiMillHelper';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { SettingsCommands } from '../../stores/settings/settings-commands';
import { LoadBackupSheetComponent } from './load-backup-sheet.component';

export const WELCOME_POPOVER_ID = 'welcome-popover';

/** The words of a step of "Set up". */
interface SetupStep {
  readonly title: string;
  readonly text: string;
  readonly add: string;
}

const SETUP: readonly SetupStep[] = [
  {
    title: 'WELCOME_PAGE_BEAN_HEADLINE',
    text: 'WELCOME_PAGE_BEAN_DESCRIPTION',
    add: 'WELCOME_PAGE_BEAN_ADD',
  },
  {
    title: 'WELCOME_PAGE_PREPARATION_HEADLINE',
    text: 'WELCOME_PAGE_PREPARATION_DESCRIPTION',
    add: 'WELCOME_PAGE_PREPARATION_ADD',
  },
  {
    title: 'WELCOME_PAGE_MILL_HEADLINE',
    text: 'WELCOME_PAGE_MILL_DESCRIPTION',
    add: 'WELCOME_PAGE_MILL_ADD',
  },
];

/**
 * The welcome of a new installation, after the analytics question: set up
 * bean, preparation and grinder one after the other, load a backup, or look
 * around first. Each way closes it for good; a backup that was not loaded
 * leads back to it.
 */
@Component({
  selector: 'app-welcome',
  templateUrl: './welcome-popover.component.html',
  styleUrl: './welcome-popover.component.scss',
  imports: [
    TranslatePipe,
    ButtonHintComponent,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonContent,
    IonButton,
    IonIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
})
export class WelcomePopoverComponent {
  private readonly modalController = inject(ModalController);
  private readonly settingsCommands = inject(SettingsCommands);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly uiMillHelper = inject(UIMillHelper);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly tabletLayout = inject(TabletLayoutService);
  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The index of the step of "Set up" shown, -1 for the welcome itself. */
  protected readonly step = signal(-1);
  protected readonly setup = computed(() => SETUP[this.step()]);
  protected readonly count = SETUP.length;
  /** Locks the buttons while a form, the sheet or the closing runs. */
  protected readonly busy = signal(false);

  public constructor() {
    addIcons({ chevronBackOutline });
    // Hardware back never closes the welcome: in "Set up" it goes one step
    // back, unless a form or the sheet lies on top.
    const hardwareBack = inject(Platform).backButton.subscribeWithPriority(
      9999,
      () => void this.hardwareBack(),
    );
    inject(DestroyRef).onDestroy(() => hardwareBack.unsubscribe());
    // The reader starts at the title once Ionic has shown the page; a focus
    // before would be lost.
    afterNextRender(
      () => {
        const modal = this.host.closest('ion-modal');
        const focus = () => this.focus('h1');
        if (modal) {
          modal.addEventListener('ionModalDidPresent', focus, { once: true });
        } else {
          focus();
        }
      },
      { injector: this.injector },
    );
  }

  protected startSetup(): void {
    this.show(0, 'h1');
  }

  protected back(): void {
    const step = this.step();
    this.show(step - 1, step === 0 ? '.setup' : 'h1');
  }

  /** Opens the form of the step; closed with or without saving, it leads on. */
  protected async add(): Promise<void> {
    const step = this.step();
    await this.whileBusy(() =>
      step === 0
        ? this.uiBeanHelper.addBean(true)
        : step === 1
          ? this.uiPreparationHelper.addPreparation(true)
          : this.uiMillHelper.addMill(true),
    );
    await this.skip();
  }

  /** Leads on to the next step, after the last one to Home. */
  protected async skip(): Promise<void> {
    if (this.step() < this.count - 1) {
      this.show(this.step() + 1, 'h1');
    } else {
      await this.finish();
    }
  }

  protected async loadBackup(): Promise<void> {
    let imported = false;
    await this.whileBusy(async () => {
      imported = await LoadBackupSheetComponent.open(
        this.modalController,
        this.tabletLayout.tablet(),
      );
    });
    if (imported) {
      await this.finish();
    } else {
      this.focus('.load');
    }
  }

  /** Closes also when it was not saved; the welcome then shows again. */
  protected async finish(): Promise<void> {
    await this.whileBusy(() =>
      storedOrReported(this.uiAlert, () =>
        this.settingsCommands.change({ welcome_page_showed: true }),
      ),
    );
    void this.modalController.dismiss(
      { dismissed: true },
      undefined,
      WELCOME_POPOVER_ID,
    );
  }

  private async whileBusy(work: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    try {
      await work();
    } finally {
      this.busy.set(false);
    }
  }

  private async hardwareBack(): Promise<void> {
    const top = await this.modalController.getTop();
    if (
      this.step() >= 0 &&
      !this.busy() &&
      top === this.host.closest('ion-modal')
    ) {
      this.back();
    }
  }

  /** The button that led on is gone; the focus goes to `selector`. */
  private show(step: number, selector: string): void {
    this.step.set(step);
    afterNextRender(() => this.focus(selector), { injector: this.injector });
  }

  /** The heading itself, a button once Ionic has rendered it. */
  private focus(selector: string): void {
    const target = this.host.querySelector<HTMLElement>(selector);
    if (target?.matches('h1')) {
      target.focus({ preventScroll: true });
    } else if (target) {
      void focusControl(target);
    }
  }
}
