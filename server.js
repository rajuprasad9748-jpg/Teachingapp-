const express = require('express');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 10000;

app.use(express.json({ limit: '25mb' }));
app.use(express.static(__dirname));

async function callGroq(apiKey, model, contentParts) {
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
      temperature: 0.3
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || 'Groq API request fail ho gayi.');
  }
  return data?.choices?.[0]?.message?.content || '';
}

app.post('/api/scan', async (req, res) => {
  try {
    const apiKey = process.env.GROQ_API_KEY;
    const model = process.env.VISION_MODEL || 'qwen/qwen3.8-27b';

    if (!apiKey) {
      return res.status(400).json({ error: 'GROQ_API_KEY environment variable set nahi hai.' });
    }

    const { items = [], chapterTitle = '' } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Scan karne ke liye koi item nahi mila.' });
    }

    const imageItems = items.filter(i => i.type === 'image' && i.dataUrl);
    const textItems = items.filter(i => i.type === 'text' && i.text);
    const pdfItems = items.filter(i => i.type === 'pdf');

    const textSummaries = textItems.map((item, idx) => `[${item.name || `Text Page ${idx + 1}`}]
${item.text}`);
    const pdfNotes = pdfItems.map(item => `PDF "${item.name || 'document.pdf'}" attach kiya gaya hai. (Note: Agar vision model direct PDF accept na kare to PDF ke pages ki photo upload karein.)`);

    // Batch images: max 3 images per Groq Vision API request
    const BATCH_SIZE = 3;
    const batchResults = [];

    if (imageItems.length > 0) {
      for (let i = 0; i < imageItems.length; i += BATCH_SIZE) {
        const batch = imageItems.slice(i, i + BATCH_SIZE);
        const batchNum = Math.floor(i / BATCH_SIZE) + 1;
        const totalBatches = Math.ceil(imageItems.length / BATCH_SIZE);

        const contentParts = [
          {
            type: 'text',
            text: `You are a helpful teaching assistant. Scan and analyze these pages (Batch ${batchNum} of ${totalBatches})${chapterTitle ? ` for chapter "${chapterTitle}"` : ''}. Extract all text, formulas, and concepts clearly in structured teaching points.`
          }
        ];

        batch.forEach((item, idx) => {
          const pageNum = i + idx + 1;
          contentParts.push({
            type: 'text',
            text: `Image Page ${pageNum} (${item.name || `Page ${pageNum}`}):`
          });
          contentParts.push({
            type: 'image_url',
            image_url: { url: item.dataUrl }
          });
        });

        // Include text pages in the first batch if there's only 1 batch
        if (totalBatches === 1 && textSummaries.length > 0) {
          contentParts.push({
            type: 'text',
            text: `Text Pages:

${textSummaries.join('

')}`
          });
        }
        if (totalBatches === 1 && pdfNotes.length > 0) {
          contentParts.push({
            type: 'text',
            text: pdfNotes.join('
')
          });
        }

        const result = await callGroq(apiKey, model, contentParts);
        batchResults.push(totalBatches > 1 ? `--- Pages ${i + 1} to ${i + batch.length} ---
${result}` : result);
      }

      // If there were multiple image batches and also text/pdf items, scan text/pdf separately
      if (Math.ceil(imageItems.length / BATCH_SIZE) > 1 && (textSummaries.length > 0 || pdfNotes.length > 0)) {
        const extraParts = [
          {
            type: 'text',
            text: `Analyze these additional text/notes${chapterTitle ? ` for chapter "${chapterTitle}"` : ''} in structured teaching points:

${textSummaries.join('

')}

${pdfNotes.join('
')}`
          }
        ];
        const extraResult = await callGroq(apiKey, model, extraParts);
        batchResults.push(`--- Text / Notes ---
${extraResult}`);
      }
    } else {
      // Only text / PDF items
      const contentParts = [
        {
          type: 'text',
          text: `You are a helpful teaching assistant. Analyze this chapter material${chapterTitle ? ` for "${chapterTitle}"` : ''} and explain it clearly in structured teaching points:

${textSummaries.join('

')}

${pdfNotes.join('
')}`
        }
      ];
      const result = await callGroq(apiKey, model, contentParts);
      batchResults.push(result);
    }

    const combinedResult = batchResults.join('

');
    return res.json({ result: combinedResult || 'Koi result nahi aaya.', model });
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
