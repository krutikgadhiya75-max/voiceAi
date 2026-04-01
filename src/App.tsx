/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { 
  Mic, 
  Upload, 
  Languages, 
  Settings, 
  Download, 
  Share2, 
  Play, 
  Pause, 
  CheckCircle2, 
  ChevronRight, 
  ChevronLeft,
  Zap,
  Smile,
  Wind,
  Loader2,
  FileAudio,
  FileVideo,
  Volume2,
  AlertCircle,
  Home,
  Users,
  Files,
  Music,
  Layout,
  Plus,
  History,
  Info,
  SkipBack,
  SkipForward,
  MoreHorizontal,
  Search,
  Filter,
  Trash2,
  Edit3,
  Type,
  Maximize2,
  Clock,
  Layers,
  Shield,
  Sun,
  Sparkles,
  Video,
  BookOpen,
  Box,
  Check
} from 'lucide-react';
import { motion, AnimatePresence, useScroll, useTransform } from 'motion/react';
import { useDropzone } from 'react-dropzone';
import Markdown from 'react-markdown';
import { GoogleGenAI, Modality, ThinkingLevel } from "@google/genai";
import WaveSurfer from 'wavesurfer.js';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Points, PointMaterial, Float, PerspectiveCamera } from "@react-three/drei";
import * as THREE from 'three';
import { LANGUAGES, EMOTIONS, MODELS, VOICES, DEFAULT_SETTINGS } from './constants';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Initialize Gemini
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

type View = 'dashboard' | 'voices' | 'projects' | 'studio' | 'export' | 'settings' | 'chat' | 'live' | 'video-analysis' | 'tts' | 'transcription';

interface Subtitle {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
}

interface Project {
  id: string;
  name: string;
  originalFile: File | null;
  originalUrl: string;
  fileType: 'audio' | 'video';
  transcription: string;
  subtitles: Record<string, Subtitle[]>;
  translations: Record<string, string>;
  dubbedAudios: Record<string, string>;
  sourceLanguage: string;
  selectedLanguages: string[];
  emotion: string;
  voiceId: string;
  speed: number;
  stability: number;
  similarity: number;
  styleExaggeration: number;
  model: string;
  status: 'idle' | 'processing' | 'completed' | 'error';
  progress: number;
  processingStep: string;
  errorMessage?: string;
  createdAt: string;
  mode: 'standard' | 'reel' | 'course';
  dubbingProjectId?: string;
  dubbedVideoUrls?: Record<string, string>;
}

// --- Utilities ---

async function extractAudio(file: File): Promise<{ data: string; mimeType: string }> {
  if (file.type.startsWith('audio/')) {
    // Even for audio files, we might want to downsample to save bandwidth
    try {
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const arrayBuffer = await file.arrayBuffer();
      const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
      const wavBuffer = audioBufferToWav(audioBuffer, 16000); // Downsample to 16kHz
      const blob = new Blob([wavBuffer], { type: 'audio/wav' });
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      const base64 = await new Promise<string>((resolve) => {
        reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
      });
      return { data: base64, mimeType: 'audio/wav' };
    } catch (e) {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      const base64 = await new Promise<string>((resolve) => {
        reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
      });
      return { data: base64, mimeType: file.type };
    }
  }

  // For video, we extract and downsample
  try {
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    
    // Create a downsampled WAV blob
    const wavBuffer = audioBufferToWav(audioBuffer, 16000); 
    const blob = new Blob([wavBuffer], { type: 'audio/wav' });
    
    const reader = new FileReader();
    reader.readAsDataURL(blob);
    const base64 = await new Promise<string>((resolve) => {
      reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
    });
    
    return { data: base64, mimeType: 'audio/wav' };
  } catch (err) {
    console.warn("Audio extraction failed, falling back to full file:", err);
    const reader = new FileReader();
    reader.readAsDataURL(file);
    const base64 = await new Promise<string>((resolve) => {
      reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
    });
    return { data: base64, mimeType: file.type };
  }
}

// Optimized WAV encoder with downsampling support
function audioBufferToWav(buffer: AudioBuffer, targetSampleRate?: number) {
  const numOfChan = 1; // Force mono for transcription
  const sampleRate = targetSampleRate || buffer.sampleRate;
  const ratio = buffer.sampleRate / sampleRate;
  const newLength = Math.round(buffer.length / ratio);
  
  const length = newLength * numOfChan * 2 + 44;
  const buffer_out = new ArrayBuffer(length);
  const view = new DataView(buffer_out);
  let pos = 0;

  // write WAVE header
  setUint32(0x46464952);                         // "RIFF"
  setUint32(length - 8);                         // file length - 8
  setUint32(0x45564157);                         // "WAVE"

  setUint32(0x20746d66);                         // "fmt " chunk
  setUint32(16);                                 // length = 16
  setUint16(1);                                  // PCM (uncompressed)
  setUint16(numOfChan);
  setUint32(sampleRate);
  setUint32(sampleRate * 2 * numOfChan);         // avg. bytes/sec
  setUint16(numOfChan * 2);                      // block-align
  setUint16(16);                                 // 16-bit

  setUint32(0x61746164);                         // "data" - chunk
  setUint32(length - pos - 4);                   // chunk length

  const channelData = buffer.getChannelData(0); // Use first channel

  for (let i = 0; i < newLength; i++) {
    const sampleIndex = Math.floor(i * ratio);
    let sample = channelData[sampleIndex];
    sample = Math.max(-1, Math.min(1, sample));
    sample = (sample < 0 ? sample * 0x8000 : sample * 0x7FFF) | 0;
    view.setInt16(pos, sample, true);
    pos += 2;
  }

  return buffer_out;

  function setUint16(data: number) {
    view.setUint16(pos, data, true);
    pos += 2;
  }

  function setUint32(data: number) {
    view.setUint32(pos, data, true);
    pos += 4;
  }
}

// --- 3D Components ---

function Logo3D() {
  const meshRef = useRef<THREE.Mesh>(null);
  
  useFrame((state) => {
    if (meshRef.current) {
      meshRef.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.5) * 0.2;
      meshRef.current.rotation.y += 0.01;
    }
  });

  return (
    <Float speed={2} rotationIntensity={1} floatIntensity={2}>
      <mesh ref={meshRef}>
        <torusGeometry args={[2, 0.4, 32, 100]} />
        <meshStandardMaterial 
          color="#f97316" 
          emissive="#f97316" 
          emissiveIntensity={2} 
          wireframe 
          toneMapped={false}
        />
      </mesh>
    </Float>
  );
}

function Particles() {
  const pointsRef = useRef<THREE.Points>(null);
  const count = 2000;
  
  const positions = React.useMemo(() => {
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 50;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 50;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 50;
    }
    return pos;
  }, []);

  useFrame((state) => {
    if (pointsRef.current) {
      pointsRef.current.rotation.y = state.clock.elapsedTime * 0.05;
      pointsRef.current.rotation.x = state.clock.elapsedTime * 0.02;
    }
  });

  return (
    <Points ref={pointsRef} positions={positions} stride={3} frustumCulled={false}>
      <PointMaterial
        transparent
        color="#ffffff"
        size={0.05}
        sizeAttenuation={true}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </Points>
  );
}

function Scene3D() {
  return (
    <div className="fixed inset-0 z-0 pointer-events-none">
      <Canvas dpr={[1, 2]}>
        <PerspectiveCamera makeDefault position={[0, 0, 10]} fov={50} />
        <fog attach="fog" args={["#000", 5, 25]} />
        <ambientLight intensity={0.2} />
        <pointLight position={[10, 10, 10]} intensity={1} color="#f97316" />
        <pointLight position={[-10, -10, -10]} intensity={0.5} color="#00ffff" />
        <Logo3D />
        <Particles />
        <OrbitControls enableZoom={false} enablePan={false} autoRotate autoRotateSpeed={0.5} />
      </Canvas>
    </div>
  );
}

// Suppress Vite HMR errors from showing up in the UI
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    if (event.reason?.message?.includes('WebSocket closed without opened') || 
        event.reason?.message?.includes('failed to connect to websocket')) {
      event.preventDefault();
    }
  });
}

