//! Release signing tool. It is not part of the app.
//!
//!   voxelsign sign <file>     signs the file with the key in the UPDATE_SIGNING_KEY environment variable
//!                             and writes <file>.sig
//!   voxelsign public-key      prints the public key for that private key
//!
//! The private key is read from the environment only, so it never appears in a command line or a log.

use voxeloverlays_lib::update;

fn key() -> Result<String, String> {
    std::env::var("UPDATE_SIGNING_KEY").map_err(|_| "UPDATE_SIGNING_KEY is not set.".to_string())
}

fn run() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.iter().map(String::as_str).collect::<Vec<_>>().as_slice() {
        ["sign", file] => {
            let data = std::fs::read(file).map_err(|_| format!("Could not read {file}."))?;
            let signature = update::sign(&key()?, &data)?;
            std::fs::write(format!("{file}.sig"), format!("{signature}\n")).map_err(|_| "Could not write the signature.".to_string())?;
            println!("Signed {file}");
            Ok(())
        }
        ["public-key"] => {
            println!("{}", update::public_key_for(&key()?)?);
            Ok(())
        }
        _ => Err("Usage: voxelsign sign <file> | voxelsign public-key".to_string()),
    }
}

fn main() {
    if let Err(message) = run() {
        eprintln!("{message}");
        std::process::exit(1);
    }
}
