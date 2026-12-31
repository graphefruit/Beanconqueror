import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  OnInit,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonSpinner,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { AppEventType } from '../../enums/appEvent/appEvent';
import { EventQueueService } from '../../services/queueService/queue-service.service';
import { ShareService } from '../../services/shareService/share-service.service';

/** From then on a popover that allows it can be closed. */
const DISMISS_AFTER_MS = 10_000;

@Component({
  selector: 'loading-popover',
  templateUrl: './loading-popover.component.html',
  styleUrls: ['./loading-popover.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonContent, IonSpinner, IonFooter, IonButton],
})
export class LoadingPopoverComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly shareService = inject(ShareService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly showDismissAfterSpecificTimeout = input(false);
  public readonly message = input('');

  /** Starts with the opening message; progress updates arrive as events. */
  protected readonly shownMessage = linkedSignal(() => this.message());
  protected readonly dismissButtonShown = signal(false);

  constructor() {
    inject(EventQueueService)
      .on(AppEventType.UPDATE_LOADING_SPINNER_MESSAGE)
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        this.shownMessage.set(event.payload as string);
      });
  }

  public ngOnInit() {
    if (this.showDismissAfterSpecificTimeout()) {
      const timeout = setTimeout(() => {
        this.dismissButtonShown.set(true);
      }, DISMISS_AFTER_MS);
      this.destroyRef.onDestroy(() => clearTimeout(timeout));
    }
  }

  public ok() {
    void this.modalController.dismiss({
      dismissed: true,
    });
  }

  public async sendLogs() {
    await this.shareService.shareLogs();
  }
}
