import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  IonButton,
  IonCard,
  IonCardHeader,
  IonCol,
  IonContent,
  IonFooter,
  IonGrid,
  IonHeader,
  IonIcon,
  IonRow,
  ModalController,
  Platform,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { timerText } from '../../../brew-session/rules/timer-status';
import { Settings } from '../../../classes/settings/settings';
import { dismissOnHardwareBack } from '../../../services/discardGuard/dismiss-on-hardware-back';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import type { LiveBar, LiveTimer } from '../brew-flow/live-brew';

@Component({
  selector: 'app-brew-maximize-controls',
  templateUrl: './brew-maximize-controls.component.html',
  styleUrls: ['./brew-maximize-controls.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonHeader,
    IonGrid,
    IonRow,
    IonCol,
    IonButton,
    IonIcon,
    IonContent,
    IonCard,
    IonCardHeader,
    IonFooter,
    TranslatePipe,
  ],
})
export class BrewMaximizeControlsComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly platform = inject(Platform);
  private readonly destroyRef = inject(DestroyRef);

  public static COMPONENT_ID: string = 'brew-maximize-controls';

  public readonly timer = input.required<LiveTimer>();
  /** The bar of the brew, whose buttons it shows large. */
  public readonly bar = input.required<Pick<LiveBar, 'buttons' | 'press'>>();
  public settings: Settings;

  /** The times that can be taken now. */
  protected readonly takes = computed(() => {
    const { side } = this.bar().buttons();
    return { bloom: side.includes('bloom'), drip: side.includes('drip') };
  });

  private readonly releaseBack = dismissOnHardwareBack(
    this.platform,
    this.destroyRef,
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    () => this.dismiss(),
  );

  @ViewChild('timerElement', { static: false })
  public timerElement: ElementRef;

  constructor() {
    addIcons({ closeOutline });
  }
  public ngOnInit() {
    this.settings = this.uiSettingsStorage.getSettings();
  }

  public ionViewDidEnter() {
    this.writeTime();
    // The time changes with every tick of the timer; it is written into the
    // element directly so that the ticks need no change detection.
    this.timer()
      .ticks$.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.writeTime());
  }

  private writeTime(): void {
    const text = timerText(this.timer().now(), this.settings);
    if (this.timerElement?.nativeElement) {
      window.requestAnimationFrame(() => {
        this.timerElement.nativeElement.textContent = text;
      });
    }
  }

  public dismiss() {
    this.releaseBack();
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      BrewMaximizeControlsComponent.COMPONENT_ID,
    );
  }
}