export default function App() {
  const [currentView, setCurrentView] = useState<View>('dashboard');
  const [projects, setProjects] = useState<Project[]>([]);
  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const [credits, setCredits] = useState(70081);
  const [systemHealth, setSystemHealth] = useState<{ elevenlabs: boolean, gemini: boolean }>({ elevenlabs: false, gemini: false });

  useEffect(() => {
    const checkHealth = async () => {
      try {
        const res = await fetch('/api/health');
        if (res.ok) {
          const data = await res.json();
          setSystemHealth({ elevenlabs: data.elevenlabs, gemini: data.gemini });
        }
      } catch (err) {
        console.error("Health check failed", err);
      }
    };
    checkHealth();
  }, []);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Load projects from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem('vk_ai_projects');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setProjects(parsed.map((p: any) => ({ ...p, originalFile: null, originalUrl: '' })));
      } catch (e) {
        console.error("Failed to load projects", e);
      }
    }
  }, []);

  // Save projects to localStorage
  useEffect(() => {
    const metadataOnly = projects.map(({ originalFile, originalUrl, ...rest }) => rest);
    localStorage.setItem('vk_ai_projects', JSON.stringify(metadataOnly));
  }, [projects]);

  const loadDemoSong = async () => {
    const demoUrl = "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3";
    const response = await fetch(demoUrl);
    const blob = await response.blob();
    const file = new File([blob], "Demo_Song.mp3", { type: "audio/mpeg" });
    
    const newProj: Project = {
      id: Math.random().toString(36).substring(7),
      name: "Featured Demo Song",
      originalFile: file,
      originalUrl: URL.createObjectURL(file),
      fileType: 'audio',
      transcription: '',
      subtitles: {},
      translations: {},
      dubbedAudios: {},
      sourceLanguage: 'en',
      selectedLanguages: ['hi', 'es'],
      emotion: 'normal',
      voiceId: 'original-clone',
      speed: 1.0,
      stability: 0.5,
      similarity: 0.75,
      styleExaggeration: 0.0,
      model: 'vk-multi-v2',
      status: 'idle',
      progress: 0,
      processingStep: '',
      createdAt: new Date().toISOString(),
      mode: 'standard',
      dubbedVideoUrls: {}
    };
    
    setProjects(prev => [newProj, ...prev]);
    setCurrentProject(newProj);
    setCurrentView('studio');
  };

  const createNewProject = () => {
    const newProj: Project = {
      id: crypto.randomUUID(),
      name: 'Untitled Project',
      originalFile: null,
      originalUrl: '',
      fileType: 'audio',
      transcription: '',
      subtitles: {},
      translations: {},
      dubbedAudios: {},
      sourceLanguage: '',
      selectedLanguages: [],
      emotion: 'normal',
      voiceId: 'original-clone',
      ...DEFAULT_SETTINGS,
      status: 'idle',
      progress: 0,
      processingStep: '',
      createdAt: new Date().toISOString(),
      mode: 'standard',
      dubbedVideoUrls: {}
    };
    setCurrentProject(newProj);
    setCurrentView('studio');
  };

  const handleProjectClick = (p: Project) => {
    setCurrentProject(p);
    if (p.status === 'completed') {
      setCurrentView('export');
    } else {
      setCurrentView('studio');
    }
  };

  const deleteProject = (id: string) => {
    setProjects(prev => prev.filter(p => p.id !== id));
    if (currentProject?.id === id) setCurrentProject(null);
  };

  const handleProcess = async () => {
    if (!currentProject || !currentProject.originalFile) return;
    
    if (!currentProject.sourceLanguage) {
      alert("Please select the Source Language (Video Language) first.");
      return;
    }

    if (currentProject.selectedLanguages.length === 0) {
      alert("Please select at least one Target Language for dubbing.");
      return;
    }
    
    setCurrentProject(prev => prev ? { ...prev, status: 'processing', progress: 0, processingStep: 'Initializing...' } : null);
    
    try {
      // 1. Try High-Quality Dubbing with ElevenLabs Dubbing API
      setCurrentProject(prev => prev ? { ...prev, progress: 5, processingStep: 'Starting High-Quality Dubbing...' } : null);
      
      const dubbedVideoUrls: Record<string, string> = {};
      const dubbedAudios: Record<string, string> = {};
      let primaryDubbingId = "";

      try {
        // Process languages in parallel for speed
        const dubbingPromises = currentProject.selectedLanguages.map(async (langCode, index) => {
          const langName = LANGUAGES.find(l => l.code === langCode)?.name || langCode;
          
          const formData = new FormData();
          formData.append('file', currentProject.originalFile!);
          formData.append('target_lang', langCode);
          formData.append('source_lang', currentProject.sourceLanguage);

          const response = await fetch('/api/dubbing/create', {
            method: 'POST',
            body: formData
          });
          
          if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.details || `Failed to create dubbing for ${langName}`);
          }

          const dubbingData = await response.json();
          const dubbingId = dubbingData.dubbing_id;
          if (index === 0) primaryDubbingId = dubbingId;
          
          // Polling for status
          let isDone = false;
          let attempts = 0;
          while (!isDone && attempts < 120) { // Increased timeout to 20 mins
            await new Promise(r => setTimeout(r, 10000));
            attempts++;
            
            const statusRes = await fetch(`/api/dubbing/${dubbingId}`);
            if (statusRes.ok) {
              const statusData = await statusRes.json();
              if (statusData.status === 'finished') {
                isDone = true;
                const downloadRes = await fetch(`/api/dubbing/${dubbingId}/download/${langCode}`);
                if (downloadRes.ok) {
                  const blob = await downloadRes.blob();
                  const dubbedUrl = URL.createObjectURL(blob);
                  dubbedVideoUrls[langCode] = dubbedUrl;
                  dubbedAudios[langCode] = dubbedUrl;
                  
                  setCurrentProject(prev => {
                    if (!prev) return null;
                    const completed = Object.keys(dubbedVideoUrls).length;
                    const total = currentProject.selectedLanguages.length;
                    return { ...prev, progress: 10 + (completed / total * 80), processingStep: `Finished ${langName} (${completed}/${total})` };
                  });
                }
              } else if (statusData.status === 'failed') {
                throw new Error(`ElevenLabs Dubbing failed for ${langName}: ${statusData.error}`);
              }
            }
          }
        });

        await Promise.all(dubbingPromises);

        if (Object.keys(dubbedVideoUrls).length > 0) {
          const updatedProject: Project = {
            ...currentProject,
            status: 'completed',
            progress: 100,
            processingStep: 'Completed',
            dubbingProjectId: primaryDubbingId,
            dubbedVideoUrls,
            dubbedAudios
          };
          
          setCurrentProject(updatedProject);
          setProjects(prev => [updatedProject, ...prev.filter(p => p.id !== updatedProject.id)]);
          setCurrentView('export');
          return;
        }
      } catch (dubErr: any) {
        console.warn("High-Quality Dubbing failed, falling back to standard mode:", dubErr);
        // Continue to fallback if high-quality fails
      }

      // 2. Fallback to Standard Mode (Gemini + TTS)
      setCurrentProject(prev => prev ? { ...prev, progress: 5, processingStep: 'Standard mode: Extracting audio...' } : null);
      const { data: base64Data, mimeType } = await extractAudio(currentProject.originalFile);

      const sourceLangName = currentProject.sourceLanguage === 'auto' 
        ? 'the original language' 
        : (LANGUAGES.find(l => l.code === currentProject.sourceLanguage)?.name || 'original');

      // 1. Transcription
      setCurrentProject(prev => prev ? { ...prev, progress: 15, processingStep: 'Transcribing audio...' } : null);
      let transcriptionResponse;
      try {
        transcriptionResponse = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: [
            {
              parts: [
                { text: `Transcribe this audio accurately in ${sourceLangName} with timestamps for subtitles. Format as JSON: { "transcription": "string", "subtitles": [{"startTime": number, "endTime": number, "text": "string"}] }. Return ONLY the JSON object.` },
                { inlineData: { mimeType, data: base64Data } }
              ]
            }
          ],
          config: { 
            responseMimeType: "application/json",
            systemInstruction: "You are a professional transcriptionist. Provide accurate transcriptions with timestamps in JSON format. If the audio is very long, focus on the most important parts or summarize accurately while maintaining the requested JSON structure."
          }
        });
      } catch (err: any) {
        if (err.message?.includes('Quota exceeded')) {
          throw new Error("Gemini API Quota Exceeded. Please try again later or use a different API key.");
        }
        throw err;
      }

      let transcriptionData;
      try {
        transcriptionData = JSON.parse(transcriptionResponse.text || "{}");
      } catch (e) {
        console.error("Failed to parse transcription JSON:", transcriptionResponse.text);
        // Fallback: try to extract JSON from markdown if present
        const jsonMatch = transcriptionResponse.text?.match(/\{[\s\S]*\}/);
        transcriptionData = jsonMatch ? JSON.parse(jsonMatch[0]) : {};
      }

      const text = transcriptionData.transcription || "";
      const subs = transcriptionData.subtitles || [];
      
      const translations: Record<string, string> = {};
      const allSubtitles: Record<string, Subtitle[]> = { [currentProject.sourceLanguage || 'original']: subs };

      // 2. Parallel Translation & TTS for each selected language
      setCurrentProject(prev => prev ? { ...prev, progress: 20, processingStep: 'Starting parallel dubbing...' } : null);
      
      const processLanguage = async (langCode: string) => {
        const lang = LANGUAGES.find(l => l.code === langCode);
        const langName = lang?.name || langCode;
        
        // Translation
        const translationResponse = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: `Translate the following text into ${langName}. Maintain the tone and emotion. Text: "${text}"`,
        });
        const translatedText = translationResponse.text || "";
        translations[langCode] = translatedText;

        // Subtitle translation (simulated)
        allSubtitles[langCode] = subs.map((s: any) => ({ ...s, text: `[${langCode}] ${s.text}` }));

        // TTS
        try {
          const ttsResponse = await fetch('/api/tts/elevenlabs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: translatedText,
              voiceId: currentProject.voiceId,
              stability: currentProject.stability,
              similarity: currentProject.similarity
            })
          });

          if (ttsResponse.ok) {
            const { audio } = await ttsResponse.json();
            if (audio) {
              dubbedAudios[langCode] = `data:audio/wav;base64,${audio}`;
            }
          } else {
            throw new Error('ElevenLabs failed');
          }
        } catch (ttsErr) {
          console.warn(`ElevenLabs TTS failed for ${langName}, falling back to Gemini:`, ttsErr);
          try {
            const geminiTtsResponse = await ai.models.generateContent({
              model: "gemini-2.5-flash-preview-tts",
              contents: [{ parts: [{ text: translatedText }] }],
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { 
                      voiceName: currentProject.emotion === 'soft' ? 'Kore' : 'Zephyr' 
                    },
                  },
                },
              },
            });
            const base64Audio = geminiTtsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
            if (base64Audio) {
              dubbedAudios[langCode] = `data:audio/wav;base64,${base64Audio}`;
            }
          } catch (geminiErr) {
            console.error(`Gemini TTS fallback also failed for ${langName}:`, geminiErr);
          }
        }
        
        // Update progress incrementally
        setCurrentProject(prev => {
          if (!prev) return null;
          const completed = Object.keys(dubbedAudios).length;
          const total = currentProject.selectedLanguages.length;
          const newProgress = 20 + ((completed / total) * 75);
          return { ...prev, progress: newProgress, processingStep: `Completed ${langName} (${completed}/${total})` };
        });
      };

      // Run all language processes in parallel
      await Promise.all(currentProject.selectedLanguages.map(langCode => processLanguage(langCode)));

      setCurrentProject(prev => prev ? { ...prev, progress: 100, processingStep: 'Finalizing...' } : null);

      const updatedProject: Project = {
        ...currentProject,
        transcription: text,
        subtitles: allSubtitles,
        translations,
        dubbedAudios,
        status: 'completed',
        progress: 100,
        processingStep: 'Completed'
      };

      setCurrentProject(updatedProject);
      setProjects(prev => {
        const index = prev.findIndex(p => p.id === updatedProject.id);
        if (index >= 0) {
          const newArr = [...prev];
          newArr[index] = updatedProject;
          return newArr;
        }
        return [updatedProject, ...prev];
      });
      
      setCredits(prev => prev - (currentProject.selectedLanguages.length * 100));
      setCurrentView('export');
    } catch (error: any) {
      console.error("Error processing AI:", error);
      const msg = error.message || "An unexpected error occurred during processing.";
      setCurrentProject(prev => prev ? { ...prev, status: 'error', errorMessage: msg } : null);
    }
  };

  return (
    <div className="flex h-screen bg-black text-zinc-100 font-sans selection:bg-orange-500/30 overflow-hidden relative">
      {/* 3D Background Layer */}
      <Scene3D />

      {/* Sidebar */}
      <aside className="w-64 glass m-4 mr-0 flex flex-col z-50 relative">
        <div className="p-6 flex items-center space-x-3">
          <div className="w-9 h-9 bg-gradient-to-br from-orange-400 to-orange-600 rounded-xl flex items-center justify-center shadow-lg shadow-orange-500/20">
            <Volume2 className="text-white" size={20} />
          </div>
          <span className="text-xl font-bold tracking-tight text-white glitch" data-text="VK AI">VK AI</span>
        </div>

        <nav className="flex-1 px-4 space-y-1 overflow-y-auto custom-scrollbar">
          <div className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold px-3 py-4">Main</div>
          <SidebarItem icon={<Home size={18} />} label="Dashboard" active={currentView === 'dashboard'} onClick={() => setCurrentView('dashboard')} />
          <SidebarItem icon={<Users size={18} />} label="Voices" active={currentView === 'voices'} onClick={() => setCurrentView('voices')} />
          <SidebarItem icon={<Files size={18} />} label="Projects" active={currentView === 'projects'} onClick={() => setCurrentView('projects')} />
          
          <div className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold px-3 py-4 mt-4">Studio</div>
          <SidebarItem 
            icon={<Layout size={18} />} 
            label="Dubbing Studio" 
            active={currentView === 'studio'} 
            onClick={() => {
              if (!currentProject) {
                createNewProject();
              } else {
                setCurrentView('studio');
              }
            }} 
          />
          <SidebarItem icon={<Box size={18} />} label="Export Center" active={currentView === 'export'} onClick={() => setCurrentView('export')} />
          <SidebarItem icon={<Settings size={18} />} label="Settings" active={currentView === 'settings'} onClick={() => setCurrentView('settings')} />
          
          <div className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold px-3 py-4 mt-4">AI Tools</div>
          <SidebarItem icon={<Mic size={18} />} label="Transcribe" active={currentView === 'transcription'} onClick={() => setCurrentView('transcription')} />
          <SidebarItem icon={<Volume2 size={18} />} label="Text to Speech" active={currentView === 'tts'} onClick={() => setCurrentView('tts')} />
          <SidebarItem icon={<Video size={18} />} label="Video Analysis" active={currentView === 'video-analysis'} onClick={() => setCurrentView('video-analysis')} />
          <SidebarItem icon={<Smile size={18} />} label="Gemini Chat" active={currentView === 'chat'} onClick={() => setCurrentView('chat')} />
          <SidebarItem icon={<Zap size={18} />} label="Live Voice" active={currentView === 'live'} onClick={() => setCurrentView('live')} />

          <div className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold px-3 py-4 mt-4">Advanced Modes</div>
          <SidebarItem icon={<Video size={18} />} label="Reel Mode" badge="New" />
          <SidebarItem icon={<BookOpen size={18} />} label="Course Mode" />
          <SidebarItem icon={<Layers size={18} />} label="Batch Processing" />
        </nav>

        <div className="p-4 border-t border-zinc-800/40">
          <div className="bg-zinc-900/40 p-4 rounded-2xl border border-zinc-800/50 backdrop-blur-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Credits</span>
              <span className="text-xs font-bold text-white">{credits.toLocaleString()}</span>
            </div>
            <div className="w-full bg-zinc-800/50 h-1.5 rounded-full overflow-hidden">
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${(credits / 100000) * 100}%` }}
                className="bg-gradient-to-r from-orange-500 to-orange-400 h-full" 
              />
            </div>
            <button className="w-full mt-3 py-2 text-[10px] font-bold uppercase tracking-widest text-orange-500 hover:text-orange-400 transition-colors">Upgrade Plan</button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative overflow-hidden m-4 z-10">
        {/* Header */}
        <header className="h-16 glass mb-4 flex items-center justify-between px-8 backdrop-blur-xl">
          <div className="flex items-center space-x-4">
            <h2 className="text-sm font-semibold text-zinc-400 capitalize">{currentView.replace('-', ' ')}</h2>
            {currentProject && currentView === 'studio' && (
              <>
                <ChevronRight size={14} className="text-zinc-700" />
                <span className="text-sm font-bold text-white truncate max-w-[200px]">{currentProject.name}</span>
              </>
            )}
          </div>
          <div className="flex items-center space-x-6">
            <div className="relative hidden md:block">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input 
                type="text" 
                placeholder="Search projects..." 
                className="bg-white/5 border border-white/10 rounded-full pl-10 pr-4 py-1.5 text-xs focus:outline-none focus:border-orange-500/50 w-64 transition-all"
              />
            </div>
            <div className="flex items-center space-x-3">
              <button className="w-8 h-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white transition-colors">
                <Plus size={16} />
              </button>
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-orange-400 to-orange-600 border border-orange-500/20" />
            </div>
          </div>
        </header>

        {/* View Content */}
        <div className="flex-1 overflow-y-auto custom-scrollbar glass">
          <AnimatePresence mode="wait">
            {currentView === 'dashboard' && (
              <motion.div 
                key="dashboard"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="p-10 space-y-12 max-w-7xl mx-auto"
              >
                <div className="flex items-end justify-between">
                  <div className="space-y-2">
                    <h1 className="text-4xl font-bold tracking-tight text-white">Welcome back, <span className="text-orange-500">Creator</span></h1>
                    <p className="text-zinc-500 text-lg">Your AI dubbing studio is ready for the next masterpiece.</p>
                  </div>
                  <button 
                    onClick={createNewProject}
                    className="px-8 py-4 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-2xl flex items-center space-x-3 transition-all shadow-xl shadow-orange-500/20 group"
                  >
                    <Plus size={22} className="group-hover:rotate-90 transition-transform duration-300" />
                    <span>Create New Dub</span>
                  </button>
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                  <StatCard icon={<Files className="text-orange-500" />} label="Total Projects" value={projects.length} subValue="+2 this week" />
                  <StatCard icon={<Languages className="text-blue-500" />} label="Languages Used" value={12} subValue="Top: Hindi, Spanish" />
                  <StatCard icon={<Clock className="text-green-500" />} label="Hours Dubbed" value="24.5" subValue="3.2h today" />
                  <div className="glass-card p-6 flex flex-col justify-between border-orange-500/20 bg-orange-500/5">
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-10 bg-orange-500/10 rounded-xl flex items-center justify-center text-orange-500 border border-orange-500/20">
                        <Shield size={20} />
                      </div>
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                        <span className="text-[10px] font-bold text-green-500 uppercase tracking-widest">System Active</span>
                      </div>
                    </div>
                    <div className="mt-4">
                      <p className="text-xs font-bold text-white">System Configuration</p>
                      <div className="flex flex-col space-y-2 mt-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-zinc-500 uppercase font-bold">ElevenLabs API</span>
                          <span className={cn("text-[10px] font-bold uppercase", systemHealth.elevenlabs ? "text-green-500" : "text-red-500")}>
                            {systemHealth.elevenlabs ? "Connected" : "Missing Key"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-zinc-500 uppercase font-bold">Gemini AI</span>
                          <span className={cn("text-[10px] font-bold uppercase", systemHealth.gemini ? "text-green-500" : "text-red-500")}>
                            {systemHealth.gemini ? "Connected" : "Missing Key"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Recent Projects */}
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-white">Recent Projects</h3>
                    <button onClick={() => setCurrentView('projects')} className="text-sm text-orange-500 font-bold hover:underline">View All</button>
                  </div>
                  {projects.length === 0 ? (
                    <div className="bg-zinc-900/20 border border-zinc-800/50 rounded-3xl p-20 flex flex-col items-center justify-center space-y-6 text-center">
                      <div className="w-20 h-20 bg-zinc-900 rounded-3xl flex items-center justify-center text-zinc-700">
                        <Box size={40} />
                      </div>
                      <div className="space-y-2">
                        <p className="text-xl font-bold text-white">No projects yet</p>
                        <p className="text-zinc-500 max-w-xs">Upload your first audio or video file to start dubbing with AI.</p>
                      </div>
                      <button onClick={createNewProject} className="text-orange-500 font-bold flex items-center space-x-2">
                        <Plus size={18} />
                        <span>Get Started</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                      {projects.slice(0, 3).map(p => (
                        <ProjectCard key={p.id} project={p} onClick={() => handleProjectClick(p)} onDelete={() => deleteProject(p.id)} />
                      ))}
                    </div>
                  )}
                </div>

                {/* Featured Song Section */}
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-white">Featured Demo</h3>
                    <span className="px-2 py-0.5 bg-orange-500/10 text-orange-500 text-[10px] font-bold uppercase tracking-widest rounded border border-orange-500/20">New</span>
                  </div>
                  <div 
                    onClick={loadDemoSong}
                    className="group relative overflow-hidden rounded-3xl border border-white/10 bg-zinc-900/40 p-1 cursor-pointer hover:border-orange-500/50 transition-all duration-500"
                  >
                    <div className="absolute inset-0 bg-gradient-to-br from-orange-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                    <div className="relative flex items-center p-6 space-x-6">
                      <div className="w-24 h-24 rounded-2xl bg-zinc-800 flex items-center justify-center relative overflow-hidden group-hover:scale-105 transition-transform duration-500">
                        <Music size={40} className="text-orange-500 relative z-10" />
                        <div className="absolute inset-0 bg-gradient-to-br from-orange-500/20 to-transparent animate-pulse" />
                      </div>
                      <div className="flex-1 space-y-2">
                        <h4 className="text-2xl font-bold text-white group-hover:text-orange-500 transition-colors">Featured Demo Song</h4>
                        <p className="text-zinc-500 text-sm max-w-md">Experience high-quality AI dubbing with this featured MP3 track. Click to load into the studio and start publishing in multiple languages.</p>
                        <div className="flex items-center space-x-4 pt-2">
                          <div className="flex items-center space-x-1.5">
                            <div className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Audio Only</span>
                          </div>
                          <div className="flex items-center space-x-1.5">
                            <div className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">MP3 Format</span>
                          </div>
                        </div>
                      </div>
                      <div className="pr-6">
                        <div className="w-12 h-12 rounded-full bg-orange-500 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 translate-x-4 group-hover:translate-x-0 transition-all duration-500 shadow-lg shadow-orange-500/40">
                          <Play size={24} fill="currentColor" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {currentView === 'studio' && (
              currentProject ? (
                <motion.div 
                  key="studio"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="h-full flex flex-col"
                >
                  <StudioView 
                    project={currentProject} 
                    setProject={setCurrentProject} 
                    onProcess={handleProcess}
                    onBack={() => setCurrentView('dashboard')}
                  />
                </motion.div>
              ) : (
                <motion.div 
                  key="studio-empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="h-full flex flex-col items-center justify-center p-20 space-y-6 text-center"
                >
                  <div className="w-20 h-20 bg-zinc-900 rounded-3xl flex items-center justify-center text-zinc-700">
                    <Layout size={40} />
                  </div>
                  <div className="space-y-2">
                    <p className="text-xl font-bold text-white">No active project</p>
                    <p className="text-zinc-500 max-w-xs">Select a project from the dashboard or create a new one to start dubbing.</p>
                  </div>
                  <button onClick={createNewProject} className="px-8 py-3 bg-orange-500 text-white font-bold rounded-2xl hover:scale-105 transition-transform">
                    Create New Project
                  </button>
                </motion.div>
              )
            )}

            {currentView === 'voices' && (
              <motion.div 
                key="voices"
                className="p-10 space-y-8 max-w-6xl mx-auto"
              >
                <div className="flex items-center justify-between">
                  <h1 className="text-3xl font-bold text-white">Voice Library</h1>
                  <button className="px-6 py-2.5 bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-white font-bold rounded-xl flex items-center space-x-2 transition-all">
                    <Plus size={18} />
                    <span>Add New Voice</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {VOICES.map(v => (
                    <VoiceCard key={v.id} voice={v} />
                  ))}
                </div>
              </motion.div>
            )}

            {currentView === 'projects' && (
              <motion.div 
                key="projects"
                className="p-10 space-y-8 max-w-6xl mx-auto"
              >
                <div className="flex items-center justify-between">
                  <h1 className="text-3xl font-bold text-white">All Projects</h1>
                  <div className="flex items-center space-x-3">
                    <button className="p-2 bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-400"><Filter size={18} /></button>
                    <button onClick={createNewProject} className="px-6 py-2.5 bg-orange-500 text-white font-bold rounded-xl">New Project</button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4">
                  {projects.map(p => (
                    <ProjectListItem key={p.id} project={p} onClick={() => handleProjectClick(p)} onDelete={() => deleteProject(p.id)} />
                  ))}
                </div>
              </motion.div>
            )}

            {currentView === 'chat' && (
              <motion.div key="chat" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full">
                <GeminiChat />
              </motion.div>
            )}

            {currentView === 'live' && (
              <motion.div key="live" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full">
                <LiveVoice />
              </motion.div>
            )}

            {currentView === 'video-analysis' && (
              <motion.div key="video-analysis" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full">
                <VideoAnalysis />
              </motion.div>
            )}

            {currentView === 'tts' && (
              <motion.div key="tts" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full">
                <TTSView />
              </motion.div>
            )}

            {currentView === 'transcription' && (
              <motion.div key="transcription" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full">
                <TranscriptionView />
              </motion.div>
            )}

            {currentView === 'export' && (
              currentProject ? (
                <motion.div 
                  key="export"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 1.05 }}
                  className="h-full"
                >
                  <ExportView 
                    project={currentProject} 
                    onBack={() => setCurrentView('dashboard')} 
                  />
                </motion.div>
              ) : (
                <motion.div 
                  key="export-empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="h-full flex flex-col items-center justify-center p-20 space-y-6 text-center"
                >
                  <div className="w-20 h-20 bg-zinc-900 rounded-3xl flex items-center justify-center text-zinc-700">
                    <Box size={40} />
                  </div>
                  <div className="space-y-2">
                    <p className="text-xl font-bold text-white">No project to export</p>
                    <p className="text-zinc-500 max-w-xs">Complete a dubbing project first to see your export options here.</p>
                  </div>
                  <button onClick={() => setCurrentView('dashboard')} className="px-8 py-3 bg-zinc-900 border border-zinc-800 text-white font-bold rounded-2xl hover:scale-105 transition-transform">
                    Go to Dashboard
                  </button>
                </motion.div>
              )
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Right Panel (Contextual) */}
      <AnimatePresence>
        {currentView === 'studio' && currentProject && (
          <motion.aside 
            initial={{ x: 320 }}
            animate={{ x: 0 }}
            exit={{ x: 320 }}
            className="w-80 glass m-4 ml-0 p-6 space-y-8 overflow-y-auto custom-scrollbar z-50"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Studio Controls</h3>
              <button className="text-zinc-500 hover:text-white"><History size={16} /></button>
            </div>

            <div className="space-y-6">
              <div className="space-y-3">
                <label className="text-xs font-bold text-zinc-400">AI Model</label>
                <div className="space-y-2">
                  {MODELS.map(m => (
                    <button 
                      key={m.id}
                      onClick={() => setCurrentProject(prev => prev ? { ...prev, model: m.id } : null)}
                      className={cn(
                        "w-full p-3 rounded-xl border text-left transition-all group",
                        currentProject.model === m.id 
                          ? "border-orange-500 bg-orange-500/5" 
                          : "border-zinc-800 bg-zinc-900/30 hover:border-zinc-700"
                      )}
                    >
                      <p className={cn("text-sm font-bold", currentProject.model === m.id ? "text-orange-500" : "text-white")}>{m.name}</p>
                      <p className="text-[10px] text-zinc-500 mt-0.5">{m.description}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-4 pt-4 border-t border-zinc-800/40">
                <Slider label="Stability" value={currentProject.stability} onChange={(v) => setCurrentProject(prev => prev ? { ...prev, stability: v } : null)} min={0} max={1} step={0.01} />
                <Slider label="Similarity" value={currentProject.similarity} onChange={(v) => setCurrentProject(prev => prev ? { ...prev, similarity: v } : null)} min={0} max={1} step={0.01} />
                <Slider label="Style Exaggeration" value={currentProject.styleExaggeration} onChange={(v) => setCurrentProject(prev => prev ? { ...prev, styleExaggeration: v } : null)} min={0} max={1} step={0.01} />
                <Slider label="Speed" value={currentProject.speed} onChange={(v) => setCurrentProject(prev => prev ? { ...prev, speed: v } : null)} min={0.5} max={2} step={0.1} />
              </div>

              <div className="pt-6">
                <button 
                  onClick={handleProcess}
                  disabled={currentProject.status === 'processing' || !currentProject.originalFile}
                  className="w-full py-4 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-2xl shadow-xl shadow-orange-500/20 transition-all flex items-center justify-center space-x-3 group"
                >
                  {currentProject.status === 'processing' ? (
                    <Loader2 className="animate-spin" size={20} />
                  ) : (
                    <>
                      <Sparkles size={20} className="group-hover:scale-110 transition-transform" />
                      <span>Generate Dubbing</span>
                    </>
                  )}
                </button>
                <p className="text-[10px] text-zinc-600 text-center mt-4">Estimated cost: <span className="text-zinc-400">{(currentProject.selectedLanguages.length * 100).toLocaleString()} credits</span></p>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #27272a; border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #3f3f46; }
        
        input[type="range"] {
          -webkit-appearance: none;
          background: #18181b;
          height: 4px;
          border-radius: 2px;
        }
        input[type="range"]::-webkit-slider-thumb {
          -webkit-appearance: none;
          height: 14px;
          width: 14px;
          border-radius: 50%;
          background: #f97316;
          cursor: pointer;
          border: 2px solid #000;
          box-shadow: 0 0 10px rgba(249, 115, 22, 0.3);
        }
      `}</style>
    </div>
  );
}

