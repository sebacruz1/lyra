use base64::{Engine as _, engine::general_purpose::STANDARD};
use std::path::PathBuf;

/// The same Mozilla roots as Lyra's Rust HTTP client, in the format Apple's libcurl reads.
fn certificates() {
    let mut pem = Vec::new();
    for cert in webpki_root_certs::TLS_SERVER_ROOT_CERTS {
        pem.extend_from_slice(b"-----BEGIN CERTIFICATE-----\n");
        for line in STANDARD.encode(cert.as_ref()).as_bytes().chunks(64) {
            pem.extend_from_slice(line);
            pem.push(b'\n');
        }
        pem.extend_from_slice(b"-----END CERTIFICATE-----\n");
    }
    assert!(!pem.is_empty(), "no TLS root certificates");
    let out = PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    std::fs::write(out.join("Certificates.pem"), pem).expect("write TLS root certificates");
}

fn main() {
    println!("cargo::rerun-if-changed=build.rs");
    certificates();
    // guard.c is for signals, which Windows doesn't have: lyra-bionic has its own guard.
    if std::env::var_os("CARGO_CFG_WINDOWS").is_some() {
        return;
    }
    println!("cargo::rerun-if-changed=src/android/guard.c");
    println!("cargo::rerun-if-changed=src/android/sret_aarch64.S");
    let mut build = cc::Build::new();
    build
        .file("src/android/guard.c")
        .warnings(true)
        .extra_warnings(true);
    if std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() == Ok("aarch64") {
        build.file("src/android/sret_aarch64.S");
    }
    build.compile("lyra_fairplay_guard");
}
