import { invoke } from '@tauri-apps/api/core';
import { writeTextFile, readTextFile, BaseDirectory } from '@tauri-apps/plugin-fs';
import { isPermissionGranted, requestPermission } from '@tauri-apps/plugin-notification';
import { appDataDir, downloadDir, documentDir } from '@tauri-apps/api/path';

// Check if running in Tauri environment
export const isTauri = () => {
  return typeof window !== 'undefined' && '__TAURI__' in window;
};

// Save transcript using native file dialog
export async function saveTranscriptNative(content: string, defaultFilename?: string): Promise<string | null> {
  if (!isTauri()) {
    // Fallback to browser download
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultFilename || `transcript_${new Date().getTime()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    return a.download;
  }

  try {
    const result = await invoke<string>('save_transcript', {
      content,
      filename: defaultFilename,
    });
    return result;
  } catch (error) {
    console.error('Failed to save transcript:', error);
    return null;
  }
}

// Load transcript using native file dialog
export async function loadTranscriptNative(): Promise<{ content: string; filename: string } | null> {
  if (!isTauri()) {
    // Fallback to browser file input
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.txt';
      input.onchange = (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (file) {
          const reader = new FileReader();
          reader.onload = (event) => {
            resolve({
              content: event.target?.result as string,
              filename: file.name,
            });
          };
          reader.readAsText(file);
        } else {
          resolve(null);
        }
      };
      input.click();
    });
  }

  try {
    const result = await invoke<[string, string]>('load_transcript');
    return {
      content: result[0],
      filename: result[1],
    };
  } catch (error) {
    console.error('Failed to load transcript:', error);
    return null;
  }
}

// Get app data directory
export async function getAppDataDirectory(): Promise<string | null> {
  if (!isTauri()) {
    return null;
  }

  try {
    return await invoke<string>('get_app_data_dir');
  } catch (error) {
    console.error('Failed to get app data directory:', error);
    return null;
  }
}

// Show native notification
export async function showNativeNotification(title: string, body: string): Promise<void> {
  if (!isTauri()) {
    // Fallback to browser notification API
    if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(title, { body });
      } else if (Notification.permission !== 'denied') {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
          new Notification(title, { body });
        }
      }
    }
    return;
  }

  try {
    let permissionGranted = await isPermissionGranted();
    if (!permissionGranted) {
      const permission = await requestPermission();
      permissionGranted = permission === 'granted';
    }

    if (permissionGranted) {
      await invoke('show_notification', { title, body });
    }
  } catch (error) {
    console.error('Failed to show notification:', error);
  }
}

// Open external URL
export async function openExternal(url: string): Promise<void> {
  if (!isTauri()) {
    window.open(url, '_blank');
    return;
  }

  try {
    await invoke('open_external', { url });
  } catch (error) {
    console.error('Failed to open external URL:', error);
    // Fallback to browser
    window.open(url, '_blank');
  }
}

// Save data to app data directory
export async function saveToAppData(filename: string, content: string): Promise<boolean> {
  // if (!isTauri()) {
  //   // Use localStorage as fallback
  //   try {
  //     localStorage.setItem(filename, content);
  //     return true;
  //   } catch {
  //     return false;
  //   }
  // }

  try {
    await writeTextFile(filename, content, { baseDir: BaseDirectory.AppData });
    return true;
  } catch (error) {
    console.error('Failed to save to app data:', error);
    return false;
  }
}

// Load data from app data directory
export async function loadFromAppData(filename: string): Promise<string | null> {
  if (!isTauri()) {
    // Use localStorage as fallback
    return localStorage.getItem(filename);
  }

  try {
    return await readTextFile(filename, { baseDir: BaseDirectory.AppData });
  } catch (error) {
    console.error('Failed to load from app data:', error);
    return null;
  }
}

// Get common directory paths
export async function getCommonPaths() {
  if (!isTauri()) {
    return null;
  }

  try {
    return {
      appData: await appDataDir(),
      download: await downloadDir(),
      document: await documentDir(),
    };
  } catch (error) {
    console.error('Failed to get common paths:', error);
    return null;
  }
}

