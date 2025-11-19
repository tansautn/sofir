
import React, { useState, useEffect, useRef } from 'react';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { LiveTranscriber } from './components/LiveTranscriber';
import { SettingsDialog } from './components/SettingsDialog';
import { FloatingTextarea } from './components/FloatingTextarea';
import AnimatedSOFIR, { GithubIcon, SettingsIcon, MiniModeIcon, RestoreIcon } from './components/Icons';
import { openExternal, isTauri } from './utils/tauri';
import { loadSettings, toggleMainWindow } from './utils/settings';
import { AppSettings, DEFAULT_SETTINGS } from './types/settings';

const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [floatingText, setFloatingText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const transcriberRef = useRef<any>(null);

  // Load settings on mount
  useEffect(() => {
    if (!isTauri()) return;

    const initSettings = async () => {
      const loadedSettings = await loadSettings();
      setSettings(loadedSettings);
    };

    initSettings();
  }, []);

  // Listen for hotkey events and tray events
  useEffect(() => {
    if (!isTauri()) return;

    let unlistenHotkey: UnlistenFn | null = null;
    let unlistenShowSettings: UnlistenFn | null = null;

    const setupListeners = async () => {
      // Listen for hotkey events
      unlistenHotkey = await listen<string>('hotkey-pressed', (event) => {
        const hotkeyId = event.payload;
        console.log('Hotkey pressed:', hotkeyId);

        switch (hotkeyId) {
          case 'start-stop':
            transcriberRef.current?.handleStartStop();
            break;
          case 'correct':
            transcriberRef.current?.handleCorrect();
            break;
          case 'ai-correct':
            transcriberRef.current?.handleAiCorrect();
            break;
          case 'discard':
            transcriberRef.current?.handleDiscard();
            break;
          case 'show-main':
            toggleMainWindow();
            break;
        }
      });

      // Listen for show settings event from tray
      unlistenShowSettings = await listen('show-settings', () => {
        setIsSettingsOpen(true);
      });
    };

    setupListeners();

    return () => {
      if (unlistenHotkey) unlistenHotkey();
      if (unlistenShowSettings) unlistenShowSettings();
    };
  }, []);

  const handleGithubClick = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    await openExternal('https://github.com/tansautn/sofir');
  };

  const handleOpenSettings = () => {
    setIsSettingsOpen(true);
  };

  const handleToggleMiniMode = async () => {
    if (!isTauri()) return;
    
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const newMiniMode = !settings.miniMode;
      
      // Update settings
      const newSettings = { ...settings, miniMode: newMiniMode };
      setSettings(newSettings);
      
      // Save and apply
      const { saveSettings } = await import('./utils/settings');
      await saveSettings(newSettings);
      await invoke('set_mini_mode', { enabled: newMiniMode });
    } catch (error) {
      console.error('Failed to toggle mini-mode:', error);
    }
  };

  const handleStartStopFromFloating = () => {
    if (transcriberRef.current) {
      transcriberRef.current.handleStartStop();
    }
  };

  const handleRestoreMiniMode = async () => {
    if (!isTauri()) return;
    await handleToggleMiniMode(); // This will exit mini-mode
  };

  // Determine if we should show floating textarea
  const showFloatingTextarea =
    isTauri() &&
    !settings.autoSaveNewScripts &&
    settings.floatingTextarea.enabled;

  return (
    <>
      {/* Hide main content when in mini-mode */}
      {!settings.miniMode && (
        <div className="min-h-screen bg-gray-900 text-gray-100 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-4xl mx-auto flex flex-col items-center">
            <header className="text-center mb-8">
              <h1 className="text-4xl md:text-5xl font-bold text-white tracking-tight">
              <AnimatedSOFIR/>
              </h1>
              <p className="mt-4 text-lg text-gray-300">Gun: Zuko®</p>
              <p className={'text-sm text-gray-600'}>
                Bullets: Gemini 2.5 Flash Native Audio
              </p>
              {isTauri() && (
                <div className="mt-4 flex gap-2">
                  <button
                    onClick={handleOpenSettings}
                    className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-gray-300 rounded-md text-sm flex items-center gap-2"
                  >
                    <SettingsIcon />
                    Settings
                  </button>
                  <button
                    onClick={handleToggleMiniMode}
                    className="px-4 py-2 bg-blue-700 hover:bg-blue-600 text-gray-300 rounded-md text-sm flex items-center gap-2"
                  >
                    {settings.miniMode ? (
                      <>
                        <RestoreIcon />
                        Exit Mini-Mode
                      </>
                    ) : (
                      <>
                        <MiniModeIcon />
                        Mini-Mode
                      </>
                    )}
                  </button>
                </div>
              )}
            </header>

            <main className="w-full">
              <LiveTranscriber
                ref={transcriberRef}
                settings={settings}
                onTextChange={setFloatingText}
                onRecordingStateChange={setIsRecording}
              />
            </main>

            <footer className="mt-12 text-center text-gray-500">
              <p>
                Start speaking to see your words transcribed in real-time. The
                transcription will update as you talk.
              </p>
              <a
                href="https://github.com/tansautn/sofir"
                onClick={handleGithubClick}
                className="inline-flex items-center gap-2 mt-4 hover:text-white transition-colors cursor-pointer"
              >
                <GithubIcon />
                View on GitHub
              </a>
            </footer>
          </div>
        </div>
      )}

      {/* Mini-mode: Only show floating window with transparent/minimal background */}
      {settings.miniMode && (
        <div className="min-h-screen bg-transparent">
          {/* Invisible container for mini-mode */}
        </div>
      )}

      {/* Settings Dialog */}
      <SettingsDialog
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onSettingsChange={setSettings}
      />

      {/* Floating Textarea (only in headless mode with auto-save OFF) */}
      {showFloatingTextarea && (
        <FloatingTextarea
          value={floatingText}
          onChange={setFloatingText}
          settings={settings}
          isRecording={isRecording}
          onStartStop={handleStartStopFromFloating}
          onRestoreMiniMode={handleRestoreMiniMode}
        />
      )}
    </>
  );
};

export default App;