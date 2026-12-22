import { ThemeService } from '../../../../services/theme/theme.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIExcel } from '../../../../services/uiExcel';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { BackupCommands } from '../../../../stores/settings/backup-commands';
import { SectionHarness } from '../../../../test-utils/settings-section-harness';
import { DataBackupComponent } from '../data-backup.component';

/** The sentence on top: when the newest automatic backup was written. */
describe('DataBackupComponent date of the automatic backup', () => {
  const WRITTEN = new Date(2026, 11, 3, 23, 0).getTime();
  let harness: SectionHarness<DataBackupComponent>;
  let lastAutomaticBackup: jasmine.Spy;
  let found: boolean;
  let brews: number;
  let now: jasmine.Spy;

  function status(): string {
    return harness.element.querySelector('.status p').textContent;
  }

  beforeEach(async () => {
    found = true;
    now = spyOn(Date, 'now').and.returnValue(
      new Date(2026, 11, 3, 23, 30).getTime(),
    );
    brews = 6012;
    lastAutomaticBackup = jasmine
      .createSpy('lastAutomaticBackup')
      .and.resolveTo(WRITTEN);
    harness = new SectionHarness(DataBackupComponent, [
      {
        provide: BackupCommands,
        useValue: {
          lastAutomaticBackup,
          hasBackupToRestore: () => Promise.resolve(found),
          deviceSummary: () => ({
            counts: { BREWS: brews, BEANS: 12, PREPARATION: 2, MILL: 1 },
            newest: undefined,
          }),
          writeExport: () => Promise.resolve(0),
          shareExport: () => Promise.resolve(),
        },
      },
      {
        provide: UIAlert,
        useValue: {
          withLoadingSpinner: <T>(work: () => Promise<T>) => work(),
          showMessage: () => Promise.resolve(),
        },
      },
      { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      { provide: UIExcel, useValue: {} },
      { provide: UIFileHelper, useValue: {} },
      { provide: UIHelper, useValue: {} },
      { provide: ThemeService, useValue: {} },
      { provide: PreparationStore, useValue: { entries: () => [] } },
    ]);
    harness.configure();
    await harness.render();
  });

  it('reads it again when its page shows again, and names the day by then', async () => {
    expect(status()).toBe('Last automatic backup: today, 23:00.');

    // The page stayed open over midnight, e.g. beside the hub on a tablet.
    now.and.returnValue(new Date(2026, 11, 4, 0, 30).getTime());
    harness.element.dispatchEvent(new CustomEvent('ionViewWillEnter'));
    await harness.settle();

    expect(lastAutomaticBackup).toHaveBeenCalledTimes(2);
    expect(status()).toBe('Last automatic backup: yesterday, 23:00.');
  });

  it('reads it again after an export', async () => {
    const page = harness.component as unknown as {
      export(): Promise<void>;
    };

    await page.export();
    await harness.settle();

    expect(lastAutomaticBackup).toHaveBeenCalledTimes(2);
  });

  it('names what the device holds under it, and reads that again with it', async () => {
    // As seen: the comma is for screen readers only.
    const inventory = () =>
      [
        ...harness.element.querySelectorAll(
          '.status .bq-state span:not(.visually-hidden)',
        ),
      ]
        .map((part) => part.textContent)
        .join('');
    expect(inventory()).toBe('6012 brews · 12 beans');

    brews = 1;
    harness.element.dispatchEvent(new CustomEvent('ionViewWillEnter'));
    await harness.settle();

    expect(inventory()).toBe('1 brew · 12 beans');
  });

  it('shows a shield while there is a backup, and a warning without one', async () => {
    const icon = () =>
      harness.element.querySelector<HTMLIonIconElement>('.status ion-icon')
        .name;
    expect(icon()).toBe('shield-checkmark-outline');

    lastAutomaticBackup.and.resolveTo(undefined);
    harness.element.dispatchEvent(new CustomEvent('ionViewWillEnter'));
    await harness.settle();

    expect(status()).toBe('There is no automatic backup on this device yet.');
    expect(icon()).toBe('warning-outline');
  });

  it('leaves it alone when another page shows', async () => {
    const other = document.createElement('div');
    document.body.append(other);
    other.dispatchEvent(new CustomEvent('ionViewWillEnter'));
    other.remove();
    await harness.settle();

    expect(lastAutomaticBackup).toHaveBeenCalledTimes(1);
  });

  it('shows only the ways to restore in the welcome', async () => {
    harness.fixture.componentRef.setInput('restoreOnly', true);
    await harness.settle();

    expect(
      [...harness.element.querySelectorAll('ion-item')].map((item) => item.id),
    ).toEqual(['data.import', 'data.findBackups']);
    expect(harness.element.querySelector('app-section-title')).toBeNull();
    expect(harness.element.querySelector('.status')).toBeNull();
  });

  it('leaves out the automatic backups in the welcome when there is none', async () => {
    found = false;
    harness.fixture.componentRef.setInput('restoreOnly', true);
    await harness.settle();

    expect(
      [...harness.element.querySelectorAll('ion-item')].map((item) => item.id),
    ).toEqual(['data.import']);
  });
});
