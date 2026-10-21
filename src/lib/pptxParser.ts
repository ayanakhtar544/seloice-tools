/**
 * PPTX Parser — runs entirely in the browser.
 * PPTX files are ZIP archives containing slide XML files.
 * We use JSZip to extract and parse each slide's text content.
 */

export interface SlideData {
  slideNumber: number;
  title: string;
  content: string;
}

// Strip XML tags and decode common entities
function stripXml(xml: string): string {
  return xml
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x[0-9A-Fa-f]+;/g, ' ')
    .replace(/&#[0-9]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Extract text runs from a paragraph node text
function extractParaText(paraXml: string): string {
  // Extract <a:t> text runs, preserving line breaks from <a:br>
  const lines: string[] = [];
  // Handle line breaks
  const withBreaks = paraXml.replace(/<a:br[^>]*\/>/g, '\n').replace(/<a:br[^>]*><\/a:br>/g, '\n');
  // Extract text runs
  const runRegex = /<a:t(?:[^>]*)>([\s\S]*?)<\/a:t>/g;
  let m: RegExpExecArray | null;
  const parts: string[] = [];
  while ((m = runRegex.exec(withBreaks)) !== null) {
    parts.push(
      m[1]
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'"),
    );
  }
  return parts.join('');
}

function extractSlideText(slideXml: string): { title: string; bodyText: string } {
  // Match all <p:sp> shape containers
  const spRegex = /<p:sp[\s\S]*?<\/p:sp>/g;
  let title = '';
  const bodyParts: string[] = [];

  let spMatch: RegExpExecArray | null;
  while ((spMatch = spRegex.exec(slideXml)) !== null) {
    const sp = spMatch[0];

    // Detect title placeholder (ph type="title" or ph type="ctrTitle")
    const isTitle = /<p:ph\s[^>]*type="(?:title|ctrTitle)"/.test(sp);

    // Extract paragraphs <a:p>...</a:p>
    const paraRegex = /<a:p(?:[^>]*)>([\s\S]*?)<\/a:p>/g;
    let pMatch: RegExpExecArray | null;
    const shapeLines: string[] = [];

    while ((pMatch = paraRegex.exec(sp)) !== null) {
      const text = extractParaText(pMatch[0]).trim();
      if (text) shapeLines.push(text);
    }

    const shapeText = shapeLines.join('\n');

    if (isTitle && !title) {
      title = shapeText.split('\n')[0] || '';
    } else if (shapeText) {
      bodyParts.push(shapeText);
    }
  }

  return { title, bodyText: bodyParts.join('\n') };
}

export async function parsePptx(file: File): Promise<SlideData[]> {
  // Dynamically import JSZip to keep bundle lean
  const JSZip = (await import('jszip')).default;

  const arrayBuffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);

  // Find slide XML files (ppt/slides/slide1.xml, slide2.xml ...)
  const slideFiles: { name: string; num: number }[] = [];
  zip.forEach((relativePath) => {
    const match = relativePath.match(/^ppt\/slides\/slide(\d+)\.xml$/);
    if (match) {
      slideFiles.push({ name: relativePath, num: parseInt(match[1], 10) });
    }
  });

  // Sort by slide number
  slideFiles.sort((a, b) => a.num - b.num);

  if (slideFiles.length === 0) {
    throw new Error('No slides found. Make sure you upload a valid .pptx file.');
  }

  const slides: SlideData[] = [];

  for (const sf of slideFiles) {
    const xmlStr = await zip.file(sf.name)!.async('text');
    const { title, bodyText } = extractSlideText(xmlStr);

    // Skip completely empty slides
    const combinedText = (title + ' ' + bodyText).trim();
    if (!combinedText) continue;

    slides.push({
      slideNumber: sf.num,
      title: title.slice(0, 200),
      content: combinedText.slice(0, 3000), // cap per-slide content
    });
  }

  return slides;
}
