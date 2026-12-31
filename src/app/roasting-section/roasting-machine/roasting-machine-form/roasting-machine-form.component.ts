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
  OnInit,
  output,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { appTextScale } from '../../../../classes/angular/text-scale';
import { windowSizes } from '../../../../classes/angular/window-size';
import { RoastingMachine } from '../../../../classes/roasting-machine/roasting-machine';
import { storedOrReported } from '../../../../classes/storedOrReported';
import { PhotoAddComponent } from '../../../../components/photo-add/photo-add.component';
import { NARROW_SCREEN } from '../../../../components/ui/cell-grid/cell-grid-layout';
import { CellGridComponent } from '../../../../components/ui/cell-grid/cell-grid.component';
import { CellComponent } from '../../../../components/ui/cell/cell.component';
import ROASTING_MACHINE_TRACKING from '../../../../data/tracking/roastingMachineTracking';
import { IRoastingMachine } from '../../../../interfaces/roasting-machine/iRoastingMachine';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { appText } from '../../../../services/i18n/app-language';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { RoastingMachineCommands } from '../../../../stores/roasting-machines/roasting-machine-commands';
import {
  RoastingMachineStore,
  toLegacyRoastingMachine,
} from '../../../../stores/roasting-machines/roasting-machine.store';
import {
  injectEquipmentForm,
  openFormModal,
} from '../../../equipment/equipment-form';
import { whenShown } from '../../../settings/group/focus-setting';

type Machine = DeepReadonly<IRoastingMachine>;

/**
 * One form to add and to edit a roasting machine, in a modal on a phone and
 * beside the list on a wide tablet: "×", the title and "Save" in the head,
 * then the name, which it needs, the notes and the photos. Archiving is an
 * action of the machine, not a field.
 */
