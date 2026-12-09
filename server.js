const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 10000;

app.use(express.json({ limit: '45mb' }));
app.use(express.static(__dirname));

const OCR_PROMPT =
  'Act as a strict verbatim copier. Copy everything visible on the uploaded page(s) in any language or script exactly as it appears in the image—every word, letter, vowel sign/matra, conjunct, number, punctuation mark, equation, and symbol. Do NOT draw ASCII underline bars (like ____ or ----) to mimic stacked fractions, do NOT split equations across misaligned lines with dashes, do NOT add a slash (/) where none is printed in the image, do NOT invent new math operators, do NOT rewrite or simplify expressions, and do NOT output raw LaTeX commands (such as \\frac, \\text, $\\therefore$, or $$). Output ONLY the exact content visible on the page with zero thinking, drafts, or commentary.';

function stripThinkingLeakage(text) {
  if (!text) return '';
  let out = text;

  out = out.replace(/<think>[\s\S]*?<\/think>/gi, '');

  const lines = out.split('\n');
  const thinkingLinePattern =
    /^(?:[-*•]\s*)?(?:no,\s*wait|wait,\s*let's|let's\s+look|ah,\s*wait|hmm+|thinking|let me check|re-evaluating|i need to|looking at the image)/i;

  let startIdx = 0;
  while (startIdx < lines.length) {
    const trimmed = lines[startIdx].trim();
    if (!trimmed) {
      startIdx += 1;
      continue;
    }
    if (thinkingLinePattern.test(trimmed)) {
      startIdx += 1;
      continue;
    }
    break;
  }

  return lines.slice(startIdx).join('\n');
}

function cleanOutputText(text) {
  if (!text) return '';
  let out = stripThinkingLeakage(text);

  // Unwrap \text{...}, \mathrm{...}, \mathbf{...}, \textbf{...}
  out = out.replace(/\\(?:text|mathrm|mathbf|textbf|operatorname)\{([^{}]*)\}/g, '$1');

  // If a model still outputs \frac{a}{b} or \dfrac{a}{b}, keep clean text without slash or ASCII bars
  let prev = '';
  let guard = 0;
  while (out !== prev && guard < 8) {
    prev = out;
    out = out.replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, (_, num, den) => {
      return `${num.trim()} over ${den.trim()}`;
    });
    guard += 1;
  }

  // Convert common LaTeX symbols to plain Unicode characters
  const symbolMap = [
    [/\\therefore/g, '∴'],
    [/\\because/g, '∵'],
    [/\\times/g, '×'],
    [/\\cdot/g, '·'],
    [/\\div/g, '÷'],
    [/\\neq|\\ne/g, '≠'],
    [/\\leq|\\le/g, '≤'],
    [/\\geq|\\ge/g, '≥'],
    [/\\pm/g, '±'],
    [/\\mp/g, '∓'],
    [/\\approx/g, '≈'],
    [/\\equiv/g, '≡'],
    [/\\rightarrow|\\to/g, '→'],
    [/\\leftarrow/g, '←'],
    [/\\sqrt\{([^{}]+)\}/g, '√($1)'],
    [/\\left\(/g, '('],
    [/\\right\)/g, ')'],
    [/\\left\[/g, '['],
    [/\\right\]/g, ']'],
    [/\\left\{/g, '{'],
    [/\\right\}/g, '}'],
    [/\\quad|\\qquad/g, ' '],
    [/\\,/g, ' ']
  ];

  symbolMap.forEach(([pattern, replacement]) => {
    out = out.replace(pattern, replacement);
  });

  // Remove standalone ASCII underline/bar lines used as fake fraction bars (e.g., "____" or "----")
  out = out
    .replace(/^[ \t]*[_—–-]{3,}[ \t]*$/gm, '')
    .replace(/\s+[_—–-]{3,}\s+/g, ' = ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\$\$/g, '')
    .replace(/\$/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return out;
}

function parseDataUrl(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl || '');
  if (!match) return null;
  return { mimeType: match[1], base64: match[2] };
}

async function callGroq(apiKey, model, imageItems, maxTokens) {
  const contentParts = [{ type: 'text', text: OCR_PROMPT }];
  imageItems.forEach(item => {
    contentParts.push({
      type: 'image_url',
      image_url: { url: item.dataUrl }
    });
  });

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: model || process.env.VISION_MODEL || 'qwen/qwen3.8-27b',
      messages: [{ role: 'user', content: contentParts }],
      max_tokens: maxTokens,
      temperature: 0.0
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || 'Groq API request fail ho gayi.');
  }
  return cleanOutputText(data?.choices?.[0]?.message?.content || '');
}

