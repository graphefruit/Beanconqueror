import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonFooter,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRadio,
  IonRadioGroup,
  ModalController,
  RadioGroupCustomEvent,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  arrowUpOutline,
  checkmarkCircleOutline,
  warningOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { sanremoErrorKey } from '../../classes/preparationDevice/sanremo/sanremo-api';
import { RestBarComponent } from '../../components/ui/rest-bar/rest-bar.component';
import { SentenceComponent } from '../../components/ui/sentence/sentence.component';
import { SheetEdgeComponent } from '../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../components/ui/sheet-head/sheet-head.component';
import { sentenceOf, sentenceText } from '../../interfaces/i18n/sentence';
import { appText } from '../../services/i18n/app-language';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { UILog } from '../../services/uiLog';
import { numberText } from '../../stores/core/number-text';
import { SanremoProfile } from '../../stores/sanremo/profile-codec';
import { loadProblems } from '../../stores/sanremo/profile-rules';
import {
  occupantText,
  overwriteText,
  slotName,
  stagesText,
} from '../../stores/sanremo/profile-text-rules';
import { SanremoLibraryStore } from '../../stores/sanremo/sanremo-library.store';
import { SanremoMachine } from '../../stores/sanremo/sanremo-machines.service';
import { SanremoProfileCommands } from '../../stores/sanremo/sanremo-profile-commands';
import { SanremoProfileStore } from '../../stores/sanremo/sanremo-profile.store';
import {
  isSameOnSlot,
  keyOfSlot,
  machineSlots,
  SANREMO_KEY_SLOTS,
  SanremoSlotRecord,
  slotOccupant,
} from '../../stores/sanremo/slot-journal-rules';
import { openChoice } from '../settings/group/open-choice';
import { SrConfirmSheetComponent } from './sr-confirm-sheet.component';
import { closeSrSheet } from './sr-sheet';
import { srText } from './sr-text';

/** Platz 12–16 start only from the app. */
const FREE_SLOTS = [11, 12, 13, 14, 15];

type Phase =
  | { readonly kind: 'choose' }
  | { readonly kind: 'run'; readonly sent: number; readonly total: number }
  | { readonly kind: 'done' }
  | { readonly kind: 'failed'; readonly error: string };

/**
 * "Auf die Maschine laden": choose a key or a slot, asked before any
 * other content is overwritten, sent value by value with a way to stop, and
 * the result "sent, not confirmed". The journal holds the slot as unknown
 * from the first value on and as sent only once all went through.
 */
@Component({
  selector: 'app-sr-upload-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    SheetEdgeComponent,
    SheetHeadComponent,
    RestBarComponent,
    SentenceComponent,
    TranslatePipe,
    IonButton,
    IonContent,
    IonFooter,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonRadio,
    IonRadioGroup,
  ],
  styleUrls: ['./sr-sheet.scss', './sr-upload-sheet.component.scss'],
  templateUrl: './sr-upload-sheet.component.html',
})
export class SrUploadSheetComponent {
  private readonly translate = inject(TranslateService);
  private readonly t = appText();
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly store = inject(SanremoProfileStore);
  private readonly library = inject(SanremoLibraryStore);
  private readonly commands = inject(SanremoProfileCommands);
  private readonly uiLog = inject(UILog);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly chooseSlot = openChoice();

  /** uuid of the preparation method of the machine. */
  public readonly machineUuid = input.required<string>();
  public readonly machine = input.required<SanremoMachine>();
  /** uuid of the own profile, or id of a shipped one. */
  public readonly profileId = input.required<string>();
  public readonly name = input.required<string>();
  public readonly profile = input.required<SanremoProfile>();
  /** The packed profile as stored, to tell it on a slot. */
  public readonly data = input.required<string>();

  protected readonly target = signal(SANREMO_KEY_SLOTS[0]);
  protected readonly phase = signal<Phase>({ kind: 'choose' });
  private abort: AbortController | undefined;

