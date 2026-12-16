import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonCol,
  IonContent,
  IonImg,
  IonRow,
  IonTitle,
  ModalController,
  Platform,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { UpdateLine, updateLines, UpdatePlatform } from './update-description';

interface UpdateNews {
  readonly version: string;
  readonly lines: UpdateLine[];
}

@Component({
  selector: 'app-update-popover',
  templateUrl: './update-popover.component.html',
  styleUrls: ['./update-popover.component.scss'],
  imports: [
    TranslatePipe,
    IonContent,
    IonTitle,
    IonImg,
    IonRow,
    IonCol,
    IonButton,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class UpdatePopoverComponent {
  private readonly modalController = inject(ModalController);
  private readonly translate = inject(TranslateService);
  private readonly platform = inject(Platform);

  public readonly versions = input.required<string[]>();

  public readonly slide = signal(1);
  private readonly updateSlider = viewChild<ElementRef>('slider');
  private readonly updateContentElement =
    viewChild<IonContent>('updateContent');

  private readonly platformName: UpdatePlatform = this.platform.is('android')
    ? 'android'
    : this.platform.is('ios')
      ? 'ios'
      : 'other';

  public readonly news = computed<UpdateNews[]>(() =>
    this.versions().map((version) => ({
      version,
      lines: updateLines(
        this.translate.instant(
          'UPDATE_TEXT_TITLE_TITLE.' + version + '.DESCRIPTION',
        ),
        this.platformName,
      ),
    })),
  );

  public nextSlide() {
    void this.updateContentElement()?.scrollToTop(250);
    this.slide.update((slide) => slide + 1);
    const swiper = this.updateSlider()?.nativeElement.swiper;
    if (swiper?.allowSlideNext) {
      swiper.slideNext();
    }
  }

  public finish() {
    void this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      'update-popover',
    );
  }
}
