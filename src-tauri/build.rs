fn main() {
    // Skip Windows resource generation if icon is missing
    #[cfg(windows)]
    {
        let icon_path = std::path::Path::new("icons/icon.ico");
        if !icon_path.exists() {
            println!("cargo:warning=icon.ico not found, skipping Windows resource generation");
            return;
        }
    }
    
    tauri_build::build()
}

