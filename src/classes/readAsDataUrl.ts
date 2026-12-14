/**
 * The content of `blob` as a data URL. Rejects when it cannot be read, as
 * when the system takes back the memory of a large blob while it is read.
 */
export function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    // Also after a failed read, which leaves no result.
    reader.onloadend = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') {
        reject(reader.error ?? new Error('The data could not be read'));
        return;
      }
      resolve(dataUrl);
    };
    reader.readAsDataURL(blob);
  });
}
