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
  IonBackButton,
  IonButton,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonModalToken,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, ellipsisHorizontal, flashOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { HeaderComponent } from '../../../components/header/header.component';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { preparationBar } from '../../../stores/preparations/preparation-action-rules';
import { machineAsked } from '../../../stores/preparations/preparation-detail-rules';
import { MachinePower } from '../../../stores/preparations/preparation-device-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { PreparationMenu } from '../preparation-menu';
import {
  preparationMachineLink,
  PREPARATIONS_PATH,
} from './preparation-detail-link';
import { PreparationDetailViewComponent } from './preparation-detail-view.component';

/**
 * The detail of a method as a page of its own: on a phone a page in the
 * stack of the profile tab (`preparationDetailLink`), over a brew a modal.
 * The head has Back (× in a modal), Edit and "…"; the foot the main action,
 * Brew or Barista, none for an archived method. Once the method is gone, it
 * closes.
 */
@Component({
  selector: 'app-preparation-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    PreparationDetailViewComponent,
    IonBackButton,
    IonButton,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
  ],
  styleUrl: './preparation-detail.page.scss',
  template: `
    <ion-header>
      <app-header singleLine title="">
        @if (inModal) {
          <ion-button
            header-slot="start"
            [attr.aria-label]="'CLOSE' | translate"
            (click)="leave()"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        } @else {
          <ion-back-button
            header-slot="start"
            icon="chevron-back-outline"
            text=""
            [attr.aria-label]="'PREPARATION_DETAIL_BACK' | translate"
            [defaultHref]="listPath"
          />
        }
        @if (preparation(); as shown) {
          <ng-container ngProjectAs="[header-slot=end]">
            <ion-button
              [attr.aria-label]="
                'PREPARATION_DETAIL_EDIT' | translate: { name: shown.name }
              "
              (click)="act('EDIT')"
            >
              <ion-icon
                slot="icon-only"
                name="beanconqueror-edit"
                aria-hidden="true"
              />
            </ion-button>
            <ion-button
              aria-haspopup="menu"
              [attr.aria-expanded]="menuOpen()"
              [attr.aria-label]="
                'A11Y.OPTIONS_FOR' | translate: { name: shown.name }
              "
              (click)="more($event)"
            >
              <ion-icon
                slot="icon-only"
                name="ellipsis-horizontal"
                aria-hidden="true"
              />
            </ion-button>
          </ng-container>
        }
      </app-header>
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

  protected readonly listPath = PREPARATIONS_PATH;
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
  private shown = false;
  private leaving = false;
  /** Only the answer to the newest question is shown. */
  private question = 0;

  public constructor() {
    addIcons({ closeOutline, ellipsisHorizontal, flashOutline });
    inject(DestroyRef).onDestroy(() => this.destroyed.set(true));
    // Deleted, here or on another device: nothing is left to show.
    effect(() => {
      if (this.preparation()) {
        this.shown = true;
      } else if (this.shown) {
        void untracked(() => this.leave());
      }
    });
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

  protected async more(event: MouseEvent): Promise<void> {
    const preparation = this.preparation();
    if (!preparation) {
      return;
    }
    this.menuOpen.set(true);
    const role = await this.menu.pick(preparation, event, 'more', true);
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
    // In the profile stack the machine page is a page of its own; over a
    // brew, and for the wizard of a method without machine, a modal.
    if (
      this.inModal ||
      preparation.connectedPreparationDevice.type === PreparationDeviceType.NONE
    ) {
      await this.uiPreparationHelper.connectDevice(preparation);
    } else {
      await this.navController.navigateForward(
        preparationMachineLink(preparation.config.uuid),
      );
    }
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
