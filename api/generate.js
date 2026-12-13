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

  const {
    action = 'generate',
    mimeType,
    data,
    extractedText,
    fileName,
    notes,
    lessonContext,
    difficulty = 'Medium',
    questionCount = 5,
    question,
    chatHistory = []
  } = req.body || {};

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
      text: `Based on the lesson material above, identify 3 to 4 core concepts or subtopics that benefit most from a visual YouTube explanation.
For each topic, provide a helpful tutorial title to look for, a 1-sentence summary of what the video will clarify, and a clean YouTube search query.

Return ONLY raw valid JSON with this exact structure:
{
  "videos": [
    {
      "topic": "Short concept name",
      "title": "Suggested tutorial title (e.g., Concept Name Explained Simply)",
      "reason": "1-sentence description of what this video helps clarify",
      "searchQuery": "concise youtube search query ending with explained or tutorial"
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
      text: `You are an expert study tutor. Analyze the provided study material and create a comprehensive reviewer, a detailed knowledge summary for future Q&A, initial Medium-difficulty flashcards, 3 to 4 YouTube concept video guides, and 3 actionable study objectives.
Return ONLY raw valid JSON with this exact structure:
{
  "title": "Short topic title",
  "summary": "A clear, thorough 4 to 5 sentence overview of the lesson",
  "keyPoints": ["Key concept 1 with brief explanation", "Key concept 2 with brief explanation", "Key concept 3 with brief explanation", "Key concept 4 with brief explanation", "Key concept 5 with brief explanation"],
  "studyNotesContext": "A detailed, well-organized set of study notes capturing all important facts, definitions, formulas, and examples from the source material so the student can ask follow-up questions later.",
  "videos": [
    {
      "topic": "Core Concept 1",
      "title": "Suggested YouTube tutorial title",
      "reason": "What this video explains about the concept",
      "searchQuery": "concise youtube search query explained"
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
Create 6 to 8 flashcards and 3 to 4 video guides.`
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
    return res.status(200).json(parsedData);
  } catch (error) {
    return res.status(500).json({ error: 'Server error: ' + error.message });
  }
}
