use std::sync::{Arc, LazyLock};

use reqwest::{Client, ClientBuilder};
use rustls::{ClientConfig, RootCertStore};

// Preserve the same trust roots and verifier across the native clients and the server.
static TLS_CONFIG: LazyLock<ClientConfig> = LazyLock::new(|| {
    let roots = RootCertStore::from_iter(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .with_safe_default_protocol_versions()
        .expect("ring supports the default TLS versions")
        .with_root_certificates(roots)
        .with_no_client_auth()
});

pub fn client_builder() -> ClientBuilder {
    Client::builder().tls_backend_preconfigured(TLS_CONFIG.clone())
}
