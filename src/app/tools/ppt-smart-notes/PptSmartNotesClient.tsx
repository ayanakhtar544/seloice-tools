'use client';

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import ToolInterfaceShell from '@/components/seo/ToolInterfaceShell';
import { parsePptx, type SlideData } from '@/lib/pptxParser';
import { parsePdf } from '@/lib/pdfParser';

// ─── Types ────────────────────────────────────────────────────────────────────
type NoteType =
  | 'short_notes'
  | 'detailed_notes'
  | 'important_points'
  | 'formula_sheet'
  | 'quick_revision'
  | 'practice_questions';

type Status = 'idle' | 'parsing' | 'generating' | 'done' | 'error';

interface GeneratedNote {
  noteType: NoteType;
  content: string;
  slideCount: number;
  generatedAt: Date;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const NOTE_TYPES: { id: NoteType; label: string; emoji: string; desc: string }[] = [
  { id: 'short_notes', label: 'Short Notes', emoji: '📝', desc: 'Concise exam-focused bullet points' },
  { id: 'detailed_notes', label: 'Detailed Notes', emoji: '📖', desc: 'In-depth topic-wise explanations' },
  { id: 'important_points', label: 'Important Points', emoji: '⭐', desc: 'Key facts, definitions & exam alerts' },
  { id: 'formula_sheet', label: 'Formula Sheet', emoji: '🔢', desc: 'All equations with variable meanings' },
  { id: 'quick_revision', label: 'Quick Revision', emoji: '⚡', desc: 'Compact last-minute revision summary' },
  { id: 'practice_questions', label: 'Practice Questions', emoji: '🎯', desc: 'MCQs, short & long answer questions' },
];

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ur', label: 'Urdu' },
  { code: 'mr', label: 'Marathi' },
  { code: 'bn', label: 'Bengali' },
  { code: 'te', label: 'Telugu' },
  { code: 'ta', label: 'Tamil' },
  { code: 'gu', label: 'Gujarati' },
  { code: 'kn', label: 'Kannada' },
];

const DETAIL_LEVELS = [
  { id: 'concise', label: 'Concise', desc: 'Essential only' },
  { id: 'standard', label: 'Standard', desc: 'Balanced depth' },
  { id: 'thorough', label: 'Thorough', desc: 'Maximum detail' },
];

// Batch size: how many slides per API call (to handle large presentations)
const BATCH_SIZE = 30;

// ─── Markdown renderer (simple, no external lib) ─────────────────────────────
function renderMarkdown(md: string): React.ReactNode {
  const lines = md.split('\n');
  const elements: React.ReactNode[] = [];
  let inList = false;
  let listItems: string[] = [];
  let key = 0;

  const flushList = () => {
    if (listItems.length > 0) {
      elements.push(
        <ul key={key++} className="list-none space-y-1.5 mb-4 ml-0">
          {listItems.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-zinc-200 text-sm leading-relaxed">
              <span className="text-emerald-400 mt-0.5 flex-shrink-0">▸</span>
              <span dangerouslySetInnerHTML={{ __html: inlineFormat(item) }} />
            </li>
          ))}
        </ul>,
      );
      listItems = [];
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine;

    if (line.startsWith('#### ')) {
      flushList();
      elements.push(
        <h4 key={key++} className="text-sm font-bold text-zinc-300 mt-4 mb-1 uppercase tracking-wider">
          {line.slice(5)}
        </h4>,
      );
    } else if (line.startsWith('### ')) {
      flushList();
      elements.push(
        <h3 key={key++} className="text-base font-bold text-white mt-5 mb-2 border-l-2 border-emerald-500 pl-3">
          {line.slice(4)}
        </h3>,
      );
    } else if (line.startsWith('## ')) {
      flushList();
      elements.push(
        <h2 key={key++} className="text-lg font-black text-white mt-6 mb-3 bg-white/5 px-4 py-2 rounded-xl border border-white/10">
          {line.slice(3)}
        </h2>,
      );
    } else if (line.startsWith('# ')) {
      flushList();
      elements.push(
        <h1 key={key++} className="text-xl font-black text-white mt-6 mb-3">
          {line.slice(2)}
        </h1>,
      );
    } else if (/^[-*] /.test(line) || /^\d+\. /.test(line)) {
      inList = true;
      const itemText = line.replace(/^[-*] /, '').replace(/^\d+\. /, '').trim();
      if (itemText) listItems.push(itemText);
    } else if (line.startsWith('---')) {
      flushList();
      elements.push(<hr key={key++} className="border-white/10 my-4" />);
    } else if (line.trim() === '') {
      flushList();
    } else {
      flushList();
      elements.push(
        <p key={key++} className="text-zinc-200 text-sm leading-relaxed mb-2"
          dangerouslySetInnerHTML={{ __html: inlineFormat(line) }}
        />,
      );
    }
  }
  flushList();
  return <>{elements}</>;
}

