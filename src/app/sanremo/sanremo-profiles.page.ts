import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';

import { IonContent, IonHeader, IonIcon, IonSearchbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';

import { FilePicker } from '@capawesome/capacitor-file-picker';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { HeaderButtonComponent } from '../../components/header/header-button.component';
import { HeaderComponent } from '../../components/header/header.component';
import { DetailGroupComponent } from '../../components/ui/detail/detail-group.component';
import { OpenRowComponent } from '../../components/ui/open-row/open-row.component';
import { SearchbarNameDirective } from '../../directive/searchbar-name.directive';
import { UILog } from '../../services/uiLog';
import {
  ownProfileRecipe,
  readSanremoProfileFile,
} from '../../stores/sanremo/own-profile-rules';
import {
  builtinPlacements,
  libraryGroups,
  newSanremoRecipe,
  profileCounts,
  SanremoProfileSort,
  searchProfiles,
  shownBuiltins,
  sortOwnProfiles,
} from '../../stores/sanremo/profile-list-rules';
import {
  placeText,
  profileLine,
  stagesText,
} from '../../stores/sanremo/profile-text-rules';
import { SanremoLibraryStore } from '../../stores/sanremo/sanremo-library.store';
import { SanremoMachines } from '../../stores/sanremo/sanremo-machines.service';
import { SanremoProfileCommands } from '../../stores/sanremo/sanremo-profile-commands';
import { SanremoProfileStore } from '../../stores/sanremo/sanremo-profile.store';
import {
  keyOfSlot,
  machineSlots,
  profilePlacements,
  SanremoSlotRecord,
} from '../../stores/sanremo/slot-journal-rules';
import { machineWay } from '../preparation/machine/machine-way';
import { openChoice } from '../settings/group/open-choice';
import { sanremoLibraryPath, sanremoProfilePath } from './sanremo-paths';
import { SanremoProfileLinks } from './sanremo-profile-links.service';
import { srLine } from './sr-text';

const GROUP_NAMES: Readonly<Record<string, string>> = {
  meticulous: 'Meticulous',
  decent: 'Decent',
  lever: 'Lever',
  turbo: 'Turbo',
  antigravity: 'Antigravity',
};

/** The heading of each card, as shown and with the count in words. */
const HEADINGS = {
  hits: {
    shown: 'SANREMO_PROFILE_HITS',
    said: 'SANREMO_PROFILE_HITS_SAID',
  },
  own: { shown: 'SANREMO_PROFILE_OWN', said: 'SANREMO_PROFILE_OWN_SAID' },
  builtin: {
    shown: 'SANREMO_PROFILE_BUILTIN',
    said: 'SANREMO_PROFILE_BUILTIN_SAID',
  },
  library: {
    shown: 'SANREMO_PROFILE_LIBRARY',
    said: 'SANREMO_PROFILE_LIBRARY_SAID',
  },
} as const;

/** A card of the page with its rows; the heading says how many profiles it stands for. */
interface Group {
  readonly kind: 'hits' | 'own' | 'builtin' | 'library';
  readonly heading: string;
  readonly said: string;
  readonly icon: string;
  readonly count: number;
  readonly rows: readonly Row[];
}

interface Row {
  readonly id: string;
  readonly name: string;
  readonly line: string;
}

/**
 * The profiles of a Sanremo YOU: own ones, the built-in ones
 * and the library by group, with search, "New profile" and the import from
 * a file. Where a profile lies comes from the slot journal of this machine.
 */
@Component({
  selector: 'app-sanremo-profiles-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderButtonComponent,
    HeaderComponent,
    DetailGroupComponent,
    OpenRowComponent,
    SearchbarNameDirective,
    IonSearchbar,
    IonContent,
    IonHeader,
    IonIcon,
  ],
  styleUrl: './sanremo-page.scss',
  templateUrl: './sanremo-profiles.page.html',
})
export class SanremoProfilesPage {
  private readonly translate = inject(TranslateService);
  protected readonly way = machineWay();
  private readonly store = inject(SanremoProfileStore);
  private readonly library = inject(SanremoLibraryStore);
  private readonly commands = inject(SanremoProfileCommands);
  private readonly links = inject(SanremoProfileLinks);
  private readonly uiLog = inject(UILog);
  private readonly chooseSort = openChoice();

  protected readonly machineUuid = this.way.uuid ?? '';

  protected readonly query = signal('');
  protected readonly sort = signal<SanremoProfileSort>('group');

  private readonly slots = computed(() =>
    machineSlots(
      this.store.slots() as readonly SanremoSlotRecord[],
      this.machineUuid,
    ),
  );

  protected readonly own = computed<Row[]>(() =>
    sortOwnProfiles(this.store.profiles(), this.sort()).map((entry) => {
      const recipe = ownProfileRecipe(entry);
      return {
        id: entry.config.uuid,
        name: entry.name,
        line: recipe
          ? srLine(
              this.translate,
              profileLine(
                recipe.profile,
                profilePlacements(this.slots(), entry.config.uuid, entry.data),
                true,
              ),
            )
          : (this.translate.instant('SANREMO_PROFILE_DAMAGED') as string),
      };
    }),
  );

