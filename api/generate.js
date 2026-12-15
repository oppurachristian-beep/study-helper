export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Missing GEMINI_API_KEY in Vercel environment variables." });
  }

  try {
    const body = req.body || {};
    const model = body.model || "gemini-2.5-flash";

    let payload = {};

    if (Array.isArray(body.contents)) {
      payload = {
        contents: body.contents,
        ...(body.systemInstruction && { systemInstruction: body.systemInstruction }),
        ...(body.generationConfig && { generationConfig: body.generationConfig }),
      };
    } else {
      const parts = [];
      const userPrompt = body.prompt || body.text || body.query || "Generate study material from the provided content.";
      parts.push({ text: userPrompt });

      const base64Data = body.fileData || body.fileBase64 || body.base64;
      const mimeType = body.mimeType || body.fileType;
      if (base64Data && mimeType) {
        parts.push({
          inlineData: {
            mimeType: mimeType,
            data: base64Data.includes(",") ? base64Data.split(",")[1] : base64Data,
          },
        });
      }

      payload = {
        contents: [{ role: "user", parts }],
        ...(body.systemInstruction && {
          systemInstruction:
            typeof body.systemInstruction === "string"
              ? { parts: [{ text: body.systemInstruction }] }
              : body.systemInstruction,
        }),
        ...(body.generationConfig && { generationConfig: body.generationConfig }),
      };
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await response.json();

    if (!response.ok) {
      const message = data?.error?.message || `Gemini API error (${response.status})`;
      return res.status(response.status).json({ error: message });
    }

    const generatedText =
      data?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("") || "";

    return res.status(200).json({
      text: generatedText,
      result: generatedText,
      candidates: data.candidates,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
}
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
