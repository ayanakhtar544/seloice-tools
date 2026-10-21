// File: src/app/tools/pdf-merger/PdfMergerClient.tsx
'use client';

import React, { useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence, Reorder } from 'framer-motion';
import { PDFDocument } from 'pdf-lib';
import ToolInterfaceShell from '@/components/seo/ToolInterfaceShell';

interface PdfFile {
  id: string;
  file: File;
  pageCount: number | null;
}

export default function PdfMergerClient() {
  const [pdfFiles, setPdfFiles] = useState<PdfFile[]>([]);
  const [status, setStatus] = useState<'IDLE' | 'LOADING' | 'PROCESSING' | 'DONE' | 'ERROR'>('IDLE');
  const [errorMsg, setErrorMsg] = useState('');
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [outputName, setOutputName] = useState('merged-document');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const addFiles = useCallback(async (newFiles: File[]) => {
    const pdfs = newFiles.filter((f) => f.type === 'application/pdf' || f.name.endsWith('.pdf'));
    if (pdfs.length === 0) return;

    setStatus('LOADING');
    const parsed: PdfFile[] = await Promise.all(
      pdfs.map(async (file) => {
        try {
          const buf = await file.arrayBuffer();
          const doc = await PDFDocument.load(buf);
          return {
            id: `${file.name}-${Date.now()}-${Math.random()}`,
            file,
            pageCount: doc.getPageCount(),
          };
        } catch {
          return { id: `${file.name}-${Date.now()}`, file, pageCount: null };
        }
      }),
    );

    setPdfFiles((prev) => [...prev, ...parsed]);
    setStatus('IDLE');
    setDownloadUrl(null);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) addFiles(Array.from(e.target.files));
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    addFiles(Array.from(e.dataTransfer.files));
  };

  const removeFile = (id: string) => {
    setPdfFiles((prev) => prev.filter((f) => f.id !== id));
    setDownloadUrl(null);
  };

  const mergePdfs = async () => {
    if (pdfFiles.length < 1) return;
    setStatus('PROCESSING');
    setErrorMsg('');

    try {
      const merged = await PDFDocument.create();

      for (const pdfFile of pdfFiles) {
        const buf = await pdfFile.file.arrayBuffer();
        const srcDoc = await PDFDocument.load(buf);
        const indices = srcDoc.getPageIndices();
        const copiedPages = await merged.copyPages(srcDoc, indices);
        copiedPages.forEach((page) => merged.addPage(page));
      }

      const bytes = await merged.save();
      const blob = new Blob([bytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      setDownloadUrl(url);
      setStatus('DONE');
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to merge PDFs');
      setStatus('ERROR');
    }
  };

  const totalPages = pdfFiles.reduce((acc, f) => acc + (f.pageCount ?? 0), 0);

  return (
    <ToolInterfaceShell className="w-full max-w-5xl">
      <div className="w-full min-h-[85vh] bg-[#030305] text-white font-sans flex flex-col relative pb-10">

        {/* Background glow */}
        <div className="fixed inset-0 z-0 flex justify-center pointer-events-none">
          <div className="absolute top-[-10%] left-1/2 -translate-x-1/2 w-[45rem] h-[45rem] bg-violet-600/10 rounded-full blur-[130px] mix-blend-screen opacity-70" />
          <div className="absolute bottom-0 right-0 w-[30rem] h-[30rem] bg-indigo-500/8 rounded-full blur-[100px]" />
        </div>

        <div className="relative z-10 mx-auto px-4 pt-10 md:pt-16 w-full max-w-4xl">

          {/* Header */}
          <div className="text-center mb-10">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-violet-500/10 border border-violet-500/20 rounded-full text-violet-300 text-xs font-bold uppercase tracking-widest mb-5">
              <IconFileStack className="w-3.5 h-3.5" /> 100% Local Processing
            </div>
            <h2 className="text-4xl md:text-6xl font-black italic tracking-tighter mb-4 uppercase drop-shadow-lg">
              PDF{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-violet-400 to-indigo-400">
                MERGER
              </span>
            </h2>
            <p className="text-zinc-400 font-medium text-sm md:text-base max-w-xl mx-auto">
              Combine multiple PDFs into one file. Drag to reorder pages. No uploads, no limits — runs entirely in your browser.
            </p>
          </div>

          <div className="bg-[#0a0a0f]/80 backdrop-blur-xl border border-white/10 rounded-[2.5rem] p-6 md:p-10 shadow-2xl relative max-w-2xl mx-auto">

            {/* Drop Zone */}
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`w-full border-2 border-dashed rounded-3xl p-8 flex flex-col items-center justify-center cursor-pointer transition-all mb-6 group
                ${isDragging
                  ? 'border-violet-500 bg-violet-500/10 scale-[1.01]'
                  : 'border-zinc-700 hover:border-violet-500/50 bg-black/50'
                }`}
            >
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 transition-colors ${isDragging ? 'bg-violet-500/20' : 'bg-white/5 group-hover:bg-violet-500/10'}`}>
                <IconFileStack className={`w-8 h-8 ${isDragging ? 'text-violet-300' : 'text-zinc-400 group-hover:text-violet-400'}`} />
              </div>
              <h3 className="text-lg font-bold text-white mb-1">
                {isDragging ? 'Drop PDFs here!' : 'Upload PDF Files'}
              </h3>
              <p className="text-sm text-zinc-500">Click or drag & drop — multiple files supported</p>
              <input
                type="file"
                accept=".pdf,application/pdf"
                multiple
                ref={fileInputRef}
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {/* Loading indicator */}
            {status === 'LOADING' && (
              <div className="flex items-center gap-3 text-violet-400 text-sm mb-6 bg-violet-500/10 border border-violet-500/20 rounded-2xl p-4">
                <IconLoader className="w-4 h-4 animate-spin flex-shrink-0" />
                <span>Reading PDF metadata…</span>
              </div>
            )}

            {/* File Queue with Reorder */}
            <AnimatePresence>
              {pdfFiles.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="mb-6"
                >
                  <div className="flex justify-between items-center mb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">
                        Files ({pdfFiles.length})
                      </span>
                      {totalPages > 0 && (
                        <span className="text-xs bg-violet-500/20 text-violet-300 px-2 py-0.5 rounded-full font-mono">
                          {totalPages} pages total
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => { setPdfFiles([]); setDownloadUrl(null); }}
                      className="text-[10px] text-red-400 hover:text-red-300 uppercase font-bold tracking-wider"
                    >
                      Clear All
                    </button>
                  </div>

                  <Reorder.Group
                    axis="y"
                    values={pdfFiles}
                    onReorder={setPdfFiles}
                    className="space-y-2 max-h-[300px] overflow-y-auto custom-scrollbar pr-1"
                  >
                    {pdfFiles.map((pdf, idx) => (
                      <Reorder.Item
                        key={pdf.id}
                        value={pdf}
                        className="flex items-center gap-3 bg-white/5 border border-white/10 p-3 rounded-xl hover:bg-white/[0.08] transition-colors cursor-grab active:cursor-grabbing select-none"
                      >
                        {/* Order badge */}
                        <div className="w-7 h-7 rounded-lg bg-violet-500/20 text-violet-300 text-xs font-black flex items-center justify-center flex-shrink-0">
                          {idx + 1}
                        </div>
                        {/* Drag handle */}
                        <IconGripVertical className="w-4 h-4 text-zinc-600 flex-shrink-0" />
                        {/* File info */}
                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm font-bold text-white truncate">{pdf.file.name}</h4>
                          <p className="text-xs text-zinc-500">
                            {(pdf.file.size / 1024 / 1024).toFixed(2)} MB
                            {pdf.pageCount !== null ? ` · ${pdf.pageCount} page${pdf.pageCount !== 1 ? 's' : ''}` : ''}
                          </p>
                        </div>
                        {/* Remove */}
                        <button
                          onClick={() => removeFile(pdf.id)}
                          className="p-2 text-zinc-600 hover:text-red-400 bg-black/30 rounded-lg hover:bg-red-500/10 transition-colors flex-shrink-0"
                        >
                          <IconTrash className="w-4 h-4" />
                        </button>
                      </Reorder.Item>
                    ))}
                  </Reorder.Group>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Output filename */}
            {pdfFiles.length > 0 && status !== 'DONE' && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mb-5">
                <label className="text-xs font-bold text-zinc-400 uppercase tracking-widest block mb-2">
                  Output Filename
                </label>
                <div className="flex items-center gap-2 bg-black/50 border border-white/10 rounded-xl px-4 py-3">
                  <input
                    type="text"
                    value={outputName}
                    onChange={(e) => setOutputName(e.target.value || 'merged-document')}
                    className="flex-1 bg-transparent text-sm text-white outline-none placeholder:text-zinc-600"
                    placeholder="merged-document"
                  />
                  <span className="text-xs text-zinc-500 font-mono">.pdf</span>
                </div>
              </motion.div>
            )}

            {/* Merge Button */}
            {pdfFiles.length > 0 && status !== 'DONE' && (
              <motion.button
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                onClick={mergePdfs}
                disabled={status === 'PROCESSING' || pdfFiles.length === 0}
                className="w-full py-5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-black uppercase tracking-widest text-sm shadow-[0_8px_0_0_#4c1d95] hover:translate-y-1 active:translate-y-2 active:shadow-none transition-all flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {status === 'PROCESSING' ? (
                  <><IconLoader className="animate-spin w-5 h-5" /> Merging PDFs…</>
                ) : (
                  <><IconMerge className="w-5 h-5" /> Merge {pdfFiles.length} PDF{pdfFiles.length !== 1 ? 's' : ''}</>
                )}
              </motion.button>
            )}

            {/* Error */}
            {status === 'ERROR' && (
              <div className="mt-5 p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-sm font-mono text-center">
                {errorMsg}
              </div>
            )}

            {/* Success / Download */}
            {status === 'DONE' && downloadUrl && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="mt-6"
              >
                <div className="p-6 bg-green-500/10 border border-green-500/30 rounded-3xl text-center">
                  <div className="w-16 h-16 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
                    <IconCheck className="text-green-400 w-8 h-8" />
                  </div>
                  <h3 className="text-xl font-bold text-white mb-1">Merged Successfully!</h3>
                  <p className="text-sm text-zinc-400 mb-6">
                    {pdfFiles.length} PDFs · {totalPages} pages combined into one file.
                  </p>
                  <div className="flex gap-3">
                    <button
                      onClick={() => { setPdfFiles([]); setDownloadUrl(null); setStatus('IDLE'); }}
                      className="flex-1 py-4 rounded-xl bg-white/5 text-white font-bold hover:bg-white/10 transition-colors text-sm"
                    >
                      Merge Again
                    </button>
                    <a
                      href={downloadUrl}
                      download={`${outputName}.pdf`}
                      className="flex-1 py-4 rounded-xl bg-gradient-to-r from-green-500 to-emerald-500 text-black font-black uppercase tracking-wider flex items-center justify-center gap-2 hover:opacity-90 transition-opacity text-sm"
                    >
                      <IconDownload className="w-5 h-5" /> Download PDF
                    </a>
                  </div>
                </div>
              </motion.div>
            )}
          </div>

          {/* Info strip */}
          <div className="mt-8 max-w-2xl mx-auto grid grid-cols-3 gap-4">
            {[
              { icon: <IconShield className="w-5 h-5" />, label: '100% Private', sub: 'Files never leave your device' },
              { icon: <IconInfinity className="w-5 h-5" />, label: 'No Limits', sub: 'Merge unlimited PDFs' },
              { icon: <IconZap className="w-5 h-5" />, label: 'Instant', sub: 'In-browser, no server wait' },
            ].map((item) => (
              <div key={item.label} className="bg-white/3 border border-white/8 rounded-2xl p-4 text-center">
                <div className="text-violet-400 flex justify-center mb-2">{item.icon}</div>
                <p className="text-white text-xs font-bold">{item.label}</p>
                <p className="text-zinc-500 text-[11px] mt-0.5">{item.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ToolInterfaceShell>
  );
}

// ─── Icons ────────────────────────────────────────────────────────────────────
const IconFileStack = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M16 2v5h5"/>
    <path d="M21 6l-5-5H8a2 2 0 0 0-2 2v3"/>
    <path d="M6 18H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h9l5 5v4"/>
    <rect x="6" y="14" width="14" height="8" rx="2"/>
  </svg>
);
const IconTrash = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
  </svg>
);
const IconLoader = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
  </svg>
);
const IconDownload = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
);
const IconCheck = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <polyline points="20 6 9 17 4 12"/>
  </svg>
);
const IconMerge = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M16 3h5v5"/><path d="M8 3H3v5"/><path d="M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3"/>
    <path d="m15 9 6-6"/>
  </svg>
);
const IconGripVertical = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/>
    <circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>
  </svg>
);
const IconShield = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
  </svg>
);
const IconInfinity = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M12 12c-2-2.5-4-4-6-4a4 4 0 0 0 0 8c2 0 4-1.5 6-4z"/>
    <path d="M12 12c2 2.5 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.5-6 4z"/>
  </svg>
);
const IconZap = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
  </svg>
);
