import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { IBean } from '../../interfaces/bean/iBean';
import { FormatDatePipe } from '../../pipes/formatDate';
import { ThemeService } from '../../services/theme/theme.service';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UILog } from '../../services/uiLog';
import {
  beanShareCard,
  beanSharePhotoSrc,
  describeBeanShareCard,
  shownBeanShareRows,
} from '../../stores/beans/bean-share-card-rules';
import { BeanUsage } from '../../stores/beans/bean-usage.store';
import { wideLoneCells } from '../../stores/brews/brew-share-card-rules';
import { AppClock } from '../../stores/core/app-clock';
import { numberText } from '../../stores/core/number-text';
import { DeepReadonly } from '../../stores/core/read-only';
import { ratingAsStars } from '../../stores/settings/settings-view-rules';
import { SettingsStore } from '../../stores/settings/settings.store';
import {
  initialSharePalette,
  SharePalette,
} from '../brew-share/share-palettes';
import {
  ShareSheetComponent,
  ShareSwitch,
} from '../share-sheet/share-sheet.component';
import { ShareStarsComponent } from '../share-sheet/share-stars.component';
import { openSheet } from '../ui/sheet/open-sheet';

/**
 * Shows the picture of a bean before it is shared: the bean card as the app
 * shows it, in a colour of choice and with or without the notes and photo. As with the
 * brew, the picture is drawn from the preview and holds no Ionic components.
 */
@Component({
  selector: 'app-bean-share',
  templateUrl: './bean-share.component.html',
  styleUrls: [
    '../brew-share/brew-share.component.scss',
    './bean-share.component.scss',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, ShareSheetComponent, ShareStarsComponent],
})
export class BeanShareComponent implements OnInit {
  private readonly translate = inject(TranslateService);
  private readonly settings = inject(SettingsStore).settings;
  private readonly today = inject(AppClock).today;
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiLog = inject(UILog);
  private readonly formatDate = new FormatDatePipe();
  private readonly t = (key: string, params?: object): string =>
    this.translate.instant(key, params) as string;

  public readonly bean = input.required<DeepReadonly<IBean>>();
  public readonly usage = input.required<BeanUsage>();
  public readonly tablet = input(false);

  protected readonly palette = signal<SharePalette>(
    initialSharePalette(inject(ThemeService).isDarkMode()),
  );
  protected readonly showNote = signal(false);
  /** The photo, once it is read and can be drawn; until then not offered. */
  protected readonly photoSrc = signal<string | undefined>(undefined);
  protected readonly showPhoto = signal(false);
  protected readonly photoShown = computed(
    () => this.showPhoto() && !!this.photoSrc(),
  );
  /** The photo could not be read, so the picture goes without it. */
  protected readonly photoFailed = signal(false);

  protected readonly card = computed(() => {
    const settings = this.settings();
    const language = this.translate.getCurrentLang() ?? 'en';
    return beanShareCard({
      bean: this.bean(),
      listParameters: settings.bean_visible_list_view_parameters,
      customRatingMax: ratingAsStars(
        settings.bean_rating,
        settings.bean_rating_steps,
      )
        ? undefined
        : settings.bean_rating,
      usage: this.usage(),
      now: this.today(),
      language,
      formatDate: (date) =>
        this.formatDate.transform(date, [settings.date_format]) as string,
      formatNumber: (value) => numberText(value, language, { max: 2 }),
      t: this.t,
    });
  });
  protected readonly rows = computed(() =>
    wideLoneCells(shownBeanShareRows(this.card(), this.showNote())),
  );
  protected readonly fewRows = computed(() => this.rows().length <= 4);
  protected readonly switches = computed<ShareSwitch[]>(() => [
    ...(this.photoSrc()
      ? [
          {
            key: 'photo',
            labelKey: 'SHARE_CARD.SHOW_PHOTO',
            on: this.showPhoto(),
          },
        ]
      : []),
    ...(this.card().hasNote
      ? [{ key: 'note', labelKey: 'SHARE_CARD.SHOW_NOTE', on: this.showNote() }]
      : []),
  ]);
  protected readonly notice = computed(() =>
    this.photoFailed() ? 'SHARE_CARD.PHOTO_FAILED' : undefined,
  );
  protected readonly description = computed(() =>
    describeBeanShareCard(
      this.card(),
      { note: this.showNote(), photo: this.photoShown() },
      this.t,
    ),
  );

  public static async open(
    modalController: ModalController,
    bean: DeepReadonly<IBean>,
    usage: BeanUsage,
    tablet: boolean,
  ): Promise<void> {
    await openSheet(modalController, {
      component: BeanShareComponent,
      props: { bean, usage, tablet },
      tablet,
      tall: true,
      wide: true,
    });
  }

  public ngOnInit(): void {
    this.showNote.set(this.card().noteShown);
    void this.loadPhoto();
  }

  protected switched({ key, on }: { key: string; on: boolean }): void {
    (key === 'photo' ? this.showPhoto : this.showNote).set(on);
  }

  /**
   * A photo that cannot be read or drawn leaves the switch away, and a
   * sentence says so; one from the web is loaded before it is offered.
   */
  private async loadPhoto(): Promise<void> {
    const path = this.card().photo;
    if (!path) {
      return;
    }
    try {
      const src = path.startsWith('http')
        ? path
        : beanSharePhotoSrc(
            path,
            await this.uiFileHelper.readInternalFileAsBase64(path),
          );
      const image = new Image();
      image.src = src;
      await image.decode();
      this.photoSrc.set(src);
    } catch (error) {
      this.uiLog.error('Share - could not read the photo of the bean', error);
      this.photoFailed.set(true);
    }
  }
}
