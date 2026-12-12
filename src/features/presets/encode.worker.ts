// Makes preset thumbnails off the page: reading a sketch's picture and encoding it there would block
// the page while the GPU catches up and the encoder runs.
self.onmessage = async (e: MessageEvent<{ id: number; bitmap: ImageBitmap; size: number }>) => {
  const { id, bitmap, size } = e.data;
  try {
    const c = new OffscreenCanvas(size, size);
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, size, size);
    // Fit the picture inside the square (presets are square; others are letterboxed).
    const k = Math.min(size / bitmap.width, size / bitmap.height);
    const w = bitmap.width * k, h = bitmap.height * k;
    g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
    bitmap.close();
    const blob = await c.convertToBlob({ type: 'image/webp', quality: 0.9 });
    self.postMessage({ id, blob });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
