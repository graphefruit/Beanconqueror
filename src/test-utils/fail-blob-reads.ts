/**
 * Lets every read of a blob through FileReader fail, as when the system takes
 * back the memory of a large blob while it is read.
 */
export function failBlobReads(): void {
  spyOn(FileReader.prototype, 'readAsDataURL').and.callFake(function (
    this: FileReader,
  ) {
    this.dispatchEvent(new ProgressEvent('error'));
    this.dispatchEvent(new ProgressEvent('loadend'));
  });
}
