import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY || "";
const genAI = new GoogleGenAI({ apiKey });

export const ai = genAI;

export const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English', flag: '🇺🇸' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', flag: '🇮🇳' },
  { code: 'mr', name: 'Marathi', native: 'मराठी', flag: '🇮🇳' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', flag: '🇮🇳' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', flag: '🇮🇳' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', flag: '🇮🇳' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', flag: '🇮🇳' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', flag: '🇮🇳' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം', flag: '🇮🇳' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', flag: '🇮🇳' },
  { code: 'or', name: 'Odia', native: 'ଓଡ଼ିଆ', flag: '🇮🇳' },
  { code: 'as', name: 'Assamese', native: 'অসমীয়া', flag: '🇮🇳' },
  { code: 'mai', name: 'Maithili', native: 'मैथिली', flag: '🇮🇳' },
  { code: 'sat', name: 'Santali', native: 'संताली', flag: '🇮🇳' },
  { code: 'ks', name: 'Kashmiri', native: 'کٲشُر', flag: '🇮🇳' },
  { code: 'ne', name: 'Nepali', native: 'नेपाली', flag: '🇳🇵' },
  { code: 'kok', name: 'Konkani', native: 'कोंकणी', flag: '🇮🇳' },
  { code: 'sd', name: 'Sindhi', native: 'سنڌي', flag: '🇮🇳' },
  { code: 'doi', name: 'Dogri', native: 'डोगरी', flag: '🇮🇳' },
  { code: 'mni', name: 'Manipuri', native: 'ꯃꯩꯇꯩꯂꯣꯟ', flag: '🇮🇳' },
  { code: 'sa', name: 'Sanskrit', native: 'संस्कृतम्', flag: '🇮🇳' },
  { code: 'brx', name: 'Bodo', native: 'बड़ो', flag: '🇮🇳' },
  { code: 'ur', name: 'Urdu', native: 'اردو', flag: '🇵🇰' },
  { code: 'es', name: 'Spanish', native: 'Español', flag: '🇪🇸' },
  { code: 'fr', name: 'French', native: 'Français', flag: '🇫🇷' },
  { code: 'de', name: 'German', native: 'Deutsch', flag: '🇩🇪' },
  { code: 'it', name: 'Italian', native: 'Italiano', flag: '🇮🇹' },
  { code: 'ja', name: 'Japanese', native: '日本語', flag: '🇯🇵' },
  { code: 'zh', name: 'Chinese', native: '中文', flag: '🇨🇳' },
  { code: 'ko', name: 'Korean', native: '한국어', flag: '🇰🇷' },
  { code: 'ru', name: 'Russian', native: 'Русский', flag: '🇷🇺' },
  { code: 'pt', name: 'Portuguese', native: 'Português', flag: '🇵🇹' },
  { code: 'ar', name: 'Arabic', native: 'العربية', flag: '🇸🇦' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', flag: '🇹🇷' },
  { code: 'nl', name: 'Dutch', native: 'Nederlands', flag: '🇳🇱' },
  { code: 'vi', name: 'Vietnamese', native: 'Tiếng Việt', flag: '🇻🇳' },
  { code: 'th', name: 'Thai', native: 'ไทย', flag: '🇹🇭' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia', flag: '🇮🇩' },
];

export const EMOTIONS = [
  { id: 'normal', name: 'Normal', icon: 'Smile', description: 'Natural, balanced tone' },
  { id: 'energetic', name: 'Energetic', icon: 'Zap', description: 'High energy, enthusiastic' },
  { id: 'soft', name: 'Soft', icon: 'Wind', description: 'Gentle, calm whisper-like' },
  { id: 'serious', name: 'Serious', icon: 'Shield', description: 'Professional, authoritative' },
  { id: 'happy', name: 'Happy', icon: 'Sun', description: 'Cheerful, upbeat' },
];

export const MODELS = [
  { id: 'vk-multi-v2', name: 'VK Multilingual v2', description: 'Best for multi-language dubbing' },
  { id: 'vk-express', name: 'VK Express', description: 'Fast processing, low latency' },
  { id: 'vk-studio', name: 'VK Studio High-Fi', description: 'Ultra high-fidelity output' },
];

export const VOICES = [
  { id: 'original-clone', name: 'Original Clone', type: 'cloned', tags: ['Self'], color: 'bg-orange-500' },
  { id: 'priya-mam', name: 'Priya Mam Voice', type: 'saved', tags: ['Education', 'Female'], color: 'bg-blue-500' },
  { id: 'rahul-pro', name: 'Rahul Pro', type: 'saved', tags: ['Narrator', 'Male'], color: 'bg-green-500' },
  { id: 'anita-soft', name: 'Anita Soft', type: 'saved', tags: ['Calm', 'Female'], color: 'bg-purple-500' },
];

export const DEFAULT_SETTINGS = {
  stability: 0.5,
  similarity: 0.75,
  styleExaggeration: 0.0,
  speed: 1.0,
  model: 'vk-multi-v2',
};
