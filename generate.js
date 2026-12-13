export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is missing in Vercel settings.' });
  }

  const { mimeType, data, notes } = req.body;
  const parts = [];

  if (mimeType && data) {
    parts.push({ inline_data: { mime_type: mimeType, data: data } });
  }

  if (notes) {
    parts.push({ text: `Student notes / instructions:\n${notes}` });
  }

  parts.push({
    text: `You are a helpful study tutor. Analyze the provided material and create a clear reviewer and flashcards.
Return ONLY valid JSON with this exact structure:
{
  "title": "Short topic title",
  "summary": "A clear, easy-to-understand 3 to 4 sentence summary of the lesson",
  "keyPoints": ["Key concept 1", "Key concept 2", "Key concept 3", "Key concept 4"],
  "flashcards": [
    { "question": "Question 1", "answer": "Answer 1" }
  ]
}
Create 6 to 10 helpful flashcards covering the most important definitions, formulas, or facts.`
  });

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      }
    );

    const rawResult = await response.json();

    if (!response.ok) {
      const msg = rawResult.error?.message || 'Gemini API request failed.';
      return res.status(response.status).json({ error: msg });
    }

    const aiText = rawResult.candidates[0].content.parts[0].text;
    const studyData = JSON.parse(aiText);

    return res.status(200).json(studyData);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to generate reviewer: ' + error.message });
  }
}