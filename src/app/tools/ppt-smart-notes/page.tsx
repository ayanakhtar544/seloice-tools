// File: src/app/tools/ppt-smart-notes/page.tsx
import PptSmartNotesClient from './PptSmartNotesClient';

export const metadata = {
  title: 'PPT to Smart Notes — AI-Powered Lecture Notes Generator | Seloice',
  description:
    'Upload your PowerPoint lecture and get AI-generated short notes, detailed notes, formula sheets, important points, quick revision, and practice questions. Free, private, exam-ready.',
};

export default function PptSmartNotesPage() {
  return <PptSmartNotesClient />;
}
