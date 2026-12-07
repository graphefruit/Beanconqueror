import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { FilePickerWeb } from '@capawesome/capacitor-file-picker/dist/esm/web';
import { TranslateModule } from '@ngx-translate/core';

import { createMockUIAlert, createMockUILog } from '../../test-utils';
import { UIAlert } from '../uiAlert';
import { UIFileHelper } from '../uiFileHelper';
import { UIGraphHelper } from '../uiGraphHelper';
import { UILog } from '../uiLog';

describe('UIGraphHelper', () => {
  let helper: UIGraphHelper;
  let uiAlert: jasmine.SpyObj<any>;
  let uiFileHelper: jasmine.SpyObj<any>;
  let uiLog: ReturnType<typeof createMockUILog>;
  let pickFiles: jasmine.Spy;

  beforeEach(() => {
    uiAlert = createMockUIAlert();
    uiFileHelper = jasmine.createSpyObj('UIFileHelper', [
      'readJSONFile',
      'replaceInternalFileFromText',
    ]);
    uiLog = createMockUILog();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ModalController, useValue: {} },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UIFileHelper, useValue: uiFileHelper },
        { provide: UILog, useValue: uiLog },
      ],
    });
    helper = TestBed.inject(UIGraphHelper);
    pickFiles = spyOn(FilePickerWeb.prototype, 'pickFiles').and.resolveTo({
      files: [{ path: '/picked/graph.json', mimeType: '', name: 'graph.json' }],
    } as Awaited<ReturnType<FilePickerWeb['pickFiles']>>);
  });

  describe('saving a graph', () => {
    it('replaces the graph file whole, so a crash keeps the one from before', async () => {
      uiFileHelper.replaceInternalFileFromText.and.resolveTo();

      expect(await helper.saveGraph('a', { weight: [] })).toBe(
        'graphs/a_flow_profile.json',
      );
      expect(uiFileHelper.replaceInternalFileFromText).toHaveBeenCalledOnceWith(
        '{"weight":[]}',
        'graphs/a_flow_profile.json',
      );
    });
  });

  describe('choosing a graph file', () => {
    it('returns the content of the chosen file', async () => {
      uiFileHelper.readJSONFile.and.resolveTo({ weight: [] });

      expect(await helper.chooseGraph()).toEqual({ data: { weight: [] } });
      expect(uiAlert.showMessage).not.toHaveBeenCalled();
    });

    it('reports a file that cannot be read and leaves the cause to the log', async () => {
      const cause = new SyntaxError('Unexpected end of JSON input');
      uiFileHelper.readJSONFile.and.rejectWith(cause);

      expect(await helper.chooseGraph()).toBeUndefined();

      expect(uiAlert.showMessage.calls.allArgs()).toEqual([
        ['ERROR_ON_FILE_READING'],
      ]);
      expect(uiLog.error).toHaveBeenCalledOnceWith(
        'Graph file could not be read',
        cause,
      );
    });
  });

  describe('choosing a flow profile in the browser', () => {
    it('takes the bundled profile without a picker', async () => {
      spyOn(TestBed.inject(Platform), 'is').and.returnValue(false);

      const file = await helper.chooseFlowProfile();

      expect(file?.flow.weight.length).toBeGreaterThan(0);
      expect(pickFiles).not.toHaveBeenCalled();
    });
  });

  describe('choosing a flow profile on a device', () => {
    beforeEach(() => {
      spyOn(TestBed.inject(Platform), 'is').and.callFake(
        (platform: string) => platform === 'capacitor',
      );
    });

    it('stays quiet when the picker is closed without a file', async () => {
      const closed = new Error('pickFiles canceled.');
      pickFiles.and.rejectWith(closed);

      expect(await helper.chooseFlowProfile()).toBeUndefined();

      expect(uiAlert.showMessage).not.toHaveBeenCalled();
      expect(uiLog.error).not.toHaveBeenCalled();
      expect(uiLog.info).toHaveBeenCalledOnceWith('No file picked', closed);
      expect(uiFileHelper.readJSONFile).not.toHaveBeenCalled();
    });

    it('reports a picker that fails for another reason', async () => {
      const failure = new Error('Activity not found.');
      pickFiles.and.rejectWith(failure);

      expect(await helper.chooseFlowProfile()).toBeUndefined();

      expect(uiAlert.showMessage.calls.allArgs()).toEqual([
        ['ERROR_ON_FILE_READING'],
      ]);
      expect(uiLog.error).toHaveBeenCalledOnceWith(
        'File picker failed',
        failure,
      );
      expect(uiFileHelper.readJSONFile).not.toHaveBeenCalled();
    });

    it('stays quiet when the picker hands back no path', async () => {
      pickFiles.and.resolveTo({ files: [] });

      expect(await helper.chooseFlowProfile()).toBeUndefined();

      expect(uiAlert.showMessage).not.toHaveBeenCalled();
      expect(uiFileHelper.readJSONFile).not.toHaveBeenCalled();
    });

    it('reports a file that cannot be read once', async () => {
      uiFileHelper.readJSONFile.and.rejectWith(new Error('read failed'));

      expect(await helper.chooseFlowProfile()).toBeUndefined();

      expect(uiAlert.showMessage.calls.allArgs()).toEqual([
        ['ERROR_ON_FILE_READING'],
      ]);
    });

    it('reports a readable file without a flow as invalid', async () => {
      uiFileHelper.readJSONFile.and.resolveTo({ beans: [] });

      expect(await helper.chooseFlowProfile()).toBeUndefined();

      expect(uiAlert.showMessage.calls.allArgs()).toEqual([
        ['INVALID_FILE_FORMAT'],
      ]);
      expect(uiLog.error).not.toHaveBeenCalled();
    });

    it('hands on the flow of the chosen file', async () => {
      uiFileHelper.readJSONFile.and.resolveTo({ weight: [] });

      expect(await helper.chooseFlowProfile()).toEqual({
        flow: { weight: [] } as never,
      });
      expect(uiAlert.showMessage).not.toHaveBeenCalled();
    });
  });
});
