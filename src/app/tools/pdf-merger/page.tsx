// File: src/app/tools/pdf-merger/page.tsx
import PdfMergerClient from './PdfMergerClient';

export const metadata = {
  title: 'Free PDF Merger — Combine PDFs Online | Seloice',
  description:
    'Merge multiple PDF files into one document instantly. Drag to reorder pages. 100% free, local processing — no uploads, no sign-up required.',
};

export default function PdfMergerPage() {
  return <PdfMergerClient />;
}
