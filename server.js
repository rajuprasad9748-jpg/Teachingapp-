const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 10000;

app.use(express.json({ limit: '45mb' }));
app.use(express.static(__dirname));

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
  console.log(`Teaching App (Uploaded Page Only v24) running on port ${PORT}`);
});