// --- Feature Components ---

function GeminiChat() {
  const [messages, setMessages] = useState<{ role: 'user' | 'model', text: string }[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [model, setModel] = useState<'gemini-3.1-pro-preview' | 'gemini-3-flash-preview' | 'gemini-3.1-flash-lite-preview'>('gemini-3-flash-preview');
  const [useSearch, setUseSearch] = useState(true);
  const chatRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages]);

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    
    const userMsg = input;
    setInput('');
    setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setLoading(true);

    try {
      const chat = ai.chats.create({
        model: model,
        config: {
          systemInstruction: "You are a helpful AI assistant in the VK AI platform. You can help with voice dubbing, video editing, and general tasks. Be professional and creative.",
          tools: useSearch ? [{ googleSearch: {} }] : []
        }
      });

      // Maintain history (Gemini SDK handles this if we use the same chat object, but here we recreate for simplicity in this demo)
      // For a real multi-turn, we'd store the chat object in a ref.
      const response = await chat.sendMessage({ message: userMsg });
      setMessages(prev => [...prev, { role: 'model', text: response.text || "No response." }]);
    } catch (err: any) {
      console.error("Chat error:", err);
      setMessages(prev => [...prev, { role: 'model', text: `Error: ${err.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-white">Gemini Chat</h2>
        <div className="flex items-center space-x-4">
          <select 
            value={model} 
            onChange={(e: any) => setModel(e.target.value)}
            className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-orange-500"
          >
            <option value="gemini-3.1-pro-preview">Pro (Complex)</option>
            <option value="gemini-3-flash-preview">Flash (General)</option>
            <option value="gemini-3.1-flash-lite-preview">Lite (Fast)</option>
          </select>
          <label className="flex items-center space-x-2 cursor-pointer">
            <input 
              type="checkbox" 
              checked={useSearch} 
              onChange={(e) => setUseSearch(e.target.checked)}
              className="w-4 h-4 accent-orange-500"
            />
            <span className="text-xs text-zinc-400 font-bold uppercase tracking-widest">Search Grounding</span>
          </label>
        </div>
      </div>

      <div ref={chatRef} className="flex-1 overflow-y-auto space-y-4 p-4 bg-zinc-900/20 rounded-3xl border border-zinc-800/50 custom-scrollbar">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-zinc-600 space-y-4">
            <Smile size={48} />
            <p>Start a conversation with Gemini</p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={cn("flex", m.role === 'user' ? "justify-end" : "justify-start")}>
            <div className={cn(
              "max-w-[80%] p-4 rounded-2xl text-sm",
              m.role === 'user' ? "bg-orange-500 text-white" : "bg-zinc-800 text-zinc-200"
            )}>
              <Markdown>{m.text}</Markdown>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-zinc-800 p-4 rounded-2xl flex items-center space-x-2">
              <Loader2 size={16} className="animate-spin text-orange-500" />
              <span className="text-xs text-zinc-400">Gemini is thinking...</span>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center space-x-4">
        <input 
          type="text" 
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
          placeholder="Ask Gemini anything..."
          className="flex-1 bg-zinc-900 border border-zinc-800 rounded-2xl px-6 py-4 text-sm text-white focus:outline-none focus:border-orange-500 transition-all"
        />
        <button 
          onClick={sendMessage}
          disabled={loading || !input.trim()}
          className="w-14 h-14 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-orange-500/20 transition-all"
        >
          <Plus size={24} className="rotate-45" />
        </button>
      </div>
    </div>
  );
}

function LiveVoice() {
  const [status, setStatus] = useState<'idle' | 'connecting' | 'active' | 'error'>('idle');
  const [transcript, setTranscript] = useState<string[]>([]);
  const sessionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);

  const startLive = async () => {
    setStatus('connecting');
    try {
      const session = await ai.live.connect({
        model: "gemini-3.1-flash-live-preview",
        callbacks: {
          onopen: () => {
            setStatus('active');
            startMic();
          },
          onmessage: async (msg) => {
            if (msg.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data) {
              const base64Audio = msg.serverContent.modelTurn.parts[0].inlineData.data;
              playAudio(base64Audio);
            }
            if (msg.serverContent?.modelTurn?.parts?.[0]?.text) {
              setTranscript(prev => [...prev, `Gemini: ${msg.serverContent!.modelTurn!.parts[0].text}`]);
            }
          },
          onclose: () => setStatus('idle'),
          onerror: (err) => {
            console.error("Live API error:", err);
            setStatus('error');
          }
        },
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction: "You are a real-time voice assistant. Be concise and friendly.",
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } } }
        }
      });
      sessionRef.current = session;
    } catch (err) {
      console.error("Failed to connect to Live API:", err);
      setStatus('error');
    }
  };

  const startMic = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioContextRef.current = new AudioContext({ sampleRate: 16000 });
    const source = audioContextRef.current.createMediaStreamSource(stream);
    processorRef.current = audioContextRef.current.createScriptProcessor(4096, 1, 1);

    processorRef.current.onaudioprocess = (e) => {
      const inputData = e.inputBuffer.getChannelData(0);
      const pcmData = new Int16Array(inputData.length);
      for (let i = 0; i < inputData.length; i++) {
        pcmData[i] = Math.max(-1, Math.min(1, inputData[i])) * 0x7FFF;
      }
      const base64 = btoa(String.fromCharCode(...new Uint8Array(pcmData.buffer)));
      sessionRef.current?.sendRealtimeInput({
        audio: { data: base64, mimeType: 'audio/pcm;rate=16000' }
      });
    };

    source.connect(processorRef.current);
    processorRef.current.connect(audioContextRef.current.destination);
  };

  const playAudio = (base64: string) => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const pcm = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) float32[i] = pcm[i] / 0x7FFF;

    const ctx = audioContextRef.current || new AudioContext({ sampleRate: 24000 });
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start();
  };

  const stopLive = () => {
    sessionRef.current?.close();
    processorRef.current?.disconnect();
    audioContextRef.current?.close();
    setStatus('idle');
  };

  return (
    <div className="flex flex-col h-full items-center justify-center p-12 space-y-8">
      <div className="relative">
        <div className={cn(
          "w-48 h-48 rounded-full flex items-center justify-center transition-all duration-500",
          status === 'active' ? "bg-orange-500 shadow-[0_0_50px_rgba(249,115,22,0.5)] scale-110" : "bg-zinc-900 border border-zinc-800"
        )}>
          {status === 'active' ? (
            <div className="flex items-center space-x-1">
              {[1, 2, 3, 4, 5].map(i => (
                <motion.div 
                  key={i}
                  animate={{ height: [10, 40, 10] }}
                  transition={{ duration: 0.5, repeat: Infinity, delay: i * 0.1 }}
                  className="w-1.5 bg-white rounded-full"
                />
              ))}
            </div>
          ) : (
            <Mic size={48} className={status === 'connecting' ? "animate-pulse text-orange-500" : "text-zinc-700"} />
          )}
        </div>
      </div>

      <div className="text-center space-y-2">
        <h2 className="text-3xl font-bold text-white">Live Voice Conversation</h2>
        <p className="text-zinc-500">Real-time multimodal interaction with Gemini 3.1 Live</p>
      </div>

      <div className="flex space-x-4">
        {status === 'idle' || status === 'error' ? (
          <button 
            onClick={startLive}
            className="px-12 py-4 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-2xl shadow-xl shadow-orange-500/20 transition-all flex items-center space-x-3"
          >
            <Zap size={20} />
            <span>Start Conversation</span>
          </button>
        ) : (
          <button 
            onClick={stopLive}
            className="px-12 py-4 bg-red-500 hover:bg-red-600 text-white font-bold rounded-2xl shadow-xl shadow-red-500/20 transition-all flex items-center space-x-3"
          >
            <Pause size={20} />
            <span>End Session</span>
          </button>
        )}
      </div>

      <div className="w-full max-w-2xl bg-zinc-900/40 rounded-3xl p-6 border border-zinc-800/50 h-48 overflow-y-auto custom-scrollbar">
        <div className="space-y-2">
          {transcript.length === 0 && <p className="text-zinc-600 text-center italic">Transcription will appear here...</p>}
          {transcript.map((t, i) => (
            <p key={i} className="text-sm text-zinc-400">{t}</p>
          ))}
        </div>
      </div>
    </div>
  );
}

function VideoAnalysis() {
  const [file, setFile] = useState<File | null>(null);
  const [analysis, setAnalysis] = useState('');
  const [loading, setLoading] = useState(false);

  const onDrop = (acceptedFiles: File[]) => setFile(acceptedFiles[0]);
  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop, accept: { 'video/*': [] }, multiple: false } as any);

  const analyzeVideo = async () => {
    if (!file) return;
    setLoading(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      const base64 = await new Promise<string>((resolve) => {
        reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
      });

      const response = await ai.models.generateContent({
        model: "gemini-3.1-pro-preview",
        contents: [
          {
            parts: [
              { text: "Analyze this video for key information, scenes, and overall content. Provide a detailed summary." },
              { inlineData: { mimeType: file.type, data: base64 } }
            ]
          }
        ]
      });
      setAnalysis(response.text || "No analysis generated.");
    } catch (err: any) {
      console.error("Analysis error:", err);
      setAnalysis(`Error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-10 space-y-8 max-w-5xl mx-auto">
      <div className="space-y-2">
        <h2 className="text-3xl font-bold text-white">Video Content Analysis</h2>
        <p className="text-zinc-500">Use Gemini 3.1 Pro to understand your video content deeply.</p>
      </div>

      {!file ? (
        <div {...getRootProps()} className={cn(
          "border-2 border-dashed rounded-3xl p-20 flex flex-col items-center justify-center space-y-4 cursor-pointer transition-all",
          isDragActive ? "border-orange-500 bg-orange-500/5" : "border-zinc-800 hover:border-zinc-700"
        )}>
          <input {...getInputProps()} />
          <Video size={48} className="text-zinc-700" />
          <p className="text-zinc-500">Drop a video file to analyze</p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between p-4 bg-zinc-900 rounded-2xl border border-zinc-800">
            <div className="flex items-center space-x-4">
              <FileVideo className="text-orange-500" />
              <span className="text-sm font-bold text-white">{file.name}</span>
            </div>
            <button onClick={() => setFile(null)} className="text-zinc-500 hover:text-white"><Trash2 size={18} /></button>
          </div>
          <button 
            onClick={analyzeVideo}
            disabled={loading}
            className="w-full py-4 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-2xl flex items-center justify-center space-x-3"
          >
            {loading ? <Loader2 className="animate-spin" size={20} /> : <Sparkles size={20} />}
            <span>{loading ? "Analyzing Video..." : "Start Analysis"}</span>
          </button>
        </div>
      )}

      {analysis && (
        <div className="p-8 bg-zinc-900/40 rounded-3xl border border-zinc-800/50">
          <h3 className="text-lg font-bold text-white mb-4">Gemini Analysis</h3>
          <div className="text-sm text-zinc-400 leading-relaxed">
            <Markdown>{analysis}</Markdown>
          </div>
        </div>
      )}
    </div>
  );
}

function TTSView() {
  const [text, setText] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [voice, setVoice] = useState('Kore');

  const generateTTS = async () => {
    if (!text.trim()) return;
    setLoading(true);
    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } }
          }
        }
      });
      const base64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64) {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const blob = new Blob([bytes], { type: 'audio/wav' });
        setAudioUrl(URL.createObjectURL(blob));
      }
    } catch (err) {
      console.error("TTS error:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-10 space-y-8 max-w-4xl mx-auto">
      <div className="space-y-2">
        <h2 className="text-3xl font-bold text-white">Text to Speech</h2>
        <p className="text-zinc-500">Convert any text into natural-sounding speech with Gemini TTS.</p>
      </div>

      <div className="space-y-4">
        <textarea 
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Enter text to convert to speech..."
          className="w-full h-48 bg-zinc-900 border border-zinc-800 rounded-3xl p-6 text-white focus:outline-none focus:border-orange-500 transition-all resize-none"
        />
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            {['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'].map(v => (
              <button 
                key={v}
                onClick={() => setVoice(v)}
                className={cn(
                  "px-4 py-2 rounded-xl text-xs font-bold border transition-all",
                  voice === v ? "border-orange-500 bg-orange-500/10 text-orange-500" : "border-zinc-800 text-zinc-500 hover:text-zinc-300"
                )}
              >
                {v}
              </button>
            ))}
          </div>
          <button 
            onClick={generateTTS}
            disabled={loading || !text.trim()}
            className="px-8 py-3 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-2xl flex items-center space-x-2 disabled:opacity-50"
          >
            {loading ? <Loader2 className="animate-spin" size={18} /> : <Volume2 size={18} />}
            <span>Generate Audio</span>
          </button>
        </div>
      </div>

      {audioUrl && (
        <div className="p-6 bg-zinc-900/40 rounded-3xl border border-zinc-800/50 flex items-center justify-between">
          <audio src={audioUrl} controls className="flex-1 mr-6" />
          <a href={audioUrl} download="tts_output.wav" className="p-3 bg-white text-black rounded-xl hover:scale-110 transition-transform">
            <Download size={20} />
          </a>
        </div>
      )}
    </div>
  );
}

