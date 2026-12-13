import { SanremoShotReference } from '../../../../classes/preparationDevice/sanremo/sanremo-shot-reference';
import { BrewBrewingGraphComponent } from '../brew-brewing-graph.component';

describe('BrewBrewingGraphComponent Sanremo shot reference in the barista mode', () => {
  function lastShot(
    reference: SanremoShotReference,
    lastRunnedProgramm: number,
  ): string {
    const element = () => ({ nativeElement: { innerText: '' } });
    const lastShotEl = element();
    const component = Object.assign(
      Object.create(BrewBrewingGraphComponent.prototype),
      {
        translate: {
          instant: (key: string, params?: { place: number }) =>
            params ? `${key} ${params.place}` : key,
        },
        uiLog: jasmine.createSpyObj('UILog', ['log']),
        smartScaleWeightPerSecondBaristaEl: element(),
        smartScaleAvgFlowPerSecondBaristaEl: element(),
        timerBaristaEl: element(),
        shotVolumeEl: element(),
        lastShotEl,
        brewComponent: {
          brewBrewingPreparationDeviceEl: {
            preparationDevice: {
              lastRunnedProgramm,
              getShotReference: () => reference,
              getActualShotData: () => ({ counterVol: 30 }),
            },
          },
        },
      },
    ) as { setLastShotInformation: (w: number, f: number, t: number) => void };
    component.setLastShotInformation(36, 1.2, 28);
    return lastShotEl.nativeElement.innerText;
  }

  it('names the program the machine reported', () => {
    expect(lastShot({ kind: 'unknown' }, 2)).toBe('SANREMO_BREW.PROGRAM_P2');
    expect(lastShot({ kind: 'program', program: 4 }, 4)).toBe(
      'SANREMO_BREW.PROGRAM_MANUAL',
    );
  });

  it('names the place BeanConqueror started, whatever program the machine reports', () => {
    expect(lastShot({ kind: 'slot', slot: 12 }, 1)).toBe(
      'SANREMO_BREW.PLACE 12',
    );
  });

  it('says that the program is unknown when the machine reported none', () => {
    expect(lastShot({ kind: 'unknown' }, 0)).toBe(
      'SANREMO_BREW.PROGRAM_UNKNOWN',
    );
  });
});
