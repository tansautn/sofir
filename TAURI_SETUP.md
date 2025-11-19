# Tauri Native Support - Complete Setup Guide

This document provides comprehensive instructions for working with SOFIR's native Tauri implementation.

## Overview

SOFIR now has full native desktop support using the Tauri framework, providing:

- **Native File Dialogs**: Save and load transcripts using the OS native file picker
- **System Notifications**: Native notifications when transcription completes
- **System Tray**: Minimize to system tray (Windows/Linux)
- **Persistent Storage**: App data stored in OS-appropriate directories
- **Cross-platform**: Build for Windows, macOS, and Linux
- **Portable Mode**: Create portable Windows builds that run without installation

## Prerequisites

Before you begin, ensure you have:

1. **Node.js and pnpm** (or npm): [Download Node.js](https://nodejs.org/)

     _This is optional, but the project's author uses PNPM, and most external scripts are hardcoded with the `pnpm` prefix._

3. **Rust Toolchain**: Install from [rustup.rs](https://rustup.rs/)
3. **Tauri Prerequisites**: Complete setup for your OS:
   - [Windows Prerequisites](https://tauri.app/v1/guides/getting-started/prerequisites#windows)
   - [macOS Prerequisites](https://tauri.app/v1/guides/getting-started/prerequisites#macos)
   - [Linux Prerequisites](https://tauri.app/v1/guides/getting-started/prerequisites#linux)

### Windows-Specific Requirements

- Microsoft Visual Studio C++ Build Tools
- WebView2 Runtime (usually pre-installed on Windows 10/11)

### macOS-Specific Requirements

- Xcode Command Line Tools: `xcode-select --install`

### Linux-Specific Requirements

```bash
# Ubuntu/Debian
sudo apt install libwebkit2gtk-4.0-dev \
    build-essential \
    curl \
    wget \
    libssl-dev \
    libgtk-3-dev \
    libayatana-appindicator3-dev \
    librsvg2-dev

# Fedora
sudo dnf install webkit2gtk3-devel \
    openssl-devel \
    curl \
    wget \
    libappindicator-gtk3 \
    librsvg2-devel

# Arch
sudo pacman -S webkit2gtk \
    base-devel \
    curl \
    wget \
    openssl \
    appmenu-gtk-module \
    gtk3 \
    libappindicator-gtk3 \
    librsvg
```

## Installation

1. **Clone and Install Dependencies**:
   ```bash
   git clone https://github.com/tansautn/sofir.git
   cd sofir
   pnpm install  # or npm install
   ```

2. **Configure API Key**:
   Create `.env.local` in the project root:
   ```
   GEMINI_API_KEY=YOUR_API_KEY_HERE
   ```

3. **Verify Rust Installation**:
   ```bash
   rustc --version
   cargo --version
   ```

## Development

### Running in Development Mode

```bash
pnpm run tauri:dev
# or
npm run tauri dev
```

This will:
1. Start the Vite development server on `https://localhost:3000`
2. Compile the Rust backend
3. Launch the Tauri window

**Note**: The dev server uses HTTPS with a self-signed certificate. Accept the security warning on first run.

### Hot Reload

- **Frontend changes**: Automatically reload via Vite HMR
- **Rust backend changes**: The app will restart automatically

## Building for Production

### Standard Build

Build a native installer:

```bash
pnpm run tauri:build
# or
npm run tauri build
```

**Output locations**:
- **Windows**: `src-tauri/target/release/bundle/nsis/` (NSIS installer) and `src-tauri/target/release/bundle/msi/` (MSI installer)
- **macOS**: `src-tauri/target/release/bundle/dmg/` (DMG) and `src-tauri/target/release/bundle/macos/` (app bundle)
- **Linux**: `src-tauri/target/release/bundle/deb/` (Debian package) and `src-tauri/target/release/bundle/appimage/` (AppImage)

### Debug Build

For testing with debug symbols:

```bash
pnpm run tauri:build:debug
```

### Portable Build (Windows)

Create a standalone portable version that doesn't require installation:

```bash
pnpm run build:portable
```

This creates a ZIP file at `src-tauri/target/release/sofir-vX.X.X-portable-windows.zip` containing:
- The executable
- Required DLLs
- `portable.txt` marker file

Simply extract and run - all data is stored in the same folder.

## Native Features

### File Operations

**Save Transcript**:
- Click the "Download" button when a transcript is ready
- Native file picker opens
- Choose location and filename
- OS notification confirms save

**Load Transcript**:
- Click "Load Transcript" button
- Native file picker opens
- Select a `.txt` file
- Content loads into the editor

### Persistent Storage

Transcripts are automatically saved to:
- **Windows**: `%APPDATA%\com.tansautn.sofir\`
- **macOS**: `~/Library/Application Support/com.tansautn.sofir/`
- **Linux**: `~/.local/share/com.tansautn.sofir/`


### Notifications

Native OS notifications appear when:
- Transcription completes
- File is saved
- File is loaded
- Text is copied

### External Links

GitHub and other links open in your default browser via the native shell.

## Icons

### Generating Icons

1. Create or obtain a 512x512 PNG icon
2. Place it in the project root as `icon.png`
3. Run the icon generator:
   ```bash
   pnpm run icon icon.png
   ```

This generates all required formats in `src-tauri/icons/`:
- `32x32.png`
- `128x128.png`
- `128x128@2x.png`
- `icon.icns` (macOS)
- `icon.ico` (Windows)

### Using Custom Icons

If you already have icons, place them in `src-tauri/icons/` and update `src-tauri/tauri.conf.json`:

```json
{
  "tauri": {
    "bundle": {
      "icon": [
        "icons/32x32.png",
        "icons/128x128.png",
        "icons/128x128@2x.png",
        "icons/icon.icns",
        "icons/icon.ico"
      ]
    },
    "systemTray": {
      "iconPath": "icons/icon.png"
    }
  }
}
```

## Troubleshooting

### Windows

**WebView2 Error**:
- Install WebView2 Runtime: [Download](https://developer.microsoft.com/microsoft-edge/webview2/)

**Build fails with "linker error"**:
- Ensure Visual Studio C++ Build Tools are installed
- Restart your terminal after installing

### macOS

**"sofir" cannot be opened because the developer cannot be verified**:
```bash
xattr -cr /Applications/sofir.app
```

**Notarization issues**:
- For distribution, sign with Apple Developer certificate
- See [Tauri macOS signing guide](https://tauri.app/v1/guides/distribution/sign-macos)

### Linux

**WebKit error on Wayland**:
```bash
GDK_BACKEND=x11 ./sofir
```

**AppIndicator not working**:
- Install `libayatana-appindicator3-1` or `libappindicator3-1`

### General

**Rust compilation is slow**:
- First build takes 5-10 minutes
- Subsequent builds are much faster (incremental compilation)
- Use `--debug` flag for faster development builds

**Port 3000 already in use**:
- Change port in `vite.config.ts`
- Update `devPath` in `src-tauri/tauri.conf.json`

## Performance Optimization

### Release Build Optimizations

The `Cargo.toml` is configured with:
- `opt-level = "z"` - Optimize for size
- `lto = true` - Link-time optimization
- `codegen-units = 1` - Better optimization

### Reducing Bundle Size

1. **Strip debug symbols**:
   ```toml
   [profile.release]
   strip = true
   ```

2. **Use `upx` compression** (optional):
   ```bash
   upx --best --lzma src-tauri/target/release/sofir.exe
   ```

## Advanced Configuration

### Custom Window Behavior

Edit `src-tauri/src/main.rs` to customize:
- Window close behavior
- System tray actions
- Keyboard shortcuts
- Menu items

### Adding Tauri Commands

1. Define command in `src-tauri/src/main.rs`:
   ```rust
   #[tauri::command]
   fn my_command(param: String) -> Result<String, String> {
       Ok(format!("Received: {}", param))
   }
   ```

2. Register in `invoke_handler`:
   ```rust
   .invoke_handler(tauri::generate_handler![my_command])
   ```

3. Call from frontend:
   ```typescript
   import { invoke } from '@tauri-apps/api/tauri';
   const result = await invoke<string>('my_command', { param: 'test' });
   ```

### Updating Permissions

Edit `src-tauri/tauri.conf.json` `allowlist` section to modify:
- File system access scopes
- Shell commands
- Window capabilities
- HTTP fetch permissions

## CI/CD

### GitHub Actions Example

See `.github/workflows/build.yml` for automated builds on:
- Push to main
- Pull requests
- Release tags

Builds are created for Windows, macOS, and Linux automatically.

## Additional Resources

- [Tauri Documentation](https://tauri.app)
- [Tauri Discord](https://discord.gg/tauri)
- [API Documentation](https://tauri.app/v1/api/js/)
- [Rust Book](https://doc.rust-lang.org/book/)

## Support

For issues specific to:
- **Tauri integration**: Open an issue on GitHub
- **Tauri framework**: Check [Tauri GitHub](https://github.com/tauri-apps/tauri)
- **Gemini API**: Check [Google AI documentation](https://ai.google.dev/)

