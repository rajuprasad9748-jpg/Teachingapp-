const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 10000;

app.use(express.json({ limit: '45mb' }));
app.use(express.static(__dirname));

const OCR_PROMPT =
  'Copy only the text, numbers, punctuation, and mathematical/scientific symbols visible in the image(s) verbatim in their exact original language and script (any world language). Preserve exact punctuation, line breaks, and layout. No translation, no thinking, no explanation, no meta-commentary.';

function stripThinkingAndPromptLeakage(text) {
  if (!text) return '';
  let out = text;

  // Remove <think>...</think> blocks
  out = out.replace(/<think>[\s\S]*?<\/think>/gi, '');

  // Cut off anything if the model starts quoting or analyzing the prompt / thinking out loud
  const leakMarkers = [
    /\n\s*Wait,\s*no,\s*let's\s+think/i,
    /\n\s*Let's\s+search\s+memory/i,
    /\n\s*Act\s+as\s+a\s+strict\s+verbatim\s+copier/i,
    /\n\s*Do\s+NOT\s+draw\s+ASCII/i
  ];
  for (const marker of leakMarkers) {
    const idx = out.search(marker);
    if (idx !== -1) {
      out = out.slice(0, idx);
    }
  }

  const lines = out.split('\n');
  const thinkingLinePattern =
    /^(?:[-*•]\s*)?(?:wait,\s*no,\s*let's|no,\s*wait|wait,\s*let's|let's\s+look|let's\s+search|ah,\s*wait|hmm+|thinking|let me check|re-evaluating|i need to|looking at the image|why would someone)/i;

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

function normalizeStackedFractions(text) {
  if (!text) return '';
  const rawLines = text.split('\n');
  const isDashLine = line => /^[ \t]*[—–-]{2,}[ \t]*$/.test(line.trim());
  const isEqualsOnly = line => line.trim() === '=';
  const isAndConnector = line => /^[,،؛।။]+$/.test(line.trim()) || line.trim().length <= 4 && !/[=×÷+−\-0-9A-Za-z]/.test(line.trim());
  const isStepStarter = line => /^(?:∴|∵|বা,|প্রয়োগ)/.test(line.trim());

  const outLines = [];
  let i = 0;
  while (i < rawLines.length) {
    const line = rawLines[i];
    const next1 = rawLines[i + 1] || '';
    const next2 = rawLines[i + 2] || '';

    if (
      i + 2 < rawLines.length &&
      !line.includes('/') &&
      !next2.includes('/') &&
      !isStepStarter(next2)
    ) {
      const numTokens = line.trim().split(/\s+/).filter(Boolean);
      const denTokens = next2.trim().split(/\s+/).filter(Boolean);

      const hasDashInNext1 =
        isDashLine(next1) ||
        next1
          .split(/\s+/)
          .filter(Boolean)
          .some(t => isDashLine(t) || isEqualsOnly(t));

      if (
        hasDashInNext1 &&
        numTokens.length > 0 &&
        denTokens.length > 0 &&
        numTokens.length === denTokens.length &&
        !isDashLine(line) &&
        !isDashLine(next2) &&
        !isStepStarter(line)
      ) {
        const merged = numTokens.map((n, idx) => `${n}/${denTokens[idx]}`).join(' এবং ');
        outLines.push(merged);
        i += 3;
        continue;
      }

      if (
        line.trim() &&
        !isDashLine(line) &&
        !isEqualsOnly(line) &&
        !isAndConnector(line) &&
        !isStepStarter(line) &&
        /[—–-]{2,}/.test(next1) &&
        next2.trim() &&
        !isDashLine(next2) &&
        !isEqualsOnly(next2) &&
        !isAndConnector(next2)
      ) {
        const eqMatch = next1.match(/([=×÷+−-])/);
        const sep = eqMatch ? ` ${eqMatch[1]} ` : '';
        outLines.push(`${line.trim()}/${next2.trim()}${sep}`.trim());
        i += 3;
        continue;
      }
    }

    outLines.push(line);
    i += 1;
  }

  return outLines.join('\n');
}

function cleanOutputText(text) {
  if (!text) return '';
  let out = stripThinkingAndPromptLeakage(text);

  // Unwrap \text{...}, \mathrm{...}, \mathbf{...}, \textbf{...}
  out = out.replace(/\\(?:text|mathrm|mathbf|textbf|operatorname)\{([^{}]*)\}/g, '$1');

  function extractBraceGroup(str, startIdx) {
    if (str[startIdx] !== '{') return null;
    let depth = 0;
    let i = startIdx;
    while (i < str.length) {
      if (str[i] === '{') depth += 1;
      else if (str[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          return { content: str.slice(startIdx + 1, i), endIdx: i + 1 };
        }
      }
      i += 1;
    }
    return null;
  }

  function convertAllFractions(inputStr) {
    let s = inputStr;
    let pass = 0;
    while (pass < 10) {
      let changed = false;
      let i = 0;
      let built = '';
      while (i < s.length) {
        const m = /^\\(?:d|t)?frac/.exec(s.slice(i));
        if (m && s[i + m[0].length] === '{') {
          const numGroup = extractBraceGroup(s, i + m[0].length);
          if (numGroup && s[numGroup.endIdx] === '{') {
            const denGroup = extractBraceGroup(s, numGroup.endIdx);
            if (denGroup) {
              const cleanNum = convertAllFractions(numGroup.content).trim();
              const cleanDen = convertAllFractions(denGroup.content).trim();
              const wrapNum = /[+\-×÷=±∓\s]/.test(cleanNum) ? `(${cleanNum})` : cleanNum;
              const wrapDen = /[+\-×÷=±∓\s]/.test(cleanDen) ? `(${cleanDen})` : cleanDen;
              built += `${wrapNum}/${wrapDen}`;
              i = denGroup.endIdx;
              changed = true;
              continue;
            }
          }
        }
        built += s[i];
        i += 1;
      }
      s = built;
      pass += 1;
      if (!changed) break;
    }
    return s;
  }

  // Convert nested \sqrt{...} cleanly to √(...)
  let sqrtGuard = 0;
  while (/\\sqrt\{/.test(out) && sqrtGuard < 8) {
    out = out.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
    sqrtGuard += 1;
  }
  out = convertAllFractions(out);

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
    [/\\square|\\Box/g, '□'],
    [/\\quad|\\qquad/g, ' '],
    [/\\,/g, ' ']
  ];

  symbolMap.forEach(([pattern, replacement]) => {
    out = out.replace(pattern, replacement);
  });

  // Remove standalone ASCII underline/bar lines and stray markdown/LaTeX wrappers
  out = out
    .replace(/^[ \t]*[_—–-]{3,}[ \t]*$/gm, '')
    .replace(/\s+[_—–-]{3,}\s+/g, ' = ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\$\$/g, '')
    .replace(/\$/g, '');

  // Collapse vertical stacked fractions into clean a/b
  out = normalizeStackedFractions(out);

  return out.replace(/\n{3,}/g, '\n\n').trim();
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
  console.log(`Teaching App (Multi-API v20) running on port ${PORT}`);
});
