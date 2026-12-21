fn main() {
    // Only these commands exist for the web page, and each needs an explicit permission in capabilities/.
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&["secret_get", "secret_set", "secret_delete"]),
        ),
    )
    .expect("failed to run tauri build script");
}
