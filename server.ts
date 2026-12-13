import express from 'express';
import { fileURLToPath } from 'url';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function safeNum(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const apiKey = process.env.GEMINI_API_KEY;
  const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

  app.post('/api/gemini-coach', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const metrics = body.metrics && typeof body.metrics === 'object' ? body.metrics : {};
      const mode =
        typeof body.mode === 'string' && body.mode.trim().length > 0
          ? body.mode.trim().slice(0, 80)
          : 'Wellness & Stress';

      if (!ai) {
        return res.json({
          insight:
            'AI coaching service is currently in offline guidance mode. Keep breathing slow and steady, maintain upright posture, and take a 5-minute recovery break if pulse remains elevated.',
          exercises: ['4-7-8 Breathing', 'Shoulder Roll', 'Hydration Break']
        });
      }

      const hr = safeNum(metrics.heartRate, 0, 0, 220);
      const hrv = safeNum(metrics.hrv, 48, 5, 220);
      const resp = safeNum(metrics.respirationRate ?? metrics.respiration, 15, 6, 40);
      const stress = safeNum(metrics.stressIndex, 30, 0, 100);
      const blinkRate = safeNum(metrics.blinkRate, 12, 2, 60);
      const posture =
        typeof metrics.postureStatus === 'string'
          ? metrics.postureStatus.slice(0, 32)
          : typeof metrics.posture === 'string'
            ? metrics.posture.slice(0, 32)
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

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: {
          responseMimeType: 'application/json'
        }
      });

      const text = response.text;
      if (!text) {
        throw new Error('Empty response from Gemini');
      }

      const data = JSON.parse(text);
      res.json(data);
    } catch (err) {
      console.error('Gemini API Error:', err);
      res.status(500).json({
        insight:
          'Your biometric pulse indicates steady focus. Take a slow breath and maintain an upright posture.',
        exercises: ['Box Breathing', 'Gaze Relaxation', 'Posture Reset']
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API endpoint not found' });
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
  });
}

startServer();
