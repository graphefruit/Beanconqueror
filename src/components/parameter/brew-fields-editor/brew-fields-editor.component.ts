import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
} from '@angular/core';

import { ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { listOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { Announcer } from '../../../services/a11y/announcer.service';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { listText } from '../../../stores/core/list-text';
import { pluralKey } from '../../../stores/core/plural-key';
import {
  fieldsOverview,
  templateForLine,
} from '../../../stores/preparations/fields-overview-rules';
import { styleKey } from '../../../stores/preparations/preparation-list-rules';
import { preparationPicture } from '../../../stores/preparations/preparation-rules';
import {
  methodName,
  styleOf,
} from '../../../stores/preparations/preparation-type-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { DetailHeadComponent } from '../../ui/detail/detail-head.component';
import { EitherTextComponent } from '../../ui/either-text/either-text.component';
import { NoteCardComponent } from '../../ui/note-card/note-card.component';
import { SegmentComponent } from '../../ui/segment/segment.component';
import { openSheet } from '../../ui/sheet/open-sheet';
import { ThumbComponent } from '../../ui/thumb/thumb.component';
import { BrewCardLevelsComponent } from '../brew-card-levels/brew-card-levels.component';
import { BrewFieldListComponent } from '../brew-field-list/brew-field-list.component';
import { BrewPrefillTableComponent } from '../brew-prefill-table/brew-prefill-table.component';
import { BrewPreviewSheetComponent } from '../brew-preview-sheet/brew-preview-sheet.component';
import { CustomParameters, injectTakeOver } from '../custom-parameter-editor';

/** The tabs of the page of the fields: the brew form, what fills itself in, and the brew card. */
export type FieldsTab = 'form' | 'prefill' | 'card';

const TABS: readonly { value: FieldsTab; label: string }[] = [
  { value: 'form', label: 'FIELDS_TAB_FORM' },
  { value: 'prefill', label: 'FIELDS_TAB_PREFILL' },
  { value: 'card', label: 'FIELDS_TAB_CARD' },
];

/**
 * The fields of a method or of the template: whose they are and how many values a new brew
 * takes over, and below it what is recorded, what fills itself in and what the card shows, in
 * three tabs. A method that follows the template says so above them, with the way to the
 * template. What a host adds goes below each tab.
 */
@Component({
  selector: 'app-brew-fields-editor',
  templateUrl: './brew-fields-editor.component.html',
  styleUrl: './brew-fields-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    BrewCardLevelsComponent,
    BrewFieldListComponent,
    BrewPrefillTableComponent,
    DetailHeadComponent,
    EitherTextComponent,
    NoteCardComponent,
    SegmentComponent,
    ThumbComponent,
  ],
})
export class BrewFieldsEditorComponent {
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly preparations = inject(PreparationStore).entries;
  private readonly takeOverOf = injectTakeOver();

  public readonly data = input.required<CustomParameters>();
  public readonly tab = model<FieldsTab>('form');
  /** A method that follows the template. */
  public readonly follows = input(false);
  /** Changes with every change of a method made beside the tabs. */
  public readonly version = input(0);
  /** Id of the name, where it names the column of these fields. */
  public readonly titleId = input<string | null>(null);
  /** Something was changed in a tab; a method changes in place. */
  public readonly changed = output<void>();
  /** Asks for the template, at the tab shown now. */
  public readonly toTemplate = output<void>();

  protected readonly tabs = TABS;
  /** Counts the changes made in the tabs, for the head. */
  private readonly changes = signal(0);
  /**
   * The note about following the template. It stays once the method has own fields, until the
   * page opens anew, so that the first change moves nothing below it.
   */
  protected readonly noted = linkedSignal<boolean, boolean>({
    source: this.follows,
    computation: (follows, before) => follows || before?.value === true,
  });

  protected readonly takes = computed(() => {
    this.version();
    this.changes();
    // Own fields are taken before they are stored.
    this.follows();
    return this.takeOverOf(this.data());
  });

  /** "A new brew takes 9 values from the last one", or that it starts empty. */
  protected readonly sentences = computed(() => {
    const isMethod = this.data() instanceof Preparation;
    const count = this.takes().fresh.length;
    return {
      takes: this.t(
        pluralKey(
          isMethod ? 'FIELDS_TAKES_METHOD' : 'FIELDS_TAKES_TEMPLATE',
          count,
          this.language(),
        ),
        { count },
      ),
      none: this.t(
        isMethod ? 'FIELDS_TAKES_NONE_METHOD' : 'FIELDS_TAKES_NONE_TEMPLATE',
      ),
    };
  });

  /** Whose fields these are. */
  public readonly head = computed(() => {
    this.version();
    const data = this.data();
    if (!(data instanceof Preparation)) {
      return {
        name: this.t('FIELDS_TEMPLATE'),
        line: [this.templateFor()],
        picture: { icon: 'list-outline', image: undefined },
      };
    }
    return {
      // One that is being added may have no name yet.
      name: methodName(data, this.t),
      line: [
        this.t(styleKey(styleOf(data))),
        this.t(this.follows() ? 'CARD_VIEWS_AS_TEMPLATE' : 'CARD_VIEWS_OWN'),
      ],
      picture: preparationPicture(data.type),
    };
  });

  /** "applies to V60 and AeroPress", "applies to 4 methods". */
  private readonly templateFor = computed(() => {
    const language = this.language();
    const shown = templateForLine(
      fieldsOverview(this.preparations(), language).following.map((method) =>
        methodName(method, this.t),
      ),
    );
    switch (shown.kind) {
      case 'none':
        return this.t('FIELDS_TEMPLATE_FOR_NONE');
      case 'names':
        return this.t('FIELDS_TEMPLATE_FOR', {
          names: listText(shown.names, language),
        });
      case 'count':
        return this.t(
          pluralKey('FIELDS_TEMPLATE_FOR_COUNT', shown.count, language),
          { count: shown.count },
        );
    }
  });

  public constructor() {
    addIcons({ listOutline });
    const announcer = inject(Announcer);
    let said: string | undefined;
    effect(() => {
      const { takes, none } = this.sentences();
      const sentence = this.takes().fresh.length > 0 ? takes : none;
      // Opening the page reads it in its place.
      if (said !== undefined && said !== sentence) {
        announcer.announce(sentence, 'polite', 'fields-takes');
      }
      said = sentence;
    });
  }

  /** How the form looks with these fields, in a sheet. */
  public async showPreview(): Promise<void> {
    await openSheet(this.modalController, {
      component: BrewPreviewSheetComponent,
      props: {
        name: this.head().name,
        data: this.data(),
        takes: this.takes(),
      },
      tablet: this.tablet(),
      focus: 'title',
    });
  }

  protected partChanged(): void {
    this.changes.update((changes) => changes + 1);
    this.changed.emit();
  }
}
