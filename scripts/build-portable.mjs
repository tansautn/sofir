import { zip } from 'zip-a-folder';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

console.log('Starting portable build...');

// 1. Get app name and version from tauri.conf.json
const tauriConfigPath = path.resolve(process.cwd(), 'src-tauri/tauri.conf.json');
const tauriConfig = JSON.parse(fs.readFileSync(tauriConfigPath, 'utf-8'));
const appName = tauriConfig.productName;
const appVersion = tauriConfig.version;
const exeName = `${appName}.exe`;

// 2. Run the standard tauri build command, but without the bundler step
console.log('Building release executable...');
try {
    // We only need the executable, not the full bundle.
    // The --no-bundle flag is not officially supported but works in many CLI versions.
    // We'll proceed by running a full build and picking from the result.
    execSync('pnpm run tauri build', { stdio: 'inherit' });
} catch (error) {
    console.error('Tauri build failed. Aborting portable build.');
    process.exit(1);
}

// 3. Define paths
const releaseDir = path.resolve(process.cwd(), 'src-tauri/target/release');
const portableDir = path.resolve(releaseDir, 'portable-build');
const exePath = path.resolve(releaseDir, exeName);
const zipName = `${appName}-v${appVersion}-portable-windows.zip`;
const zipPath = path.resolve(releaseDir, zipName);

// 4. Check if the executable exists
if (!fs.existsSync(exePath)) {
    console.error(`Executable not found at ${exePath}. Make sure the build was successful.`);
    process.exit(1);
}

console.log(`Found executable at ${exePath}`);

// 5. Create a temporary directory for portable files
if (fs.existsSync(portableDir)) {
    fs.rmSync(portableDir, { recursive: true, force: true });
}
fs.mkdirSync(portableDir, { recursive: true });

console.log(`Created temporary portable directory at ${portableDir}`);

// 6. Copy necessary files
console.log('Copying application files...');
fs.copyFileSync(exePath, path.join(portableDir, exeName));

// Copy WebView2Loader.dll which is essential
const webviewLoaderPath = path.join(releaseDir, 'WebView2Loader.dll');
if (fs.existsSync(webviewLoaderPath)) {
    fs.copyFileSync(webviewLoaderPath, path.join(portableDir, 'WebView2Loader.dll'));
    console.log('Copied WebView2Loader.dll');
} else {
    console.warn('WebView2Loader.dll not found. The portable app might not work on systems without the WebView2 runtime.');
}

// 7. Create the portable mode marker file
fs.writeFileSync(path.join(portableDir, 'portable.txt'), 'This file enables portable mode.');

console.log('Created portable.txt marker file.');

// 8. Zip the directory
console.log(`Zipping contents to ${zipPath}...`);
await zip(portableDir, zipPath);

// 9. Clean up the temporary directory
fs.rmSync(portableDir, { recursive: true, force: true });

console.log('✅ Portable build complete!');
console.log(`Find your archive at: ${zipPath}`);
