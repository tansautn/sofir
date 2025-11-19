// noinspection JSUnusedLocalSymbols

import { useState, useRef, useCallback, useEffect, forwardRef, useImperativeHandle } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from "@google/genai";
import { createBlob, createWavBlob } from '../utils/audio';
import { 
    MicrophoneIcon, StopIcon, MutedMicrophoneIcon,
    CopyIcon, DeleteIcon, EditIcon, SaveIcon, WandIcon, DownloadIcon
} from './Icons';
import {
    isTauri,
    saveTranscriptNative,
    loadTranscriptNative,
    showNativeNotification,
    saveToAppData,
    loadFromAppData,
} from '../utils/tauri';
import { updateTrayState } from '../utils/settings';
import { AppSettings } from '../types/settings';

type TranscriptionState = 'idle' | 'recording' | 'loading' | 'error';
interface ErrorState {
  title: string;
  message: string;
  suggestion?: string;
  details?: string;
}

interface Session {
  sendRealtimeInput: (input: { media: { data: string; mimeType: string; } }) => void;
  close: () => void;
}

interface SavedTranscript {
    id: string;
    text: string;
    createdAt: string;
}

interface LiveTranscriberProps {
  settings: AppSettings;
  onTextChange?: (text: string) => void;
  onRecordingStateChange?: (isRecording: boolean) => void;
}

export interface LiveTranscriberHandle {
  handleStartStop: () => void;
  handleCorrect: () => void;
  handleAiCorrect: () => void;
  handleDiscard: () => void;
}

