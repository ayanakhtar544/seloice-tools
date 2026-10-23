import type { SlideData } from '@/lib/pptxParser';

export async function parsePdf(file: File): Promise<SlideData[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();

  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer() });

  try {
    const pdf = await loadingTask.promise;
    const pages: SlideData[] = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const content = textContent.items
        .flatMap((item) => ('str' in item ? [item.str] : []))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (content) {
        pages.push({
          slideNumber: pageNumber,
          title: '',
          content: content.slice(0, 3000),
        });
      }
    }

    return pages;
  } finally {
    await loadingTask.destroy();
  }
}
