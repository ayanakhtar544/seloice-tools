import { NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/security/rate-limit';

export const maxDuration = 300;

export type NoteType =
  | 'short_notes'
  | 'detailed_notes'
  | 'important_points'
  | 'formula_sheet'
  | 'quick_revision'
  | 'practice_questions';

const NOTE_TYPE_PROMPTS: Record<NoteType, string> = {
  short_notes: `Generate concise, exam-focused SHORT NOTES from the following lecture slides content.
Format your response in clean Markdown:
- Use ## for major topics (include slide reference like "## Topic Name (Slide 3-5)")
- Use bullet points for key concepts
- Keep each point short and direct (1-2 lines max)
- Highlight critical terms with **bold**
- Aim for clarity over completeness`,

  detailed_notes: `Generate comprehensive DETAILED NOTES from the following lecture slides content.
Format your response in clean Markdown:
- Use ## for topics and ### for sub-topics (include slide references)
- Provide thorough explanations in simple language
- Include relevant examples where helpful, marked as *Example:*
- Use bullet points and numbered lists appropriately
- Add definitions for key terms
- Explain WHY concepts matter, not just WHAT they are`,

  important_points: `Extract all IMPORTANT POINTS from the following lecture slides content.
Format your response in clean Markdown:
- ## KEY CONCEPTS — Core ideas students must know
- ## DEFINITIONS — All important terms with clear meanings
- ## CRITICAL FACTS — Important statistics, dates, or facts
- ## EXAM ALERT 🎯 — Points most likely to appear in exams
- Use ⭐ to mark the most critical items
- Include slide numbers for reference`,

  formula_sheet: `Extract ALL formulas, equations, and mathematical expressions from the following lecture slides.
Format your response in clean Markdown:
- ## [Topic Name] Formulas (Slide X)
- For each formula:
  - State the formula clearly: **Formula:** \`F = ma\`
  - List variable meanings: *Where: F = Force (N), m = mass (kg), a = acceleration (m/s²)*
  - Add conditions/limitations if mentioned: *Valid when: ...*
  - Note units if stated
- If a slide has no formulas, skip it
- Group related formulas together
- If NO formulas are found in the content, state: "No mathematical formulas found in these slides."`,

  quick_revision: `Create a QUICK REVISION SUMMARY from the following lecture slides content.
Format your response in clean Markdown:
- Start with "## 📋 Quick Revision — [Topic]"
- ## One-Line Summaries — Each major concept in one sentence
- ## Must-Remember — Absolutely critical points (max 10 bullet points)
- ## Key Terms Flash — Term: Brief definition (one line each)
- ## Common Pitfalls — What students commonly get wrong
- Keep everything scannable — this should be readable in under 5 minutes`,

  practice_questions: `Generate PRACTICE QUESTIONS based on the following lecture slides content.
Format your response in clean Markdown:
- ## Multiple Choice Questions (MCQs)
  - Q1. [Question] (Slide X)
    - (A) Option A
    - (B) Option B
    - (C) Option C
    - (D) Option D
    - **Answer: (X) — Brief explanation**
  Generate at least 5 MCQs.
- ## Short Answer Questions (2-3 marks)
  Generate at least 4 questions with brief model answers.
- ## Long Answer / Essay Questions (5-10 marks)
  Generate at least 3 questions with answer outline/key points.
- Base ALL questions strictly on the provided content. Do not invent topics.`,
};

const LANGUAGE_INSTRUCTIONS: Record<string, string> = {
  en: 'Write the notes in English.',
  hi: 'Write the notes in Hindi (Devanagari script). Use English for technical terms and formulas.',
  ur: 'Write the notes in Urdu. Use English for technical terms and formulas.',
  mr: 'Write the notes in Marathi. Use English for technical terms and formulas.',
  bn: 'Write the notes in Bengali. Use English for technical terms and formulas.',
  te: 'Write the notes in Telugu. Use English for technical terms and formulas.',
  ta: 'Write the notes in Tamil. Use English for technical terms and formulas.',
  gu: 'Write the notes in Gujarati. Use English for technical terms and formulas.',
  kn: 'Write the notes in Kannada. Use English for technical terms and formulas.',
};

const DETAIL_INSTRUCTIONS: Record<string, string> = {
  concise: 'Be very concise. Prioritize the most essential information only.',
  standard: 'Provide standard depth — comprehensive but not overwhelming.',
  thorough: 'Be very thorough and detailed. Include as many examples and explanations as possible.',
};

interface SlideData {
  slideNumber: number;
  title: string;
  content: string;
}

type SourceType = 'presentation' | 'pdf';

function buildSlideText(slides: SlideData[], sourceType: SourceType): string {
  const unit = sourceType === 'pdf' ? 'PAGE' : 'SLIDE';
  return slides
    .map(
      (s) =>
        `--- ${unit} ${s.slideNumber}${s.title ? ` (Title: ${s.title})` : ''} ---\n${s.content}`,
    )
    .join('\n\n');
}

export async function POST(request: Request) {
  try {
    const ip = request.headers.get('x-forwarded-for') || '127.0.0.1';
    const { limited, retryAfter } = await checkRateLimit(ip, '/api/ppt-smart-notes');
    if (limited) {
      return NextResponse.json(
        { error: `Rate limit exceeded. Try again in ${retryAfter} seconds.` },
        { status: 429 },
      );
    }

    if (!process.env.GROQ_API_KEY) {
      return NextResponse.json({ error: 'Server configuration error: GROQ_API_KEY missing' }, { status: 500 });
    }

    const body = await request.json();
    const {
      slides,
      noteType,
      language = 'en',
      detailLevel = 'standard',
      presentationTitle = 'Lecture',
      sourceType,
    } = body as {
      slides: SlideData[];
      noteType: NoteType;
      language?: string;
      detailLevel?: string;
      presentationTitle?: string;
      sourceType?: SourceType;
    };

    if (!slides || !Array.isArray(slides) || slides.length === 0) {
      return NextResponse.json({ error: 'No slide content provided' }, { status: 400 });
    }
    if (!noteType || !NOTE_TYPE_PROMPTS[noteType]) {
      return NextResponse.json({ error: 'Invalid note type' }, { status: 400 });
    }
    if (sourceType !== undefined && sourceType !== 'presentation' && sourceType !== 'pdf') {
      return NextResponse.json({ error: 'Invalid source type' }, { status: 400 });
    }

    const documentType = sourceType === 'pdf' ? 'PDF document' : 'lecture presentation';
    const referenceName = sourceType === 'pdf' ? 'page' : 'slide';
    const sourceText = buildSlideText(slides, sourceType || 'presentation');
    const notePrompt = sourceType === 'pdf'
      ? NOTE_TYPE_PROMPTS[noteType].replace(/\bslides?\b/gi, (word) =>
          word.toLowerCase() === 'slides' ? 'pages' : 'page',
        )
      : NOTE_TYPE_PROMPTS[noteType];
    const langInstruction = LANGUAGE_INSTRUCTIONS[language] || LANGUAGE_INSTRUCTIONS['en'];
    const detailInstruction = DETAIL_INSTRUCTIONS[detailLevel] || DETAIL_INSTRUCTIONS['standard'];

    const systemPrompt = `You are an expert academic assistant specializing in transforming lecture material into structured study materials for students.
Rules you MUST follow:
1. Base your output STRICTLY on the provided ${documentType} content. Do NOT fabricate, invent, or add information not present in the source.
2. If something is unclear or missing from the source, note it as "[Needs verification from original ${referenceName}s]".
3. ${langInstruction}
4. ${detailInstruction}
5. Always preserve ${referenceName} numbers in your references so students can trace notes back to the source.
6. Use clean, well-structured Markdown formatting throughout.
7. The source is titled: "${presentationTitle}".`;

    const userPrompt = `${notePrompt}

${sourceType === 'pdf' ? 'PDF PAGE CONTENT' : 'SLIDE CONTENT'}:
${sourceText}`;

    // Try models in order of quality for this task
    const models = [
      'llama-3.3-70b-versatile',
      'llama-3.1-70b-versatile',
      'llama-3.1-8b-instant',
    ];

    let content = '';
    let lastError: string = '';

    for (const model of models) {
      try {
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
            temperature: 0.3,
            max_tokens: 4096,
          }),
        });

        if (!response.ok) {
          const errText = await response.text();
          lastError = errText;
          continue;
        }

        const data = await response.json();
        content = data.choices[0]?.message?.content || '';
        if (content.trim().length > 50) break;
      } catch (e: any) {
        lastError = e.message;
      }
    }

    if (!content) {
      return NextResponse.json(
        { error: `AI generation failed: ${lastError}` },
        { status: 500 },
      );
    }

    return NextResponse.json({ content, noteType, slideCount: slides.length });
  } catch (error: any) {
    console.error('[ppt-smart-notes]', error);
    return NextResponse.json(
      { error: error.message || 'Processing failed' },
      { status: 500 },
    );
  }
}
