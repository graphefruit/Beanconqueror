import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonModalToken,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { flashOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { closeWhenGone } from '../../../classes/angular/close-when-gone';
import { DetailBarComponent } from '../../../components/ui/detail/detail-bar.component';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { preparationBar } from '../../../stores/preparations/preparation-action-rules';
import { machineAsked } from '../../../stores/preparations/preparation-detail-rules';
import { MachinePower } from '../../../stores/preparations/preparation-device-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { PreparationMenu } from '../preparation-menu';
import { PREPARATIONS_PATH } from './preparation-detail-link';
import { PreparationDetailViewComponent } from './preparation-detail-view.component';

/**
 * The detail of a method as a page of its own: on a phone a page in the
 * stack of the profile tab (`preparationDetailLink`), over a brew a modal,
 * both with the bar of the details (Back closes the modal). The foot has the
 * main action, Brew or Barista, none for an archived method. Once the method
 * is gone, it closes.
 */
@Component({
  selector: 'app-preparation-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    DetailBarComponent,
    PreparationDetailViewComponent,
    IonButton,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
  ],
  styleUrl: './preparation-detail.page.scss',
  template: `
    <ion-header>
      @if (preparation(); as shown) {
        <app-detail-bar
          [title]="'BREW_DATA_PREPARATION_METHOD' | translate"
          [name]="shown.name"
          [menuOpen]="menuOpen()"
          editLabel="PREPARATION_FORM_EDIT_TITLE"
          (back)="leave()"
          (edit)="act('EDIT')"
          (more)="more()"
        />
      }
    </ion-header>
    <ion-content>
      @if (preparation(); as shown) {
        <app-preparation-detail-view
          [preparation]="shown"
          [power]="power()"
          (switchOn)="switchOn()"
          (machineSettings)="machineSettings()"
          (manageTools)="act('EDIT')"
          (fields)="fields()"
        />
      }
    </ion-content>
    @if (main(); as action) {
      <ion-footer class="ion-no-border">
        <div class="foot">
          <ion-button
            class="bq-primary"
            color="accent"
            expand="block"
            (click)="act(action.role)"
          >
            <ion-icon slot="start" [name]="action.icon" aria-hidden="true" />
            {{ action.translationKey | translate }}
          </ion-button>
        </div>
      </ion-footer>
    }
  `,
})
export class PreparationDetailPage {
  private readonly preparationStore = inject(PreparationStore);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly menu = inject(PreparationMenu);
  private readonly navController = inject(NavController);
  private readonly route = inject(ActivatedRoute, { optional: true });
  // Not `modal`: Ionic reserves that name on a component shown in a modal.
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly destroyed = signal(false);

  public static readonly COMPONENT_ID = 'preparation-detail';

  /** The method shown; a page takes it from its route. */
  public readonly uuid = input<string | undefined>(undefined);

  protected readonly inModal = !!this.hostModal;
  protected readonly menuOpen = signal(false);
  protected readonly power = signal<MachinePower>('checking');
  private readonly routeUuid =
    this.route?.snapshot.paramMap.get('uuid') ?? undefined;
  protected readonly preparation = computed(() => {
    const uuid = this.uuid() ?? this.routeUuid;
    return this.preparationStore
      .entries()
      .find((entry) => entry.config.uuid === uuid);
  });
  /** Brew or Barista; an archived method is brought back in the menu. */
  protected readonly main = computed(() => {
    const preparation = this.preparation();
    return preparation && !preparation.finished
      ? preparationBar(preparation)[1]
      : undefined;
  });
  private readonly asked = computed(() => {
    const preparation = this.preparation();
    return preparation ? machineAsked(preparation) : undefined;
  });
  private leaving = false;
  /** Only the answer to the newest question is shown. */
  private question = 0;

  public constructor() {
    addIcons({ flashOutline });
    inject(DestroyRef).onDestroy(() => this.destroyed.set(true));
    closeWhenGone(this.preparation, () => this.leave());
    // The state of the machine is asked once the method is known, and
    // again when its machine changes.
    effect(() => {
      if (this.asked()) {
        untracked(() => void this.readPower());
      }
    });
  }

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      PREPARATION_TRACKING.TITLE,
      PREPARATION_TRACKING.ACTIONS.DETAIL,
    );
  }

  protected async act(role: string): Promise<void> {
    await this.run(role);
  }

  protected async more(): Promise<void> {
    const preparation = this.preparation();
    if (!preparation) {
      return;
    }
    this.menuOpen.set(true);
    const role = await this.menu.pick(preparation, true);
    this.menuOpen.set(false);
    await this.run(role);
  }

  protected async switchOn(): Promise<void> {
    const preparation = this.preparation();
    if (preparation) {
      await this.menu.switchPower(preparation, 'on');
      await this.readPower();
    }
  }

  protected async machineSettings(): Promise<void> {
    const preparation = this.preparation();
    if (!preparation) {
      return;
    }
    await this.menu.machineSettings(preparation, this.inModal);
  }

  protected async fields(): Promise<void> {
    const preparation = this.preparation();
    if (preparation) {
      await this.uiPreparationHelper.editCustomParameters(preparation);
    }
  }

  private async run(role: string | undefined): Promise<void> {
    const preparation = this.preparation();
    if (!preparation) {
      return;
    }
    const switched = await this.menu.run(
      preparation,
      role,
      () => void this.leave(),
    );
    if (switched) {
      await this.readPower();
    }
  }

  private async readPower(): Promise<void> {
    const preparation = this.preparation();
    if (!preparation) {
      return;
    }
    const question = ++this.question;
    this.power.set('checking');
    const power = await this.menu.readPower(preparation);
    if (!this.destroyed() && question === this.question) {
      this.power.set(power);
    }
  }

  /** Once: a deleted method is both gone from the store and reported gone. */
  protected async leave(): Promise<void> {
    if (this.leaving) {
      return;
    }
    this.leaving = true;
    if (this.hostModal) {
      await this.hostModal.dismiss(undefined, 'closed');
    } else {
      await this.navController.navigateBack(PREPARATIONS_PATH);
    }
  }
}

export default PreparationDetailPage;
