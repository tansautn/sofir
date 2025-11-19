import { invoke } from '@tauri-apps/api/core';
import { AppSettings, DEFAULT_SETTINGS } from '../types/settings';

export async function loadSettings(): Promise<AppSettings> {
  try {
    const settingsJson = await invoke<string>('load_settings');
    const settings = JSON.parse(settingsJson);
    // Merge with defaults to ensure all properties exist
    return { ...DEFAULT_SETTINGS, ...settings };
  } catch (error) {
    console.error('Failed to load settings:', error);
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  try {
    const settingsJson = JSON.stringify(settings, null, 2);
    await invoke('save_settings', { settings: settingsJson });
  } catch (error) {
    console.error('Failed to save settings:', error);
    throw error;
  }
}

export async function registerHotkey(
  hotkeyId: string,
  hotkey: string
): Promise<void> {
  try {
    await invoke('register_hotkey', { hotkeyId, hotkey });
  } catch (error) {
    console.error(`Failed to register hotkey ${hotkeyId}:`, error);
    throw error;
  }
}

export async function unregisterHotkey(hotkey: string): Promise<void> {
  try {
    await invoke('unregister_hotkey', { hotkey });
  } catch (error) {
    console.error('Failed to unregister hotkey:', error);
  }
}

export async function updateTrayState(
  state: 'idle' | 'transcripting' | 'error'
): Promise<void> {
  try {
    await invoke('update_tray_state', { state });
  } catch (error) {
    console.error('Failed to update tray state:', error);
  }
}

export async function toggleMainWindow(): Promise<void> {
  try {
    await invoke('toggle_main_window');
  } catch (error) {
    console.error('Failed to toggle main window:', error);
  }
}