function TranscriptionView() {
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [loading, setLoading] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const startRecording = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorderRef.current = new MediaRecorder(stream);
    chunksRef.current = [];
    mediaRecorderRef.current.ondataavailable = (e) => chunksRef.current.push(e.data);
    mediaRecorderRef.current.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: 'audio/wav' });
      transcribeAudio(blob);
    };
    mediaRecorderRef.current.start();
    setIsRecording(true);
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
  };

  const transcribeAudio = async (blob: Blob) => {
    setLoading(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      const base64 = await new Promise<string>((resolve) => {
        reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
      });

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [
          {
            parts: [
              { text: "Transcribe this audio accurately. Return ONLY the transcription text." },
              { inlineData: { mimeType: 'audio/wav', data: base64 } }
            ]
          }
        ]
      });
      setTranscript(response.text || "No transcription generated.");
    } catch (err) {
      console.error("Transcription error:", err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-10 space-y-8 max-w-4xl mx-auto flex flex-col items-center">
      <div className="text-center space-y-2">
        <h2 className="text-3xl font-bold text-white">Audio Transcription</h2>
        <p className="text-zinc-500">Record audio with your microphone and Gemini will transcribe it instantly.</p>
      </div>

      <button 
        onClick={isRecording ? stopRecording : startRecording}
        className={cn(
          "w-32 h-32 rounded-full flex items-center justify-center transition-all duration-500 shadow-2xl",
          isRecording ? "bg-red-500 animate-pulse scale-110" : "bg-zinc-900 border border-zinc-800 hover:border-orange-500/50"
        )}
      >
        {isRecording ? <Pause size={40} className="text-white" /> : <Mic size={40} className="text-zinc-500" />}
      </button>

      {loading && (
        <div className="flex items-center space-x-3 text-orange-500">
          <Loader2 className="animate-spin" size={20} />
          <span className="text-sm font-bold uppercase tracking-widest">Transcribing...</span>
        </div>
      )}

      {transcript && (
        <div className="w-full p-8 bg-zinc-900/40 rounded-3xl border border-zinc-800/50 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-zinc-500 uppercase tracking-widest">Transcription</h3>
            <button 
              onClick={() => navigator.clipboard.writeText(transcript)}
              className="text-xs text-orange-500 hover:underline"
            >
              Copy Text
            </button>
          </div>
          <p className="text-white leading-relaxed">{transcript}</p>
        </div>
      )}
    </div>
  );
}

