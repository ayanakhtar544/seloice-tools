// File: src/app/tools/image-compressor/ImageCompressorClient.tsx
'use client';

import React, { useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import ToolInterfaceShell from '@/components/seo/ToolInterfaceShell';

type OutputFormat = 'original' | 'jpeg' | 'png' | 'webp';

interface ImageItem {
  id: string;
  file: File;
  originalUrl: string;
  originalSize: number;
  compressedUrl: string | null;
  compressedSize: number | null;
  compressedBlob: Blob | null;
  status: 'idle' | 'processing' | 'done' | 'error';
  error?: string;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

function savingsPercent(original: number, compressed: number): number {
  if (original === 0) return 0;
  return Math.round((1 - compressed / original) * 100);
}

async function compressImageFile(
  file: File,
  quality: number,
  outputFormat: OutputFormat,
  maxWidth: number,
): Promise<{ blob: Blob; url: string; size: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      // Compute target dimensions
      let { width, height } = img;
      if (maxWidth > 0 && width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, width, height);

      // Determine output MIME
      let mime: string;
      if (outputFormat === 'original') {
        mime = file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
      } else if (outputFormat === 'png') {
        mime = 'image/png';
      } else if (outputFormat === 'webp') {
        mime = 'image/webp';
      } else {
        mime = 'image/jpeg';
      }

      // PNG ignores quality param
      const q = mime === 'image/png' ? undefined : quality / 100;

      canvas.toBlob(
        (blob) => {
          if (!blob) return reject(new Error('Canvas export failed'));
          const url = URL.createObjectURL(blob);
          resolve({ blob, url, size: blob.size });
        },
        mime,
        q,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not load image'));
    };
    img.src = objectUrl;
  });
}

const SUPPORTED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'];

