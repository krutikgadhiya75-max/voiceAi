import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import axios from "axios";
import dotenv from "dotenv";
import multer from "multer";
import FormData from "form-data";
import fs from "fs";
import cors from "cors";

dotenv.config();

// Ensure uploads directory exists
const uploadDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const upload = multer({ 
  dest: 'uploads/',
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB
  }
});

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '100mb' }));
  app.use(express.urlencoded({ limit: '100mb', extended: true }));

  // Request logging middleware
  app.use((req, res, next) => {
    const start = Date.now();
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url} - Request received`);
    
    res.on('finish', () => {
      const duration = Date.now() - start;
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.url} - ${res.statusCode} (${duration}ms)`);
    });
    
    next();
  });

  app.get("/api/health", (req, res) => {
    res.json({ 
      status: "ok",
      elevenlabs: !!process.env.ELEVENLABS_API_KEY,
      gemini: !!process.env.GEMINI_API_KEY
    });
  });

  // ElevenLabs TTS Endpoint
  app.post("/api/tts/elevenlabs", async (req, res) => {
    const { text, voiceId, stability, similarity } = req.body;
    const apiKey = process.env.ELEVENLABS_API_KEY;

    if (!apiKey) {
      return res.status(500).json({ error: "ELEVENLABS_API_KEY not configured in environment variables" });
    }

    const voiceMap: Record<string, string> = {
      'priya-mam': '21m00Tcm4TlvDq8ikWAM', // Rachel
      'rahul-pro': '29vD33N1Hhc3f75AFpGZ', // Drew
      'anita-soft': 'EXAVITQu4vr4xnSDxMaL', // Bella
      'original-clone': '21m00Tcm4TlvDq8ikWAM', // Fallback
    };

    const targetVoiceId = voiceMap[voiceId] || '21m00Tcm4TlvDq8ikWAM';

    try {
      const response = await axios.post(
        `https://api.elevenlabs.io/v1/text-to-speech/${targetVoiceId}`,
        {
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: stability || 0.5,
            similarity_boost: similarity || 0.75,
          },
        },
        {
          headers: {
            "xi-api-key": apiKey,
            "Content-Type": "application/json",
          },
          responseType: "arraybuffer",
        }
      );

      const base64Audio = Buffer.from(response.data).toString("base64");
      res.json({ audio: base64Audio });
    } catch (error: any) {
      const errorMsg = error.response?.data ? Buffer.from(error.response.data).toString() : error.message;
      console.error("ElevenLabs API Error:", errorMsg);
      res.status(500).json({ error: "Failed to generate speech with ElevenLabs", details: errorMsg });
    }
  });

  // ElevenLabs Dubbing API Endpoint
  app.post("/api/dubbing/create", upload.single('file'), async (req: any, res) => {
    const { target_lang, source_lang } = req.body;
    const file = req.file;
    const apiKey = process.env.ELEVENLABS_API_KEY;

    if (!apiKey || !file) {
      return res.status(400).json({ error: "API Key or File missing" });
    }

    try {
      const formData = new FormData();
      formData.append('file', fs.createReadStream(file.path), {
        filename: file.originalname,
        contentType: file.mimetype,
      });
      formData.append('target_lang', target_lang);
      if (source_lang && source_lang !== 'auto') {
        formData.append('source_lang', source_lang);
      }
      formData.append('num_speakers', '0'); // Auto-detect

      const response = await axios.post(
        'https://api.elevenlabs.io/v1/dubbing',
        formData,
        {
          headers: {
            ...formData.getHeaders(),
            "xi-api-key": apiKey,
          },
        }
      );

      // Clean up temp file
      fs.unlinkSync(file.path);

      res.json(response.data);
    } catch (error: any) {
      if (file && fs.existsSync(file.path)) fs.unlinkSync(file.path);
      const errorMsg = error.response?.data ? JSON.stringify(error.response.data) : error.message;
      console.error("ElevenLabs Dubbing Error:", errorMsg);
      res.status(500).json({ error: "Failed to create dubbing project", details: errorMsg });
    }
  });

  // Global error handler
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error("Unhandled Error:", err);
    res.status(500).json({ error: "Internal Server Error", details: err.message });
  });

  app.get("/api/dubbing/:id", async (req, res) => {
    const { id } = req.params;
    const apiKey = process.env.ELEVENLABS_API_KEY;

    try {
      const response = await axios.get(
        `https://api.elevenlabs.io/v1/dubbing/${id}`,
        {
          headers: { "xi-api-key": apiKey },
        }
      );
      res.json(response.data);
    } catch (error: any) {
      res.status(500).json({ error: "Failed to get dubbing status" });
    }
  });

  app.get("/api/dubbing/:id/download/:lang", async (req, res) => {
    const { id, lang } = req.params;
    const apiKey = process.env.ELEVENLABS_API_KEY;

    try {
      const response = await axios.get(
        `https://api.elevenlabs.io/v1/dubbing/${id}/audio/${lang}`,
        {
          headers: { "xi-api-key": apiKey },
          responseType: "arraybuffer",
        }
      );
      res.set('Content-Type', 'video/mp4'); // It returns a video file if the source was a video
      res.send(response.data);
    } catch (error: any) {
      res.status(500).json({ error: "Failed to download dubbed file" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
