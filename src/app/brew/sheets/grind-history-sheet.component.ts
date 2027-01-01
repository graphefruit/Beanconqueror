import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChildren,
} from '@angular/core';

import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { trophy } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { PiecesComponent } from '../../../components/ui/pieces/pieces.component';
import { SentenceComponent } from '../../../components/ui/sentence/sentence.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { PluralKeyPipe } from '../../../pipes/plural-key';
import type { GrindHistoryView, GroundRow } from './grind-history-rules';
import { StarLineComponent } from './star-line.component';

/** So many are drawn at once; whoever wants to see older ones asks for as many again. */
const AT_ONCE = 50;

/** The sheet closes with other burrs, which the brew is to have. */
export const BURRS_ROLE = 'burrs';

/**
 * The grind sizes that a bean was brewed with, one brew below the other: what each has brought,
 * so that the next one can be chosen by it. A tap takes it: the sheet closes with it, as it is
 * stored, or without an answer where it is set already.
 */
@Component({
  selector: 'app-grind-history-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    IonContent,
    IonIcon,
    NgTemplateOutlet,
    PiecesComponent,
    PluralKeyPipe,
    SentenceComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
    StarLineComponent,
    TranslatePipe,
  ],
  templateUrl: './grind-history-sheet.component.html',
  styleUrl: './grind-history-sheet.component.scss',
})
export class GrindHistorySheetComponent {
  public readonly history = input.required<GrindHistoryView>();

  private readonly injector = inject(Injector);
  private readonly keys = viewChildren<ElementRef<HTMLElement>>('key');
  private readonly count = signal(AT_ONCE);
  protected readonly rows = computed(() => {
    const { brews, rowOf } = this.history();
    return brews.slice(0, this.count()).map((brew) => rowOf(brew));
  });
  protected readonly older = computed(
    () => this.history().brews.length - this.rows().length,
  );

  public constructor() {
    addIcons({ trophy });
  }

  /** The key moves on or goes, so the focus stays with the first one that has come. */
  protected seeOlder(): void {
    const first = this.count();
    this.count.set(first + AT_ONCE);
    afterNextRender(() => this.keys().at(first)?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected close(from: EventTarget | null): Promise<void> {
    return closeSheet(from);
  }

  protected takeBurrs(from: EventTarget | null, burr: string): Promise<void> {
    return closeSheet(from, burr, BURRS_ROLE);
  }

  protected take({ currentTarget }: Event, row: GroundRow): Promise<void> {
    return row.isSet
      ? closeSheet(currentTarget)
      : closeSheet(currentTarget, row.stored, 'taken');
  }
}