// --- Sub-Components ---

function SidebarItem({ icon, label, active = false, onClick, badge }: { icon: React.ReactNode, label: string, active?: boolean, onClick?: () => void, badge?: string, key?: React.Key }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-all group",
        active ? "bg-orange-500/10 text-orange-500 font-bold" : "text-zinc-400 hover:bg-zinc-900/50 hover:text-white"
      )}
    >
      <div className="flex items-center space-x-3">
        <span className={cn("transition-colors", active ? "text-orange-500" : "text-zinc-500 group-hover:text-zinc-300")}>{icon}</span>
        <span className="text-sm">{label}</span>
      </div>
      {badge && <span className="text-[8px] font-black uppercase tracking-tighter bg-orange-500 text-white px-1.5 py-0.5 rounded-full">{badge}</span>}
    </button>
  );
}

function StatCard({ icon, label, value, subValue }: { icon: React.ReactNode, label: string, value: string | number, subValue: string }) {
  return (
    <div className="glass-card p-6 space-y-4 backdrop-blur-sm">
      <div className="w-10 h-10 bg-white/5 rounded-xl flex items-center justify-center border border-white/10">
        {icon}
      </div>
      <div>
        <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest">{label}</p>
        <div className="flex items-baseline space-x-2 mt-1">
          <h4 className="text-3xl font-bold text-white">{value}</h4>
          <span className="text-[10px] text-zinc-600 font-medium">{subValue}</span>
        </div>
      </div>
    </div>
  );
}

