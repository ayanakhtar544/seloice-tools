// File: src/app/tools/image-compressor/page.tsx
import ImageCompressorClient from './ImageCompressorClient';

export const metadata = {
  title: 'Free Image Compressor — JPEG, PNG, WebP, GIF | Seloice',
  description:
    'Compress images of any format (JPEG, PNG, WebP, GIF, BMP) with quality control and optional resizing. Batch process multiple images. 100% free & private — no uploads.',
};

export default function ImageCompressorPage() {
  return <ImageCompressorClient />;
}