async function callOpenRouter(apiKey, model, imageItems, maxTokens) {
  const contentParts = [{ type: 'text', text: OCR_PROMPT }];
  imageItems.forEach(item => {
    contentParts.push({
      type: 'image_url',
      image_url: { url: item.dataUrl }
    });
  });

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://render.com',
      'X-Title': 'Teaching App'
    },
    body: JSON.stringify({
      model: model || process.env.OPENROUTER_VISION_MODEL || 'qwen/qwen2.5-vl-72b-instruct:free',
      messages: [{ role: 'user', content: contentParts }],
      max_tokens: maxTokens,
      temperature: 0.0
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || 'OpenRouter API request fail ho gayi.');
  }
  return cleanOutputText(data?.choices?.[0]?.message?.content || '');
}

async function callGemini(apiKey, model, imageItems, maxTokens) {
  const targetModel = model || process.env.GEMINI_VISION_MODEL || 'gemini-3.5-flash-lite';
  const parts = [{ text: OCR_PROMPT }];

  imageItems.forEach(item => {
    const parsed = parseDataUrl(item.dataUrl);
    if (parsed) {
      parts.push({
        inline_data: {
          mime_type: parsed.mimeType,
          data: parsed.base64
        }
      });
    }
  });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.0,
        maxOutputTokens: maxTokens
      }
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || 'Gemini API request fail ho gayi.');
  }

  const textParts = (data?.candidates?.[0]?.content?.parts || [])
    .filter(p => !p.thought && typeof p.text === 'string')
    .map(p => p.text);

  const fallbackParts = (data?.candidates?.[0]?.content?.parts || [])
    .map(p => p.text || '');

  const rawText = (textParts.length > 0 ? textParts : fallbackParts).join('\n');
  return cleanOutputText(rawText);
}

app.get('/api/config', (req, res) => {
  const defaultProvider = (process.env.DEFAULT_PROVIDER || 'groq').toLowerCase();
  res.json({
    defaultProvider,
    providers: {
      groq: {
        label: 'Groq',
        hasEnvKey: Boolean(process.env.GROQ_API_KEY),
        defaultModel: process.env.VISION_MODEL || 'qwen/qwen3.8-27b'
      },
      gemini: {
        label: 'Google Gemini',
        hasEnvKey: Boolean(process.env.GEMINI_API_KEY),
        defaultModel: process.env.GEMINI_VISION_MODEL || 'gemini-3.5-flash-lite'
      },
      openrouter: {
        label: 'OpenRouter',
        hasEnvKey: Boolean(process.env.OPENROUTER_API_KEY),
        defaultModel: process.env.OPENROUTER_VISION_MODEL || 'qwen/qwen2.5-vl-72b-instruct:free'
      }
    }
  });
});

app.post('/api/scan', async (req, res) => {
  try {
    const {
      items = [],
      provider: rawProvider,
      model: customModel,
      apiKey: customApiKey
    } = req.body;

    const provider = (rawProvider || process.env.DEFAULT_PROVIDER || 'groq').toLowerCase();
    const maxTokens = Number(process.env.MAX_TOKENS) || 3500;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Scan karne ke liye koi item nahi mila.' });
    }

    const imageItems = items.filter(i => i.type === 'image' && i.dataUrl);
    const textItems = items.filter(i => i.type === 'text' && i.text);
    const pdfItems = items.filter(i => i.type === 'pdf');

    const textSummaries = textItems.map(item => item.text);
    const pdfNotes = pdfItems.map(item => `[PDF File: ${item.name || 'document.pdf'}]`);

    const BATCH_SIZE = 2;
    const batchResults = [];

    if (imageItems.length > 0) {
      for (let i = 0; i < imageItems.length; i += BATCH_SIZE) {
        const batch = imageItems.slice(i, i + BATCH_SIZE);
        let result = '';

        if (provider === 'gemini') {
          const key = (customApiKey || '').trim() || process.env.GEMINI_API_KEY;
          if (!key) {
            return res.status(400).json({ error: 'Gemini API Key missing hai (Settings me dalein ya GEMINI_API_KEY set karein).' });
          }
          result = await callGemini(key, customModel, batch, maxTokens);
        } else if (provider === 'openrouter') {
          const key = (customApiKey || '').trim() || process.env.OPENROUTER_API_KEY;
          if (!key) {
            return res.status(400).json({ error: 'OpenRouter API Key missing hai (Settings me dalein ya OPENROUTER_API_KEY set karein).' });
          }
          result = await callOpenRouter(key, customModel, batch, maxTokens);
        } else {
          const key = (customApiKey || '').trim() || process.env.GROQ_API_KEY;
          if (!key) {
            return res.status(400).json({ error: 'Groq API Key missing hai (Settings me dalein ya GROQ_API_KEY set karein).' });
          }
          result = await callGroq(key, customModel, batch, maxTokens);
        }

        if (result) batchResults.push(result);
      }
    }

    if (textSummaries.length > 0) {
      batchResults.push(textSummaries.join('\n\n'));
    }
    if (pdfNotes.length > 0) {
      batchResults.push(pdfNotes.join('\n'));
    }

    const combinedResult = batchResults.join('\n\n').trim();
    return res.json({
      result: combinedResult || 'Koi content nahi mila.',
      provider
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Teaching App (Multi-API v13) running on port ${PORT}`);
});
