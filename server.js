const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 10000;

app.use(express.json({ limit: '45mb' }));
app.use(express.static(__dirname));

function cleanExtraWrapperOnly(text) {
  if (!text) return '';
  return text
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function callGroq(apiKey, model, contentParts) {
  const maxTokens = Number(process.env.MAX_TOKENS) || 1400;
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'user',
          content: contentParts
        }
      ],
      max_tokens: maxTokens,
      temperature: 0.0
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || 'Groq API request fail ho gayi.');
  }
  return cleanExtraWrapperOnly(data?.choices?.[0]?.message?.content || '');
}

app.post('/api/scan', async (req, res) => {
  try {
    const apiKey = process.env.GROQ_API_KEY;
    const model = process.env.VISION_MODEL || 'qwen/qwen3.8-27b';

    if (!apiKey) {
      return res.status(400).json({ error: 'GROQ_API_KEY environment variable set nahi hai.' });
    }

    const { items = [] } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Scan karne ke liye koi item nahi mila.' });
    }

    const imageItems = items.filter(i => i.type === 'image' && i.dataUrl);
    const textItems = items.filter(i => i.type === 'text' && i.text);
    const pdfItems = items.filter(i => i.type === 'pdf');

    const textSummaries = textItems.map(item => item.text);
    const pdfNotes = pdfItems.map(item => `[PDF File: ${item.name || 'document.pdf'}]`);

    const BATCH_SIZE = 3;
    const batchResults = [];

    if (imageItems.length > 0) {
      for (let i = 0; i < imageItems.length; i += BATCH_SIZE) {
        const batch = imageItems.slice(i, i + BATCH_SIZE);

        const contentParts = [
          {
            type: 'text',
            text: 'Perform high-precision verbatim OCR on the uploaded page(s) in any world language or script. Carefully verify every letter, vowel sign/matra, conjunct/juktakkhar, number, punctuation mark, and symbol (such as $, %, +, -, =, ≠, ≤, ≥, ×, ÷, →, ←, √, π, θ, α, β, ∑, ∫, (, ), [, ], {, }, :, ;, /, \\, apostrophes, quotes, etc.) visually against the image so similar-looking characters or matras are not confused. Output ONLY the exact content present on the page with zero extra explanation, notes, summaries, translations, or commentary.'
          }
        ];

        batch.forEach(item => {
          contentParts.push({
            type: 'image_url',
            image_url: { url: item.dataUrl }
          });
        });

        const result = await callGroq(apiKey, model, contentParts);
        if (result) batchResults.push(result);
      }

      if (textSummaries.length > 0) {
        batchResults.push(textSummaries.join('\n\n'));
      }
      if (pdfNotes.length > 0) {
        batchResults.push(pdfNotes.join('\n'));
      }
    } else {
      const combined = [...textSummaries, ...pdfNotes].join('\n\n');
      batchResults.push(combined);
    }

    const combinedResult = batchResults.join('\n\n').trim();
    return res.json({ result: combinedResult || 'Koi content nahi mila.', model });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Teaching App running on port ${PORT}`);
});
