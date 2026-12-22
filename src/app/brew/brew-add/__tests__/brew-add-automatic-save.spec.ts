import {
  ChangeDetectionStrategy,
  Component,
  forwardRef,
  NO_ERRORS_SCHEMA,
  output,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { provideTranslateService, TranslatePipe } from '@ngx-translate/core';

import { BrewBrewingComponent } from '../../../../components/brews/brew-brewing/brew-brewing.component';
import { BrewAddComponent } from '../brew-add.component';
import { brewAddStubs } from './brew-add-stubs';

/** The brew form as far as its parent sees it here. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- the selector of the real form
  selector: 'brew-brewing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  providers: [
    {
      provide: BrewBrewingComponent,
      useExisting: forwardRef(() => BrewingStubComponent),
    },
  ],
})
class BrewingStubComponent {
  public readonly automaticSave = output<void>();
  public readonly barButtons = () => ({
    phase: 'done',
    side: [],
    main: 'save',
  });
  public readonly barClock = () => '0:24';
  public readonly barIgnored = () => false;
  public readonly preparationDeviceSection = () => undefined;
}

/** Two new brews open at the same time, e.g. one still closing. */
describe('BrewAddComponent saving automatically', () => {
  let forms: ComponentFixture<BrewAddComponent>[];

  beforeEach(async () => {
    TestBed.overrideComponent(BrewAddComponent, {
      set: {
        imports: [BrewingStubComponent, TranslatePipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    TestBed.configureTestingModule({
      providers: [
        ...brewAddStubs(),
        provideTranslateService(),
        provideZonelessChangeDetection(),
      ],
    });
    forms = [0, 1].map(() => TestBed.createComponent(BrewAddComponent));
    // The form is built a frame after its head.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => setTimeout(resolve));
    await Promise.all(forms.map((form) => form.whenStable()));
  });

  it('saves the brew whose countdown has run out, not the one of another form', () => {
    const [first, second] = forms.map((form) =>
      spyOn(form.componentInstance, 'finish').and.resolveTo(),
    );
    const brewing = forms[0].debugElement.query(
      By.directive(BrewingStubComponent),
    ).componentInstance as BrewingStubComponent;

    brewing.automaticSave.emit();

    expect(first).toHaveBeenCalledOnceWith(true);
    expect(second).not.toHaveBeenCalled();
  });
});
