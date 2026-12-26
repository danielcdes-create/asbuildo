use asbuildo_core::validate_health_payload;
use asbuildo_server::{
    config::{discover_project_root, AppConfig},
    db::MongoStore,
    disk_store::DiskStore,
    routes::{build_router, AppState, AppStateOptions},
    security::is_loopback_host,
    services::{
        pwa_builder::run_pwa_cli,
        tailscale::{
            enable_tailscale_https_proxy_async, list_lan_addresses, DEFAULT_TAILSCALE_CMD_TIMEOUT,
        },
    },
    store::SyncBackend,
};
use serde_json::Value;
use std::env;
use std::net::SocketAddr;
use std::process::ExitCode;
use std::time::Duration;
use tracing::{error, info, warn};

const EMBEDDED_BUILD_STAMP: &str = concat!(
    "ASBUILDO_BUILD_STAMP:{\"version\":\"",
    env!("ASBUILDO_BUILD_VERSION"),
    "\",\"commit\":\"",
    env!("ASBUILDO_BUILD_COMMIT"),
    "\",\"target\":\"",
    env!("ASBUILDO_BUILD_TARGET"),
    "\"}:END"
);

async fn run_health_check(args: &[String]) -> ExitCode {
    let idx = args.iter().position(|a| a == "--health-check").unwrap_or(0);
    let port: u16 = args
        .get(idx + 1)
        .and_then(|s| s.parse().ok())
        .or_else(|| env::var("PORT").ok().and_then(|s| s.parse().ok()))
        .unwrap_or(5173);
    let host = args
        .get(idx + 2)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            env::var("HOST")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| is_loopback_host(s))
        })
        .unwrap_or_else(|| "127.0.0.1".to_string());

    let client = match asbuildo_core::http_client::client_builder()
        .timeout(Duration::from_secs(10))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            eprintln!("[check-health] falha cliente HTTP: {e}");
            return ExitCode::FAILURE;
        }
    };

    let url = format!("http://{host}:{port}/api/health");
    match client.get(&url).header("Connection", "close").send().await {
        Ok(res) => {
            if !res.status().is_success() {
                eprintln!("[check-health] HTTP {}", res.status().as_u16());
                return ExitCode::FAILURE;
            }
            let Ok(body) = res.json::<Value>().await else {
                eprintln!("[check-health] JSON inválido");
                return ExitCode::FAILURE;
            };
            if !validate_health_payload(&body) {
                eprintln!("[check-health] assinatura ou payload inválido: {body}");
                return ExitCode::FAILURE;
            }
            println!(
                "[check-health] OK {} v{}",
                body["app"].as_str().unwrap_or("asbuildo"),
                body["version"].as_str().unwrap_or("?")
            );
            ExitCode::SUCCESS
        }
        Err(e) => {
            eprintln!("[check-health] falha: {e}");
            ExitCode::FAILURE
        }
    }
}

fn cli_value(args: &[String], flag: &str) -> Option<String> {
    let idx = args.iter().position(|a| a == flag)?;
    args.get(idx + 1).cloned()
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut sigterm) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            sigterm.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}

