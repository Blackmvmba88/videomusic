/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback } from 'react';
import { GoogleGenAI, GenerateContentResponse } from "@google/genai";
import { motion, AnimatePresence } from "motion/react";
import { 
  Music, 
  Video, 
  Sparkles, 
  Loader2, 
  Play, 
  AlertCircle, 
  Key,
  ChevronRight,
  RefreshCw
} from "lucide-react";
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Extend Window interface for AI Studio tools
declare global {
  interface Window {
    aistudio: {
      hasSelectedApiKey: () => Promise<boolean>;
      openSelectKey: () => Promise<void>;
    };
  }
}

export default function App() {
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [lyrics, setLyrics] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [visualPrompt, setVisualPrompt] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [isGeneratingPrompt, setIsGeneratingPrompt] = useState(false);
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  // Handle audio file selection
  const handleAudioChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 20 * 1024 * 1024) { // 20MB limit
        setError("El archivo de audio es demasiado grande. Máximo 20MB.");
        return;
      }
      setAudioFile(file);
      setAudioUrl(URL.createObjectURL(file));
      
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = (reader.result as string).split(',')[1];
        setAudioBase64(base64String);
      };
      reader.readAsDataURL(file);
    }
  };

  // Check for API key on mount
  useEffect(() => {
    const checkKey = async () => {
      try {
        const selected = await window.aistudio.hasSelectedApiKey();
        setHasKey(selected);
      } catch (e) {
        console.error("Error checking API key:", e);
        setHasKey(false);
      }
    };
    checkKey();
  }, []);

  const handleSelectKey = async () => {
    await window.aistudio.openSelectKey();
    setHasKey(true);
  };

  const generateVisualPrompt = async () => {
    if (!lyrics.trim() && !audioBase64) return;
    
    setIsGeneratingPrompt(true);
    setError(null);
    setStatusMessage('Analizando la letra y el audio para crear un concepto visual inteligente...');

    try {
      const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || '';
      const ai = new GoogleGenAI({ apiKey });
      
      const parts: any[] = [
        {
          text: `Analiza la siguiente letra de canción y el audio adjunto (si existe) para crear un prompt visual detallado para un generador de video. 
          El prompt debe describir una escena cinematográfica, atmosférica y artística que capture la esencia emocional y el ritmo de la canción.
          Identifica los momentos clave del audio para sugerir "cortes" o cambios de escena inteligentes en la descripción.
          Responde SOLO con el prompt en inglés para mejores resultados con el generador de video.
          
          Letra:
          ${lyrics}`
        }
      ];

      if (audioBase64) {
        parts.push({
          inlineData: {
            mimeType: audioFile?.type || 'audio/mpeg',
            data: audioBase64
          }
        });
      }

      const response = await ai.models.generateContent({
        model: audioBase64 ? "gemini-3.1-pro-preview" : "gemini-3-flash-preview",
        contents: { parts },
      });

      const text = response.text;
      if (text) {
        setVisualPrompt(text.trim());
      }
    } catch (err: any) {
      console.error("Error generating prompt:", err);
      setError("No se pudo generar el concepto visual. Intenta de nuevo.");
    } finally {
      setIsGeneratingPrompt(false);
      setStatusMessage('');
    }
  };

  const generateVideo = async () => {
    if (!visualPrompt.trim() || !videoTitle.trim()) return;

    setIsGeneratingVideo(true);
    setError(null);
    setVideoUrl(null);
    setStatusMessage('Iniciando generación de video (esto puede tardar unos minutos)...');

    try {
      const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || '';
      const ai = new GoogleGenAI({ apiKey });
      
      const finalPrompt = `Music video titled "${videoTitle}". ${visualPrompt}`;

      let operation = await ai.models.generateVideos({
        model: 'veo-3.1-fast-generate-preview',
        prompt: finalPrompt,
        config: {
          numberOfVideos: 1,
          resolution: '1080p',
          aspectRatio: '16:9'
        }
      });

      // Polling
      while (!operation.done) {
        setStatusMessage('El video se está procesando... Ten paciencia, estamos creando algo increíble.');
        await new Promise(resolve => setTimeout(resolve, 10000));
        operation = await ai.operations.getVideosOperation({ operation: operation });
      }

      const downloadLink = operation.response?.generatedVideos?.[0]?.video?.uri;
      if (downloadLink) {
        const apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || '';
        const response = await fetch(downloadLink, {
          method: 'GET',
          headers: {
            'x-goog-api-key': apiKey,
          },
        });
        
        if (!response.ok) throw new Error('Error al descargar el video');
        
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        setVideoUrl(url);
      } else {
        throw new Error('No se recibió el enlace de descarga');
      }
    } catch (err: any) {
      console.error("Error generating video:", err);
      if (err.message?.includes("Requested entity was not found")) {
        setError("Error de autenticación. Por favor, selecciona tu clave API de nuevo.");
        setHasKey(false);
      } else {
        setError("Hubo un problema al generar el video. Por favor, intenta más tarde.");
      }
    } finally {
      setIsGeneratingVideo(false);
      setStatusMessage('');
    }
  };

  if (hasKey === null) return null;

  if (!hasKey) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] text-white flex flex-col items-center justify-center p-6 font-sans">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full text-center space-y-8"
        >
          <div className="flex justify-center">
            <div className="w-20 h-20 bg-emerald-500/10 rounded-full flex items-center justify-center border border-emerald-500/20">
              <Key className="w-10 h-10 text-emerald-500" />
            </div>
          </div>
          <div className="space-y-4">
            <h1 className="text-4xl font-bold tracking-tight">LyricVideo AI</h1>
            <p className="text-zinc-400 text-lg">
              Para comenzar a crear videos cinematográficos, necesitas conectar tu clave de API de Google Cloud (con facturación habilitada).
            </p>
          </div>
          <button
            onClick={handleSelectKey}
            className="w-full bg-white text-black font-semibold py-4 rounded-2xl hover:bg-zinc-200 transition-colors flex items-center justify-center gap-2 text-lg shadow-xl shadow-white/5"
          >
            Conectar Clave API
            <ChevronRight className="w-5 h-5" />
          </button>
          <p className="text-xs text-zinc-500">
            Asegúrate de tener un proyecto con facturación activa en <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" className="underline hover:text-zinc-300">Google AI Studio</a>.
          </p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-white selection:bg-emerald-500/30">
      {/* Background Atmosphere */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none opacity-40">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-emerald-900/20 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-900/20 blur-[120px] rounded-full" />
      </div>

      <header className="relative z-10 border-b border-white/5 backdrop-blur-md bg-black/20 sticky top-0">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Music className="w-6 h-6 text-black" />
            </div>
            <span className="text-xl font-bold tracking-tight">LyricVideo AI</span>
          </div>
          <div className="flex items-center gap-4">
            <button 
              onClick={() => { 
                setLyrics(''); 
                setVisualPrompt(''); 
                setVideoUrl(null); 
                setAudioFile(null);
                setAudioBase64(null);
                setAudioUrl(null);
                setVideoTitle('');
              }}
              className="text-zinc-400 hover:text-white transition-colors text-sm font-medium flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Reiniciar
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-2 gap-12">
        {/* Left Column: Input */}
        <div className="space-y-8">
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-emerald-500 mb-2">
              <Music className="w-5 h-5" />
              <h2 className="text-sm font-semibold uppercase tracking-widest">Paso 1: La Música</h2>
            </div>
            <h3 className="text-3xl font-bold">Sube tu canción</h3>
            <p className="text-zinc-400">Sube el archivo de audio para que la IA pueda analizar el ritmo y sugerir cortes inteligentes.</p>
            
            <div className="flex flex-col gap-4">
              <label className={cn(
                "relative flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-2xl cursor-pointer transition-all",
                audioFile 
                  ? "bg-emerald-500/5 border-emerald-500/30" 
                  : "bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/20"
              )}>
                <div className="flex flex-col items-center justify-center pt-5 pb-6">
                  {audioFile ? (
                    <>
                      <Music className="w-8 h-8 text-emerald-500 mb-2" />
                      <p className="text-sm text-emerald-400 font-medium">{audioFile.name}</p>
                      <p className="text-xs text-zinc-500 mt-1">Archivo listo para análisis</p>
                    </>
                  ) : (
                    <>
                      <Music className="w-8 h-8 text-zinc-500 mb-2" />
                      <p className="text-sm text-zinc-400">Haz clic para subir o arrastra un archivo</p>
                      <p className="text-xs text-zinc-600 mt-1">MP3, WAV o M4A (Máx. 20MB)</p>
                    </>
                  )}
                </div>
                <input 
                  type="file" 
                  className="hidden" 
                  accept="audio/*" 
                  onChange={handleAudioChange} 
                />
              </label>

              {audioUrl && (
                <div className="bg-white/5 border border-white/10 rounded-xl p-4">
                  <audio src={audioUrl} controls className="w-full h-10" />
                </div>
              )}
            </div>
          </section>

          <section className="space-y-4">
            <div className="flex items-center gap-2 text-emerald-500 mb-2">
              <Sparkles className="w-5 h-5" />
              <h2 className="text-sm font-semibold uppercase tracking-widest">Paso 2: La Letra</h2>
            </div>
            <h3 className="text-3xl font-bold">¿Qué historia cuenta tu canción?</h3>
            <p className="text-zinc-400">Pega la letra de la canción para complementar el análisis del audio.</p>
            
            <div className="relative group">
              <textarea
                value={lyrics}
                onChange={(e) => setLyrics(e.target.value)}
                placeholder="Pega aquí la letra de la canción..."
                className="w-full h-64 bg-white/5 border border-white/10 rounded-2xl p-6 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500/50 transition-all resize-none text-zinc-200 placeholder:text-zinc-600"
              />
              <div className="absolute bottom-4 right-4">
                <button
                  onClick={generateVisualPrompt}
                  disabled={(!lyrics.trim() && !audioBase64) || isGeneratingPrompt || isGeneratingVideo}
                  className={cn(
                    "px-6 py-3 rounded-xl font-semibold flex items-center gap-2 transition-all",
                    (lyrics.trim() || audioBase64) && !isGeneratingPrompt && !isGeneratingVideo
                      ? "bg-emerald-500 text-black hover:bg-emerald-400 shadow-lg shadow-emerald-500/20"
                      : "bg-white/5 text-zinc-500 cursor-not-allowed"
                  )}
                >
                  {isGeneratingPrompt ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Analizando...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5" />
                      Generar Concepto Inteligente
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>

          <AnimatePresence>
            {visualPrompt && (
              <motion.section
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="space-y-4"
              >
                <div className="flex items-center gap-2 text-blue-400 mb-2">
                  <Video className="w-5 h-5" />
                  <h2 className="text-sm font-semibold uppercase tracking-widest">Paso 3: El Concepto Visual</h2>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-2xl p-6 space-y-6">
                  <p className="text-zinc-300 italic leading-relaxed">
                    "{visualPrompt}"
                  </p>
                  
                  <div className="space-y-3">
                    <label htmlFor="videoTitle" className="text-sm font-medium text-zinc-400">Título del Video</label>
                    <input
                      id="videoTitle"
                      type="text"
                      value={videoTitle}
                      onChange={(e) => setVideoTitle(e.target.value)}
                      placeholder="Ej: Noche Estrellada en la Ciudad"
                      className="w-full bg-white/5 border border-white/10 rounded-lg p-3 focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all text-zinc-200 placeholder:text-zinc-600"
                    />
                  </div>

                  <button
                    onClick={generateVideo}
                    disabled={isGeneratingVideo || !videoTitle.trim()}
                    className={cn(
                      "w-full py-4 rounded-xl font-bold flex items-center justify-center gap-2 transition-all",
                      !isGeneratingVideo && videoTitle.trim()
                        ? "bg-white text-black hover:bg-zinc-200 shadow-xl shadow-white/5"
                        : "bg-white/10 text-zinc-500 cursor-not-allowed"
                    )}
                  >
                    {isGeneratingVideo ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        Generando Video...
                      </>
                    ) : (
                      <>
                        <Play className="w-5 h-5 fill-current" />
                        Crear Video Musical
                      </>
                    )}
                  </button>
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>

        {/* Right Column: Output */}
        <div className="lg:sticky lg:top-32 h-fit space-y-4">
          {videoUrl && videoTitle && (
            <div className="px-2">
              <h3 className="text-2xl font-bold tracking-tight">{videoTitle}</h3>
              <p className="text-zinc-400">Tu video musical generado por IA.</p>
            </div>
          )}
          <div className="aspect-video bg-white/5 border border-white/10 rounded-3xl overflow-hidden relative flex flex-col items-center justify-center group">
            {videoUrl ? (
              <video 
                src={videoUrl} 
                controls 
                autoPlay 
                loop 
                className="w-full h-full object-cover"
              />
            ) : isGeneratingVideo ? (
              <div className="text-center space-y-6 p-8">
                <div className="relative">
                  <div className="w-24 h-24 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin mx-auto" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <Video className="w-8 h-8 text-emerald-500 animate-pulse" />
                  </div>
                </div>
                <div className="space-y-2">
                  <h4 className="text-xl font-semibold">Tu video está en camino</h4>
                  <p className="text-zinc-500 text-sm max-w-xs mx-auto">
                    {statusMessage || "Estamos procesando los fotogramas cinematográficos..."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="text-center space-y-4 p-8">
                <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mx-auto border border-white/5">
                  <Video className="w-10 h-10 text-zinc-700" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-zinc-400 font-medium">Vista Previa del Video</h4>
                  <p className="text-zinc-600 text-sm">El video generado aparecerá aquí.</p>
                </div>
              </div>
            )}

            {error && (
              <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="absolute inset-x-4 bottom-4 bg-red-500/10 border border-red-500/20 backdrop-blur-md p-4 rounded-2xl flex items-start gap-3"
              >
                <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-red-200">Algo salió mal</p>
                  <p className="text-xs text-red-400/80">{error}</p>
                </div>
              </motion.div>
            )}
          </div>

          <div className="mt-8 grid grid-cols-2 gap-4">
            <div className="bg-white/5 border border-white/10 p-6 rounded-2xl space-y-2">
              <p className="text-xs text-zinc-500 uppercase tracking-widest font-bold">Calidad</p>
              <p className="text-lg font-semibold">1080p HD</p>
            </div>
            <div className="bg-white/5 border border-white/10 p-6 rounded-2xl space-y-2">
              <p className="text-xs text-zinc-500 uppercase tracking-widest font-bold">Formato</p>
              <p className="text-lg font-semibold">16:9 Cine</p>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 max-w-7xl mx-auto px-6 py-12 border-t border-white/5 text-center">
        <p className="text-zinc-600 text-sm">
          Potenciado por Gemini 3 & Veo AI • Creado para amantes de la música
        </p>
      </footer>
    </div>
  );
}
