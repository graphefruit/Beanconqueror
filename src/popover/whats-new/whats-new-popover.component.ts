import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonToolbar,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkOutline, closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { footFlowsOf } from '../../components/ui/page-foot/page-foot';
import { dismissOnHardwareBack } from '../../services/discardGuard/dismiss-on-hardware-back';
import { shortVersion } from '../../stores/settings/whats-new-rules';
import { WhatsNewListComponent } from './whats-new-list.component';

export const WHATS_NEW_MODAL_ID = 'whats-new';

/** Profile › Data & backup, where the backup before the update is listed. */
const DATA_BACKUP = '/home/profile/settings/daten';

/**
 * "What's new" once after an update: every version missed since the one
 * seen last. "Understood", the close button and hardware back all close it;
 * the caller then stores the version as seen.
 */
@Component({
  selector: 'app-whats-new-popover',
  templateUrl: './whats-new-popover.component.html',
  styleUrl: './whats-new-popover.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    WhatsNewListComponent,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonFooter,
    IonList,
    IonItem,
    IonLabel,
  ],
})
export class WhatsNewPopoverComponent {
  private readonly modalController = inject(ModalController);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The versions to show, the newest first. */
  public readonly versions = input.required<readonly string[]>();
  /** The version seen last; undefined when none was. */
  public readonly after = input<string>();
  /** The data was backed up before the data updates of this start. */
  public readonly backedUp = input(false);

  private readonly foot = viewChild<ElementRef<HTMLElement>>('foot');
  /** "Understood" in a fixed foot; after the list only when it would not fit. */
  protected readonly footFlows = footFlowsOf(
    () => this.foot()?.nativeElement,
    false,
  );

  /** "Version 9.0" for one version, "After version 8.7" for several. */
  protected readonly sub = computed(() => {
    const versions = this.versions();
    const after = this.after();
    if (versions.length === 1) {
      return {
        key: 'WHATS_NEW.VERSION',
        version: shortVersion(versions[0]),
      };
    }
    return after === undefined
      ? undefined
      : { key: 'WHATS_NEW.AFTER', version: shortVersion(after) };
  });

  private readonly releaseBack = dismissOnHardwareBack(
    inject(Platform),
    inject(DestroyRef),
    this.host,
    () => this.close(),
  );

  public constructor() {
    addIcons({ closeOutline, checkmarkOutline });
    // The reader starts at the title once Ionic has shown the dialog; a focus
    // before would be lost.
    afterNextRender(
      () => {
        const focus = () => this.host.querySelector<HTMLElement>('h1')?.focus();
        const modal = this.host.closest('ion-modal');
        if (modal) {
          modal.addEventListener('ionModalDidPresent', focus, { once: true });
        } else {
          focus();
        }
      },
      { injector: this.injector },
    );
  }

  protected close(): void {
    this.releaseBack();
    void this.modalController.dismiss(undefined, undefined, WHATS_NEW_MODAL_ID);
  }

  protected async openBackups(): Promise<void> {
    this.close();
    await this.router.navigateByUrl(DATA_BACKUP);
  }
}
