const LONGEST = 2400; // pixels: an A4 page at about 200 dots per inch, easy to read on a phone

/**
 * A phone photo is often larger than the limit and lies on its side (only a note inside the file says how to turn it). Drawing it once
 * gives an upright, smaller picture without the hidden data of the camera. A PDF, or a picture that cannot be drawn, goes as it is.
 */
export async function prepareScan(file: File): Promise<File> {
  if (!/^image\/(jpeg|png)$/.test(file.type) || typeof createImageBitmap !== 'function') return file;
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, LONGEST / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    return blob ? new File([blob], 'scan.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}