function ProjectCard({ project, onClick, onDelete }: { project: Project, onClick: () => void, onDelete: () => void, key?: React.Key }) {
  return (
    <div 
      onClick={onClick}
      className="group glass-card p-5 space-y-4 cursor-pointer relative overflow-hidden"
    >
      <div className="flex items-center justify-between relative z-10">
        <div className="w-10 h-10 bg-white/5 rounded-xl flex items-center justify-center text-orange-500 border border-white/10 group-hover:scale-110 transition-transform">
          {project.fileType === 'video' ? <FileVideo size={20} /> : <FileAudio size={20} />}
        </div>
        <div className="flex items-center space-x-2">
          {project.status === 'processing' ? (
            <div className="px-2 py-1 bg-orange-500/10 border border-orange-500/20 rounded-lg flex items-center space-x-2">
              <Loader2 className="animate-spin text-orange-500" size={12} />
              <span className="text-[8px] font-black text-orange-500 uppercase tracking-widest">{Math.round(project.progress)}%</span>
            </div>
          ) : project.status === 'completed' ? (
            <div className="p-2 bg-green-500/10 rounded-lg text-green-500">
              <CheckCircle2 size={16} />
            </div>
          ) : project.status === 'error' ? (
            <div className="p-2 bg-red-500/10 rounded-lg text-red-500">
              <AlertCircle size={16} />
            </div>
          ) : null}
          <button 
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            className="p-2 hover:bg-red-500/10 rounded-lg text-zinc-700 hover:text-red-500 transition-colors"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>
      <div className="space-y-1 relative z-10">
        <h4 className="font-bold text-white truncate">{project.name}</h4>
        <p className="text-[10px] text-zinc-500 uppercase tracking-widest">
          {project.status === 'processing' ? project.processingStep : project.status === 'completed' ? 'Completed' : project.status === 'error' ? 'Error' : 'Draft'} • {new Date(project.createdAt).toLocaleDateString()}
        </p>
      </div>
      <div className="flex items-center justify-between relative z-10">
        <div className="flex -space-x-2">
          {project.selectedLanguages.slice(0, 4).map(l => (
            <div key={l} className="w-6 h-6 rounded-full border-2 border-black bg-zinc-800 flex items-center justify-center text-[8px] font-bold">
              {LANGUAGES.find(lang => lang.code === l)?.flag}
            </div>
          ))}
          {project.selectedLanguages.length > 4 && (
            <div className="w-6 h-6 rounded-full border-2 border-black bg-zinc-800 flex items-center justify-center text-[8px] font-bold text-zinc-500">
              +{project.selectedLanguages.length - 4}
            </div>
          )}
        </div>
        {project.status === 'completed' && (
          <div className="text-[10px] font-bold text-orange-500 flex items-center space-x-1">
            <Download size={12} />
            <span>Ready</span>
          </div>
        )}
      </div>
      <div className="absolute -right-4 -bottom-4 w-24 h-24 bg-orange-500/5 blur-3xl rounded-full group-hover:bg-orange-500/10 transition-colors" />
    </div>
  );
}