export const LiveTranscriber = forwardRef<LiveTranscriberHandle, LiveTranscriberProps>(({
  settings,
  onTextChange,
  onRecordingStateChange,
}, ref) => {
  const [transcriptionState, setTranscriptionState] = useState<TranscriptionState>('idle');
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const [error, setError] = useState<ErrorState | null>(null);
  const [bytesSent, setBytesSent] = useState(0);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // New state for transcript management
  const [currentTranscript, setCurrentTranscript] = useState('');
  const [savedTranscripts, setSavedTranscripts] = useState<SavedTranscript[]>([]);
  const [editingTranscriptId, setEditingTranscriptId] = useState<string | null>(null);
  const [isAiCorrecting, setIsAiCorrecting] = useState(false);


  const sessionPromiseRef = useRef<Promise<Session> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const recordedChunksRef = useRef<Float32Array[]>([]);
  const sessionTranscribedTxtRef = useRef<string>('');
  const interimTranscriptRef = useRef<string>('');
  const isMutedRef = useRef(isMuted);

  // Load saved transcripts from storage on initial render
  useEffect(() => {
    const loadTranscripts = async () => {
      try {
        let storedTranscripts: string | null = null;
        
        if (isTauri()) {
          // Use Tauri's file system
          storedTranscripts = await loadFromAppData('sofir_transcripts.json');
        } else {
          // Fallback to localStorage
          storedTranscripts = localStorage.getItem('sofir_transcripts');
        }
        
        if (storedTranscripts) {
          setSavedTranscripts(JSON.parse(storedTranscripts));
        }
      } catch (e) {
        console.error("Failed to parse transcripts from storage", e);
      }
    };
    
    loadTranscripts();
  }, []);

  // Notify parent of recording state changes
  useEffect(() => {
    if (onRecordingStateChange) {
      onRecordingStateChange(transcriptionState === 'recording');
    }
  }, [transcriptionState, onRecordingStateChange]);

  // Persist transcripts to storage whenever they change
  useEffect(() => {
    const saveTranscripts = async () => {
      const data = JSON.stringify(savedTranscripts);
      
      if (isTauri()) {
        // Use Tauri's file system
        await saveToAppData('sofir_transcripts.json', data);
      } else {
        // Fallback to localStorage
        localStorage.setItem('sofir_transcripts', data);
      }
    };
    
    saveTranscripts();
  }, [savedTranscripts]);


  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  // Update tray state when transcription state changes
  useEffect(() => {
    if (!isTauri()) return;
    
    const updateTray = async () => {
      if (transcriptionState === 'recording') {
        await updateTrayState('transcripting');
      } else if (transcriptionState === 'error') {
        await updateTrayState('error');
      } else {
        await updateTrayState('idle');
      }
    };
    
    updateTray();
  }, [transcriptionState]);

  // Notify parent of text changes for floating textarea
  useEffect(() => {
    if (onTextChange) {
      onTextChange(currentTranscript);
    }
  }, [currentTranscript, onTextChange]);

  useEffect(() => {
    // Cleanup the object URL to avoid memory leaks
    return () => {
      if (recordedAudioUrl) {
        URL.revokeObjectURL(recordedAudioUrl);
      }
    };
  }, [recordedAudioUrl]);

  const drawWaveform = useCallback((data: Float32Array) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = '#60a5fa'; // A nice blue color
    ctx.lineWidth = 2;
    ctx.beginPath();
    const sliceWidth = width * 1.0 / data.length;
    let x = 0;
    for (let i = 0; i < data.length; i++) {
        const v = data[i] * height / 2;
        const y = height / 2 + v;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += sliceWidth;
    }
    ctx.lineTo(canvas.width, canvas.height / 2);
    ctx.stroke();
  }, []);

  const stopTranscription = useCallback(async () => {
    setTranscriptionState('loading');
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.disconnect();
      scriptProcessorRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      await audioContextRef.current.close();
    }
    if (sessionPromiseRef.current) {
      const session = await sessionPromiseRef.current;
      session.close();
      sessionPromiseRef.current = null;
    }

    if (recordedChunksRef.current.length > 0 && audioContextRef.current) {
      const totalLength = recordedChunksRef.current.reduce((acc, val) => acc + val.length, 0);
      const concatenated = new Float32Array(totalLength);
      let offset = 0;
      for (const chunk of recordedChunksRef.current) {
        concatenated.set(chunk, offset);
        offset += chunk.length;
      }
      const wavBlob = createWavBlob(concatenated, audioContextRef.current.sampleRate);
      const url = URL.createObjectURL(wavBlob);
      setRecordedAudioUrl(url);
    }
    
    // Finalize transcript
    setCurrentTranscript(sessionTranscribedTxtRef.current);
    setInterimTranscript('');
    setTranscriptionState('idle');
    setIsMuted(false);
    
    // Show notification when transcription completes
    if (sessionTranscribedTxtRef.current.trim()) {
      await showNativeNotification('Transcription Complete', 'Your audio has been transcribed successfully');
    }
  }, []);

  useEffect(() => {
    return () => {
      if (sessionPromiseRef.current) {
        stopTranscription();
      }
    };
  }, [stopTranscription]);
  function hasSpaceBetween(a: any, b: any): boolean {
      if(typeof a !== 'string' || typeof b !== 'string') {
          throw new TypeError('Params to check `hasSpaceBetween`. Both must be string');
      }
      return a.endsWith(' ') || b.startsWith(' ');
  }
  const appendToCurrentTranscript = (txt: string | null | undefined) => {
      if(!hasSpaceBetween(sessionTranscribedTxtRef.current, txt)){
          sessionTranscribedTxtRef.current = `${sessionTranscribedTxtRef.current} `;
      }
      const newText = `${sessionTranscribedTxtRef.current}${txt}`;
      sessionTranscribedTxtRef.current = newText;
      setCurrentTranscript(newText);
      return newText;
  };
  const startTranscription = async () => {
    setTranscriptionState('loading');
    setError(null);
    setCurrentTranscript('');
    setInterimTranscript('');
    setBytesSent(0);
    setEditingTranscriptId(null);
    sessionTranscribedTxtRef.current = '';
    interimTranscriptRef.current = '';
    recordedChunksRef.current = [];
    if (recordedAudioUrl) {
        URL.revokeObjectURL(recordedAudioUrl);
        setRecordedAudioUrl(null);
    }
    
    if (!process.env.API_KEY) {
        setError({ title: "Configuration Error", message: "The Gemini API key has not been provided.", suggestion: "This application cannot function without a valid API key."});
        setTranscriptionState('error');
        return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
        setError({ title: "Unsupported Browser", message: "Your browser does not support the necessary features for audio recording.", suggestion: "Please use a modern browser like Google Chrome or Mozilla Firefox on a secure (HTTPS) connection."});
        setTranscriptionState('error');
        return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      const source = audioContextRef.current.createMediaStreamSource(stream);
      scriptProcessorRef.current = audioContextRef.current.createScriptProcessor(4096, 1, 1);
      
      scriptProcessorRef.current.onaudioprocess = (audioProcessingEvent) => {
        const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
        drawWaveform(inputData);
        recordedChunksRef.current.push(inputData.slice()); // Store for playback
        
        if (isMutedRef.current) return;
        
        const pcmBlob = createBlob(inputData, audioProcessingEvent.inputBuffer.sampleRate);
        setBytesSent(prev => prev + pcmBlob.data.length);

        sessionPromiseRef.current?.then((session) => {
            session.sendRealtimeInput({ media: pcmBlob });
        });
      };
      
      source.connect(scriptProcessorRef.current);
      scriptProcessorRef.current.connect(audioContextRef.current.destination);
      
      // @ts-ignore
      sessionPromiseRef.current = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-09-2025',
        callbacks: {
            onopen: () => setTranscriptionState('recording'),
            onmessage: (message: LiveServerMessage) => {
                console.log(message);
                if (message.serverContent?.inputTranscription) {
                  const interimText = message.serverContent.inputTranscription.text;
                  if (typeof interimText === "string") {
                    interimTranscriptRef.current = interimText;
                    setInterimTranscript(interimText);
                    appendToCurrentTranscript(interimText);
                  }
                }
                if (message.serverContent?.turnComplete) {
                    appendToCurrentTranscript("\n");
                    /*stableTranscriptRef.current = (stableTranscriptRef.current + interimTranscriptRef.current + ' ').trimStart();
                    interimTranscriptRef.current = '';
                    console.warn(stableTranscriptRef.current, sessionTranscribedTxt.current);
                    setCurrentTranscript(stableTranscriptRef.current);
                    setInterimTranscript('');*/
                }
            },
            onerror: (e: ErrorEvent) => {
                setError({ title: "API Connection Error", message: `An error occurred: ${e.message}`, suggestion: "Please check your network and API key.", details: `Error Event: ${JSON.stringify(e, null, 2)}`});
                stopTranscription();
            },
            onclose: (_e: CloseEvent) => {},
        },
        config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
        },
      });

    } catch (err) {
        const details = err instanceof Error ? `Error Name: ${err.name}\n\nStack Trace:\n${err.stack}` : JSON.stringify(err, null, 2);
        let errorState: ErrorState = { title: 'An Unknown Error Occurred', message: err instanceof Error ? err.message : 'An unexpected error happened.', suggestion: 'Please try again.', details: details };
        if (err instanceof Error) {
            if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
                errorState = { title: "Microphone Access Denied", message: "Microphone access is required.", suggestion: "Please allow microphone access in your browser's settings." };
            } else if (err.name === 'NotFoundError') {
                errorState = { title: "No Microphone Found", message: "No audio input device could be found.", suggestion: "Please connect a microphone and refresh." };
            }
        }
        setError(errorState);
        setTranscriptionState('error');
        await stopTranscription();
    }
  };

  const handleToggleTranscription = () => {
    if (transcriptionState === 'recording') stopTranscription();
    else startTranscription();
  };
  const handleToggleMute = () => setIsMuted(prev => !prev);

  // Expose methods via ref for hotkeys
  useImperativeHandle(ref, () => ({
    handleStartStop: handleToggleTranscription,
    handleCorrect: handleQuickCorrect,
    handleAiCorrect: handleCorrectWithAI,
    handleDiscard,
  }));
  
  // Handlers for new actions
  const handleSave = useCallback(() => {
    if (!currentTranscript.trim()) return;
    if (editingTranscriptId) {
        setSavedTranscripts(prev => prev.map(t => t.id === editingTranscriptId ? { ...t, text: currentTranscript } : t));
    } else {
        const newTranscript: SavedTranscript = {
            id: Date.now().toString(),
            text: currentTranscript,
            createdAt: new Date().toISOString(),
        };
        setSavedTranscripts(prev => [newTranscript, ...prev]);
    }
    setCurrentTranscript('');
    sessionTranscribedTxtRef.current = '';
    setEditingTranscriptId(null);
  }, [currentTranscript, editingTranscriptId]);

  // Auto-save when settings.autoSaveNewScripts is enabled
  useEffect(() => {
    if (!settings.autoSaveNewScripts) return;
    if (!currentTranscript.trim()) return;
    if (transcriptionState === 'recording') return;
    
    // Auto-save after session stop
    const timer = setTimeout(() => {
      handleSave();
    }, 1000);
    
    return () => clearTimeout(timer);
  }, [currentTranscript, transcriptionState, settings.autoSaveNewScripts, handleSave]);
  
  const handleDiscard = () => {
    if (editingTranscriptId) {
        setSavedTranscripts(prev => prev.filter(t => t.id !== editingTranscriptId));
    }
    setCurrentTranscript('');
    sessionTranscribedTxtRef.current = '';
    setEditingTranscriptId(null);
  };

  const handleCopy = async (textToCopy: string) => {
    try {
      await navigator.clipboard.writeText(textToCopy);
      await showNativeNotification('Copied', 'Text copied to clipboard');
    } catch (error) {
      console.error('Failed to copy text:', error);
    }
  };

  const handleDownload = async (textToDownload: string) => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `transcript_${timestamp}.txt`;
    const result = await saveTranscriptNative(textToDownload, filename);
    
    if (result) {
      await showNativeNotification('Saved', `Transcript saved to ${result}`);
    }
  };

  const handleLoadTranscript = async () => {
    const result = await loadTranscriptNative();
    if (result) {
      setCurrentTranscript(result.content);
      sessionTranscribedTxtRef.current = result.content;
      await showNativeNotification('Loaded', `Loaded transcript from ${result.filename}`);
    }
  };

  const handleQuickCorrect = () => {
    const corrected = currentTranscript.split(' ').filter(word => word.length > 1).join(' ');
    setCurrentTranscript(corrected);
    if (!editingTranscriptId) {
        sessionTranscribedTxtRef.current = corrected;
    }
  };

  const handleCorrectWithAI = async () => {
    if (!currentTranscript.trim() || !process.env.API_KEY) return;
    setIsAiCorrecting(true);
    try {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: `Correct the following text for grammar, spelling, and punctuation. Only return the corrected text, without any introductory phrases:\n\n"${currentTranscript}"`
        });
        if(response.text){
          const corrected = response.text.trim();
          setCurrentTranscript(corrected);
          if (!editingTranscriptId) {
            sessionTranscribedTxtRef.current = corrected;
          }
        }else{
          setError({title: "AI Correction Failed", message: 'API error: backend does not normally response.'})
        }
    } catch (e) {
        const errorMsg = e instanceof Error ? e.message : "Unknown error";
        setError({ title: "AI Correction Failed", message: errorMsg });
    } finally {
        setIsAiCorrecting(false);
    }
  };

  const handleEditItem = (transcript: SavedTranscript) => {
    setCurrentTranscript(transcript.text);
    setEditingTranscriptId(transcript.id);
    sessionTranscribedTxtRef.current = transcript.text;
  };

  const handleDeleteItem = (id: string) => {
    setSavedTranscripts(prev => prev.filter(t => t.id !== id));
  };


  return (
    <div className="bg-gray-800 rounded-lg shadow-xl p-6 w-full max-w-4xl mx-auto flex flex-col">
        {/* START of Replacement */}
        <div className="w-full bg-gray-900 rounded-md border border-gray-700 flex flex-col">
            {/* Head */}
            <div className="h-12 px-4 flex items-center border-b border-gray-700">
                <p className="text-gray-400 truncate">{interimTranscript || (transcriptionState === 'recording' ? 'Listening...' : '...')}</p>
            </div>
            {/* Body */}
            <textarea
                value={currentTranscript}
                onChange={(e) => {
                    if(transcriptionState === 'recording') {
                        return;
                    }
                    setCurrentTranscript(e.target.value);
                    if (!editingTranscriptId) {
                        sessionTranscribedTxtRef.current = e.target.value;
                    }
                }}
                readOnly={transcriptionState === 'recording'}
                placeholder={transcriptionState === 'recording' ? "Recording... full transcript will appear here." : "Start recording or edit a saved transcript."}
                className="w-full h-48 md:h-64 bg-transparent p-4 text-gray-100 resize-none focus:outline-none placeholder-gray-500"
                aria-label="Full transcript"
            />
            {/* Bottom Actions */}
            {transcriptionState === 'idle' && currentTranscript.trim() && (
                 <div className="p-2 border-t border-gray-700 bg-gray-900/50 flex flex-wrap items-center gap-2">
                    <button onClick={handleSave} className="action-button bg-blue-600 hover:bg-blue-500"><SaveIcon /> {editingTranscriptId ? 'Update' : 'Save'}</button>
                    <button onClick={() => handleDownload(currentTranscript)} className="action-button"><DownloadIcon /> Download</button>
                    <button onClick={() => handleCopy(currentTranscript)} className="action-button"><CopyIcon /> Copy</button>
                    <button onClick={handleQuickCorrect} className="action-button"><WandIcon /> Quick Correct</button>
                    <button onClick={handleCorrectWithAI} className="action-button" disabled={isAiCorrecting}><WandIcon /> {isAiCorrecting ? 'Correcting...' : 'Correct with AI'}</button>
                    <button onClick={handleDiscard} className="action-button bg-red-600 hover:bg-red-500 ml-auto"><DeleteIcon /> {editingTranscriptId ? 'Delete' : 'Discard'}</button>
                 </div>
            )}
            {transcriptionState === 'idle' && !currentTranscript.trim() && (
                 <div className="p-2 border-t border-gray-700 bg-gray-900/50 flex items-center">
                    <button onClick={handleLoadTranscript} className="action-button"><DownloadIcon /> Load Transcript</button>
                 </div>
            )}
        </div>

        {/* Saved Transcripts List */}
        {savedTranscripts.length > 0 && (
            <div className="mt-6">
                <h3 className="text-lg font-semibold text-gray-300 mb-2">Saved Transcripts</h3>
                <ul className="space-y-2 max-h-60 overflow-y-auto pr-2">
                    {savedTranscripts.map(t => (
                        <li key={t.id} className="bg-gray-700/50 p-3 rounded-md flex items-center justify-between gap-2">
                            <p className="text-gray-200 truncate flex-1">{t.text}</p>
                            <div className="flex items-center gap-2 flex-shrink-0">
                                <button onClick={() => handleEditItem(t)} disabled={transcriptionState === 'recording'} className="icon-button" aria-label="Edit"><EditIcon /></button>
                                <button onClick={() => handleDownload(t.text)} className="icon-button" aria-label="Download"><DownloadIcon /></button>
                                <button onClick={() => handleCopy(t.text)} className="icon-button" aria-label="Copy"><CopyIcon /></button>
                                <button onClick={() => handleDeleteItem(t.id)} className="icon-button text-red-400 hover:bg-red-500/20" aria-label="Delete"><DeleteIcon /></button>
                            </div>
                        </li>
                    ))}
                </ul>
            </div>
        )}
        {/* END of Replacement */}
        
        <div className="mt-4 w-full h-16 bg-gray-900 rounded-md border border-gray-700">
            <canvas ref={canvasRef} className="w-full h-full" />
        </div>
        
        {recordedAudioUrl && (
            <div className="mt-4">
                <label htmlFor="audio-playback" className="text-sm text-gray-400 block mb-2">Listen to your recording:</label>
                <audio id="audio-playback" controls src={recordedAudioUrl} className="w-full"></audio>
            </div>
        )}

        {error && (
            <div className="mt-4 text-red-300 bg-red-900/50 p-4 rounded-md border border-red-700">
                <h3 className="font-bold text-red-200">{error.title}</h3>
                <p className="mt-1 text-sm">{error.message}</p>
                {error.suggestion && <p className="mt-2 text-xs text-red-400">{error.suggestion}</p>}
                {error.details && (
                    <pre className="mt-4 bg-gray-950 p-3 rounded-md text-xs text-gray-400 overflow-auto max-h-40 font-mono">
                        <code>
                            {error.details}
                        </code>
                    </pre>
                )}
            </div>
        )}

        <div className="mt-6 flex flex-col sm:flex-row items-center justify-between">
            <div className="flex items-center gap-4 order-2 sm:order-1 mt-4 sm:mt-0">
                {transcriptionState === 'recording' && (
                    <>
                        <div className="flex items-center gap-2">
                            <span className="relative flex h-3 w-3">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                            </span>
                            <span className="text-gray-300">Recording...</span>
                        </div>
                        
                        <button 
                            onClick={handleToggleMute}
                            className="p-2 rounded-full text-gray-300 hover:bg-gray-700 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-900 focus:ring-blue-500"
                            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                        >
                            {isMuted ? <MutedMicrophoneIcon /> : <MicrophoneIcon />}
                        </button>
                        
                        <span className="text-gray-400 text-sm">({(bytesSent / 1024).toFixed(1)} KB sent)</span>
                    </>
                )}
                 {transcriptionState === 'loading' && (
                    <span className="text-gray-300">Loading...</span>
                 )}
                 {(transcriptionState === 'idle' || transcriptionState === 'error') && (
                    <span className="text-gray-400">Click the button to start transcribing.</span>
                 )}
            </div>

            <button 
                onClick={handleToggleTranscription}
                disabled={transcriptionState === 'loading'}
                className={`order-1 sm:order-2 w-full sm:w-auto px-6 py-3 rounded-full text-lg font-semibold flex items-center justify-center gap-2 transition-all duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-gray-900
                ${transcriptionState === 'recording' 
                    ? 'bg-red-600 hover:bg-red-700 text-white focus:ring-red-500' 
                    : 'bg-blue-600 hover:bg-blue-700 text-white focus:ring-blue-500'
                }
                ${transcriptionState === 'loading' ? 'opacity-50 cursor-not-allowed' : ''}
                `}
                aria-label={transcriptionState === 'recording' ? 'Stop transcription' : 'Start transcription'}
            >
                {transcriptionState === 'recording' ? (
                    <>
                        <StopIcon />
                        Stop Transcription
                    </>
                ) : (
                    <>
                        <MicrophoneIcon />
                        Start Transcription
                    </>
                )}
            </button>
        </div>
    </div>
  );
});