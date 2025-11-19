import { isTauri } from './tauri';

export type OSType = 'windows' | 'macos' | 'linux' | 'unknown';

let cachedPlatform: OSType | null = null;

/**
 * Get the current operating system
 */
export async function getOS(): Promise<OSType> {
  if (cachedPlatform) {
    return cachedPlatform;
  }

  // If running in Tauri, use Tauri's platform detection
  if (isTauri()) {
    try {
      // Use platform() function to get platform string
      const { platform } = await import('@tauri-apps/plugin-os');
      const platformName = await platform();
      
      // platform() returns a string like 'windows', 'linux', 'macos', 'darwin', etc.
      const platformLower = platformName.toLowerCase();
      
      if (platformLower.includes('win')) {
        cachedPlatform = 'windows';
      } else if (platformLower.includes('mac') || platformLower.includes('darwin')) {
        cachedPlatform = 'macos';
      } else if (platformLower.includes('linux')) {
        cachedPlatform = 'linux';
      } else {
        cachedPlatform = 'unknown';
      }
      
      return cachedPlatform;
    } catch (error) {
      console.error('Failed to detect platform via Tauri:', error);
    }
  }
  
  // Fallback to browser detection
  const userAgent = window.navigator.userAgent.toLowerCase();
  if (userAgent.includes('win')) {
    cachedPlatform = 'windows';
  } else if (userAgent.includes('mac')) {
    cachedPlatform = 'macos';
  } else if (userAgent.includes('linux')) {
    cachedPlatform = 'linux';
  } else {
    cachedPlatform = 'unknown';
  }
  
  return cachedPlatform;
}

/**
 * Convert hotkey string to platform-specific default
 * Windows: Super (Windows key)
 * macOS: CommandOrControl (Cmd key)
 * Linux: Alt
 */
export async function getPlatformHotkey(baseKey: string): Promise<string> {
  const os = await getOS();
  
  switch (os) {
    case 'windows':
      return `Super+${baseKey}`;
    case 'macos':
      return `CommandOrControl+${baseKey}`;
    case 'linux':
      return `Alt+${baseKey}`;
    default:
      return `CommandOrControl+${baseKey}`;
  }
}

/**
 * Get human-readable modifier key name for display
 */
export async function getModifierKeyName(): Promise<string> {
  const os = await getOS();
  
  switch (os) {
    case 'windows':
      return 'Win';
    case 'macos':
      return 'Cmd';
    case 'linux':
      return 'Alt';
    default:
      return 'Ctrl';
  }
}

/**
 * Format hotkey for display with platform-specific names
 */
export async function formatHotkeyForDisplay(hotkey: string): Promise<string> {
  const os = await getOS();
  let formatted = hotkey;
  
  // Replace generic modifiers with platform-specific names
  switch (os) {
    case 'windows':
      formatted = formatted
        .replace(/Super/g, 'Win')
        .replace(/CommandOrControl/g, 'Ctrl');
      break;
    case 'macos':
      formatted = formatted
        .replace(/CommandOrControl/g, 'Cmd')
        .replace(/Super/g, 'Cmd')
        .replace(/Alt/g, 'Option');
      break;
    case 'linux':
      formatted = formatted
        .replace(/Super/g, 'Super')
        .replace(/CommandOrControl/g, 'Ctrl');
      break;
  }
  
  return formatted;
}

