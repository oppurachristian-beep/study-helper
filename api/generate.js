export const config = {
  maxDuration: 60
};

async function findYoutubeVideoIds(query) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const resp = await fetch(url, {
      signal: controller.signal,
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
  } finally {
    clearTimeout(timer);
  }
}

function safeParseGeminiJson(rawText) {
  let cleaned = String(rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    const repaired = cleaned
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/\\(?!["\\/bfnrt]|u[0-9a-fA-F]{4})/g, '\\\\');
    return JSON.parse(repaired);
  }
}

export default async function handler(req, res) {
  try {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'GEMINI_API_KEY is missing in Vercel Environment Variables.' });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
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
    } = body;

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
      parts.push({ inline_data: { mime_type: mimeType, data } });
    }

    if (extractedText) {
      parts.push({
        text: `Extracted study material${fileName ? ` from "${fileName}"` : ''}:\n${String(extractedText).slice(0, 30000)}`
      });
    }

    if (notes) {
      parts.push({ text: `Student notes / focus instructions:\n${notes}` });
    }

    if (lessonContext) {
      parts.push({ text: `Lesson Reference Material:\n${String(lessonContext).slice(0, 30000)}` });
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

Answer clearly and concisely based on the lesson material (use plain Unicode symbols like Ω, θ, μ instead of raw LaTeX backslashes).
Return ONLY valid JSON with double-quoted keys:
{
  "answer": "Your clear, helpful explanation here"
}`
      });
    } else if (action === 'videos') {
      parts.push({
        text: `Based on the lesson material above, identify 3 to 4 core topics or concepts that benefit most from a visual video explanation.
Return ONLY valid JSON with double-quoted keys:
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
Use plain Unicode symbols (like Ω, θ, μ, °) instead of raw LaTeX backslashes.
Return ONLY valid JSON with double-quoted keys:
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
Use plain Unicode symbols (like Ω, θ, μ, °) instead of raw LaTeX backslashes.
Return ONLY valid JSON with double-quoted keys:
{
  "quiz": [
    {
      "question": "Question text?",
      "options": ["Choice A", "Choice B", "Choice C", "Choice D"],
      "answerIndex": 0,
      "explanation": "Clear 2-3 sentence explanation of why this option is correct."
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
        text: `You are an expert study tutor. Analyze the provided study material and create a comprehensive reviewer, a detailed knowledge summary for future Q&A, initial Medium-difficulty flashcards, 3 to 4 topic video guides, and 3 actionable study objectives.
Important: Write formulas using plain Unicode characters (e.g., Ω, θ, μ, ∠, √, ²) and NEVER use raw LaTeX backslashes. Ensure every JSON property name is strictly double-quoted.
Return ONLY valid JSON with this exact structure:
{
  "title": "Short topic title",
  "summary": "A clear, thorough 4 to 5 sentence overview of the lesson",
  "keyPoints": ["Key concept 1", "Key concept 2", "Key concept 3", "Key concept 4", "Key concept 5"],
  "studyNotesContext": "Organized study notes capturing key facts, definitions, formulas, and examples (keep concise).",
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

    const response = await fetch(
      `[https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=$](https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=$){apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: 'application/json',
            maxOutputTokens: 8192,
            temperature: 0.3
          }
        })
      }
    );

    const rawText = await response.text();
    let rawResult;
    try {
      rawResult = JSON.parse(rawText);
    } catch {
      return res.status(502).json({ error: `Gemini returned non-JSON (${response.status}): ${rawText.slice(0, 180)}` });
    }

    if (!response.ok) {
      return res.status(response.status).json({ error: rawResult.error?.message || 'Gemini API request failed.' });
    }

    const candidate = rawResult.candidates?.[0];
    if (candidate?.finishReason === 'MAX_TOKENS') {
      return res.status(413).json({
        error: 'The AI output was cut off because this lesson is very long. Try pasting a smaller section or splitting the PDF.'
      });
    }

    const aiText = candidate?.content?.parts?.[0]?.text || '';
    if (!aiText.trim()) {
      return res.status(502).json({ error: 'Gemini returned an empty response.' });
    }

    const parsedData = safeParseGeminiJson(aiText);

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
    return res.status(500).json({ error: 'Server error: ' + (error?.message || String(error)) });
  }
}