function ProjectListItem({ project, onClick, onDelete }: { project: Project, onClick: () => void, onDelete: () => void, key?: React.Key }) {
  return (
    <div 
      onClick={onClick}
      className="group bg-zinc-900/20 border border-zinc-800/50 p-4 rounded-2xl flex items-center justify-between cursor-pointer hover:bg-zinc-900/40 hover:border-zinc-700 transition-all"
    >
      <div className="flex items-center space-x-4">
        <div className="w-10 h-10 bg-zinc-900 rounded-xl flex items-center justify-center text-orange-500 border border-zinc-800">
          {project.fileType === 'video' ? <FileVideo size={20} /> : <FileAudio size={20} />}
        </div>
        <div>
          <h4 className="font-bold text-white">{project.name}</h4>
          <div className="flex items-center space-x-3">
            <p className="text-[10px] text-zinc-500 uppercase tracking-widest">Created {new Date(project.createdAt).toLocaleDateString()}</p>
            {project.status === 'completed' && (
              <span className="px-2 py-0.5 bg-green-500/10 text-green-500 text-[8px] font-bold rounded-full uppercase tracking-widest">Completed</span>
            )}
          </div>
        </div>
      </div>
      <div className="flex items-center space-x-8">
        <div className="flex items-center space-x-2">
          {project.selectedLanguages.map(l => (
            <span key={l} className="text-xs">{LANGUAGES.find(lang => lang.code === l)?.flag}</span>
          ))}
        </div>
        <div className="flex items-center space-x-2">
          {project.status === 'completed' ? (
            <button 
              onClick={(e) => { e.stopPropagation(); onClick(); }}
              className="px-4 py-2 bg-white text-black text-xs font-bold rounded-xl flex items-center space-x-2 hover:scale-105 transition-transform"
            >
              <Download size={14} />
              <span>Download</span>
            </button>
          ) : (
            <button className="p-2 hover:bg-zinc-800 rounded-lg text-zinc-500 hover:text-white transition-colors">
              <ChevronRight size={18} />
            </button>
          )}
          <button 
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            className="p-2 hover:bg-red-500/10 rounded-lg text-zinc-500 hover:text-red-500 transition-colors"
          >
            <Trash2 size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}

function VoiceCard({ voice }: { voice: any, key?: React.Key }) {
  return (
    <div className="glass-card p-6 space-y-4 group">
      <div className="flex items-center justify-between">
        <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-lg", voice.color)}>
          <Mic size={20} />
        </div>
        <button className="p-2 bg-white/5 rounded-lg text-zinc-500 hover:text-orange-500 transition-colors">
          <Play size={16} fill="currentColor" />
        </button>
      </div>
      <div>
        <h4 className="font-bold text-white">{voice.name}</h4>
        <div className="flex flex-wrap gap-2 mt-2">
          {voice.tags.map((t: string) => (
            <span key={t} className="text-[8px] font-bold uppercase tracking-widest bg-zinc-800 text-zinc-500 px-2 py-0.5 rounded-full">{t}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Slider({ label, value, onChange, min, max, step }: { label: string, value: number, onChange: (v: number) => void, min: number, max: number, step: number }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">{label}</label>
        <span className="text-[10px] font-mono text-orange-500">{value.toFixed(2)}</span>
      </div>
      <input 
        type="range" 
        min={min} max={max} step={step} 
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full" 
      />
    </div>
  );
}

function DubbedVideoPlayer({ videoUrl, dubbedVideoUrls, dubbedAudios, languages, fileType }: { videoUrl: string, dubbedVideoUrls?: Record<string, string>, dubbedAudios: Record<string, string>, languages: typeof LANGUAGES, fileType: 'audio' | 'video' }) {
  const [selectedLang, setSelectedLang] = useState<string>('original');
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const currentUrl = (selectedLang !== 'original' && dubbedVideoUrls?.[selectedLang]) 
    ? dubbedVideoUrls[selectedLang] 
    : (selectedLang !== 'original' && dubbedAudios[selectedLang] && fileType === 'audio')
      ? dubbedAudios[selectedLang]
      : videoUrl;

  const handlePlay = () => {
    if (fileType === 'video') {
      if (selectedLang === 'original' || dubbedVideoUrls?.[selectedLang]) {
        videoRef.current?.play();
      } else {
        if (videoRef.current && audioRef.current) {
          audioRef.current.currentTime = videoRef.current.currentTime;
          videoRef.current.play();
          audioRef.current.play();
        }
      }
    } else {
      audioRef.current?.play();
    }
    setIsPlaying(true);
  };

  const handlePause = () => {
    videoRef.current?.pause();
    audioRef.current?.pause();
    setIsPlaying(false);
  };

  const handleTimeUpdate = () => {
    const current = fileType === 'video' ? videoRef.current?.currentTime : audioRef.current?.currentTime;
    if (current !== undefined) setCurrentTime(current);

    if (fileType === 'video' && selectedLang !== 'original' && !dubbedVideoUrls?.[selectedLang] && videoRef.current && audioRef.current) {
      if (Math.abs(videoRef.current.currentTime - audioRef.current.currentTime) > 0.2) {
        audioRef.current.currentTime = videoRef.current.currentTime;
      }
    }
  };

  const onLoadedMetadata = () => {
    const dur = fileType === 'video' ? videoRef.current?.duration : audioRef.current?.duration;
    if (dur !== undefined) setDuration(dur);
  };

  return (
    <div className="space-y-6">
      <div className="aspect-video bg-zinc-950 rounded-[32px] overflow-hidden relative group border border-zinc-800 shadow-2xl flex items-center justify-center">
        {fileType === 'video' ? (
          <video 
            key={currentUrl}
            ref={videoRef}
            src={currentUrl} 
            className="w-full h-full object-contain"
            muted={selectedLang !== 'original' && !dubbedVideoUrls?.[selectedLang]}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={onLoadedMetadata}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center space-y-8 p-12 relative">
            <div className="absolute inset-0 overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-orange-500/10 via-transparent to-blue-500/10 animate-pulse" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-orange-500/5 blur-[120px] rounded-full" />
            </div>
            
            <div className="w-32 h-32 rounded-full bg-zinc-900 border border-white/10 flex items-center justify-center relative z-10 shadow-2xl">
              <Music size={64} className={cn("text-orange-500 transition-all duration-500", isPlaying ? "scale-110 animate-bounce" : "scale-100")} />
              {isPlaying && (
                <div className="absolute inset-0 rounded-full border-2 border-orange-500 animate-ping opacity-20" />
              )}
            </div>

            <div className="text-center space-y-2 relative z-10">
              <h3 className="text-2xl font-bold text-white tracking-tight">Audio Master Preview</h3>
              <p className="text-zinc-500 text-sm uppercase tracking-widest font-bold">
                {selectedLang === 'original' ? 'Original Track' : `${languages.find(l => l.code === selectedLang)?.name} Dub Active`}
              </p>
            </div>

            {/* Visualizer Bars */}
            <div className="flex items-end space-x-1 h-12 relative z-10">
              {[...Array(24)].map((_, i) => (
                <motion.div
                  key={i}
                  animate={{ 
                    height: isPlaying ? [10, Math.random() * 40 + 10, 10] : 4 
                  }}
                  transition={{ 
                    repeat: Infinity, 
                    duration: 0.5 + Math.random() * 0.5,
                    ease: "easeInOut"
                  }}
                  className="w-1 bg-orange-500/40 rounded-full"
                />
              ))}
            </div>
          </div>
        )}

        {(fileType === 'audio' || (selectedLang !== 'original' && dubbedAudios[selectedLang] && !dubbedVideoUrls?.[selectedLang])) && (
          <audio 
            ref={audioRef}
            src={fileType === 'audio' ? currentUrl : dubbedAudios[selectedLang]} 
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={handleTimeUpdate}
            onLoadedMetadata={onLoadedMetadata}
            className="hidden"
          />
        )}
        
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-8 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-6">
              <button 
                onClick={isPlaying ? handlePause : handlePlay}
                className="w-14 h-14 bg-orange-500 text-white rounded-full flex items-center justify-center hover:scale-110 active:scale-95 transition-all shadow-xl shadow-orange-500/20"
              >
                {isPlaying ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" className="ml-1" />}
              </button>
              <div className="space-y-1">
                <p className="text-lg font-bold text-white">Master Preview</p>
                <p className="text-[10px] text-zinc-400 uppercase tracking-widest font-bold">
                  {selectedLang === 'original' ? 'Original Audio' : `${languages.find(l => l.code === selectedLang)?.name} Dub Active`}
                </p>
              </div>
            </div>
            
            <div className="flex items-center space-x-2 bg-black/40 backdrop-blur-md p-1.5 rounded-2xl border border-white/10">
              <button 
                onClick={() => setSelectedLang('original')}
                className={cn(
                  "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                  selectedLang === 'original' ? "bg-white text-black" : "text-zinc-500 hover:text-white"
                )}
              >
                Original
              </button>
              {Object.keys(dubbedAudios).map(langCode => (
                <button 
                  key={langCode}
                  onClick={() => setSelectedLang(langCode)}
                  className={cn(
                    "px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all flex items-center space-x-2",
                    selectedLang === langCode ? "bg-orange-500 text-white" : "text-zinc-500 hover:text-white"
                  )}
                >
                  <span>{languages.find(l => l.code === langCode)?.flag}</span>
                  <span>{languages.find(l => l.code === langCode)?.name}</span>
                </button>
              ))}
            </div>
          </div>
          
          {/* Progress Bar */}
          <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden cursor-pointer relative group/progress">
            <div 
              className="absolute inset-0 bg-orange-500 origin-left transition-transform"
              style={{ transform: `scaleX(${duration ? currentTime / duration : 0})` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function ExportView({ project, onBack }: { project: Project, onBack: () => void }) {
  return (
    <div className="p-10 space-y-12 max-w-5xl mx-auto custom-scrollbar overflow-y-auto h-full pb-32">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-6">
          <button onClick={onBack} className="w-12 h-12 flex items-center justify-center hover:bg-white/5 rounded-2xl text-zinc-500 hover:text-white transition-all border border-transparent hover:border-zinc-800">
            <ChevronLeft size={24} />
          </button>
          <div>
            <h1 className="text-4xl font-black text-white tracking-tight">Export Center</h1>
            <div className="flex items-center space-x-3 mt-2">
              <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Project:</span>
              <span className="text-[10px] font-black text-orange-500 uppercase tracking-widest bg-orange-500/10 px-2 py-0.5 rounded-md">{project.name}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center space-x-4">
          <button 
            onClick={() => {
              navigator.clipboard.writeText(window.location.href);
              alert("Share link copied to clipboard!");
            }}
            className="w-12 h-12 bg-zinc-900 border border-zinc-800 rounded-2xl flex items-center justify-center text-zinc-400 hover:text-white hover:border-zinc-700 transition-all group relative"
          >
            <Share2 size={20} />
            <span className="absolute -top-10 left-1/2 -translate-x-1/2 px-2 py-1 bg-zinc-800 text-[10px] text-white rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">Copy Link</span>
          </button>
          <div className="px-6 py-2.5 bg-green-500/10 border border-green-500/20 rounded-2xl flex items-center space-x-3">
            <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            <span className="text-[10px] font-black text-green-500 uppercase tracking-widest">Rendering Complete</span>
          </div>
        </div>
      </div>

      {project.fileType === 'video' && project.originalUrl && (
        <section className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black text-zinc-500 uppercase tracking-[0.2em]">Master Dub Preview</h3>
            <div className="flex items-center space-x-2 text-[10px] text-zinc-600 font-bold">
              <Sparkles size={12} className="text-orange-500" />
              <span>{project.dubbingProjectId ? "High-Quality Sync Active" : "Real-time Audio Sync Active"}</span>
            </div>
          </div>
          <DubbedVideoPlayer 
            videoUrl={project.originalUrl} 
            dubbedVideoUrls={project.dubbedVideoUrls}
            dubbedAudios={project.dubbedAudios} 
            languages={LANGUAGES} 
            fileType={project.fileType}
          />
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <h3 className="text-xs font-black text-zinc-500 uppercase tracking-[0.2em]">Generated Dubs</h3>
          <div className="grid grid-cols-1 gap-4">
            {project.selectedLanguages.map(langCode => {
              const lang = LANGUAGES.find(l => l.code === langCode);
              const audioUrl = project.dubbedAudios[langCode];
              const videoUrl = project.dubbedVideoUrls?.[langCode];
              
              return (
                <div key={langCode} className="glass-card p-6 flex items-center justify-between group hover:border-orange-500/30 transition-all relative overflow-hidden">
                  <div className="flex items-center space-x-6 relative z-10">
                    <div className="w-14 h-14 bg-zinc-900 rounded-2xl flex items-center justify-center text-2xl border border-zinc-800 group-hover:scale-110 transition-transform">
                      {lang?.flag}
                    </div>
                    <div>
                      <h3 className="font-bold text-white text-lg">{lang?.name} Dub</h3>
                      <div className="flex items-center space-x-3 mt-1">
                        <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold">
                          {project.dubbingProjectId ? "High Fidelity Video" : "High Fidelity Audio"}
                        </span>
                        <span className="w-1 h-1 rounded-full bg-zinc-800" />
                        <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-bold">{project.voiceId}</span>
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex items-center space-x-4 relative z-10">
                    {audioUrl && !videoUrl && (
                      <audio src={audioUrl} controls className="h-8 w-32 opacity-40 hover:opacity-100 transition-opacity hidden sm:block" />
                    )}
                    <a 
                      href={videoUrl || audioUrl} 
                      download={`${project.name}_${lang?.name}.${videoUrl ? 'mp4' : 'wav'}`}
                      className="px-6 h-12 bg-white text-black rounded-2xl flex items-center justify-center hover:scale-110 active:scale-95 transition-all shadow-xl shadow-white/10 space-x-2"
                    >
                      <Download size={20} />
                      <span className="text-[10px] font-black uppercase tracking-widest">
                        {videoUrl ? "Download Video" : "Download Audio"}
                      </span>
                    </a>
                  </div>
                  <div className="absolute -right-4 -bottom-4 w-24 h-24 bg-orange-500/5 blur-3xl rounded-full opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-8">
          <h3 className="text-xs font-black text-zinc-500 uppercase tracking-[0.2em]">Project Insights</h3>
          
          <div className="glass-card p-8 space-y-6 border-orange-500/20 bg-orange-500/5 relative overflow-hidden">
            <div className="flex items-center space-x-4 text-orange-500 relative z-10">
              <div className="w-10 h-10 bg-orange-500/10 rounded-xl flex items-center justify-center border border-orange-500/20">
                <Zap size={20} />
              </div>
              <h4 className="font-bold">Fast Render Active</h4>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed relative z-10">
              Your dubbing was processed using our parallel rendering engine. 
              Audio extraction and downsampling were used to ensure maximum speed.
            </p>
            <div className="pt-4 relative z-10">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest mb-2">
                <span className="text-zinc-500">Efficiency Score</span>
                <span className="text-orange-500">98%</span>
              </div>
              <div className="w-full bg-zinc-900 h-1.5 rounded-full overflow-hidden">
                <div className="h-full bg-orange-500 w-[98%]" />
              </div>
            </div>
            <div className="absolute -right-8 -top-8 w-32 h-32 bg-orange-500/10 blur-3xl rounded-full" />
          </div>

          <div className="glass-card p-8 space-y-6 border-blue-500/20 bg-blue-500/5">
            <div className="flex items-center space-x-4 text-blue-500">
              <div className="w-10 h-10 bg-blue-500/10 rounded-xl flex items-center justify-center border border-blue-500/20">
                <FileVideo size={20} />
              </div>
              <h4 className="font-bold">Cloud Export</h4>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Download individual high-fidelity tracks above. For a merged video file, use our "Master Preview" to verify sync before final cloud bake.
            </p>
            <div className="space-y-3">
              <button 
                onClick={() => {
                  project.selectedLanguages.forEach(langCode => {
                    const url = project.dubbedAudios[langCode];
                    if (url) {
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${project.name}_${langCode}.wav`;
                      a.click();
                    }
                  });
                }}
                className="w-full py-3 bg-white text-black text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-zinc-200 transition-all flex items-center justify-center space-x-2"
              >
                <Download size={14} />
                <span>Download All Tracks</span>
              </button>
              <button 
                onClick={onBack}
                className="w-full py-3 bg-zinc-900 border border-zinc-800 text-white text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-zinc-800 transition-all"
              >
                New Rendering
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- Studio View ---

function StudioView({ project, setProject, onProcess, onBack }: { project: Project, setProject: React.Dispatch<React.SetStateAction<Project | null>>, onProcess: () => void, onBack: () => void, key?: React.Key }) {
  const [activeTab, setActiveTab] = useState<'editor' | 'subtitles'>('editor');
  const waveformRef = useRef<HTMLDivElement>(null);
  const wavesurfer = useRef<WaveSurfer | null>(null);

  useEffect(() => {
    if (waveformRef.current && project.originalUrl && !wavesurfer.current) {
      wavesurfer.current = WaveSurfer.create({
        container: waveformRef.current,
        waveColor: '#27272a',
        progressColor: '#f97316',
        cursorColor: '#f97316',
        barWidth: 2,
        barRadius: 3,
        cursorWidth: 1,
        height: 80,
        normalize: true,
      });
      wavesurfer.current.load(project.originalUrl);
    }
    return () => {
      wavesurfer.current?.destroy();
      wavesurfer.current = null;
    };
  }, [project.originalUrl]);

  const onDrop = (acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (file) {
      setProject(prev => prev ? {
        ...prev,
        originalFile: file,
        originalUrl: URL.createObjectURL(file),
        fileType: file.type.startsWith('video') ? 'video' : 'audio',
        name: file.name.split('.')[0]
      } : null);
    }
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'audio/*': ['.mp3', '.wav', '.m4a'], 'video/*': ['.mp4', '.mov', '.avi'] },
    multiple: false
  } as any);

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Studio Toolbar */}
      <div className="h-14 border-b border-zinc-800/40 bg-black/20 flex items-center justify-between px-6">
        <div className="flex items-center space-x-6">
          <button onClick={onBack} className="p-2 hover:bg-zinc-900 rounded-lg text-zinc-500 hover:text-white transition-colors">
            <ChevronLeft size={20} />
          </button>
          <div className="flex bg-zinc-900/50 p-1 rounded-xl border border-zinc-800/50">
            <button 
              onClick={() => setActiveTab('editor')}
              className={cn("px-4 py-1.5 text-xs font-bold rounded-lg transition-all", activeTab === 'editor' ? "bg-zinc-800 text-white shadow-sm" : "text-zinc-500 hover:text-zinc-300")}
            >
              Editor
            </button>
            <button 
              onClick={() => setActiveTab('subtitles')}
              className={cn("px-4 py-1.5 text-xs font-bold rounded-lg transition-all", activeTab === 'subtitles' ? "bg-zinc-800 text-white shadow-sm" : "text-zinc-500 hover:text-zinc-300")}
            >
              Subtitles
            </button>
          </div>
        </div>
        <div className="flex items-center space-x-4">
          <div className="flex items-center space-x-2 px-3 py-1.5 bg-zinc-900/50 border border-zinc-800 rounded-lg">
            <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Auto-Save On</span>
          </div>
          <button className="p-2 hover:bg-zinc-900 rounded-lg text-zinc-500 hover:text-white transition-colors"><Maximize2 size={18} /></button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-8 custom-scrollbar space-y-8 relative">
        {project.status === 'processing' && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 z-[100] bg-black/80 backdrop-blur-md flex flex-col items-center justify-center p-12 text-center"
          >
            <div className="max-w-md w-full space-y-8">
              <div className="relative w-32 h-32 mx-auto">
                <div className="absolute inset-0 border-4 border-orange-500/20 rounded-full" />
                <motion.div 
                  className="absolute inset-0 border-4 border-orange-500 rounded-full border-t-transparent"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                />
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-2xl font-bold text-white">{Math.round(project.progress)}%</span>
                </div>
              </div>
              
              <div className="space-y-4">
                <h3 className="text-2xl font-bold text-white">AI Dubbing in Progress</h3>
                <p className="text-zinc-400 font-medium">{project.processingStep}</p>
                
                <div className="w-full bg-zinc-800 h-2 rounded-full overflow-hidden">
                  <motion.div 
                    className="h-full bg-orange-500"
                    initial={{ width: 0 }}
                    animate={{ width: `${project.progress}%` }}
                    transition={{ duration: 0.5 }}
                  />
                </div>
                
                <div className="flex items-center justify-center space-x-2 text-[10px] text-zinc-500 uppercase tracking-widest font-bold">
                  <Sparkles size={12} className="text-orange-500" />
                  <span>Powered by Gemini 3.1 & VK AI</span>
                </div>
              </div>
              
              <p className="text-xs text-zinc-600 italic">
                "Great things take time. We're crafting your dubbed masterpiece..."
              </p>
            </div>
          </motion.div>
        )}

        {project.status === 'error' && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 z-[100] bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-12 text-center"
          >
            <div className="max-w-md w-full space-y-8">
              <div className="w-20 h-20 bg-red-500/20 rounded-full flex items-center justify-center mx-auto">
                <AlertCircle className="text-red-500" size={40} />
              </div>
              
              <div className="space-y-4">
                <h3 className="text-2xl font-bold text-white">Dubbing Failed</h3>
                <p className="text-red-400 font-medium">{project.errorMessage || "An unknown error occurred."}</p>
                
                <button 
                  onClick={() => setProject(prev => prev ? { ...prev, status: 'idle' } : null)}
                  className="px-8 py-3 bg-white text-black font-bold rounded-full hover:bg-zinc-200 transition-colors"
                >
                  Try Again
                </button>
              </div>
              
              <p className="text-xs text-zinc-600">
                If the problem persists, please check your API keys or contact support.
              </p>
            </div>
          </motion.div>
        )}

        {!project.originalFile ? (
          <div 
            {...getRootProps()} 
            className={cn(
              "max-w-3xl mx-auto rounded-[40px] border-2 border-dashed transition-all duration-500 flex flex-col items-center justify-center p-24 space-y-8 group",
              isDragActive ? "border-orange-500 bg-orange-500/5" : "border-zinc-800 hover:border-zinc-700 bg-zinc-900/10"
            )}
          >
            <input {...getInputProps()} />
            <div className="w-20 h-20 rounded-3xl bg-zinc-900 flex items-center justify-center text-zinc-700 group-hover:scale-110 group-hover:bg-orange-500/10 group-hover:text-orange-500 transition-all duration-500 border border-zinc-800">
              <Upload size={32} />
            </div>
            <div className="text-center space-y-2">
              <h3 className="text-2xl font-bold text-white">Drop your media here</h3>
              <p className="text-zinc-500">Support for MP3, WAV, MP4, MOV up to 100MB</p>
            </div>
            <button className="px-8 py-3 bg-white text-black font-bold rounded-2xl hover:scale-105 transition-transform">Browse Files</button>
          </div>
        ) : (
          <div className="max-w-5xl mx-auto space-y-8">
            {/* Media Preview & Waveform */}
            <div className="bg-zinc-900/20 border border-zinc-800/50 rounded-[32px] overflow-hidden backdrop-blur-sm">
              <div className="aspect-video bg-black relative group">
                {project.fileType === 'video' ? (
                  <video src={project.originalUrl} className="w-full h-full object-contain" controls />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <div className="w-32 h-32 bg-zinc-900 rounded-full flex items-center justify-center text-orange-500 border border-zinc-800 shadow-2xl">
                      <Volume2 size={48} />
                    </div>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-6">
                  <div className="flex items-center space-x-4">
                    <button className="w-12 h-12 bg-white text-black rounded-full flex items-center justify-center hover:scale-110 transition-transform shadow-xl">
                      <Play size={24} fill="currentColor" className="ml-1" />
                    </button>
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-white">{project.name}</p>
                      <p className="text-[10px] text-zinc-400 uppercase tracking-widest">Original Media</p>
                    </div>
                  </div>
                </div>
              </div>
              <div className="p-6 bg-black/40 border-t border-zinc-800/50">
                <div ref={waveformRef} className="w-full" />
                <div className="flex items-center justify-between mt-4">
                  <div className="flex items-center space-x-4">
                    <button className="text-zinc-500 hover:text-white transition-colors"><SkipBack size={18} /></button>
                    <button className="text-zinc-500 hover:text-white transition-colors"><SkipForward size={18} /></button>
                  </div>
                  <span className="text-[10px] font-mono text-zinc-500">00:00 / 00:00</span>
                </div>
              </div>
            </div>

            {/* Studio Controls */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="space-y-6">
                {/* Source Language Selection */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Source Language (Video Language)</label>
                    <span className="text-[10px] text-orange-500 font-bold">Required</span>
                  </div>
                  <div className="relative">
                    <select 
                      value={project.sourceLanguage}
                      onChange={(e) => setProject(prev => prev ? { ...prev, sourceLanguage: e.target.value } : null)}
                      className="w-full bg-zinc-900/50 border border-zinc-800 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-orange-500 appearance-none cursor-pointer"
                    >
                      <option value="">Select Video Language</option>
                      <option value="auto">✨ Auto Detect Language</option>
                      {LANGUAGES.map(l => (
                        <option key={l.code} value={l.code}>{l.flag} {l.name} ({l.native})</option>
                      ))}
                    </select>
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-500">
                      <ChevronRight size={16} className="rotate-90" />
                    </div>
                  </div>
                  {project.sourceLanguage && (
                    <div className="flex items-center space-x-2 p-3 bg-orange-500/5 border border-orange-500/10 rounded-xl">
                      <Info size={14} className="text-orange-500" />
                      <p className="text-[10px] text-zinc-400">
                        {project.sourceLanguage === 'auto' 
                          ? "We will automatically detect the language of your video and dub it into your selected target languages."
                          : `We will transcribe the video from ${LANGUAGES.find(l => l.code === project.sourceLanguage)?.name} and dub it into your selected target languages.`
                        }
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Target Languages (Dubbing into)</label>
                    <div className="flex items-center space-x-3">
                      <button 
                        onClick={() => {
                          setProject(prev => {
                            if (!prev) return null;
                            const allCodes = LANGUAGES.map(l => l.code);
                            const isAllSelected = prev.selectedLanguages.length === allCodes.length;
                            return { ...prev, selectedLanguages: isAllSelected ? [] : allCodes };
                          });
                        }}
                        className="text-[10px] text-orange-500 font-bold hover:underline uppercase tracking-widest"
                      >
                        {project.selectedLanguages.length === LANGUAGES.length ? 'Deselect All' : 'Select All'}
                      </button>
                      <span className="text-[10px] text-zinc-500 font-bold">{project.selectedLanguages.length} Selected</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {LANGUAGES.map(l => (
                      <button 
                        key={l.code}
                        onClick={() => {
                          setProject(prev => {
                            if (!prev) return null;
                            const langs = prev.selectedLanguages.includes(l.code)
                              ? prev.selectedLanguages.filter(c => c !== l.code)
                              : [...prev.selectedLanguages, l.code];
                            return { ...prev, selectedLanguages: langs };
                          });
                        }}
                        className={cn(
                          "px-4 py-2 rounded-xl border text-xs font-bold transition-all flex items-center space-x-2",
                          project.selectedLanguages.includes(l.code)
                            ? "border-orange-500 bg-orange-500/10 text-orange-500"
                            : "border-zinc-800 bg-zinc-900/30 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300"
                        )}
                      >
                        <span>{l.flag}</span>
                        <span>{l.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-4">
                  <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Voice Selection</label>
                  <div className="grid grid-cols-2 gap-3">
                    {VOICES.map(v => (
                      <button 
                        key={v.id}
                        onClick={() => setProject(prev => prev ? { ...prev, voiceId: v.id } : null)}
                        className={cn(
                          "p-4 rounded-2xl border text-left transition-all group",
                          project.voiceId === v.id 
                            ? "border-orange-500 bg-orange-500/5" 
                            : "border-zinc-800 bg-zinc-900/30 hover:border-zinc-700"
                        )}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center text-white", v.color)}>
                            <Mic size={16} />
                          </div>
                          {project.voiceId === v.id && <CheckCircle2 size={16} className="text-orange-500" />}
                        </div>
                        <p className={cn("text-xs font-bold", project.voiceId === v.id ? "text-orange-500" : "text-white")}>{v.name}</p>
                        <p className="text-[8px] text-zinc-600 uppercase tracking-tighter mt-1">{v.type}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-6">
                <div className="space-y-4">
                  <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Emotion & Tone</label>
                  <div className="grid grid-cols-1 gap-2">
                    {EMOTIONS.map(e => (
                      <button 
                        key={e.id}
                        onClick={() => setProject(prev => prev ? { ...prev, emotion: e.id } : null)}
                        className={cn(
                          "p-4 rounded-2xl border flex items-center justify-between transition-all group",
                          project.emotion === e.id 
                            ? "border-orange-500 bg-orange-500/5 text-orange-500" 
                            : "border-zinc-800 bg-zinc-900/30 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300"
                        )}
                      >
                        <div className="flex items-center space-x-4">
                          <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center border transition-colors", project.emotion === e.id ? "border-orange-500/50 bg-orange-500/10" : "border-zinc-800 bg-zinc-900")}>
                            {e.id === 'normal' && <Smile size={20} />}
                            {e.id === 'energetic' && <Zap size={20} />}
                            {e.id === 'soft' && <Wind size={20} />}
                            {e.id === 'serious' && <Shield size={20} />}
                            {e.id === 'happy' && <Sun size={20} />}
                          </div>
                          <div className="text-left">
                            <p className="text-xs font-bold">{e.name}</p>
                            <p className="text-[10px] text-zinc-600 font-medium">{e.description}</p>
                          </div>
                        </div>
                        {project.emotion === e.id && <Check size={16} />}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Process Button */}
            <div className="flex justify-center pt-8 border-t border-zinc-800/40">
              <button 
                onClick={onProcess}
                disabled={project.status === 'processing' || !project.originalFile}
                className="px-12 py-4 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-2xl shadow-xl shadow-orange-500/20 transition-all flex items-center justify-center space-x-3 group"
              >
                {project.status === 'processing' ? (
                  <>
                    <Loader2 className="animate-spin" size={20} />
                    <span>Processing with AI...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={20} className="group-hover:scale-110 transition-transform" />
                    <span>Generate Dubbing</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
