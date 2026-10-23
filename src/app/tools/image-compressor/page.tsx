// File: src/app/tools/image-compressor/page.tsx
import ImageCompressorClient from './ImageCompressorClient';

export const metadata = {
  title: 'Free File Compressor — Images & PDF | Seloice',
  description:
    'Compress JPEG, PNG, WebP, GIF, BMP, and AVIF images or optimize PDFs in your browser. Batch processing, quality controls, and resizing. Free and private.',
};

export default function ImageCompressorPage() {
  return <ImageCompressorClient />;
}
