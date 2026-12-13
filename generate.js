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

    let aiText = rawResult.candidates?.[0]?.content?.parts?.[0]?.text || '';
    aiText = aiText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();

    const studyData = JSON.parse(aiText);
    return res.status(200).json(studyData);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to generate reviewer: ' + error.message });
  }
}export const config = {
  maxDuration: 60
};

async function findYoutubeVideoIds(query) {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      }
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const matches = [...html.matchAll(/"videoRenderer":\{"videoId":"([a-zA-Z0-9_-]{11})"/g)];
    const uniqueIds = [];
    for (const m of matches) {
      if (!uniqueIds.includes(m[1])) {
        uniqueIds.push(m[1]);
      }
      if (uniqueIds.length >= 3) break;
    }
    return uniqueIds;
  } catch {
    return [];
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is missing in Vercel Environment Variables.' });
  }

  const {
    action = 'generate',
    mimeType,
    data,
    extractedText,
    fileName,
    notes,
    lessonContext,
    topic,
    lessonTitle,
    difficulty = 'Medium',
    questionCount = 5,
    question,
    chatHistory = []
  } = req.body || {};

  // Fast direct lookup when clicking "Watch" on a specific Key Concept
  if (action === 'single_video') {
    if (!topic) {
      return res.status(400).json({ error: 'Missing topic to search.' });
    }
    const cleanTopic = String(topic).slice(0, 120);
    const cleanTitle = String(lessonTitle || '').slice(0, 80);
    const searchQuery = `${cleanTitle} ${cleanTopic} explained`.trim();
    const videoIds = await findYoutubeVideoIds(searchQuery);
    return res.status(200).json({
      topic: cleanTopic,
      searchQuery,
      videoId: videoIds[0] || null,
      videoIds
    });
  }

  const parts = [];

  if (mimeType && data) {
    parts.push({ inline_data: { mime_type: mimeType, data: data } });
  }

  if (extractedText) {
    parts.push({
      text: `Extracted study material${fileName ? ` from "${fileName}"` : ''}:\n${extractedText.slice(0, 120000)}`
    });
  }

  if (notes) {
    parts.push({ text: `Student notes / focus instructions:\n${notes}` });
  }

  if (lessonContext) {
    parts.push({ text: `Lesson Reference Material:\n${String(lessonContext).slice(0, 60000)}` });
  }

  if (action === 'ask') {
    if (!question) {
      return res.status(400).json({ error: 'Please type a question first.' });
    }
    const recentChat = chatHistory
      .slice(-6)
      .map(m => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.text}`)
      .join('\n');

    parts.push({
      text: `You are a friendly, clear study tutor helping a student review the lesson above.
${recentChat ? `Previous conversation:\n${recentChat}\n\n` : ''}Student's question: ${question}

Answer clearly and concisely based on the lesson material (use bullet points or short paragraphs if helpful).
Return ONLY raw valid JSON with this exact structure:
{
  "answer": "Your clear, helpful explanation here"
}`
    });
  } else if (action === 'videos') {
    parts.push({
      text: `Based on the lesson material above, identify 3 to 4 core topics or concepts that benefit most from a visual video explanation.
For each topic, provide the exact topic name, a clear title describing what the video explains, a 1-sentence reason why it helps, and a focused YouTube search query matching that exact topic.

Return ONLY raw valid JSON with this exact structure:
{
  "videos": [
    {
      "topic": "Exact topic name from the lesson",
      "title": "Topic Name Explained",
      "reason": "1-sentence description of what this video clarifies",
      "searchQuery": "exact topic name explained tutorial"
    }
  ]
}`
    });
  } else if (action === 'flashcards') {
    parts.push({
      text: `Create 8 study flashcards based on the lesson material above at "${difficulty}" difficulty.
Difficulty guide:
- Easy: Core definitions, basic terms, and direct recall.
- Medium: Concept explanations, comparisons, and standard exam facts.
- Hard: Application scenarios, multi-step reasoning, and cause-and-effect.
- Challenging: Tricky exam-level synthesis, edge cases, and deep analysis.

Return ONLY raw valid JSON with this exact structure:
{
  "flashcards": [
    { "question": "Front of card question or prompt", "answer": "Back of card clear answer" }
  ]
}`
    });
  } else if (action === 'quiz') {
    const safeCount = Math.min(20, Math.max(1, parseInt(questionCount, 10) || 5));
    parts.push({
      text: `Create a ${safeCount}-question multiple-choice practice quiz based on the lesson material above at "${difficulty}" difficulty.
Difficulty guide:
- Easy: Straightforward definitions and recall.
- Medium: Understanding and concept connections.
- Hard: Applied scenarios and problem-solving.
- Challenging: Nuanced exam questions requiring careful reasoning.

Return ONLY raw valid JSON with this exact structure:
{
  "quiz": [
    {
      "question": "Question text?",
      "options": ["Choice A", "Choice B", "Choice C", "Choice D"],
      "answerIndex": 0,
      "explanation": "Clear 2-3 sentence explanation of why this option is the correct answer and why the others are incorrect."
    }
  ]
}
Generate exactly ${safeCount} questions where answerIndex is 0, 1, 2, or 3.`
    });
  } else {
    if (parts.length === 0) {
      return res.status(400).json({ error: 'No readable content was found in the uploaded file or notes.' });
    }
    parts.push({
      text: `You are an expert study tutor. Analyze the provided study material and create a comprehensive reviewer, a detailed knowledge summary for future Q&A, initial Medium-difficulty flashcards, 3 to 4 topic video guides matching the exact concepts in the lesson, and 3 actionable study objectives.
Return ONLY raw valid JSON with this exact structure:
{
  "title": "Short topic title",
  "summary": "A clear, thorough 4 to 5 sentence overview of the lesson",
  "keyPoints": ["Key concept 1 with brief explanation", "Key concept 2 with brief explanation", "Key concept 3 with brief explanation", "Key concept 4 with brief explanation", "Key concept 5 with brief explanation"],
  "studyNotesContext": "A detailed, well-organized set of study notes capturing all important facts, definitions, formulas, and examples from the source material so the student can ask follow-up questions later.",
  "videos": [
    {
      "topic": "Exact Topic 1 from lesson",
      "title": "Topic 1 Explained",
      "reason": "What this video explains about this exact topic",
      "searchQuery": "exact topic 1 lesson subject explained"
    }
  ],
  "flashcards": [
    { "question": "Question 1", "answer": "Answer 1" }
  ],
  "objectives": [
    "Read and understand the Study Reviewer",
    "Complete the Flashcard deck",
    "Pass a Practice Quiz on this topic"
  ]
}
Create 6 to 8 flashcards and 3 to 4 topic video guides.`
    });
  }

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

    const parsedData = JSON.parse(aiText);

    // Fetch real playable YouTube video IDs for each topic so they embed directly in the site
    if (Array.isArray(parsedData.videos)) {
      parsedData.videos = await Promise.all(
        parsedData.videos.map(async v => {
          const query = v.searchQuery || `${v.topic || ''} explained`;
          const videoIds = await findYoutubeVideoIds(query);
          return {
            ...v,
            videoId: videoIds[0] || null,
            videoIds,
            activeIndex: 0
          };
        })
      );
    }

    return res.status(200).json(parsedData);
  } catch (error) {
    return res.status(500).json({ error: 'Server error: ' + error.message });
  }
}