  private readonly slots = computed(() =>
    machineSlots(
      this.store.slots() as readonly SanremoSlotRecord[],
      this.machineUuid(),
    ),
  );
  private readonly problems = computed(() =>
    loadProblems(this.profile(), this.machine().youmod().powerRev),
  );
  protected readonly checked = computed(() => this.problems().length === 0);
  protected readonly summary = computed(() =>
    [
      this.name(),
      srText(this.translate, stagesText(this.profile().stages.length)),
      this.t(
        this.checked()
          ? 'SANREMO_PROFILE_CHECKED'
          : 'SANREMO_PROFILE_NOT_LOADABLE',
      ),
    ].join(' · '),
  );
  protected readonly problemTexts = computed(() =>
    this.problems().map((problem) =>
      this.t(
        'PREPARATION_DEVICE.SANREMO_YOU_PROFILE_PROBLEM.' + problem.code,
        problem,
      ),
    ),
  );
  protected readonly keys = computed(() =>
    SANREMO_KEY_SLOTS.map((slot) => this.slotRow(slot)),
  );
  /** The row of Platz 12–16: the slot chosen there, or the way to choose one. */
  protected readonly free = computed(() =>
    keyOfSlot(this.target()) === null ? this.slotRow(this.target()) : null,
  );
  protected readonly keyTarget = computed(() =>
    keyOfSlot(this.target()) === null ? null : this.target(),
  );
  protected readonly where = computed(() => this.short(this.target()));
  protected readonly loadLabel = computed(() =>
    this.t('SANREMO_PROFILE_LOAD_ON', { where: this.where() }),
  );
  protected readonly title = computed(() => {
    const phase = this.phase();
    switch (phase.kind) {
      case 'choose':
        return this.t('SANREMO_PROFILE_UPLOAD_TITLE');
      case 'run':
        return this.t('SANREMO_PROFILE_UPLOADING');
      case 'done':
        return this.t('SANREMO_PROFILE_SENT_TITLE', { where: this.where() });
      case 'failed':
        return this.t('SANREMO_PROFILE_NOT_SENT_TITLE');
    }
  });
  protected readonly running = computed(() => this.phase().kind === 'run');
  protected readonly runTarget = computed(() =>
    this.t('SANREMO_PROFILE_UPLOAD_TO', {
      name: this.name(),
      slot: srText(this.translate, slotName(this.target())),
    }),
  );
  protected readonly progress = computed(() => {
    const phase = this.phase();
    const sent = phase.kind === 'run' ? phase.sent : 0;
    const total = phase.kind === 'run' ? phase.total : 0;
    const language = this.translate.getCurrentLang() ?? 'en';
    const text = sentenceOf(this.t, 'SANREMO_PROFILE_PROGRESS', {
      sent: { number: numberText(sent, language, { max: 0 }), unit: '' },
      total: { strong: numberText(total, language, { max: 0 }) },
    });
    return {
      sent,
      total,
      share: total > 0 ? sent / total : 0,
      text,
      said: sentenceText(text),
    };
  });
  protected readonly doneText = computed(() =>
    this.t('SANREMO_PROFILE_SENT_TEXT', { where: this.where() }),
  );
  protected readonly failedText = computed(() => {
    const phase = this.phase();
    if (phase.kind !== 'failed') {
      return '';
    }
    // Before the journal knew the slot, nothing was sent.
    return phase.error === 'SANREMO_PROFILE_NOT_RECORDED'
      ? this.t(phase.error)
      : `${this.t(phase.error)} ${this.t('SANREMO_PROFILE_SLOT_NOW_UNKNOWN', { where: this.where() })}`;
  });

  public constructor() {
    addIcons({
      arrowUpOutline,
      checkmarkCircleOutline,
      warningOutline,
    });
  }

  /** "P1" or "Platz 13". */
  private short(slot: number): string {
    const key = keyOfSlot(slot);
    return key === null
      ? this.t('SANREMO_PROFILE_SLOT', { n: slot + 1 })
      : `P${key}`;
  }

  private slotRow(slot: number) {
    const occupant = slotOccupant(
      this.slots(),
      slot,
      this.library.builtinNames(),
    );
    const name = srText(this.translate, slotName(slot));
    const now = srText(
      this.translate,
      occupantText(occupant, this.profileId(), this.data()),
    );
    return { slot, name, now, said: `${name}, ${now}` };
  }

  protected chooseKey(event: RadioGroupCustomEvent<number>): void {
    if (typeof event.detail.value === 'number') {
      this.target.set(event.detail.value);
    }
  }

  protected async chooseFree(): Promise<void> {
    const chosen = await this.chooseSlot(
      this.t('SANREMO_PROFILE_FREE_SLOTS'),
      FREE_SLOTS.map((slot) => {
        const row = this.slotRow(slot);
        return { value: slot, label: row.name, hint: row.now };
      }),
      keyOfSlot(this.target()) === null ? this.target() : undefined,
    );
    if (chosen !== undefined) {
      this.target.set(chosen);
    }
  }

  protected async load(): Promise<void> {
    const slot = this.target();
    const occupant = slotOccupant(
      this.slots(),
      slot,
      this.library.builtinNames(),
    );
    if (
      !isSameOnSlot(occupant, this.profileId(), this.data()) &&
      !(await SrConfirmSheetComponent.ask(this.modalController, this.tablet(), {
        title: this.t('SANREMO_PROFILE_OVERWRITE_TITLE', {
          where: this.short(slot),
        }),
        text: srText(
          this.translate,
          overwriteText(
            occupant,
            slot,
            this.translate.getCurrentLang() ?? 'en',
          ),
        ),
        confirm: this.t('SANREMO_PROFILE_OVERWRITE'),
      }))
    ) {
      return;
    }
    await this.run(slot);
  }

  /** Never sends a value before the journal knows the slot as unknown. */
  private async run(slot: number): Promise<void> {
    const sent = {
      id: this.profileId(),
      name: this.name(),
      data: this.data(),
    };
    if (
      !(await this.commands.recordSlot(
        this.machineUuid(),
        slot,
        sent,
        'unknown',
        Date.now(),
      ))
    ) {
      this.phase.set({ kind: 'failed', error: 'SANREMO_PROFILE_NOT_RECORDED' });
      return;
    }
    this.abort = new AbortController();
    this.phase.set({ kind: 'run', sent: 0, total: 0 });
    this.holdOpen(true);
    try {
      await this.machine().upload(this.profile(), slot, {
        signal: this.abort.signal,
        onProgress: (count, total) =>
          this.phase.set({ kind: 'run', sent: count, total }),
      });
      await this.commands.recordSlot(
        this.machineUuid(),
        slot,
        sent,
        'sent',
        Date.now(),
      );
      this.phase.set({ kind: 'done' });
    } catch (error) {
      this.uiLog.error(
        'Sanremo YOU - profile not loaded',
        sanremoErrorKey(error),
      );
      this.phase.set({ kind: 'failed', error: sanremoErrorKey(error) });
    } finally {
      this.holdOpen(false);
    }
  }

  /** While values are sent, the sheet does not close; "Stop loading" ends it first. */
  private holdOpen(hold: boolean): void {
    const modal = this.host.nativeElement.closest('ion-modal');
    if (modal) {
      modal.canDismiss = !hold;
    }
  }

  protected stop(): void {
    this.abort?.abort();
  }

  protected close(from: EventTarget | null): void {
    void closeSrSheet(from);
  }
}
