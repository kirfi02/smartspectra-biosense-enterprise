import { GoogleGenAI } from '@google/genai';

interface CloudflarePagesEnv {
  GEMINI_API_KEY?: string;
}

interface CloudflarePagesContext {
  request: Request;
  env: CloudflarePagesEnv;
}

function safeNum(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

export const onRequestPost = async (context: CloudflarePagesContext): Promise<Response> => {
  const apiKey = context.env?.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in Cloudflare Pages Settings -> Environment variables and redeploy.'
      },
      503
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const rawText = await context.request.text();
    if (rawText.length > 65536) {
      return jsonResponse({ error: 'Request payload too large.' }, 413);
    }
    const parsed = rawText ? JSON.parse(rawText) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Malformed JSON request body.' }, 400);
  }

  const rawMetrics =
    body.metrics && typeof body.metrics === 'object' && !Array.isArray(body.metrics)
      ? (body.metrics as Record<string, unknown>)
      : {};
  const mode =
    typeof body.mode === 'string' && body.mode.trim().length > 0
      ? body.mode.trim().slice(0, 80)
      : 'Wellness & Stress';

  const hr = safeNum(rawMetrics.heartRate, 0, 0, 220);
  const hrv = safeNum(rawMetrics.hrv, 48, 5, 220);
  const resp = safeNum(rawMetrics.respirationRate ?? rawMetrics.respiration, 15, 6, 40);
  const stress = safeNum(rawMetrics.stressIndex, 30, 0, 100);
  const blinkRate = safeNum(rawMetrics.blinkRate, 12, 2, 60);
  const posture =
    typeof rawMetrics.postureStatus === 'string'
      ? rawMetrics.postureStatus.slice(0, 32)
      : typeof rawMetrics.posture === 'string'
        ? rawMetrics.posture.slice(0, 32)
        : 'Optimal';

  const prompt = `You are SmartSpectra AI, an optical biometric wellness coach (non-diagnostic).
Analyze these real-time optical rPPG signals:
- Mode: ${mode}
- Heart Rate (BPM): ${hr > 0 ? hr : 'Calibrating'}
- HRV RMSSD (ms): ${hrv}
- Respiration Rate (Br/min): ${resp}
- Stress Index (0-100): ${stress}
- Posture Status: ${posture}
- Blink Rate (per min): ${blinkRate}

Provide a concise, supportive non-diagnostic wellness coaching insight (2-3 sentences), and 3 actionable breathing or ergonomics recommendations. Format strictly as JSON with keys: "insight" (string), "exercises" (array of 3 short strings).`;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json'
      }
    });

    const text = response.text;
    if (!text) {
      return jsonResponse({ error: 'Empty response from AI coaching model.' }, 502);
    }

    const data = JSON.parse(text) as Record<string, unknown>;
    return jsonResponse(data, 200);
  } catch (err) {
    console.error('Cloudflare Pages Gemini API Error:', err);
    return jsonResponse(
      { error: 'Unable to reach AI coaching service right now. Please try again in a moment.' },
      502
    );
  }
};