#[tokio::main]
async fn main() -> ExitCode {
    let args: Vec<String> = env::args().collect();

    if args.iter().any(|a| a == "--print-build-stamp") {
        println!("{EMBEDDED_BUILD_STAMP}");
        return ExitCode::SUCCESS;
    }

    if args.iter().any(|a| a == "--version" || a == "-V") {
        let _ = std::hint::black_box(EMBEDDED_BUILD_STAMP);
        println!("asbuildo-server {}", asbuildo_core::APP_VERSION);
        return ExitCode::SUCCESS;
    }

    if args.iter().any(|a| a == "--health-check") {
        return run_health_check(&args).await;
    }

    if args.iter().any(|a| a == "--build-pwa") {
        let check_only = args.iter().any(|a| a == "--check");
        let root_override = cli_value(&args, "--root");
        let root = discover_project_root(root_override.as_deref());
        match run_pwa_cli(&root, check_only) {
            Ok(()) => return ExitCode::SUCCESS,
            Err(msg) => {
                eprintln!("{msg}");
                return ExitCode::FAILURE;
            }
        }
    }

    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "asbuildo_server=info,tower_http=info".into()),
        )
        .init();

    let config = match AppConfig::from_env() {
        Ok(c) => c,
        Err(e) => {
            error!("{e}");
            return ExitCode::FAILURE;
        }
    };

    if args
        .iter()
        .any(|a| a == "--ensure-mongo" || a == "--init-only")
    {
        let Some(uri) = config.mongo_uri.as_deref() else {
            eprintln!("[mongo] MONGO_URI não configurada.");
            return ExitCode::FAILURE;
        };
        match MongoStore::connect(uri, config.mongo_direct_uri.as_deref(), &config.mongo_db).await {
            Ok(store) => match store.ensure_mongo_schema().await {
                Ok(report) => {
                    for line in report {
                        println!("[mongo] {line}");
                    }
                    return ExitCode::SUCCESS;
                }
                Err(e) => {
                    eprintln!("[mongo] falha ao aplicar schema: {e}");
                    return ExitCode::FAILURE;
                }
            },
            Err(e) => {
                eprintln!("[mongo] falha de conexão: {e}");
                return ExitCode::FAILURE;
            }
        }
    }

    if args.iter().any(|a| a == "--audit-mongo") {
        let Some(uri) = config.mongo_uri.as_deref() else {
            eprintln!("[mongo] MONGO_URI não configurada.");
            return ExitCode::FAILURE;
        };
        match MongoStore::connect(uri, config.mongo_direct_uri.as_deref(), &config.mongo_db).await {
            Ok(store) => match store.audit_mongo().await {
                Ok(report) => {
                    println!(
                        "{}",
                        serde_json::to_string_pretty(&report).unwrap_or_default()
                    );
                    let has_findings = report
                        .get("findings")
                        .and_then(Value::as_array)
                        .is_some_and(|f| !f.is_empty());
                    return if has_findings {
                        ExitCode::FAILURE
                    } else {
                        ExitCode::SUCCESS
                    };
                }
                Err(e) => {
                    eprintln!("[mongo] falha na auditoria: {e}");
                    return ExitCode::FAILURE;
                }
            },
            Err(e) => {
                eprintln!("[mongo] falha de conexão: {e}");
                return ExitCode::FAILURE;
            }
        }
    }

    let sync_store = if let Some(uri) = config.mongo_uri.as_deref() {
        match MongoStore::connect(uri, config.mongo_direct_uri.as_deref(), &config.mongo_db).await {
            Ok(mongo) => {
                let schema_check = match mongo.ensure_mongo_schema().await {
                    Ok(_) => mongo
                        .verify_required_unique_indexes()
                        .await
                        .map_err(|e| format!("{e:?}")),
                    Err(e) => Err(e),
                };
                match schema_check {
                    Ok(()) => {
                        match mongo.reconcile_partial_deletions().await {
                            Ok(n) if n > 0 => {
                                info!("[mongo] reconciliadas {n} exclusões parciais pendentes");
                            }
                            Ok(_) => {}
                            Err(e) => {
                                warn!("[mongo] falha não-bloqueante ao reconciliar exclusões parciais: {e}");
                            }
                        }
                        SyncBackend::Mongo(mongo)
                    }
                    Err(schema_err) => {
                        if !config.allow_disk_fallback {
                            error!(
                                "[asbuildo] falha crítica ao validar schema/índices obrigatórios do MongoDB ({schema_err}). \
                                 Abortando para impedir mutações sem garantia de unicidade."
                            );
                            return ExitCode::FAILURE;
                        }
                        warn!(
                            "[asbuildo] schema/índices MongoDB indisponíveis ({schema_err}); fallback explícito em .asbuildo-data/"
                        );
                        SyncBackend::Disk(DiskStore::new(&config.sync_dir))
                    }
                }
            }
            Err(err) => {
                if !config.allow_disk_fallback {
                    error!(
                        "[asbuildo] falha crítica ao conectar ao MongoDB configurado ({err}). \
                         Abortando para evitar split-brain. Defina ASBUILDO_ALLOW_DISK_FALLBACK=1 \
                         apenas se desejar operar temporariamente em disco local."
                    );
                    return ExitCode::FAILURE;
                }
                warn!(
                    "[asbuildo] MongoDB indisponível ({err}); fallback explícito em .asbuildo-data/"
                );
                SyncBackend::Disk(DiskStore::new(&config.sync_dir))
            }
        }
    } else {
        SyncBackend::Disk(DiskStore::new(&config.sync_dir))
    };

    let store_kind = sync_store.kind();
    let state = AppState::new(
        config.clone(),
        AppStateOptions {
            sync_store: Some(sync_store),
            ..AppStateOptions::default()
        },
    );
    let app = build_router(state);

    let bind_addr = format!("{}:{}", config.host, config.port);
    let listener = match tokio::net::TcpListener::bind(&bind_addr).await {
        Ok(l) => l,
        Err(e) => {
            error!("[asbuildo] falha ao escutar em {bind_addr}: {e}");
            return ExitCode::FAILURE;
        }
    };

    let local_port = listener
        .local_addr()
        .map(|a| a.port())
        .unwrap_or(config.port);
    let display_host = if is_loopback_host(&config.host) {
        config.host.as_str()
    } else {
        "127.0.0.1"
    };
    info!("[asbuildo] http://{display_host}:{local_port}");

    if config.sync_lan_mode {
        let lan_addrs = list_lan_addresses();
        if lan_addrs.is_empty() {
            info!("[asbuildo] LAN/sync ligado, mas nenhuma interface de rede local encontrada");
        } else {
            for addr in lan_addrs {
                info!("[asbuildo] na rede local: http://{addr}:{local_port}");
            }
        }
    }
    if config.lan_mode {
        info!("[asbuildo] modo LAN: /api/ai/* e /api/session também liberados para a rede local");
    }
    if config.sync_enabled {
        info!(
            "[asbuildo] D-S5 sync LAN ligado — cole o mesmo ASBUILDO_SYNC_TOKEN no aparelho (⚙ Ajustes → Sincronização)"
        );
    }
    if config.tailscale_serve {
        tokio::spawn(async move {
            let ts =
                enable_tailscale_https_proxy_async(local_port, None, DEFAULT_TAILSCALE_CMD_TIMEOUT)
                    .await;
            if ts.ok && !ts.url.is_empty() {
                info!(
                    "[asbuildo] HTTPS no celular (Tailscale Serve, só sua tailnet): {}",
                    ts.url
                );
            } else if ts.reason == Some("not-installed") {
                info!("[asbuildo] HTTPS no celular: instale o Tailscale no PC ou use adb reverse tcp:{local_port} tcp:{local_port}");
            } else if let Some(reason) = ts.reason {
                warn!(
                    "[asbuildo] Tailscale Serve não ligou ({reason}: {})",
                    ts.detail
                );
            }
        });
    }

    info!(
        "[asbuildo] xAI configured={} chat={} image={}",
        config.xai.configured, config.xai.chat_model, config.xai.image_model
    );
    if let Some(warn_msg) = &config.xai.config_warning {
        warn!("[asbuildo] {warn_msg}");
    }
    if store_kind == "mongo" {
        info!(
            "[asbuildo] persistência D-S5: MongoDB (db={}) — localStorage continua cache do aparelho",
            config.mongo_db
        );
    } else {
        info!("[asbuildo] persistência D-S5: pasta .asbuildo-data/ (defina MONGO_URI para Atlas)");
    }

    let svc = app.into_make_service_with_connect_info::<SocketAddr>();
    if let Err(e) = axum::serve(listener, svc)
        .with_graceful_shutdown(shutdown_signal())
        .await
    {
        error!("[asbuildo] erro fatal no servidor HTTP: {e}");
        return ExitCode::FAILURE;
    }

    ExitCode::SUCCESS
}