  private readonly builtins = this.library.builtins;

  private readonly counts = computed(() =>
    profileCounts(this.library.profiles(), this.store.profiles().length),
  );
  protected readonly builtinCount = computed(() => this.counts().builtin);

  protected readonly shownBuiltins = computed<Row[]>(() =>
    shownBuiltins(this.builtins(), this.slots()).map((profile) => {
      const index = this.builtins().indexOf(profile);
      // A built-in profile names only the key it lies on, not its mode.
      const onKey = builtinPlacements(index, this.slots()).filter(
        ({ slot }) => keyOfSlot(slot) !== null,
      );
      return {
        id: profile.id,
        name: profile.name,
        line: srLine(this.translate, [
          stagesText(profile.profile.stages.length),
          ...onKey.map(({ slot }) => placeText(slot)),
        ]),
      };
    }),
  );

  protected readonly groups = computed(() =>
    libraryGroups(this.library.profiles() ?? []).map(({ group, count }) => ({
      group,
      name: GROUP_NAMES[group] ?? group,
      count: this.translate.instant('SANREMO_PROFILE_COUNT', {
        count,
      }) as string,
    })),
  );

  protected readonly libraryCount = computed(() => this.counts().library);

  protected readonly hits = computed(() =>
    searchProfiles(
      this.store.profiles(),
      this.library.profiles() ?? [],
      this.query(),
    ),
  );

  /** "Group" or "Name". */
  protected readonly order = computed(
    () =>
      this.translate.instant(
        this.sort() === 'name'
          ? 'SANREMO_PROFILE_SORT_NAME'
          : 'SANREMO_PROFILE_SORT_GROUP',
      ) as string,
  );

  /** The cards: what a search has found, else own, built-in and the library by group. */
  protected readonly shown = computed((): Group[] => {
    if (this.query().trim()) {
      return [
        this.group(
          'hits',
          this.hits().map(({ id, name }) => ({ id, name, line: '' })),
        ),
      ];
    }
    return [
      this.group('own', this.own()),
      this.group('builtin', this.shownBuiltins(), this.builtinCount()),
      this.group(
        'library',
        this.groups().map(({ group, name, count }) => ({
          id: group,
          name,
          line: count,
        })),
        this.libraryCount(),
      ),
    ].filter(({ count }) => count > 0);
  });

  public constructor() {
    addIcons({ addOutline });
    inject(SanremoMachines).use(this.machineUuid, inject(DestroyRef));
  }

  private group(
    kind: Group['kind'],
    rows: readonly Row[],
    count = rows.length,
  ): Group {
    return {
      kind,
      heading: `${this.translate.instant(HEADINGS[kind].shown)} · ${count}`,
      said: this.translate.instant(HEADINGS[kind].said, { count }) as string,
      icon: kind === 'own' ? 'beanconqueror-nodo-chart-line-multiple' : '',
      count,
      rows,
    };
  }

  protected back(): void {
    void this.way.back();
  }

  protected open(id: string): void {
    void this.way.forward(sanremoProfilePath(this.machineUuid, id));
  }

  protected openGroup(group: string): void {
    void this.way.forward(sanremoLibraryPath(this.machineUuid, group));
  }

  protected search(value: string | null | undefined): void {
    this.query.set(value ?? '');
  }

  protected async chooseOrder(): Promise<void> {
    const chosen = await this.chooseSort<SanremoProfileSort>(
      this.translate.instant('SANREMO_PROFILE_SORT') as string,
      [
        { value: 'group', label: 'SANREMO_PROFILE_SORT_GROUP' },
        { value: 'name', label: 'SANREMO_PROFILE_SORT_NAME' },
      ],
      this.sort(),
    );
    if (chosen) {
      this.sort.set(chosen);
    }
  }

  protected async addProfile(): Promise<void> {
    const uuid = await this.commands.addRecipe(
      newSanremoRecipe(
        this.translate.instant('SANREMO_PROFILE_NEW_NAME') as string,
      ),
    );
    if (uuid) {
      this.open(uuid);
    }
  }

  protected async importFile(): Promise<void> {
    const text = await this.pickText();
    if (text === undefined) {
      return;
    }
    const uuid = await this.links.preview(readSanremoProfileFile(text), 'file');
    if (uuid) {
      this.open(uuid);
    }
  }

  /** The text of the file picked; undefined when none was. */
  private async pickText(): Promise<string | undefined> {
    try {
      const { files } = await FilePicker.pickFiles({
        limit: 1,
        readData: true,
      });
      const data = files?.[0]?.data;
      if (!data) {
        return undefined;
      }
      const binary = atob(data);
      return new TextDecoder().decode(
        Uint8Array.from(binary, (char) => char.charCodeAt(0)),
      );
    } catch (error) {
      // Closing the picker rejects as well.
      this.uiLog.info(
        'Sanremo YOU - no profile file picked',
        error instanceof Error ? error.name : typeof error,
      );
      return undefined;
    }
  }
}

export default SanremoProfilesPage;
