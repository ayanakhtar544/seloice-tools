// File: src/app/tools/ppt-smart-notes/page.tsx
import PptSmartNotesClient from './PptSmartNotesClient';

export const metadata = {
  title: 'PPT & PDF Smart Notes — AI Lecture Notes Generator | Seloice',
  description:
    'Upload a PowerPoint or text-based PDF and generate AI short notes, detailed notes, formula sheets, important points, revision summaries, and practice questions.',
};

export default function PptSmartNotesPage() {
  return <PptSmartNotesClient />;
}
