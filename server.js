const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 10000;

app.use(express.json({ limit: '45mb' }));
app.use(express.static(__dirname));

function getProviderKey(provider, customKey) {
  if (typeof customKey === 'string' && customKey.trim()) {
    return customKey.trim();
  }
  switch (provider) {
    case 'gemini':
      return process.env.GEMINI_API_KEY || '';
    case 'openrouter':
      return process.env.OPENROUTER_API_KEY || '';
    case 'sarvam':
      return process.env.SARVAM_API_KEY || '';
    case 'groq':
    default:
      return process.env.GROQ_API_KEY || '';
  }
}

function getDefaultModelForProvider(provider, customModel) {
  if (typeof customModel === 'string' && customModel.trim()) {
    return customModel.trim();
  }
  switch (provider) {
    case 'gemini':
      return process.env.GEMINI_VISION_MODEL || 'gemini-2.5-flash';
    case 'openrouter':
      return process.env.OPENROUTER_VISION_MODEL || 'qwen/qwen2.5-vl-72b-instruct:free';
    case 'sarvam':
      return process.env.SARVAM_VISION_MODEL || 'sarvam-105b';
    case 'groq':
    default:
      return process.env.VISION_MODEL || 'llama-3.3-70b-versatile';
  }
}

function parseDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64Data: match[2] };
}

function buildAnswerPrompt(item, chapterTitle) {
  const chapterLine = chapterTitle ? `Chapter: ${chapterTitle}\n` : '';
  const pageLine = item && item.name ? `Page: ${item.name}\n` : '';
  return [
    'You are an accurate academic tutor.',
    'Analyze the provided study page carefully and provide a clear, accurate, well-structured answer in the same language as the question/page content.',
    'If multiple questions or parts appear on the page, answer each one clearly and systematically.',
    'Include key concepts, formulas/rules, step-by-step reasoning, and a clear final answer.',
    chapterLine.trim(),
    pageLine.trim()
  ].filter(Boolean).join('\n');
}

async function callOpenAICompatible({ url, apiKey, model, prompt, item, extraHeaders = {} }) {
  const userContent = [{ type: 'text', text: prompt }];

  if (item.type === 'image' && item.dataUrl) {
    userContent.push({
      type: 'image_url',
      image_url: { url: item.dataUrl }
    });
  } else if (item.type === 'text' && item.text) {
    userContent.push({
      type: 'text',
      text: `Page Content:\n${item.text}`
    });
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      ...extraHeaders
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        {
          role: 'user',
          content: userContent
        }
      ]
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = data?.error?.message || data?.message || `HTTP ${response.status}`;
    throw new Error(errMsg);
  }

  const text = data?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('Model ne koi answer text return nahi kiya.');
  }
  return typeof text === 'string' ? text.trim() : JSON.stringify(text);
}

async function callGemini({ apiKey, model, prompt, item }) {
  const parts = [{ text: prompt }];

  if (item.type === 'image' && item.dataUrl) {
    const parsed = parseDataUrl(item.dataUrl);
    if (!parsed) {
      throw new Error('Invalid image data format.');
    }
    parts.push({
      inline_data: {
        mime_type: parsed.mimeType,
        data: parsed.base64Data
      }
    });
  } else if (item.type === 'text' && item.text) {
    parts.push({ text: `Page Content:\n${item.text}` });
  }

  const cleanModel = encodeURIComponent(model);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: { temperature: 0.2 }
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg = data?.error?.message || `Gemini HTTP ${response.status}`;
    throw new Error(errMsg);
  }

  const candidateParts = data?.candidates?.[0]?.content?.parts || [];
  const text = candidateParts.map(p => p.text || '').join('\n').trim();
  if (!text) {
    throw new Error('Gemini ne koi answer text return nahi kiya.');
  }
  return text;
}

app.get('/api/config', (req, res) => {
  const defaultProvider = (process.env.DEFAULT_PROVIDER || 'groq').toLowerCase();
  res.json({
    defaultProvider,
    providers: {
      groq: {
        label: 'Groq',
        hasEnvKey: Boolean(process.env.GROQ_API_KEY),
        defaultModel: process.env.VISION_MODEL || 'llama-3.3-70b-versatile'
      },
      gemini: {
        label: 'Google Gemini',
        hasEnvKey: Boolean(process.env.GEMINI_API_KEY),
        defaultModel: process.env.GEMINI_VISION_MODEL || 'gemini-2.5-flash'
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

app.post('/api/answer', async (req, res) => {
  try {
    const {
      item,
      chapterTitle = '',
      provider: rawProvider,
      model: rawModel,
      customApiKey
    } = req.body || {};

    if (!item || !item.type) {
      return res.status(400).json({ error: 'Answer generate karne ke liye valid page item nahi mila.' });
    }

    if (item.type === 'pdf') {
      return res.status(400).json({
        error: 'PDF file ka direct answer generate karne ke liye pehle page ki image ya text add karein.'
      });
    }

    if (item.type === 'image' && !item.dataUrl) {
      return res.status(400).json({ error: 'Image data missing hai.' });
    }

    if (item.type === 'text' && (!item.text || !item.text.trim())) {
      return res.status(400).json({ error: 'Text page khali hai.' });
    }

    const provider = (rawProvider || process.env.DEFAULT_PROVIDER || 'groq').toLowerCase();
    const model = getDefaultModelForProvider(provider, rawModel);
    const apiKey = getProviderKey(provider, customApiKey);

    if (!apiKey) {
      return res.status(400).json({
        error: `${provider.toUpperCase()} ke liye API key nahi mili. Settings (⚙️) me key dalein ya Render Environment Variable set karein.`
      });
    }

    const prompt = buildAnswerPrompt(item, chapterTitle);
    let answer = '';

    if (provider === 'gemini') {
      answer = await callGemini({ apiKey, model, prompt, item });
    } else if (provider === 'openrouter') {
      answer = await callOpenAICompatible({
        url: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey,
        model,
        prompt,
        item,
        extraHeaders: {
          'HTTP-Referer': 'https://teaching-app.local',
          'X-Title': 'Teaching App'
        }
      });
    } else if (provider === 'sarvam') {
      answer = await callOpenAICompatible({
        url: 'https://api.sarvam.ai/v1/chat/completions',
        apiKey,
        model,
        prompt,
        item
      });
    } else {
      answer = await callOpenAICompatible({
        url: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey,
        model,
        prompt,
        item
      });
    }

    return res.json({
      answer,
      provider,
      model,
      generatedAt: new Date().toLocaleString()
    });
  } catch (err) {
    return res.status(500).json({
      error: err && err.message ? err.message : 'Answer generate karte waqt error aaya.'
    });
  }
});

app.post('/api/scan', (req, res) => {
  const { items = [], provider: rawProvider } = req.body || {};
  const provider = (rawProvider || process.env.DEFAULT_PROVIDER || 'groq').toLowerCase();

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Show karne ke liye koi uploaded page nahi mila.' });
  }

  return res.json({
    result: '',
    provider,
    onlyUploadedPages: true
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Teaching App (Saved Page Answer v25) running on port ${PORT}`);
});
