export interface AppSettings {
  // General settings
  startMinimized: boolean;
  miniMode: boolean; // Mini-mode: floating window only, no taskbar icon
  
  // Auto-save settings
  autoSaveNewScripts: boolean;
  
  // Hotkeys - Using Super (Windows key) / Meta (macOS Command) / Alt (Linux)
  hotkeyStartStop: string;
  hotkeyCorrect: string;
  hotkeyAiCorrect: string;
  hotkeyDiscard: string;
  hotkeyShowMain: string;
  
  // Floating textarea settings (when headless + auto-save OFF)
  floatingTextarea: {
    enabled: boolean;
    minRows: number;
    opacityFocus: number;    // 0.1 - 100
    opacityUnfocus: number;  // 0.1 - 100
  };
}

export const DEFAULT_SETTINGS: AppSettings = {
  startMinimized: false,
  miniMode: false,
  autoSaveNewScripts: true,
  // Windows: Super (Windows key), macOS: CommandOrControl (Cmd), Linux: Alt
  hotkeyStartStop: 'Super+R',
  hotkeyCorrect: 'Super+C',
  hotkeyAiCorrect: 'Super+A',
  hotkeyDiscard: 'Super+D',
  hotkeyShowMain: 'Super+M',
  floatingTextarea: {
    enabled: true,
    minRows: 5,
    opacityFocus: 95,
    opacityUnfocus: 40,
  },
};

