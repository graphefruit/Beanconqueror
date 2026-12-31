import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  viewChildren,
} from '@angular/core';

import {
  IonContent,
  IonIcon,
  IonSearchbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';

import { appTextScale } from '../../../classes/angular/text-scale';
import { AsyncImageComponent } from '../../../components/async-image/async-image.component';
import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { radioKeyTarget } from '../../../components/ui/radio-keys/radio-keys';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { IRoastingMachine } from '../../../interfaces/roasting-machine/iRoastingMachine';
import { BeanStore } from '../../../stores/beans/bean.store';
import { isArchived } from '../../../stores/core/archive-rules';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  machinePick,
  presetMachine,
} from '../../../stores/roasting-machines/roasting-machine-rules';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { RoastingMachineFormComponent } from '../roasting-machine/roasting-machine-form/roasting-machine-form.component';
import { RoastingMachineWording } from '../roasting-machine/roasting-machine-wording';

/** A row of the sheet: a machine, or none ('' as its value). */
interface PickRow {
  readonly value: string;
  readonly name: string;
  readonly sub: string;
  readonly said: string;
  readonly photo: string | undefined;
}

/**
 * The machine of a roast, chosen in a sheet from the roast mask: the search
 * on top as soon as there is a machine, "New roasting machine …", then the
 * machine the roast starts with ("Last with this green bean", or "Last used"
 * before its first roast) and all current ones by name, ending with "No
 * roasting machine". The search finds archived machines, too. One single
 * choice: the arrow keys only move, a tap, Space or Enter chooses and closes
 * the sheet with the uuid ('' for none, role `choose`). "New roasting
 * machine …" opens the form over the sheet with the search as the name;
 * saving there chooses the new machine.
 */
