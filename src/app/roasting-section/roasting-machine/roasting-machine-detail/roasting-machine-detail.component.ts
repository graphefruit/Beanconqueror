import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { IonButton, ModalController } from '@ionic/angular';

import { appTextScale } from '../../../../classes/angular/text-scale';
import { AsyncImageComponent } from '../../../../components/async-image/async-image.component';
import { RoastHistoryPage } from '../../../../components/roast-history/roast-history.page';
import { RoastRowsComponent } from '../../../../components/roast-history/roast-rows.component';
import {
  ValuePair,
  ValueRowComponent,
} from '../../../../components/ui/value-row/value-row.component';
import { IRoastingMachine } from '../../../../interfaces/roasting-machine/iRoastingMachine';
import { UIImage } from '../../../../services/uiImage';
import { isArchived } from '../../../../stores/core/archive-rules';
import { countKey } from '../../../../stores/core/count-key';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { toLegacyRoastingMachine } from '../../../../stores/roasting-machines/roasting-machine.store';
import { roastHistory } from '../../../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../../../stores/roasts/roast-index.store';
import { SectionTitleComponent } from '../../../settings/group/section-title.component';
import { RoastingMachineWording } from '../roasting-machine-wording';

/**
 * What the detail of a roasting machine shows below its bar, as the grinder
 * detail does: the photo only when it has one, the name, its roasts, the
 * amount and the day of the last one, then the last five roasts with the
 * green bean of each and "All roasts n", then the note. Archived, it ends
 * with taking it out of the archive. A page on a phone and the right
 * column on a wide tablet give it its bar.
 */
@Component({
  selector: 'app-roasting-machine-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.large-text]': 'largeText()' },
  imports: [
    AsyncImageComponent,
    ValueRowComponent,
    SectionTitleComponent,
    RoastRowsComponent,
    IonButton,
  ],
  styleUrls: [
    '../../../equipment/equipment-detail.scss',
    './roasting-machine-detail.component.scss',
  ],
  template: `
    @if (photo(); as path) {
      <button
        type="button"
        class="photo bq-detail-photo"
        [attr.aria-label]="photoSaid()"
        (click)="showPhotos()"
      >
        <async-image class="cover" [filePath]="path" aria-hidden="true" />
        @if (photoCount() > 1) {
          <span class="count bq-detail-photo-count" aria-hidden="true"
            >1 / {{ photoCount() }}</span
          >
        }
      </button>
    }
    @if (titleId()) {
      <h2 class="title" tabindex="-1" [id]="titleId()">{{ name() }}</h2>
    } @else {
      <h1 class="title">{{ name() }}</h1>
    }
    @if (archived()) {
      <p class="meta">{{ words.t('ARCHIVED') }}</p>
    }
    <app-value-row class="values" [values]="values()" />
    @if (withoutGreen()) {
      <p class="meta without">{{ withoutGreen() }}</p>
    }

    <app-section-title>{{
      words.t('ROASTING_SECTION.ROASTING_MACHINE.TOTAL_ROAST_COUNT')
    }}</app-section-title>
    @if (history().total > 0) {
      <app-roast-rows
        at="machine"
        [rows]="history().rows"
        [total]="history().total"
        (all)="showAll()"
      />
    } @else {
      <p class="none">
        {{ words.t('ROASTING_SECTION.GREEN_BEAN.NO_ROASTS_YET') }}
      </p>
    }

    @if (machine().note) {
      <app-section-title>{{ words.t('NOTES') }}</app-section-title>
      <p class="note">{{ machine().note }}</p>
    }

    @if (archived()) {
      <ion-button
        class="unarchive"
        fill="outline"
        color="accent"
        (click)="unarchive.emit()"
        >{{ words.t('ROASTING_MACHINE_UNARCHIVE') }}</ion-button
      >
    }
  `,
})
export class RoastingMachineDetailComponent {
  protected readonly words = inject(RoastingMachineWording);
  private readonly index = inject(RoastIndexStore).index;
  private readonly uiImage = inject(UIImage);
  private readonly modalController = inject(ModalController);
  private readonly textScale = appTextScale();

  public readonly machine = input.required<DeepReadonly<IRoastingMachine>>();
  /** Beside the list: the name is the title of the column (h2) by this id. */
  public readonly titleId = input('');
  /** "Unarchive" below the roasts of an archived machine. */
  public readonly unarchive = output<void>();

  /** At 200 % the photo keeps to a strip, so the roasts stay in sight. */
  protected readonly largeText = computed(() => this.textScale() >= 1.75);
  protected readonly name = computed(() => this.words.name(this.machine()));
  protected readonly archived = computed(() => isArchived(this.machine()));
  protected readonly photoCount = computed(
    () => this.machine().attachments?.length ?? 0,
  );
  protected readonly photo = computed(() => this.machine().attachments?.[0]);
  protected readonly photoSaid = computed(() =>
    this.words.t('MILL_DETAIL_PHOTO_SAY', {
      count: this.photoCount(),
      name: this.name(),
    }),
  );

  private readonly roasts = computed(
    () => this.index().byMachine.get(this.machine().config.uuid) ?? [],
  );
  private readonly stats = computed(() =>
    this.words.stats(this.machine().config.uuid),
  );
  protected readonly history = computed(() => roastHistory(this.roasts()));

  protected readonly values = computed((): ValuePair[] => {
    const stats = this.stats();
    const amount = this.words.amount(stats);
    const last = stats.last === null ? undefined : this.words.day(stats.last);
    return [
      {
        label: 'ROASTING_SECTION.ROASTING_MACHINE.TOTAL_ROAST_COUNT',
        value: this.words.number(stats.count),
      },
      {
        label: 'ROASTING_SECTION.ROASTING_MACHINE.TOTAL_ROAST_QUANTITY',
        value: amount.shown,
        said: amount.said,
      },
      {
        label: 'ROASTING_MACHINE_LAST_ROASTED',
        value: last?.shown ?? '–',
        said: last?.said ?? this.words.t('A11Y.CELL_EMPTY'),
      },
    ];
  });

  /** "1 roast without green bean weight": counted, but adds nothing. */
  protected readonly withoutGreen = computed(() => {
    const count = this.stats().withoutGreen;
    if (count === 0) {
      return '';
    }
    const text = countKey(
      'ROAST_WITHOUT_GREEN_WEIGHT',
      count,
      this.words.language(),
    );
    return this.words.t(text.key, { count: this.words.number(count) });
  });

  protected async showPhotos(): Promise<void> {
    await this.uiImage.viewPhotos(toLegacyRoastingMachine(this.machine()));
  }

  /** Every roast by month, over the detail; the focus comes back here. */
  protected async showAll(): Promise<void> {
    const opener = document.activeElement as HTMLElement | null;
    await RoastHistoryPage.open(this.modalController, {
      at: 'machine',
      uuid: this.machine().config.uuid,
    });
    opener?.focus();
  }
}
