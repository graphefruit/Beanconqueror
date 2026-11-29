import { DatePipe, DecimalPipe, SlicePipe } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  ElementRef,
  inject,
  Input,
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
import { UnwrappedStats } from '../../services/unwrapped/unwrapped.service';

register();

@Component({
  selector: 'app-unwrapped-modal',
  templateUrl: './unwrapped-modal.component.html',
  styleUrls: ['./unwrapped-modal.component.scss'],
  imports: [
    SlicePipe,
    DecimalPipe,
    DatePipe,
    TranslatePipe,
    IonContent,
    IonIcon,
    IonButton,
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class UnwrappedModalComponent implements AfterViewInit {
  private modalController = inject(ModalController);
  private translate = inject(TranslateService);
  private currencyService = inject(CurrencyService);

  @Input() stats: UnwrappedStats;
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
    this.modalController.dismiss();
  }

  public getCurrencySymbol(): string {
    return this.currencyService.getActualCurrencySymbol();
  }
}
