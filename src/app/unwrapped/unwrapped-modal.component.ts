import { DatePipe, DecimalPipe } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonIcon,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { register, type SwiperContainer } from 'swiper/element/bundle';

import { CurrencyService } from '../../services/currencyService/currency.service';
import {
  rankingBars,
  UnwrappedStats,
} from '../../stores/brews/unwrapped-rules';

register();

@Component({
  selector: 'app-unwrapped-modal',
  templateUrl: './unwrapped-modal.component.html',
  styleUrls: ['./unwrapped-modal.component.scss'],
  imports: [
    DecimalPipe,
    DatePipe,
    TranslatePipe,
    IonContent,
    IonIcon,
    IonButton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class UnwrappedModalComponent implements AfterViewInit {
  private modalController = inject(ModalController);
  private translate = inject(TranslateService);
  private currencyService = inject(CurrencyService);

  public readonly stats = input.required<UnwrappedStats>();
  protected readonly bars = computed(() => {
    const stats = this.stats();
    return {
      countries: rankingBars(stats.topCountries),
      roasters: rankingBars(stats.topRoasters),
      preparations: rankingBars(stats.topPreparations),
      varieties: rankingBars(stats.topVarieties),
      processing: rankingBars(stats.topProcessingMethods),
      grinders: rankingBars(stats.topGrinders),
    };
  });
  /** Read once: the currency cannot change while the recap is open. */
  protected readonly currencySymbol: string =
    this.currencyService.getActualCurrencySymbol();
  private readonly swiper =
    viewChild.required<ElementRef<SwiperContainer>>('swiper');

  public static COMPONENT_ID = 'UnwrappedModalComponent';

  constructor() {
    addIcons({ closeOutline });
  }

  /** Swiper names its dots in English; it starts here with the app's text. */
  ngAfterViewInit() {
    const swiper = this.swiper().nativeElement;
    swiper.a11y = {
      paginationBulletMessage: this.translate.instant('UNWRAPPED.GO_TO_SLIDE', {
        index: '{{index}}',
      }),
    };
    swiper.initialize();
  }

  close() {
    void this.modalController.dismiss();
  }
}
