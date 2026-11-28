import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { PreparationSortComponent } from '../../../app/preparation/preparation-sort/preparation-sort.component';
import { Preparation } from '../../../classes/preparation/preparation';
import { PREPARATION_SEGMENT } from '../../../enums/preparations/preparationSegment';
import { PREPARATION_SORT_AFTER } from '../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../enums/preparations/preparationSortOrder';
import { IPreparationPageSort } from '../../../interfaces/preparation/iPreparationPageSort';
import { UIHelper } from '../../uiHelper';
import { PreparationSortFilterHelperService } from '../preparation-sort-filter-helper.service';

const BY_NAME: IPreparationPageSort = {
  sort_after: PREPARATION_SORT_AFTER.NAME,
  sort_order: PREPARATION_SORT_ORDER.ASCENDING,
};

function preparation(name: string, finished = false): Preparation {
  const entry = new Preparation();
  entry.name = name;
  entry.finished = finished;
  entry.config.uuid = name;
  return entry;
}

describe('PreparationSortFilterHelperService', () => {
  let modalCtrl: jasmine.SpyObj<ModalController>;
  let dismissed: unknown;

  beforeEach(() => {
    dismissed = undefined;
    const modal = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: jasmine
        .createSpy('onWillDismiss')
        .and.callFake(() => Promise.resolve(dismissed)),
    };
    modalCtrl = jasmine.createSpyObj<ModalController>('ModalController', [
      'create',
    ]);
    modalCtrl.create.and.resolveTo(modal as unknown as HTMLIonModalElement);
    TestBed.configureTestingModule({
      providers: [
        { provide: ModalController, useValue: modalCtrl },
        {
          provide: UIHelper,
          useValue: {
            cloneData: <T>(value: T): T =>
              JSON.parse(JSON.stringify(value)) as T,
          },
        },
      ],
    });
  });

  const service = () => TestBed.inject(PreparationSortFilterHelperService);

  it('opens the sort on a copy and returns the chosen sort', async () => {
    const sort: IPreparationPageSort = {
      sort_after: PREPARATION_SORT_AFTER.UNKNOWN,
      sort_order: PREPARATION_SORT_ORDER.UNKNOWN,
    };
    dismissed = { data: { preparation_sort: BY_NAME } };

    expect(await service().showSort(sort)).toEqual(BY_NAME);

    const options = modalCtrl.create.calls.mostRecent().args[0];
    expect(options.component).toBe(PreparationSortComponent);
    const shown = (
      options.componentProps as { preparation_sort: IPreparationPageSort }
    ).preparation_sort;
    expect(shown).toEqual(sort);
    expect(shown).not.toBe(sort);
  });

  it('returns no sort when the dialog closes without one', async () => {
    expect(await service().showSort(BY_NAME)).toBeUndefined();
    dismissed = { data: {} };
    expect(await service().showSort(BY_NAME)).toBeUndefined();
  });

  it('views the methods of a segment searched and sorted, on copies', () => {
    const preparations = [
      preparation('V60'),
      preparation('Aeropress'),
      preparation('Moka', true),
    ];

    const open = service().initializePreparationsView(
      PREPARATION_SEGMENT.OPEN,
      preparations,
      '',
      BY_NAME,
    );
    expect(open.map((entry) => entry.name)).toEqual(['Aeropress', 'V60']);
    expect(open[0]).not.toBe(preparations[1]);

    const archive = service().initializePreparationsView(
      PREPARATION_SEGMENT.ARCHIVE,
      preparations,
      'mo',
      BY_NAME,
    );
    expect(archive.map((entry) => entry.name)).toEqual(['Moka']);
  });
});
