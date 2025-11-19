# Icons Directory

This directory should contain the application icons in various formats:

## Required Icons:
- `icon.png` - Main icon (at least 512x512 px recommended for generating other sizes)
- `32x32.png` - 32x32 pixels
- `128x128.png` - 128x128 pixels  
- `128x128@2x.png` - 256x256 pixels (retina display)
- `icon.icns` - macOS icon bundle
- `icon.ico` - Windows icon file

## Generate Icons

You can use Tauri's icon generator to create all required formats from a single PNG:

```bash
npm install --save-dev @tauri-apps/cli
npx @tauri-apps/cli icon path/to/your-icon.png
```

This will automatically generate all the required icon formats in this directory.

## Temporary Solution

If you don't have an icon yet, you can use a simple placeholder or create one using online tools like:
- [IconKitchen](https://icon.kitchen/)
- [AppIconBuilder](https://appiconbuilder.com/)
- [Canva](https://www.canva.com/)

For now, the application will work with default/placeholder icons during development.

