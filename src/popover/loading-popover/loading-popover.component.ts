import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { IonButton, IonIcon, Platform } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { BusyMarkComponent } from '../../components/ui/busy-mark/busy-mark.component';
import { largeTextOfApp } from '../../components/ui/cell-grid/large-text';
import { RestBarComponent } from '../../components/ui/rest-bar/rest-bar.component';
import { SentenceComponent } from '../../components/ui/sentence/sentence.component';
import { closeSheet } from '../../components/ui/sheet/open-sheet';
import { AppEventType } from '../../enums/appEvent/appEvent';
import type { Sentence } from '../../interfaces/i18n/sentence';
import { dismissOnHardwareBack } from '../../services/discardGuard/dismiss-on-hardware-back';
import { EventQueueService } from '../../services/queueService/queue-service.service';
import { ShareService } from '../../services/shareService/share-service.service';

/** What is waited for, and how far it is where the app knows it. */
export interface LoadingState {
  readonly message: Sentence;
  /** How many are done, without the one that is on its way. */
  readonly done?: number;
  readonly total?: number;
}

/** From then on a card that allows it can be closed. */
const DISMISS_AFTER_MS = 10_000;

/**
 * The card over a page that has to wait: what for, and a bar that runs, or fills with what is
 * done. It goes with the end of the work; nothing else closes it but its own key.
 */
@Component({
  selector: 'loading-popover',
  templateUrl: './loading-popover.component.html',
  styleUrls: ['./loading-popover.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'bq-page',
    '[class.placed]': 'roomAbove() !== undefined',
    '[style.--room-above.px]': 'roomAbove()',
  },
  imports: [
    TranslatePipe,
    IonButton,
    IonIcon,
    BusyMarkComponent,
    RestBarComponent,
    SentenceComponent,
  ],
})
export class LoadingPopoverComponent implements OnInit {
  private readonly shareService = inject(ShareService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');

  public readonly showDismissAfterSpecificTimeout = input(false);
  public readonly message = input<Sentence>('');
  public readonly done = input<number>();
  public readonly total = input<number>();
  /** Closing the app now can do harm: a sign says so for as long as the card is shown. */
  public readonly warns = input(false);

  /** Starts with what it opens with; what comes later arrives as events. */
  protected readonly state = linkedSignal<LoadingState>(() => ({
    message: this.message(),
    done: this.done(),
    total: this.total(),
  }));
  /** From 0 to 1; undefined where the app knows no number, or there is only one to do. */
  protected readonly share = computed(() => {
    const { done, total } = this.state();
    return total >= 2 ? done / total : undefined;
  });
  protected readonly largeText = largeTextOfApp();
  protected readonly keysShown = signal(false);
  /** Undefined until the card is on the screen. */
  protected readonly roomAbove = signal<number | undefined>(undefined);

  constructor() {
    addIcons({ warningOutline });
    inject(EventQueueService)
      .on(AppEventType.UPDATE_LOADING_SPINNER_MESSAGE)
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        this.state.set(event.payload as LoadingState);
      });
    dismissOnHardwareBack(
      inject(Platform),
      this.destroyRef,
      this.host.nativeElement,
      () => undefined,
    );
    afterNextRender(() => {
      // Its first size is the one it is shown with; the next ones are a turn of the screen.
      const sizes = new ResizeObserver(() => this.place());
      sizes.observe(this.host.nativeElement);
      this.destroyRef.onDestroy(() => sizes.disconnect());
    });
  }

  public ngOnInit() {
    if (this.showDismissAfterSpecificTimeout()) {
      const timeout = setTimeout(() => {
        this.keysShown.set(true);
      }, DISMISS_AFTER_MS);
      this.destroyRef.onDestroy(() => clearTimeout(timeout));
    }
  }

  private place(): void {
    const host = this.host.nativeElement;
    const { paddingTop, paddingBottom } = getComputedStyle(host);
    const room =
      host.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom);
    if (room > 0) {
      const card = this.card().nativeElement.offsetHeight;
      this.roomAbove.set(Math.max(0, (room - card) / 2));
    }
  }

  /** What is waited for goes on. */
  protected close(): void {
    void closeSheet(this.host.nativeElement, { dismissed: true });
  }

  protected async sendLogs(): Promise<void> {
    await this.shareService.shareLogs();
  }
}
