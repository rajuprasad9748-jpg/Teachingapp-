const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 10000;

app.use(express.json({ limit: '45mb' }));
app.use(express.static(__dirname));

const OCR_PROMPT =
  'Transcribe the entire image accurately in its exact original language and script (any world language), including all text, numbers, punctuation, mathematical symbols, arcs/fractions/roots/boxes, and any diagram/figure labels present in the image. Preserve the exact original text colors seen in the image by wrapping any colored text spans (such as red, pink, magenta, blue, green, etc.) in inline HTML span tags with their matching hex color (e.g., <span style="color: #c2185b;">colored text</span>), while keeping normal black/dark text unstyled. For each figure or diagram, also include a clean SVG geometry diagram block (```svg ... ```) or clear visual representation matching the circle/chords/points (and any colors) shown in the image alongside the text. Keep lines organized cleanly from top to bottom without skipping content or adding commentary.';

function cleanOutputText(text) {
  if (!text) return '';
  return String(text).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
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

async function callSarvam(apiKey, model, imageItems, maxTokens) {
  const endpoint = (process.env.SARVAM_API_URL || 'https://api.sarvam.ai/v1/chat/completions').trim();
  const rawModel = (model && model.trim()) || process.env.SARVAM_VISION_MODEL || 'sarvam-105b';
  const chosenModel = ['sarvam-105b', 'sarvam-105b-conversations'].includes(rawModel) ? rawModel : 'sarvam-105b';

  // Sarvam chat endpoint expects `messages[0].content` as a string (not an OpenAI array).
  // Attach image data URLs cleanly into the string prompt if API supports inline/URL references.
  const imageRefs = imageItems
    .map((item, idx) => `\n[Image ${idx + 1}: ${item.dataUrl}]`)
    .join('');

  const stringContent = `${OCR_PROMPT}${imageRefs}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'api-subscription-key': apiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: chosenModel,
      messages: [{ role: 'user', content: stringContent }],
      max_tokens: maxTokens,
      temperature: 0.0
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || data?.message || 'Sarvam API request fail ho gayi.');
  }

  const content =
    data?.choices?.[0]?.message?.content ||
    data?.output_text ||
    data?.text ||
    '';
  return cleanOutputText(content);
}

function isTransientDemandError(msg, status) {
  const s = String(msg || '').toLowerCase();
  return (
    status === 503 ||
    status === 429 ||
    s.includes('high demand') ||
    s.includes('overloaded') ||
    s.includes('temporarily unavailable') ||
    s.includes('resource_exhausted') ||
    s.includes('try again later')
  );
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function requestGeminiSingleModel(apiKey, modelName, parts, maxTokens) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const maxRetries = 2;
  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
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
    if (response.ok) {
      const textParts = (data?.candidates?.[0]?.content?.parts || [])
        .filter(p => !p.thought && typeof p.text === 'string')
        .map(p => p.text);

      const fallbackParts = (data?.candidates?.[0]?.content?.parts || [])
        .map(p => p.text || '');

      const rawText = (textParts.length > 0 ? textParts : fallbackParts).join('\n');
      return cleanOutputText(rawText);
    }

    const errMsg = data?.error?.message || 'Gemini API request fail ho gayi.';
    lastError = { message: errMsg, status: response.status, transient: isTransientDemandError(errMsg, response.status) };

    if (lastError.transient && attempt < maxRetries) {
      await sleep(700 * (attempt + 1));
      continue;
    }
    break;
  }

  const err = new Error(lastError?.message || 'Gemini API request fail ho gayi.');
  err.status = lastError?.status;
  err.transient = Boolean(lastError?.transient);
  throw err;
}

async function callGemini(apiKey, model, imageItems, maxTokens) {
  const primaryModel = (model && model.trim()) || process.env.GEMINI_VISION_MODEL || 'gemini-3.5-flash-lite';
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

  const fallbackCandidates = [
    primaryModel,
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash-lite'
  ].filter((m, idx, arr) => m && m !== 'gemini-2.5-flash' && arr.indexOf(m) === idx);

  let latestErr = null;
  for (let i = 0; i < fallbackCandidates.length; i++) {
    const candidate = fallbackCandidates[i];
    try {
      return await requestGeminiSingleModel(apiKey, candidate, parts, maxTokens);
    } catch (err) {
      latestErr = err;
      const shouldTryNext = i < fallbackCandidates.length - 1 && (err.transient || (err.status >= 400 && err.status < 500 && i === 0));
      if (!shouldTryNext) break;
    }
  }

  throw latestErr || new Error('Gemini API request fail ho gayi.');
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
      },
      sarvam: {
        label: 'Sarvam AI',
        hasEnvKey: Boolean(process.env.SARVAM_API_KEY),
        defaultModel: process.env.SARVAM_VISION_MODEL || 'sarvam-105b'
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
    const maxTokens = Number(process.env.MAX_TOKENS) || 4500;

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
        } else if (provider === 'sarvam') {
          const key = (customApiKey || '').trim() || process.env.SARVAM_API_KEY;
          if (!key) {
            return res.status(400).json({ error: 'Sarvam API Key missing hai (Settings me dalein ya SARVAM_API_KEY set karein).' });
          }
          result = await callSarvam(key, customModel, batch, maxTokens);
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
  console.log(`Teaching App (Multi-API v21) running on port ${PORT}`);
});
