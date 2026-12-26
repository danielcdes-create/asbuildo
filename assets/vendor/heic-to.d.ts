export function isHeic(blob: Blob): Promise<boolean>;

export function heicTo(options: {
  blob: Blob;
  type: 'image/jpeg';
  quality?: number;
}): Promise<Blob>;
