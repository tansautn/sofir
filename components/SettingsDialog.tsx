import React, { useState, useEffect } from 'react';
import { AppSettings, DEFAULT_SETTINGS } from '../types/settings';
import { saveSettings, registerHotkey } from '../utils/settings';
import { showNativeNotification, getAppDataDirectory } from '../utils/tauri';
import { getOS, getModifierKeyName } from '../utils/platform';
import { invoke } from '@tauri-apps/api/core';
import { TrashIcon } from './Icons';

interface SettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSettingsChange: (settings: AppSettings) => void;
}

export const SettingsDialog: React.FC<SettingsDialogProps> = ({
  isOpen,
  onClose,
  settings,
  onSettingsChange,
}) => {
  const [localSettings, setLocalSettings] = useState<AppSettings>(settings);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [osType, setOsType] = useState<'windows' | 'macos' | 'linux' | 'unknown'>('unknown');
  const [modifierKeyName, setModifierKeyName] = useState<string>('Ctrl');
  const [showCleanConfirm1, setShowCleanConfirm1] = useState(false);
  const [showCleanConfirm2, setShowCleanConfirm2] = useState(false);
  const [appDataPath, setAppDataPath] = useState<string | null>(null);
  const [isCleaning, setIsCleaning] = useState(false);

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  // Detect OS on mount
  useEffect(() => {
    const detectOS = async () => {
      const os = await getOS();
      const modKey = await getModifierKeyName();
      setOsType(os);
      setModifierKeyName(modKey);
    };
    detectOS();
  }, []);

  // Load app data path when dialog opens
  useEffect(() => {
    if (isOpen) {
      const loadPath = async () => {
        const path = await getAppDataDirectory();
        setAppDataPath(path);
      };
      loadPath();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      // Validate opacity values
      if (
        localSettings.floatingTextarea.opacityFocus < 0.1 ||
        localSettings.floatingTextarea.opacityFocus > 100 ||
        localSettings.floatingTextarea.opacityUnfocus < 0.1 ||
        localSettings.floatingTextarea.opacityUnfocus > 100
      ) {
        throw new Error('Opacity values must be between 0.1 and 100');
      }

      // Save settings
      await saveSettings(localSettings);

      // Apply mini-mode if changed
      if (localSettings.miniMode !== settings.miniMode) {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('set_mini_mode', { enabled: localSettings.miniMode });
      }

      // Register hotkeys
      await registerHotkey('start-stop', localSettings.hotkeyStartStop);
      await registerHotkey('correct', localSettings.hotkeyCorrect);
      await registerHotkey('ai-correct', localSettings.hotkeyAiCorrect);
      await registerHotkey('discard', localSettings.hotkeyDiscard);
      await registerHotkey('show-main', localSettings.hotkeyShowMain);

      onSettingsChange(localSettings);
      await showNativeNotification('Settings Saved', 'Your settings have been saved successfully');
      onClose();
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to save settings';
      setError(errorMsg);
      console.error('Save settings error:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setLocalSettings(DEFAULT_SETTINGS);
  };

  const handleCleanAppDataClick = () => {
    setShowCleanConfirm1(true);
  };

  const handleCleanConfirm1 = () => {
    setShowCleanConfirm1(false);
    setShowCleanConfirm2(true);
  };

  const handleCleanCancel = () => {
    setShowCleanConfirm1(false);
    setShowCleanConfirm2(false);
  };

  const handleCleanConfirm2 = async () => {
    setIsCleaning(true);
    setError(null);
    try {
      // Clean app data
      await invoke('clean_app_data');
      
      // Restart app
      await invoke('restart_app');
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to clean app data';
      setError(errorMsg);
      setIsCleaning(false);
      setShowCleanConfirm2(false);
      console.error('Clean app data error:', err);
    }
  };

  const updateSetting = <K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K]
  ) => {
    setLocalSettings((prev) => ({ ...prev, [key]: value }));
  };

  const updateFloatingTextarea = <K extends keyof AppSettings['floatingTextarea']>(
    key: K,
    value: AppSettings['floatingTextarea'][K]
  ) => {
    setLocalSettings((prev) => ({
      ...prev,
      floatingTextarea: { ...prev.floatingTextarea, [key]: value },
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="bg-gray-800 rounded-lg shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-700">
          <h2 className="text-2xl font-bold text-white">Settings</h2>
        </div>

        {/* Body */}
        <div className="px-6 py-4 overflow-y-auto flex-1">
          {error && (
            <div className="mb-4 p-3 bg-red-900/50 border border-red-700 rounded-md text-red-200 text-sm">
              {error}
            </div>
          )}

          {/* General Settings */}
          <section className="mb-6">
            <h3 className="text-lg font-semibold text-gray-200 mb-3">General</h3>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-gray-300">
                <input
                  type="checkbox"
                  checked={localSettings.startMinimized}
                  onChange={(e) => updateSetting('startMinimized', e.target.checked)}
                  className="w-4 h-4"
                />
                Start minimized to tray
              </label>
              <label className="flex items-center gap-2 text-gray-300">
                <input
                  type="checkbox"
                  checked={localSettings.miniMode}
                  onChange={(e) => updateSetting('miniMode', e.target.checked)}
                  className="w-4 h-4"
                />
                Mini-mode (floating window only, no taskbar icon)
              </label>
            </div>
            <p className="mt-2 text-sm text-gray-400">
              Mini-mode displays a compact, borderless floating window at the corner of your screen.
            </p>
          </section>

          {/* Auto-save Settings */}
          <section className="mb-6">
            <h3 className="text-lg font-semibold text-gray-200 mb-3">Auto-save</h3>
            <label className="flex items-center gap-2 text-gray-300">
              <input
                type="checkbox"
                checked={localSettings.autoSaveNewScripts}
                onChange={(e) => updateSetting('autoSaveNewScripts', e.target.checked)}
                className="w-4 h-4"
              />
              Automatically save transcripts
            </label>
            <p className="mt-2 text-sm text-gray-400">
              When ON: Transcripts are saved after session stop, correction, or user edit.
              <br />
              When OFF: Floating textarea appears in headless mode.
            </p>
          </section>

          {/* Floating Textarea Settings */}
          <section className="mb-6">
            <h3 className="text-lg font-semibold text-gray-200 mb-3">
              Floating Textarea (Headless Mode)
            </h3>
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-gray-300">
                <input
                  type="checkbox"
                  checked={localSettings.floatingTextarea.enabled}
                  onChange={(e) => updateFloatingTextarea('enabled', e.target.checked)}
                  className="w-4 h-4"
                />
                Enable floating textarea
              </label>

              <div>
                <label className="block text-sm text-gray-400 mb-1">
                  Minimum rows: {localSettings.floatingTextarea.minRows}
                </label>
                <input
                  type="range"
                  min="3"
                  max="10"
                  value={localSettings.floatingTextarea.minRows}
                  onChange={(e) =>
                    updateFloatingTextarea('minRows', parseInt(e.target.value))
                  }
                  className="w-full"
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">
                  Opacity when focused: {localSettings.floatingTextarea.opacityFocus}%
                </label>
                <input
                  type="number"
                  min="0.1"
                  max="100"
                  step="0.1"
                  value={localSettings.floatingTextarea.opacityFocus}
                  onChange={(e) =>
                    updateFloatingTextarea('opacityFocus', parseFloat(e.target.value))
                  }
                  className="w-full px-3 py-2 bg-gray-700 text-white rounded-md"
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">
                  Opacity when unfocused: {localSettings.floatingTextarea.opacityUnfocus}%
                </label>
                <input
                  type="number"
                  min="0.1"
                  max="100"
                  step="0.1"
                  value={localSettings.floatingTextarea.opacityUnfocus}
                  onChange={(e) =>
                    updateFloatingTextarea('opacityUnfocus', parseFloat(e.target.value))
                  }
                  className="w-full px-3 py-2 bg-gray-700 text-white rounded-md"
                />
              </div>
            </div>
          </section>

          {/* Hotkeys Settings */}
          <section className="mb-6">
            <h3 className="text-lg font-semibold text-gray-200 mb-3">
              Hotkeys
              <span className="ml-2 text-xs font-normal text-gray-400">
                ({osType === 'windows' ? 'Windows' : osType === 'macos' ? 'macOS' : osType === 'linux' ? 'Linux' : 'Unknown OS'})
              </span>
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-sm text-gray-400 mb-1">
                  Start/Stop Transcript
                </label>
                <input
                  type="text"
                  value={localSettings.hotkeyStartStop}
                  onChange={(e) => updateSetting('hotkeyStartStop', e.target.value)}
                  placeholder={`e.g. ${modifierKeyName}+R`}
                  className="w-full px-3 py-2 bg-gray-700 text-white rounded-md"
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">Quick Correct</label>
                <input
                  type="text"
                  value={localSettings.hotkeyCorrect}
                  onChange={(e) => updateSetting('hotkeyCorrect', e.target.value)}
                  placeholder={`e.g. ${modifierKeyName}+C`}
                  className="w-full px-3 py-2 bg-gray-700 text-white rounded-md"
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">AI Correct</label>
                <input
                  type="text"
                  value={localSettings.hotkeyAiCorrect}
                  onChange={(e) => updateSetting('hotkeyAiCorrect', e.target.value)}
                  placeholder={`e.g. ${modifierKeyName}+A`}
                  className="w-full px-3 py-2 bg-gray-700 text-white rounded-md"
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">Discard</label>
                <input
                  type="text"
                  value={localSettings.hotkeyDiscard}
                  onChange={(e) => updateSetting('hotkeyDiscard', e.target.value)}
                  placeholder={`e.g. ${modifierKeyName}+D`}
                  className="w-full px-3 py-2 bg-gray-700 text-white rounded-md"
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">Show Main Window</label>
                <input
                  type="text"
                  value={localSettings.hotkeyShowMain}
                  onChange={(e) => updateSetting('hotkeyShowMain', e.target.value)}
                  placeholder={`e.g. ${modifierKeyName}+M`}
                  className="w-full px-3 py-2 bg-gray-700 text-white rounded-md"
                />
              </div>
            </div>
            <p className="mt-2 text-xs text-gray-500">
              {osType === 'windows' && 'Use format: Super+Key (Super is Windows key), CommandOrControl+Key, Alt+Key, Shift+Key'}
              {osType === 'macos' && 'Use format: CommandOrControl+Key (Cmd), Alt+Key (Option), Shift+Key, Super+Key'}
              {osType === 'linux' && 'Use format: Alt+Key, Super+Key, CommandOrControl+Key (Ctrl), Shift+Key'}
              {osType === 'unknown' && 'Use format: CommandOrControl+Key, Alt+Key, Super+Key, Shift+Key'}
            </p>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-700 flex justify-between items-center">
          <div className="flex gap-2">
            <button
              onClick={handleReset}
              disabled={isSaving || isCleaning}
              className="px-4 py-2 bg-gray-700 text-gray-300 rounded-md hover:bg-gray-600 disabled:opacity-50"
            >
              Reset to Defaults
            </button>
            <button
              onClick={handleCleanAppDataClick}
              disabled={isSaving || isCleaning || showCleanConfirm1 || showCleanConfirm2}
              className="px-4 py-2 bg-red-700 text-white rounded-md hover:bg-red-600 disabled:opacity-50 flex items-center gap-2"
            >
              <TrashIcon />
              Clean App Data
            </button>
          </div>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              disabled={isSaving || isCleaning || showCleanConfirm1 || showCleanConfirm2}
              className="px-4 py-2 bg-gray-700 text-gray-300 rounded-md hover:bg-gray-600 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={isSaving || isCleaning || showCleanConfirm1 || showCleanConfirm2}
              className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-500 disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>

        {/* Clean App Data Confirmation Dialogs */}
        {showCleanConfirm1 && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
            <div className="bg-gray-800 rounded-lg shadow-2xl w-full max-w-md mx-4">
              <div className="px-6 py-4 border-b border-gray-700">
                <h3 className="text-xl font-bold text-white">Confirm Clean App Data</h3>
              </div>
              <div className="px-6 py-4">
                <p className="text-gray-300 mb-4">
                  This will delete all application data including:
                </p>
                <ul className="list-disc list-inside text-gray-400 mb-4 space-y-1">
                  <li>Settings</li>
                  <li>Saved transcripts</li>
                  <li>All other app data</li>
                </ul>
                {appDataPath && (
                  <p className="text-sm text-gray-500 mb-4">
                    Location: <code className="bg-gray-900 px-2 py-1 rounded text-gray-400">{appDataPath}</code>
                  </p>
                )}
                <p className="text-red-400 font-semibold mb-4">
                  This action cannot be undone!
                </p>
                <p className="text-gray-300 mb-4">
                  Are you sure you want to proceed?
                </p>
              </div>
              <div className="px-6 py-4 border-t border-gray-700 flex justify-end gap-2">
                <button
                  onClick={handleCleanCancel}
                  disabled={isCleaning}
                  className="px-4 py-2 bg-gray-700 text-gray-300 rounded-md hover:bg-gray-600 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCleanConfirm1}
                  disabled={isCleaning}
                  className="px-4 py-2 bg-yellow-600 text-white rounded-md hover:bg-yellow-500 disabled:opacity-50"
                >
                  Continue
                </button>
              </div>
            </div>
          </div>
        )}

        {showCleanConfirm2 && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
            <div className="bg-gray-800 rounded-lg shadow-2xl w-full max-w-md mx-4">
              <div className="px-6 py-4 border-b border-gray-700">
                <h3 className="text-xl font-bold text-red-400">Final Confirmation</h3>
              </div>
              <div className="px-6 py-4">
                <p className="text-gray-300 mb-4">
                  This is your last chance to cancel. The app will restart after cleaning.
                </p>
                <p className="text-red-400 font-semibold mb-4 text-lg">
                  All data will be permanently deleted!
                </p>
                <p className="text-gray-300">
                  Click "Delete & Restart" to proceed with cleaning all app data.
                </p>
              </div>
              <div className="px-6 py-4 border-t border-gray-700 flex justify-end gap-2">
                <button
                  onClick={handleCleanCancel}
                  disabled={isCleaning}
                  className="px-4 py-2 bg-gray-700 text-gray-300 rounded-md hover:bg-gray-600 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCleanConfirm2}
                  disabled={isCleaning}
                  className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-500 disabled:opacity-50"
                >
                  {isCleaning ? 'Cleaning...' : 'Delete & Restart'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

