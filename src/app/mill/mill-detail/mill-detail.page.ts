import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonBackButton,
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
  ModalController,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  closeOutline,
  ellipsisHorizontalOutline,
  pencilOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import MILL_TRACKING from '../../../data/tracking/millTracking';
import { MILL_ACTION } from '../../../enums/mills/millActions';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { MillStore } from '../../../stores/mills/mill.store';
import {
  MillFormComponent,
  MillFormFocus,
} from '../mill-form/mill-form.component';
import { MillMenu } from '../mill-menu';
import { MillDetailComponent } from './mill-detail.component';

/**
 * The grinder detail as a page of its own: on a phone a page in the
 * stack of the profile tab, over a brew a modal. The head has the name, Edit
 * and "…"; Back, or × in a modal. Once the grinder is gone, it closes.
 */
@Component({
  selector: 'app-mill-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    MillDetailComponent,
    IonBackButton,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
  ],
  template: `
    <ion-header>
      <app-header class="bq-head-symbols" singleLine title="">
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
            icon="beanconqueror-chevron-back"
            [attr.aria-label]="'BACK' | translate"
            defaultHref="/home/profile/mills"
          />
        }
        @if (mill(); as shown) {
          <ng-container ngProjectAs="[header-slot=end]">
            <ion-button
              class="edit"
              [attr.aria-label]="'EDIT' | translate"
              (click)="edit()"
            >
              <ion-icon
                slot="icon-only"
                name="pencil-outline"
                aria-hidden="true"
              />
            </ion-button>
            <ion-button
              aria-haspopup="dialog"
              [attr.aria-expanded]="menuOpen()"
              [attr.aria-label]="
                'A11Y.OPTIONS_FOR' | translate: { name: shown.name }
              "
              (click)="more()"
            >
              <ion-icon
                slot="icon-only"
                name="ellipsis-horizontal-outline"
                aria-hidden="true"
              />
            </ion-button>
          </ng-container>
        }
      </app-header>
    </ion-header>
    <ion-content>
      @if (mill(); as shown) {
        <app-mill-detail
          [mill]="shown"
          [heading]="shown.name"
          (edit)="edit($event)"
        />
      }
    </ion-content>
  `,
})
export class MillDetailPage {
  private readonly millStore = inject(MillStore);
  private readonly modalController = inject(ModalController);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly menu = inject(MillMenu);
  private readonly navController = inject(NavController);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly modal = inject(IonModalToken, { optional: true });

  public static readonly COMPONENT_ID = 'mill-detail';

  /** The grinder shown; a page takes it from its route. */
  public readonly uuid = input<string | undefined>(undefined);

  protected readonly inModal = !!this.modal;
  protected readonly menuOpen = signal(false);
  private readonly routeUuid =
    this.route?.snapshot.paramMap.get('uuid') ?? undefined;
  protected readonly mill = computed(() => {
    const uuid = this.uuid() ?? this.routeUuid;
    return this.millStore.entries().find((entry) => entry.config.uuid === uuid);
  });
  private shown = false;

  public constructor() {
    addIcons({ closeOutline, ellipsisHorizontalOutline, pencilOutline });
    // Deleted, here or on another device: nothing is left to show.
    effect(() => {
      if (this.mill()) {
        this.shown = true;
      } else if (this.shown) {
        void this.leave();
      }
    });
  }

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      MILL_TRACKING.TITLE,
      MILL_TRACKING.ACTIONS.DETAIL,
    );
  }

  protected async edit(focus?: MillFormFocus): Promise<void> {
    const mill = this.mill();
    if (mill) {
      await MillFormComponent.open(
        this.modalController,
        focus ? { mill, focus } : { mill },
      );
    }
  }

  protected async more(): Promise<void> {
    const mill = this.mill();
    if (!mill) {
      return;
    }
    this.menuOpen.set(true);
    const role = await this.menu.pick(mill, true);
    this.menuOpen.set(false);
    if (role === (MILL_ACTION.EDIT as string)) {
      await this.edit();
      return;
    }
    await this.menu.run(
      mill,
      role,
      () => void this.leave(),
      (target) => {
        // A page of the main grinder, unless it is the one shown.
        if (!this.modal && target !== mill.config.uuid) {
          void this.navController.navigateForward([
            '/home/profile/mills',
            target,
          ]);
        }
      },
    );
  }

  protected async leave(): Promise<void> {
    if (this.modal) {
      await this.modal.dismiss(undefined, 'closed');
    } else {
      await this.navController.navigateBack('/home/profile/mills');
    }
  }
}

export default MillDetailPage;
