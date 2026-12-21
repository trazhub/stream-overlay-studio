fn main() {
    // Only these commands exist for the web page, and each needs an explicit permission in capabilities/.
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "secret_get",
                "secret_set",
                "secret_delete",
                "google_sign_in",
                "google_sign_in_cancel",
                "app_version",
                "check_for_update",
                "install_update",
                "open_project_page",
            ]),
        ),
    )
    .expect("failed to run tauri build script");
}
