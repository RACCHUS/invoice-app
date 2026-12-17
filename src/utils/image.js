// Letterhead images are resized in the browser and stored as data URLs in the profile document,
// so no file storage bucket is needed. Firestore documents are limited to 1 MiB, so each image is
// kept under maxBytes by shrinking it until it fits.
const loadImage = file => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
  image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file could not be read as an image. Use a PNG or JPEG.')); };
  image.src = url;
});

const hasTransparency = (context, width, height) => {
  const { data } = context.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 16) if (data[i] < 250) return true;
  return false;
};

export async function compressImage(file, { maxWidth = 1800, maxBytes = 350 * 1024 } = {}) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file (PNG or JPEG).');
  const image = await loadImage(file);
  let width = Math.min(image.naturalWidth, maxWidth);
  for (let attempt = 0; attempt < 8; attempt++) {
    const height = Math.round(image.naturalHeight * width / image.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, width, height);
    // Logos with transparent backgrounds stay PNG; everything else becomes a smaller JPEG on white.
    let dataUrl = file.type === 'image/png' && hasTransparency(context, width, height) ? canvas.toDataURL('image/png') : '';
    if (!dataUrl || dataUrl.length > maxBytes) {
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    }
    if (dataUrl.length <= maxBytes) return { dataUrl, width, height };
    width = Math.round(width * 0.8);
  }
  throw new Error('That image is too large even after resizing. Try a smaller file.');
}