@Component({
  selector: 'app-roasting-machine-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    NgTemplateOutlet,
    CellComponent,
    CellGridComponent,
    PhotoAddComponent,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
  ],
  styleUrl: './roasting-machine-form.component.scss',
  template: `
    <ion-header>
      <ion-toolbar class="bq-head">
        <ion-buttons slot="start">
          <ion-button [attr.aria-label]="t('CLOSE')" (click)="close()">
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        @if (!narrow()) {
          <!-- Not ion-title: the title may wrap. -->
          <div class="bq-form-title centred">
            <ng-container [ngTemplateOutlet]="title" />
          </div>
        }
        <ion-buttons slot="end">
          <ion-button class="save" [disabled]="saving()" (click)="save()">{{
            t('SAVE')
          }}</ion-button>
        </ion-buttons>
      </ion-toolbar>
      <!-- The title below ✕ and Save, where they leave it no room. -->
      @if (narrow()) {
        <ion-toolbar class="bq-head title-row">
          <div class="bq-form-title">
            <ng-container [ngTemplateOutlet]="title" />
          </div>
        </ion-toolbar>
      }
    </ion-header>
    <ng-template #title>
      <span
        [id]="titleId"
        role="heading"
        tabindex="-1"
        [attr.aria-level]="headingLevel"
        >{{
          t(
            machine()
              ? 'ROASTING_MACHINE_FORM_EDIT'
              : 'ROASTING_MACHINE_FORM_NEW'
          )
        }}</span
      >
    </ng-template>
    <ion-content>
      <section
        class="bq-card bq-form-card"
        [attr.aria-label]="t('ROASTING_SECTION.BEAN.ROASTER_MACHINE')"
      >
        <app-cell-grid [maxColumns]="1">
          <app-cell
            class="name"
            label="NAME"
            kind="text"
            [required]="true"
            [error]="nameMissing() ? 'NAME_REQUIRED' : ''"
            [value]="typedName()"
            (valueChange)="setName($event)"
          />
          <app-cell
            class="notes"
            label="NOTES"
            kind="text"
            [multiline]="true"
            [value]="note()"
            (valueChange)="note.set($event)"
          />
        </app-cell-grid>
        <photo-add class="photos" [(data)]="photos" [name]="typedName()" />
      </section>
    </ion-content>
  `,
})
export class RoastingMachineFormComponent implements OnInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly store = inject(RoastingMachineStore);
  private readonly commands = inject(RoastingMachineCommands);
  private readonly announcer = inject(Announcer);
  private readonly uiImage = inject(UIImage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiAnalytics = inject(UIAnalytics);
  protected readonly t = appText();
  private readonly textScale = appTextScale();
  private readonly windowSize = windowSizes();
  /** Where ✕ and Save leave the title no room, it gets a row of its own. */
  protected readonly narrow = computed(() => {
    this.windowSize();
    const scale = this.textScale();
    return scale >= 1.75 || window.innerWidth / scale < NARROW_SCREEN;
  });

  public static readonly COMPONENT_ID = 'roasting-machine-form';
  protected readonly titleId = 'roasting-machine-form-title';

  /**
   * The form as a full screen modal, which guards its own closing; resolves
   * with the uuid of the machine saved, undefined when it was closed.
   */
  public static async open(
    modalController: ModalController,
    props: { machine?: Machine; name?: string; forRoast?: boolean },
  ): Promise<string | undefined> {
    const { data, role } = await openFormModal<string>(
      modalController,
      RoastingMachineFormComponent,
      props,
    );
    return role === 'saved' ? data : undefined;
  }

  /** The machine to edit; none for a new one. */
  public readonly machine = input<Machine | undefined>(undefined);
  /** The name a new machine starts with, e.g. what was searched for. */
  public readonly name = input('');
  /** A new machine is chosen for the roast that opened the form. */
  public readonly forRoast = input(false);
  /** The form is done, `true` when it saved. */
  public readonly closed = output<boolean>();

  /** The machine as stored now, never a copy the list shows otherwise. */
  private readonly stored = computed(() => {
    const uuid = this.machine()?.config.uuid;
    return uuid
      ? this.store.entries().find((entry) => entry.config.uuid === uuid)
      : undefined;
  });
  protected readonly typedName = linkedSignal(
    () => this.stored()?.name ?? this.name(),
  );
  protected readonly note = linkedSignal(() => this.stored()?.note ?? '');
  protected readonly photos = linkedSignal<RoastingMachine>(() => {
    const stored = this.stored();
    return stored ? toLegacyRoastingMachine(stored) : new RoastingMachine();
  });
  protected readonly nameMissing = signal(false);

  private readonly equipment = injectEquipmentForm({
    question: 'ROASTING_MACHINE_FORM_DISCARD',
    initial: () => ({
      name: this.stored()?.name ?? this.name(),
      note: this.stored()?.note ?? '',
      attachments: this.stored()?.attachments ?? [],
    }),
    current: () => ({
      name: this.typedName(),
      note: this.note(),
      attachments: this.photos().attachments,
    }),
    closed: this.closed,
    photos: () => this.photos(),
  });
  protected readonly headingLevel = this.equipment.headingLevel;
  protected readonly saving = this.equipment.saving;

  public constructor() {
    addIcons({ closeOutline });
    // Beside the list nothing moves the focus to the form that took the
    // place of the detail; it is read from its title.
    afterNextRender(() => {
      if (!this.equipment.hostModal) {
        void this.focusTitle();
      }
    });
  }

  public ngOnInit(): void {
    this.uiAnalytics.trackEvent(
      ROASTING_MACHINE_TRACKING.TITLE,
      this.machine()
        ? ROASTING_MACHINE_TRACKING.ACTIONS.EDIT
        : ROASTING_MACHINE_TRACKING.ACTIONS.ADD,
    );
  }

  protected setName(name: string): void {
    this.typedName.set(name);
    if (name.trim()) {
      this.nameMissing.set(false);
    }
  }

  /** "×", Android back and Escape: asks first when something changed. */
  public close(): Promise<void> {
    return this.equipment.guard.confirmDismiss();
  }

  /** Beside the list: whether another machine may replace the form. */
  public confirmLeave(): Promise<boolean> {
    return this.equipment.guard.confirmLeave();
  }

  protected save(): Promise<void> {
    return this.equipment.run(() => this.write());
  }

  private async write(): Promise<void> {
    const name = this.typedName().trim();
    if (!name) {
      this.nameMissing.set(true);
      this.announcer.announce(this.t('NAME_REQUIRED'));
      this.host.nativeElement
        .querySelector<HTMLElement>('app-cell.name .value')
        ?.focus();
      return;
    }
    const stored = this.stored();
    // The photos taken off are known by this entry; saving puts a new one in
    // its place.
    const photos = this.photos();
    const fields = {
      name,
      note: this.note(),
      attachments: [...photos.attachments],
    };
    let uuid: string | undefined;
    if (stored) {
      const machine = toLegacyRoastingMachine(stored);
      Object.assign(machine, fields);
      uuid = (await storedOrReported(this.uiAlert, () =>
        this.commands.edit(machine),
      ))
        ? stored.config.uuid
        : undefined;
    } else {
      const machine = Object.assign(new RoastingMachine(), fields);
      await storedOrReported(this.uiAlert, async () => {
        uuid = await this.commands.add(machine);
        return uuid !== undefined;
      });
    }
    if (uuid === undefined) {
      return;
    }
    await this.uiImage.deleteRemovedPhotos(photos);
    this.uiAnalytics.trackEvent(
      ROASTING_MACHINE_TRACKING.TITLE,
      stored
        ? ROASTING_MACHINE_TRACKING.ACTIONS.EDIT_FINISH
        : ROASTING_MACHINE_TRACKING.ACTIONS.ADD_FINISH,
    );
    void this.uiToast.showInfoToast(
      this.t(
        stored
          ? 'TOAST_ROASTING_MACHINE_EDITED_SUCCESSFULLY'
          : this.forRoast()
            ? 'ROASTING_MACHINE_ADDED_FOR_ROAST'
            : 'TOAST_ROASTING_MACHINE_ADDED_SUCCESSFULLY',
        { name },
      ),
      false,
    );
    await this.equipment.leave(true, uuid);
  }

  private async focusTitle(): Promise<void> {
    const title = this.host.nativeElement.querySelector<HTMLElement>(
      `#${this.titleId}`,
    );
    if (title) {
      await whenShown(title);
      title.focus();
    }
  }
}