export default function ImageCompressorClient() {
  const [images, setImages] = useState<ImageItem[]>([]);
  const [quality, setQuality] = useState(75);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('original');
  const [maxWidth, setMaxWidth] = useState(0); // 0 = no resize
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const addImages = useCallback((files: File[]) => {
    const valid = files.filter((f) => SUPPORTED_TYPES.includes(f.type) || f.name.match(/\.(jpg|jpeg|png|webp|gif|bmp|avif)$/i));
    if (valid.length === 0) return;

    const newItems: ImageItem[] = valid.map((file) => ({
      id: `${file.name}-${Date.now()}-${Math.random()}`,
      file,
      originalUrl: URL.createObjectURL(file),
      originalSize: file.size,
      compressedUrl: null,
      compressedSize: null,
      compressedBlob: null,
      status: 'idle',
    }));
    setImages((prev) => [...prev, ...newItems]);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) addImages(Array.from(e.target.files));
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    addImages(Array.from(e.dataTransfer.files));
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const item = prev.find((i) => i.id === id);
      if (item?.compressedUrl) URL.revokeObjectURL(item.compressedUrl);
      if (item?.originalUrl) URL.revokeObjectURL(item.originalUrl);
      return prev.filter((i) => i.id !== id);
    });
  };

  const compressAll = async () => {
    if (images.length === 0) return;

    // Mark all as processing
    setImages((prev) => prev.map((img) => ({ ...img, status: 'processing' as const, compressedUrl: null, compressedBlob: null, compressedSize: null })));

    for (let i = 0; i < images.length; i++) {
      const item = images[i];
      try {
        const result = await compressImageFile(item.file, quality, outputFormat, maxWidth);
        setImages((prev) =>
          prev.map((img) =>
            img.id === item.id
              ? { ...img, status: 'done', compressedUrl: result.url, compressedSize: result.size, compressedBlob: result.blob }
              : img,
          ),
        );
      } catch (err: any) {
        setImages((prev) =>
          prev.map((img) =>
            img.id === item.id ? { ...img, status: 'error', error: err.message } : img,
          ),
        );
      }
    }
  };

  const downloadAll = () => {
    images.forEach((img) => {
      if (!img.compressedUrl) return;
      const ext = outputFormat === 'original'
        ? img.file.name.split('.').pop()
        : outputFormat;
      const baseName = img.file.name.replace(/\.[^.]+$/, '');
      const a = document.createElement('a');
      a.href = img.compressedUrl;
      a.download = `${baseName}_compressed.${ext}`;
      a.click();
    });
  };

  const clearAll = () => {
    images.forEach((img) => {
      if (img.compressedUrl) URL.revokeObjectURL(img.compressedUrl);
      if (img.originalUrl) URL.revokeObjectURL(img.originalUrl);
    });
    setImages([]);
  };

  const allDone = images.length > 0 && images.every((i) => i.status === 'done' || i.status === 'error');
  const totalOriginal = images.reduce((acc, i) => acc + i.originalSize, 0);
  const totalCompressed = images.reduce((acc, i) => acc + (i.compressedSize ?? 0), 0);
  const hasAnyDone = images.some((i) => i.status === 'done');

  return (
    <ToolInterfaceShell className="w-full max-w-5xl">
      <div className="w-full min-h-[85vh] bg-[#030305] text-white font-sans flex flex-col relative pb-10">

        {/* BG glow */}
        <div className="fixed inset-0 z-0 flex justify-center pointer-events-none">
          <div className="absolute top-[-10%] left-1/2 -translate-x-1/2 w-[50rem] h-[50rem] bg-amber-500/8 rounded-full blur-[140px] mix-blend-screen" />
          <div className="absolute bottom-0 right-10 w-[30rem] h-[30rem] bg-orange-500/7 rounded-full blur-[100px]" />
        </div>

        <div className="relative z-10 mx-auto px-4 pt-10 md:pt-16 w-full max-w-5xl">

          {/* Header */}
          <div className="text-center mb-10">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-amber-500/10 border border-amber-500/20 rounded-full text-amber-300 text-xs font-bold uppercase tracking-widest mb-5">
              <IconImage className="w-3.5 h-3.5" /> JPEG · PNG · WebP · GIF · BMP
            </div>
            <h2 className="text-4xl md:text-6xl font-black italic tracking-tighter mb-4 uppercase drop-shadow-lg">
              IMAGE{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-400 to-orange-400">
                COMPRESSOR
              </span>
            </h2>
            <p className="text-zinc-400 font-medium text-sm md:text-base max-w-xl mx-auto">
              Compress & resize images of any format with quality control. Batch process in seconds — no uploads, runs in your browser.
            </p>
          </div>

          {/* Settings Panel */}
          <div className="max-w-3xl mx-auto mb-6 bg-[#0a0a0f]/80 backdrop-blur-xl border border-white/10 rounded-[2rem] p-6 shadow-xl">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

              {/* Quality */}
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-bold text-zinc-400 uppercase tracking-widest">Quality</label>
                  <span className={`text-sm font-black tabular-nums ${quality >= 80 ? 'text-green-400' : quality >= 50 ? 'text-amber-400' : 'text-red-400'}`}>
                    {quality}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={1}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="w-full accent-amber-500 h-1.5 rounded-full"
                />
                <div className="flex justify-between text-[10px] text-zinc-600 font-mono">
                  <span>Smallest</span>
                  <span>Best Quality</span>
                </div>
              </div>

              {/* Output format */}
              <div className="space-y-3">
                <label className="text-xs font-bold text-zinc-400 uppercase tracking-widest block">Output Format</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['original', 'jpeg', 'png', 'webp'] as OutputFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      onClick={() => setOutputFormat(fmt)}
                      className={`py-2 px-3 rounded-xl text-xs font-bold uppercase tracking-wider border transition-all ${
                        outputFormat === fmt
                          ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                          : 'bg-black/40 border-white/10 text-zinc-400 hover:border-white/20'
                      }`}
                    >
                      {fmt === 'original' ? 'Keep' : fmt.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              {/* Max Width */}
              <div className="space-y-3">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-bold text-zinc-400 uppercase tracking-widest">Max Width</label>
                  <span className="text-xs text-zinc-500 font-mono">
                    {maxWidth === 0 ? 'No Resize' : `${maxWidth}px`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4000}
                  step={100}
                  value={maxWidth}
                  onChange={(e) => setMaxWidth(Number(e.target.value))}
                  className="w-full accent-amber-500 h-1.5 rounded-full"
                />
                <div className="flex justify-between text-[10px] text-zinc-600 font-mono">
                  <span>No limit</span>
                  <span>4000px</span>
                </div>
              </div>
            </div>
          </div>

          {/* Drop Zone */}
          <div className="max-w-3xl mx-auto mb-6">
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`w-full border-2 border-dashed rounded-3xl p-8 flex flex-col items-center justify-center cursor-pointer transition-all group
                ${isDragging
                  ? 'border-amber-500 bg-amber-500/10 scale-[1.01]'
                  : 'border-zinc-700 hover:border-amber-500/50 bg-black/30'
                }`}
            >
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-3 transition-colors ${isDragging ? 'bg-amber-500/20' : 'bg-white/5 group-hover:bg-amber-500/10'}`}>
                <IconUploadCloud className={`w-8 h-8 ${isDragging ? 'text-amber-300' : 'text-zinc-400 group-hover:text-amber-400'}`} />
              </div>
              <h3 className="text-base font-bold text-white mb-1">
                {isDragging ? 'Drop images here!' : 'Upload Images'}
              </h3>
              <p className="text-sm text-zinc-500">JPEG · PNG · WebP · GIF · BMP · AVIF — batch supported</p>
              <input
                type="file"
                accept="image/*"
                multiple
                ref={fileInputRef}
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>

          {/* Images grid */}
          <AnimatePresence>
            {images.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="max-w-3xl mx-auto"
              >
                {/* List header */}
                <div className="flex justify-between items-center mb-3">
                  <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">
                    {images.length} Image{images.length !== 1 ? 's' : ''}
                    {hasAnyDone && (
                      <span className="ml-2 text-amber-400">
                        · Saved {savingsPercent(totalOriginal, totalCompressed)}% ({formatBytes(totalOriginal - totalCompressed)})
                      </span>
                    )}
                  </span>
                  <button onClick={clearAll} className="text-[10px] text-red-400 hover:text-red-300 uppercase font-bold tracking-wider">
                    Clear All
                  </button>
                </div>

                {/* Image rows */}
                <div className="space-y-2 mb-5">
                  {images.map((img) => (
                    <motion.div
                      key={img.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="flex items-center gap-3 bg-[#0a0a0f]/80 border border-white/10 rounded-2xl p-3 hover:border-white/15 transition-colors"
                    >
                      {/* Thumbnail */}
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-white/5 flex-shrink-0 border border-white/5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={img.originalUrl} alt={img.file.name} className="w-full h-full object-cover" />
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-white truncate">{img.file.name}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-xs text-zinc-500">{formatBytes(img.originalSize)}</span>
                          {img.status === 'done' && img.compressedSize !== null && (
                            <>
                              <span className="text-zinc-700">→</span>
                              <span className="text-xs text-green-400 font-bold">{formatBytes(img.compressedSize)}</span>
                              <span className="text-[10px] bg-green-500/15 text-green-300 px-1.5 py-0.5 rounded-full font-bold">
                                -{savingsPercent(img.originalSize, img.compressedSize)}%
                              </span>
                            </>
                          )}
                          {img.status === 'error' && (
                            <span className="text-xs text-red-400">{img.error}</span>
                          )}
                        </div>
                      </div>

                      {/* Status / Actions */}
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {img.status === 'processing' && (
                          <IconLoader className="w-5 h-5 text-amber-400 animate-spin" />
                        )}
                        {img.status === 'done' && img.compressedUrl && (
                          <a
                            href={img.compressedUrl}
                            download={`${img.file.name.replace(/\.[^.]+$/, '')}_compressed.${outputFormat === 'original' ? img.file.name.split('.').pop() : outputFormat}`}
                            className="p-2 bg-green-500/10 text-green-400 hover:bg-green-500/20 border border-green-500/20 rounded-lg transition-colors"
                            title="Download"
                          >
                            <IconDownload className="w-4 h-4" />
                          </a>
                        )}
                        {img.status === 'error' && (
                          <div className="p-2 bg-red-500/10 text-red-400 rounded-lg">
                            <IconX className="w-4 h-4" />
                          </div>
                        )}
                        <button
                          onClick={() => removeImage(img.id)}
                          className="p-2 text-zinc-600 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                        >
                          <IconTrash className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>

                {/* Action buttons */}
                <div className="flex gap-3">
                  <button
                    onClick={compressAll}
                    className="flex-1 py-5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-black font-black uppercase tracking-widest text-sm shadow-[0_8px_0_0_#92400e] hover:translate-y-1 active:translate-y-2 active:shadow-none transition-all flex items-center justify-center gap-3"
                  >
                    <IconZap className="w-5 h-5" />
                    {images.some((i) => i.status === 'processing') ? 'Compressing…' : `Compress ${images.length} Image${images.length !== 1 ? 's' : ''}`}
                  </button>
                  {allDone && hasAnyDone && (
                    <motion.button
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      onClick={downloadAll}
                      className="flex-1 py-5 rounded-2xl bg-gradient-to-r from-green-600 to-emerald-600 text-white font-black uppercase tracking-widest text-sm shadow-[0_8px_0_0_#14532d] hover:translate-y-1 active:translate-y-2 active:shadow-none transition-all flex items-center justify-center gap-3"
                    >
                      <IconDownload className="w-5 h-5" />
                      Download All
                    </motion.button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Feature strip */}
          {images.length === 0 && (
            <div className="mt-6 max-w-3xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { icon: <IconImage className="w-5 h-5" />, label: 'All Formats', sub: 'JPEG, PNG, WebP, GIF, BMP' },
                { icon: <IconSliders className="w-5 h-5" />, label: 'Quality Control', sub: 'Choose 5–100% quality' },
                { icon: <IconExpand className="w-5 h-5" />, label: 'Resize Too', sub: 'Set max width in px' },
                { icon: <IconShield className="w-5 h-5" />, label: 'Private', sub: 'No server uploads' },
              ].map((item) => (
                <div key={item.label} className="bg-white/3 border border-white/8 rounded-2xl p-4 text-center">
                  <div className="text-amber-400 flex justify-center mb-2">{item.icon}</div>
                  <p className="text-white text-xs font-bold">{item.label}</p>
                  <p className="text-zinc-500 text-[11px] mt-0.5">{item.sub}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ToolInterfaceShell>
  );
}

// ─── Icons ────────────────────────────────────────────────────────────────────
const IconImage = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
    <circle cx="8.5" cy="8.5" r="1.5"/>
    <polyline points="21 15 16 10 5 21"/>
  </svg>
);
const IconUploadCloud = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <polyline points="16 16 12 12 8 16"/>
    <line x1="12" y1="12" x2="12" y2="21"/>
    <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3"/>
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
    <polyline points="7 10 12 15 17 10"/>
    <line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
);
const IconTrash = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
  </svg>
);
const IconX = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
);
const IconZap = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
  </svg>
);
const IconSliders = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/>
    <line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/>
    <line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>
    <line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/>
    <line x1="17" y1="16" x2="23" y2="16"/>
  </svg>
);
const IconExpand = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/>
    <line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>
  </svg>
);
const IconShield = (p: any) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
  </svg>
);
