import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { BrewBrewingComponent } from '../brew-brewing.component';

describe('Saving the flow profile of a brew', () => {
  let fileHelper: jasmine.SpyObj<
    Pick<UIFileHelper, 'replaceInternalFileFromText'>
  >;
  let capacitor: boolean;

  beforeEach(() => {
    capacitor = true;
    fileHelper = jasmine.createSpyObj('UIFileHelper', [
      'replaceInternalFileFromText',
    ]);
    fileHelper.replaceInternalFileFromText.and.resolveTo();
  });

  function brewing(): BrewBrewingComponent {
    return Object.assign(Object.create(BrewBrewingComponent.prototype), {
      uiFileHelper: fileHelper,
      platform: { is: () => capacitor },
      brewBrewingGraphEl: {
        flow_profile_raw: new BrewFlow(),
        reference_profile_raw: new BrewFlow(),
      },
    }) as BrewBrewingComponent;
  }

  it('replaces the file of the brew whole', async () => {
    expect(await brewing().saveFlowProfile('a')).toBe(
      'brews/a_flow_profile.json',
    );
    expect(await brewing().saveReferenceFlowProfile('a')).toBe(
      'importedGraph/a_flow_profile.json',
    );

    expect(
      fileHelper.replaceInternalFileFromText.calls
        .allArgs()
        .map(([, path]) => path),
    ).toEqual([
      'brews/a_flow_profile.json',
      'importedGraph/a_flow_profile.json',
    ]);
  });

  it('leaves the file of a stored brew alone and writes beside it', async () => {
    expect(await brewing().saveFlowProfile('a', true)).toBe(
      'brews/a_flow_profile.new.json',
    );
    expect(fileHelper.replaceInternalFileFromText).toHaveBeenCalledOnceWith(
      JSON.stringify(new BrewFlow()),
      'brews/a_flow_profile.new.json',
    );
  });

  it('fails when the file cannot be written, so the form can tell', async () => {
    fileHelper.replaceInternalFileFromText.and.rejectWith(
      new Error('disk full'),
    );

    await expectAsync(brewing().saveFlowProfile('a')).toBeRejectedWithError(
      'disk full',
    );
    await expectAsync(
      brewing().saveReferenceFlowProfile('a'),
    ).toBeRejectedWithError('disk full');
  });

  it('gives no path in the browser, which has no files', async () => {
    capacitor = false;

    expect(await brewing().saveFlowProfile('a')).toBe('');
    expect(await brewing().saveReferenceFlowProfile('a')).toBe('');
    expect(fileHelper.replaceInternalFileFromText).not.toHaveBeenCalled();
  });
});
