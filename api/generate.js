export const config = {
  maxDuration: 60
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is missing in Vercel Environment Variables.' });
  }

  const { mimeType, data, extractedText, fileName, notes } = req.body || {};
  const parts = [];

  if (mimeType && data) {
    parts.push({ inline_data: { mime_type: mimeType, data: data } });
  }

  if (extractedText) {
    const trimmedText = extractedText.slice(0, 120000);
    parts.push({
      text: `Extracted study material${fileName ? ` from "${fileName}"` : ''}:\n${trimmedText}`
    });
  }

  if (notes) {
    parts.push({ text: `Student notes / instructions:\n${notes}` });
  }

  if (parts.length === 0) {
    return res.status(400).json({ error: 'No readable content was found in the uploaded file.' });
  }

  parts.push({
    text: `You are an expert study tutor. Analyze the provided study material and create a clear reviewer, flashcards, and a multiple-choice quiz.
Return ONLY raw valid JSON (no markdown code fences) with this exact structure:
{
  "title": "Short topic title",
  "summary": "A clear, easy-to-understand 3 to 4 sentence summary of the lesson",
  "keyPoints": ["Key concept 1", "Key concept 2", "Key concept 3", "Key concept 4"],
  "flashcards": [
    { "question": "Question 1", "answer": "Answer 1" }
  ],
  "quiz": [
    {
      "question": "Multiple choice question 1?",
      "options": ["Choice A", "Choice B", "Choice C", "Choice D"],
      "answerIndex": 0
    }
  ]
}
Create 6 to 8 flashcards and 4 multiple-choice quiz questions (where answerIndex is 0, 1, 2, or 3).`
  });

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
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

    let aiText = rawResult.candidates?.[0]?.content?.parts?.[0]?.text || '';
    aiText = aiText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();

    const studyData = JSON.parse(aiText);
    return res.status(200).json(studyData);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to generate reviewer: ' + error.message });
  }
}