function inlineFormat(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '<strong class="text-white font-bold">$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em class="text-zinc-300 italic">$1</em>')
    .replace(/`([^`]+)`/g, '<code class="text-emerald-300 bg-emerald-900/30 px-1.5 py-0.5 rounded text-xs font-mono">$1</code>');
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function PptSmartNotesClient() {
  const [file, setFile] = useState<File | null>(null);
  const [slides, setSlides] = useState<SlideData[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // Settings
  const [selectedNoteType, setSelectedNoteType] = useState<NoteType>('short_notes');
  const [language, setLanguage] = useState('en');
  const [detailLevel, setDetailLevel] = useState('standard');

  // Generated notes cache (per note type)
  const [notesCache, setNotesCache] = useState<Partial<Record<NoteType, GeneratedNote>>>({});
  const [activeTab, setActiveTab] = useState<NoteType>('short_notes');

  // Editor / copy state
  const [editableContent, setEditableContent] = useState<Partial<Record<NoteType, string>>>({});
  const [viewMode, setViewMode] = useState<'preview' | 'edit'>('preview');
  const [copiedType, setCopiedType] = useState<NoteType | null>(null);
  const [progress, setProgress] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const printRef = useRef<HTMLDivElement>(null);

  // ── File handling ────────────────────────────────────────────────────────
  const processFile = useCallback(async (f: File) => {
    if (!f.name.match(/\.(ppt|pptx|pdf)$/i)) {
      setErrorMsg('Please upload a .ppt, .pptx, or .pdf file.');
      setStatus('error');
      return;
    }
    setFile(f);
    setStatus('parsing');
    setErrorMsg('');
    setProgress(5);
    setProgressMsg('Reading file…');
    setNotesCache({});
    setEditableContent({});

    try {
      const isPdf = /\.pdf$/i.test(f.name);
      const parsedSlides = isPdf ? await parsePdf(f) : await parsePptx(f);
      if (parsedSlides.length === 0) {
        throw new Error(
          isPdf
            ? 'No selectable text found in this PDF. Scanned/image-only PDFs are not supported yet.'
            : 'No readable text found in this presentation. Check that the file is a valid PPTX with text content.',
        );
      }
      setSlides(parsedSlides);
      setProgress(100);
      setProgressMsg(`✅ ${parsedSlides.length} ${isPdf ? 'pages' : 'slides'} ready`);
      setStatus('done');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to parse presentation');
      setStatus('error');
    }
  }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) processFile(f);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) processFile(f);
    e.target.value = '';
  };

  // ── Generate notes ───────────────────────────────────────────────────────
  const generateNotes = useCallback(
    async (noteType: NoteType) => {
      if (slides.length === 0) return;

      setStatus('generating');
      setErrorMsg('');
      setProgress(0);
      setProgressMsg('Initializing AI…');

      try {
        // Split into batches if large presentation
        const batches: SlideData[][] = [];
        for (let i = 0; i < slides.length; i += BATCH_SIZE) {
          batches.push(slides.slice(i, i + BATCH_SIZE));
        }

        const partResults: string[] = [];
        const presentationTitle = file?.name.replace(/\.(pptx?|pdf)$/i, '') || 'Lecture';
        const sourceType = /\.pdf$/i.test(file?.name || '') ? 'pdf' : 'presentation';

        for (let bi = 0; bi < batches.length; bi++) {
          const pct = Math.round(((bi + 0.5) / batches.length) * 90);
          setProgress(pct);
          setProgressMsg(
            batches.length > 1
              ? `Processing batch ${bi + 1} of ${batches.length} (slides ${batches[bi][0].slideNumber}–${batches[bi][batches[bi].length - 1].slideNumber})…`
              : 'Generating notes…',
          );

          const response = await fetch('/api/ppt-smart-notes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              slides: batches[bi],
              noteType,
              sourceType,
              language,
              detailLevel,
              presentationTitle,
            }),
          });

          if (!response.ok) {
            const err = await response.json();
            throw new Error(err.error || 'API error');
          }

          const data = await response.json();
          partResults.push(data.content);
        }

        const finalContent = partResults.join('\n\n---\n\n');

        const note: GeneratedNote = {
          noteType,
          content: finalContent,
          slideCount: slides.length,
          generatedAt: new Date(),
        };

        setNotesCache((prev) => ({ ...prev, [noteType]: note }));
        setEditableContent((prev) => ({ ...prev, [noteType]: finalContent }));
        setActiveTab(noteType);
        setProgress(100);
        setProgressMsg('✅ Notes generated!');
        setStatus('done');
      } catch (err: any) {
        setErrorMsg(err.message || 'Generation failed');
        setStatus('error');
        setProgress(0);
      }
    },
    [slides, file, language, detailLevel],
  );

  // ── Actions ──────────────────────────────────────────────────────────────
  const copyNotes = (noteType: NoteType) => {
    const content = editableContent[noteType] || notesCache[noteType]?.content || '';
    navigator.clipboard.writeText(content);
    setCopiedType(noteType);
    setTimeout(() => setCopiedType(null), 2000);
  };

  const downloadPdf = (noteType: NoteType) => {
    const content = editableContent[noteType] || notesCache[noteType]?.content || '';
    const label = NOTE_TYPES.find((n) => n.id === noteType)?.label || noteType;
    const title = file?.name.replace(/\.(pptx?|pdf)$/i, '') || 'Lecture';

    const html = `<!DOCTYPE html><html><head>