@Component({
  selector: 'app-machine-pick-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    SheetEdgeComponent,
    SheetHeadComponent,
    SearchbarNameDirective,
    AsyncImageComponent,
    IonContent,
    IonIcon,
    IonSearchbar,
  ],
  styleUrl: './machine-pick-sheet.component.scss',
  host: { '[class.large-text]': 'largeText()' },
  template: `
    <app-sheet-head
      [title]="words.t('ROASTING_MACHINE_PICK_TITLE')"
      (closed)="close(undefined, 'cancel')"
    />
    <ion-content>
      <app-sheet-edge />
      @if (machines().length > 0) {
        <ion-searchbar
          class="bq-search"
          [placeholder]="words.t('ROASTING_MACHINE_SEARCH')"
          [searchName]="words.t('ROASTING_MACHINE_SEARCH')"
          [value]="query()"
          (ionInput)="query.set($event.detail.value ?? '')"
        />
      }
      <button type="button" class="add" (click)="add()">
        <ion-icon name="add-outline" aria-hidden="true" />
        <span aria-hidden="true">{{
          words.t('ROASTING_MACHINE_NEW_ROW')
        }}</span>
        <span class="visually-hidden">{{
          words.t('ROASTING_MACHINE_FORM_NEW')
        }}</span>
      </button>
      <!-- Kept while empty, so what it says later is announced. -->
      <p class="note" role="status">{{ note() }}</p>
      @if (rows().length > 0) {
        <div
          class="choice"
          role="radiogroup"
          [attr.aria-label]="words.t('ROASTING_SECTION.BEAN.ROASTER_MACHINE')"
        >
          @if (recent()) {
            <h3 class="head" id="machine-pick-recent">{{ recentHead() }}</h3>
            <div role="group" aria-labelledby="machine-pick-recent">
              <ng-container
                [ngTemplateOutlet]="row"
                [ngTemplateOutletContext]="{ $implicit: rows()[0], index: 0 }"
              />
            </div>
            <h3 class="head" id="machine-pick-all">
              {{ words.t('ROASTING_MACHINE_PICK_ALL') }}
            </h3>
          }
          <div
            [attr.role]="recent() ? 'group' : null"
            [attr.aria-labelledby]="recent() ? 'machine-pick-all' : null"
          >
            @for (option of rows(); track option.value; let index = $index) {
              @if (!recent() || index > 0) {
                <ng-container
                  [ngTemplateOutlet]="row"
                  [ngTemplateOutletContext]="{ $implicit: option, index }"
                />
              }
            }
          </div>
        </div>
      }
    </ion-content>
    <ng-template #row let-option let-index="index">
      <div
        #radio
        class="option"
        role="radio"
        [class.tiled]="tiles()"
        [attr.aria-checked]="option.value === chosen()"
        [attr.aria-label]="option.said"
        [tabindex]="index === focusIndex() ? 0 : -1"
        (focus)="focusIndex.set(index)"
        (click)="close(option.value, chosenRole)"
        (keydown)="key($event, index)"
      >
        @if (option.photo) {
          <async-image
            class="tile"
            [filePath]="option.photo"
            aria-hidden="true"
          />
        } @else if (tiles()) {
          <span class="tile empty" aria-hidden="true"></span>
        }
        <span class="text" aria-hidden="true">
          <span class="name">{{ option.name }}</span>
          @if (option.sub) {
            <span class="sub">{{ option.sub }}</span>
          }
        </span>
        <span class="mark" aria-hidden="true"></span>
      </div>
    </ng-template>
  `,
})
export class MachinePickSheetComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly modalController = inject(ModalController);
  private readonly beans = inject(BeanStore);
  protected readonly machines = inject(RoastingMachineStore).entries;
  protected readonly words = inject(RoastingMachineWording);

  /** The machine of the roast, '' for none. */
  public readonly chosen = input('');
  /** The green bean of the roast, whose last machine comes first. */
  public readonly greenBeanUuid = input('');

  protected readonly chosenRole = CHOSEN_ROLE;
  private readonly textScale = appTextScale();
  /** At 200 % the tiles give their room to the names. */
  protected readonly largeText = computed(() => this.textScale() >= 1.75);
  protected readonly query = signal('');
  private readonly radios = viewChildren<ElementRef<HTMLElement>>('radio');

  private readonly preset = computed(() =>
    presetMachine(this.beans.entries(), this.machines(), this.greenBeanUuid()),
  );
  private readonly pick = computed(() =>
    machinePick(this.machines(), this.preset(), this.chosen(), this.query()),
  );
  protected readonly recent = computed(() => this.pick().recent !== undefined);
  protected readonly recentHead = computed(() =>
    this.words.t(
      this.preset()?.own
        ? 'ROASTING_MACHINE_PICK_RECENT_GREEN'
        : 'ROASTING_MACHINE_PICK_RECENT',
    ),
  );

  /** The rows in their order: the preset one, all others, then none. */
  protected readonly rows = computed((): PickRow[] => {
    const { recent, all } = this.pick();
    const machines = recent ? [recent, ...all] : all;
    const none =
      this.query().trim() === '' && this.machines().length > 0
        ? [
            {
              value: '',
              name: this.words.t('ROASTING_MACHINE_NONE'),
              sub: '',
              said: this.words.t('ROASTING_MACHINE_NONE'),
              photo: undefined,
            },
          ]
        : [];
    return [...machines.map((machine) => this.row(machine)), ...none];
  });

  /** A row with a photo moves the text of all rows to one edge. */
  protected readonly tiles = computed(() =>
    this.rows().some((row) => row.photo !== undefined),
  );

  /** The one row a Tab reaches: the chosen one, else the first. */
  protected readonly focusIndex = linkedSignal(() =>
    Math.max(
      0,
      this.rows().findIndex((row) => row.value === this.chosen()),
    ),
  );

  /** Nothing found, or no machine yet. */
  protected readonly note = computed(() => {
    if (this.machines().length === 0) {
      return this.words.t('ROASTING_MACHINE_LIST_EMPTY');
    }
    const query = this.query().trim();
    return query && this.rows().length === 0
      ? this.words.t('ROASTING_MACHINE_SEARCH_NONE', { query })
      : '';
  });

  public constructor() {
    addIcons({ addOutline });
    // A long list opens at the chosen row.
    afterNextRender(() => {
      this.radios()[this.focusIndex()]?.nativeElement.scrollIntoView({
        block: 'nearest',
      });
    });
  }

  protected key(event: KeyboardEvent, index: number): void {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      void this.close(this.rows()[index].value, CHOSEN_ROLE);
      return;
    }
    const next = radioKeyTarget(event, index, this.rows().length, {
      homeEnd: true,
      rtl: false,
    });
    if (next !== undefined) {
      event.preventDefault();
      this.focusIndex.set(next);
      this.radios()[next]?.nativeElement.focus();
    }
  }

  /**
   * "New roasting machine …": the form over the sheet, named as searched.
   * Saved, the new machine is the one of the roast; "×" comes back here.
   */
  protected async add(): Promise<void> {
    const uuid = await RoastingMachineFormComponent.open(this.modalController, {
      name: this.query().trim(),
      forRoast: true,
    });
    if (uuid !== undefined) {
      await this.close(uuid, CHOSEN_ROLE);
      return;
    }
    this.host.nativeElement.querySelector<HTMLElement>('button.add')?.focus();
  }

  protected async close(uuid: string | undefined, role: string): Promise<void> {
    await this.host.nativeElement.closest('ion-modal')?.dismiss(uuid, role);
  }

  private row(machine: DeepReadonly<IRoastingMachine>): PickRow {
    const name = this.words.name(machine);
    const subline = this.words.subline(this.words.stats(machine.config.uuid));
    const archived = isArchived(machine);
    const shown = [archived ? this.words.t('ARCHIVED') : '', ...subline.shown];
    const said = [
      name,
      archived ? this.words.t('MILL_CARD_SAY_ARCHIVED') : '',
      ...subline.said,
    ];
    return {
      value: machine.config.uuid,
      name,
      sub: shown.filter((part) => part !== '').join('\u00a0· '),
      said: said.filter((part) => part !== '').join(', '),
      photo: machine.attachments?.[0],
    };
  }
}