<meta charset="utf-8">
<title>${title} – ${label}</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; color: #1a1a1a; line-height: 1.6; }
  h1 { font-size: 24px; border-bottom: 2px solid #333; padding-bottom: 8px; }
  h2 { font-size: 18px; margin-top: 24px; background: #f5f5f5; padding: 6px 12px; border-radius: 4px; }
  h3 { font-size: 15px; margin-top: 16px; border-left: 3px solid #10b981; padding-left: 10px; }
  ul { list-style: disc; padding-left: 20px; }
  code { background: #f0fdf4; border: 1px solid #d1fae5; padding: 2px 6px; border-radius: 3px; font-size: 13px; }
  p { margin: 8px 0; }
  hr { border: none; border-top: 1px solid #e5e5e5; margin: 16px 0; }
  @media print { body { max-width: 100%; } }
</style>
</head><body>
<h1>${title} — ${label}</h1>
<p style="color:#666;font-size:13px">Generated by Seloice PPT Smart Notes • ${new Date().toLocaleDateString()}</p>
<hr>
${markdownToHtml(content)}
</body></html>`;

    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank');
    if (win) {
      win.addEventListener('load', () => {
        win.focus();
        win.print();
      });
    }
  };

  const downloadMarkdown = (noteType: NoteType) => {
    const content = editableContent[noteType] || notesCache[noteType]?.content || '';
    const label = NOTE_TYPES.find((n) => n.id === noteType)?.label || noteType;
    const title = file?.name.replace(/\.(pptx?|pdf)$/i, '') || 'Lecture';
    const blob = new Blob([`# ${title} — ${label}\n\n${content}`], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title}_${noteType}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const regenerate = (noteType: NoteType) => {
    setNotesCache((prev) => {
      const next = { ...prev };
      delete next[noteType];
      return next;
    });
    setEditableContent((prev) => {
      const next = { ...prev };
      delete next[noteType];
      return next;
    });
    generateNotes(noteType);
  };

  const currentNote = notesCache[activeTab];
  const hasAnyNotes = Object.keys(notesCache).length > 0;

  return (
    <ToolInterfaceShell className="w-full max-w-6xl">
      <div className="w-full min-h-[85vh] bg-[#030305] text-white font-sans flex flex-col relative pb-16">

        {/* Background glows */}
        <div className="fixed inset-0 z-0 pointer-events-none">
          <div className="absolute top-[-10%] left-1/2 -translate-x-1/2 w-[50rem] h-[50rem] bg-emerald-600/8 rounded-full blur-[140px]" />
          <div className="absolute bottom-0 right-0 w-[35rem] h-[35rem] bg-teal-500/6 rounded-full blur-[120px]" />
          <div className="absolute top-1/3 left-0 w-[25rem] h-[25rem] bg-cyan-500/5 rounded-full blur-[100px]" />
        </div>

        <div className="relative z-10 mx-auto px-4 pt-10 md:pt-14 w-full max-w-5xl">

          {/* ── Header ─────────────────────────────────────────────────────── */}
          <div className="text-center mb-10">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-emerald-300 text-xs font-bold uppercase tracking-widest mb-5">
              <span>🤖</span> Powered by Groq LLaMA 70B
            </div>
            <h2 className="text-4xl md:text-6xl font-black italic tracking-tighter mb-4 uppercase">
              PPT + PDF{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400">
                SMART NOTES
              </span>
            </h2>
            <p className="text-zinc-400 text-sm md:text-base max-w-2xl mx-auto font-medium">
              Upload a PowerPoint or text-based PDF — get AI-generated short notes, detailed explanations, formula sheets, practice questions & more.
            </p>
          </div>

          {/* ── Step 1: Upload ──────────────────────────────────────────────── */}
          <AnimatePresence mode="wait">
            {status === 'idle' || status === 'error' ? (
              <motion.div
                key="upload"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                className="max-w-2xl mx-auto mb-8"
              >
                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`w-full border-2 border-dashed rounded-3xl p-12 flex flex-col items-center justify-center cursor-pointer transition-all
                    ${isDragging ? 'border-emerald-500 bg-emerald-500/10 scale-[1.01]'
                      : 'border-zinc-700 hover:border-emerald-500/50 bg-black/30 hover:bg-emerald-500/5'}`}
                >
                  <div className={`w-20 h-20 rounded-3xl flex items-center justify-center mb-5 transition-all ${isDragging ? 'bg-emerald-500/20' : 'bg-white/5 group-hover:bg-emerald-500/10'}`}>
                    <IconPresentation className={`w-10 h-10 ${isDragging ? 'text-emerald-300' : 'text-zinc-400'}`} />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-2">
                    {isDragging ? 'Drop your file here!' : 'Upload PowerPoint or PDF'}
                  </h3>
                  <p className="text-zinc-500 text-sm text-center max-w-xs">
                    Supports <span className="text-zinc-300 font-mono">.pptx</span> and <span className="text-zinc-300 font-mono">.pdf</span> · Files are parsed in your browser; extracted text is sent to AI
                  </p>
                  <div className="mt-5 px-6 py-2.5 bg-emerald-500/15 border border-emerald-500/30 rounded-full text-emerald-300 text-sm font-bold">
                    Browse Files
                  </div>
                  <input
                    type="file"
                    accept=".ppt,.pptx,.pdf,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </div>

                {status === 'error' && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mt-4 p-4 bg-red-500/10 border border-red-500/30 rounded-2xl text-red-400 text-sm text-center"
                  >
                    ⚠️ {errorMsg}
                  </motion.div>
                )}

                {/* Feature grid */}
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mt-8">
                  {NOTE_TYPES.map((nt) => (
                    <div key={nt.id} className="bg-white/3 border border-white/8 rounded-2xl p-4">
                      <div className="text-2xl mb-2">{nt.emoji}</div>
                      <p className="text-white text-xs font-bold">{nt.label}</p>
                      <p className="text-zinc-500 text-[11px] mt-0.5">{nt.desc}</p>
                    </div>
                  ))}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          {/* ── Step 2: Parsing progress ────────────────────────────────────── */}
          <AnimatePresence>
            {status === 'parsing' && (
              <motion.div
                key="parsing"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="max-w-2xl mx-auto mb-8"
              >
                <div className="bg-[#0a0a0f]/80 backdrop-blur-xl border border-white/10 rounded-3xl p-8 text-center">
                  <IconLoader className="w-10 h-10 text-emerald-400 animate-spin mx-auto mb-4" />
                  <p className="text-white font-bold mb-2">Reading document…</p>
                  <p className="text-zinc-500 text-sm">{file?.name}</p>
                  <div className="mt-4 bg-white/5 rounded-full h-2 overflow-hidden">
                    <motion.div
                      className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full"
                      animate={{ width: `${progress}%` }}
                      transition={{ duration: 0.4 }}
                    />
                  </div>
                  <p className="text-xs text-zinc-600 mt-2">{progressMsg}</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ── Step 3: Main workspace (slides parsed) ──────────────────────── */}
          <AnimatePresence>
            {(status === 'done' || status === 'generating' || (status === 'error' && slides.length > 0)) && slides.length > 0 && (
              <motion.div
                key="workspace"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                className="w-full"
              >
                {/* File info bar */}
                <div className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/20 rounded-2xl px-5 py-3 mb-6 max-w-5xl">
                  <div className="flex items-center gap-3">
                    <IconPresentation className="w-5 h-5 text-emerald-400 flex-shrink-0" />
                    <div>
                      <p className="text-white text-sm font-bold truncate max-w-[280px] md:max-w-none">{file?.name}</p>
                      <p className="text-zinc-500 text-xs">
                        {slides.length} {file?.name.toLowerCase().endsWith('.pdf') ? 'pages' : 'slides'} parsed · {(file?.size || 0) > 0 ? `${((file?.size || 0) / 1024 / 1024).toFixed(2)} MB` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setFile(null);
                      setSlides([]);
                      setStatus('idle');
                      setNotesCache({});
                      setEditableContent({});
                    }}
                    className="text-xs text-zinc-500 hover:text-red-400 transition-colors font-bold uppercase tracking-wider"
                  >
                    Change File
                  </button>
                </div>

                {/* Settings + Generate panel */}
                {status !== 'generating' && (
                  <div className="bg-[#0a0a0f]/80 backdrop-blur-xl border border-white/10 rounded-[2rem] p-6 mb-6">
                    <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest mb-5">Generate Notes</h3>

                    {/* Note type selector */}
                    <div className="mb-5">
                      <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest block mb-3">Note Type</label>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                        {NOTE_TYPES.map((nt) => {
                          const isGenerated = !!notesCache[nt.id];
                          return (
                            <button
                              key={nt.id}
                              onClick={() => setSelectedNoteType(nt.id)}
                              className={`relative p-3 rounded-xl border text-left transition-all group ${selectedNoteType === nt.id
                                  ? 'bg-emerald-500/15 border-emerald-500 text-white'
                                  : 'bg-black/40 border-white/10 text-zinc-400 hover:border-white/20 hover:text-white'
                                }`}
                            >
                              <span className="text-lg block mb-1">{nt.emoji}</span>
                              <span className="text-xs font-bold block">{nt.label}</span>
                              {isGenerated && (
                                <span className="absolute top-2 right-2 w-2 h-2 bg-emerald-400 rounded-full" title="Generated" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Language + Detail Level */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
                      <div>
                        <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest block mb-2">Language</label>
                        <select
                          value={language}
                          onChange={(e) => setLanguage(e.target.value)}
                          className="w-full bg-black/50 border border-white/10 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-emerald-500/50 transition-colors"
                        >
                          {LANGUAGES.map((l) => (
                            <option key={l.code} value={l.code} className="bg-zinc-900">
                              {l.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest block mb-2">Detail Level</label>
                        <div className="flex gap-2">
                          {DETAIL_LEVELS.map((dl) => (
                            <button
                              key={dl.id}
                              onClick={() => setDetailLevel(dl.id)}
                              className={`flex-1 py-3 px-2 rounded-xl text-xs font-bold border transition-all ${detailLevel === dl.id
                                  ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                                  : 'bg-black/40 border-white/10 text-zinc-400 hover:border-white/20'
                                }`}
                            >
                              {dl.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Generate button */}
                    <button
                      onClick={() => generateNotes(selectedNoteType)}
                      className="w-full py-5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-black uppercase tracking-widest text-sm shadow-[0_8px_0_0_#065f46] hover:translate-y-1 active:translate-y-2 active:shadow-none transition-all flex items-center justify-center gap-3"
                    >
                      <span>
                        {NOTE_TYPES.find((n) => n.id === selectedNoteType)?.emoji}
                      </span>
                      {notesCache[selectedNoteType] ? 'Regenerate' : 'Generate'}{' '}
                      {NOTE_TYPES.find((n) => n.id === selectedNoteType)?.label}
                    </button>
                  </div>
                )}

                {/* Generating progress */}
                {status === 'generating' && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="bg-[#0a0a0f]/80 border border-white/10 rounded-2xl p-6 mb-6 text-center"
                  >
                    <IconLoader className="w-8 h-8 text-emerald-400 animate-spin mx-auto mb-3" />
                    <p className="text-white font-bold mb-1">AI is generating your notes…</p>
                    <p className="text-zinc-500 text-sm mb-4">{progressMsg}</p>
                    <div className="bg-white/5 rounded-full h-2 overflow-hidden max-w-sm mx-auto">
                      <motion.div
                        className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full"
                        animate={{ width: `${progress}%` }}
                        transition={{ duration: 0.5 }}
                      />
                    </div>
                    <p className="text-xs text-zinc-600 mt-2">{progress}%</p>
                  </motion.div>
                )}

                {/* Error */}
                {status === 'error' && errorMsg && (
                  <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 mb-6 text-red-400 text-sm text-center">
                    ⚠️ {errorMsg}
                    <button
                      onClick={() => { setStatus('done'); setErrorMsg(''); }}
                      className="ml-3 text-xs underline hover:text-red-300"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {/* ── Notes viewer ────────────────────────────────────────────── */}
                {hasAnyNotes && (
                  <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
                    {/* Tab bar */}
                    <div className="flex gap-1 flex-wrap mb-4 bg-white/3 border border-white/8 rounded-2xl p-1.5">
                      {NOTE_TYPES.filter((nt) => notesCache[nt.id]).map((nt) => (
                        <button
                          key={nt.id}
                          onClick={() => { setActiveTab(nt.id); setViewMode('preview'); }}
                          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all flex-1 justify-center ${activeTab === nt.id
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'text-zinc-500 hover:text-zinc-300'
                            }`}
                        >
                          <span>{nt.emoji}</span> <span className="hidden sm:inline">{nt.label}</span>
                        </button>
                      ))}
                    </div>

                    {currentNote && (
                      <div className="bg-[#0a0a0f]/80 backdrop-blur-xl border border-white/10 rounded-[2rem] overflow-hidden">
                        {/* Note header toolbar */}
                        <div className="flex items-center justify-between px-6 py-4 border-b border-white/8">
                          <div className="flex items-center gap-3">
                            <span className="text-2xl">{NOTE_TYPES.find((n) => n.id === activeTab)?.emoji}</span>
                            <div>
                              <p className="text-white font-bold text-sm">{NOTE_TYPES.find((n) => n.id === activeTab)?.label}</p>
                              <p className="text-zinc-600 text-xs">
                                {currentNote.slideCount} {file?.name.toLowerCase().endsWith('.pdf') ? 'pages' : 'slides'} · Generated {currentNote.generatedAt.toLocaleTimeString()}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap justify-end">
                            {/* View mode toggle */}
                            <div className="flex bg-black/50 border border-white/10 rounded-xl p-0.5">
                              <button
                                onClick={() => setViewMode('preview')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${viewMode === 'preview' ? 'bg-emerald-500/20 text-emerald-300' : 'text-zinc-500 hover:text-white'}`}
                              >
                                Preview
                              </button>
                              <button
                                onClick={() => setViewMode('edit')}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${viewMode === 'edit' ? 'bg-emerald-500/20 text-emerald-300' : 'text-zinc-500 hover:text-white'}`}
                              >
                                Edit
                              </button>
                            </div>

                            <button
                              onClick={() => copyNotes(activeTab)}
                              className="flex items-center gap-1.5 px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-xs font-bold text-zinc-400 hover:text-white hover:bg-white/10 transition-all"
                            >
                              {copiedType === activeTab ? (
                                <><IconCheck className="w-3.5 h-3.5 text-green-400" /> Copied!</>
                              ) : (
                                <><IconCopy className="w-3.5 h-3.5" /> Copy</>
                              )}
                            </button>

                            <button
                              onClick={() => downloadMarkdown(activeTab)}
                              className="flex items-center gap-1.5 px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-xs font-bold text-zinc-400 hover:text-white hover:bg-white/10 transition-all"
                            >
                              <IconDownload className="w-3.5 h-3.5" /> .MD
                            </button>

                            <button
                              onClick={() => downloadPdf(activeTab)}
                              className="flex items-center gap-1.5 px-3 py-2 bg-emerald-500/15 border border-emerald-500/30 rounded-xl text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 transition-all"
                            >
                              <IconPrint className="w-3.5 h-3.5" /> Print / PDF
                            </button>

                            <button
                              onClick={() => regenerate(activeTab)}
                              className="flex items-center gap-1.5 px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-xs font-bold text-zinc-400 hover:text-amber-400 hover:bg-amber-500/10 transition-all"
                            >
                              <IconRefresh className="w-3.5 h-3.5" /> Redo
                            </button>
                          </div>
                        </div>

                        {/* Note content */}
                        <div className="p-6 max-h-[70vh] overflow-y-auto custom-scrollbar" ref={printRef}>
                          {viewMode === 'preview' ? (
                            <div className="prose-custom">
                              {renderMarkdown(editableContent[activeTab] || currentNote.content)}
                            </div>
                          ) : (
                            <textarea
                              value={editableContent[activeTab] || currentNote.content}
                              onChange={(e) =>
                                setEditableContent((prev) => ({
                                  ...prev,
                                  [activeTab]: e.target.value,
                                }))
                              }
                              className="w-full bg-black/50 border border-white/10 rounded-2xl p-4 text-sm text-zinc-200 font-mono leading-relaxed outline-none focus:border-emerald-500/40 resize-none min-h-[400px]"
                              rows={30}
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}

                {/* Slide preview panel */}
                <details className="mt-6 group">
                  <summary className="cursor-pointer flex items-center gap-2 text-xs font-bold text-zinc-500 uppercase tracking-widest hover:text-zinc-300 transition-colors">
                    <IconChevronRight className="w-4 h-4 group-open:rotate-90 transition-transform" />
                    Show parsed {file?.name.toLowerCase().endsWith('.pdf') ? 'pages' : 'slides'} ({slides.length})
                  </summary>
                  <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[400px] overflow-y-auto custom-scrollbar pr-1">
                    {slides.map((s) => (
                      <div key={s.slideNumber} className="bg-white/3 border border-white/8 rounded-xl p-3 text-xs">
                        <p className="text-zinc-400 font-bold mb-1">Slide {s.slideNumber}{s.title ? ` — ${s.title}` : ''}</p>
                        <p className="text-zinc-600 line-clamp-2">{s.content.slice(0, 120)}…</p>
                      </div>
                    ))}
                  </div>
                </details>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </ToolInterfaceShell>
  );
}

// ─── Simple markdown → HTML for print/PDF export ─────────────────────────────
function markdownToHtml(md: string): string {
  return md
    .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/^[-*] (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>\n?)+/g, (m) => `<ul>${m}</ul>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/^---$/gm, '<hr>')
    .replace(/\n\n/g, '<br><br>');
}

// ─── Icons ───────────────────────────────────────────────────────────────────
const IconPresentation = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/>
    <path d="m7 21 5-5 5 5"/>
  </svg>
);
const IconLoader = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
  </svg>
);
const IconCopy = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
  </svg>
);
const IconCheck = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <polyline points="20 6 9 17 4 12"/>
  </svg>
);
const IconDownload = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
);
const IconPrint = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <polyline points="6 9 6 2 18 2 18 9"/>
    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>
    <rect x="6" y="14" width="12" height="8"/>
  </svg>
);
const IconRefresh = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <polyline points="23 4 23 10 17 10"/>
    <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
  </svg>
);
const IconChevronRight = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <polyline points="9 18 15 12 9 6"/>
  </svg>
);
