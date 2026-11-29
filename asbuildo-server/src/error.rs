use asbuildo_core::DomainError;
use axum::{
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde_json::{json, Value};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("{message}")]
    Api {
        status: StatusCode,
        code: Option<&'static str>,
        message: String,
        server_revision: Option<u64>,
        retry_after_secs: Option<u64>,
    },

    #[error("Erro de banco de dados")]
    Database(#[from] mongodb::error::Error),

    #[error("Erro de I/O")]
    Io(#[from] std::io::Error),
}

impl AppError {
    pub fn status_msg(status: StatusCode, message: impl Into<String>) -> Self {
        Self::Api {
            status,
            code: None,
            message: message.into(),
            server_revision: None,
            retry_after_secs: None,
        }
    }

    pub fn coded(status: StatusCode, code: &'static str, message: impl Into<String>) -> Self {
        Self::Api {
            status,
            code: Some(code),
            message: message.into(),
            server_revision: None,
            retry_after_secs: None,
        }
    }

    pub fn bad_request(message: impl Into<String>) -> Self {
        Self::status_msg(StatusCode::BAD_REQUEST, message)
    }

    pub fn bad_request_code(code: &'static str, message: impl Into<String>) -> Self {
        Self::coded(StatusCode::BAD_REQUEST, code, message)
    }

    pub fn unauthorized(message: impl Into<String>) -> Self {
        Self::status_msg(StatusCode::UNAUTHORIZED, message)
    }

    pub fn forbidden(message: impl Into<String>) -> Self {
        Self::status_msg(StatusCode::FORBIDDEN, message)
    }

    pub fn not_found(message: impl Into<String>) -> Self {
        Self::status_msg(StatusCode::NOT_FOUND, message)
    }

    pub fn conflict(code: Option<&'static str>, message: impl Into<String>) -> Self {
        Self::Api {
            status: StatusCode::CONFLICT,
            code,
            message: message.into(),
            server_revision: None,
            retry_after_secs: None,
        }
    }

    pub fn version_conflict(server_revision: u64, message: impl Into<String>) -> Self {
        Self::Api {
            status: StatusCode::CONFLICT,
            code: Some("VERSION_CONFLICT"),
            message: message.into(),
            server_revision: Some(server_revision),
            retry_after_secs: None,
        }
    }

    pub fn gone(code: &'static str, message: impl Into<String>) -> Self {
        Self::coded(StatusCode::GONE, code, message)
    }

    pub fn unsupported_media_type(message: impl Into<String>) -> Self {
        Self::status_msg(StatusCode::UNSUPPORTED_MEDIA_TYPE, message)
    }

    pub fn payload_too_large(max_bytes: usize) -> Self {
        Self::coded(
            StatusCode::PAYLOAD_TOO_LARGE,
            "BODY_TOO_LARGE",
            format!("Corpo excede o limite de {max_bytes} bytes."),
        )
    }

    pub fn rate_limited(retry_after_secs: u64, message: impl Into<String>) -> Self {
        Self::Api {
            status: StatusCode::TOO_MANY_REQUESTS,
            code: Some("RATE_LIMITED"),
            message: message.into(),
            server_revision: None,
            retry_after_secs: Some(retry_after_secs.max(1)),
        }
    }

    pub fn service_unavailable(message: impl Into<String>) -> Self {
        Self::status_msg(StatusCode::SERVICE_UNAVAILABLE, message)
    }

    pub fn gateway_timeout(code: &'static str, message: impl Into<String>) -> Self {
        Self::coded(StatusCode::GATEWAY_TIMEOUT, code, message)
    }

    pub fn from_store_value(val: &Value) -> Self {
        let status_u16 = val.get("status").and_then(Value::as_u64).unwrap_or(400) as u16;
        let status = StatusCode::from_u16(status_u16).unwrap_or(StatusCode::BAD_REQUEST);
        let msg = val
            .get("error")
            .and_then(Value::as_str)
            .unwrap_or("Operação recusada.")
            .to_string();
        let code = match val.get("code").and_then(Value::as_str) {
            Some("VERSION_CONFLICT") => Some("VERSION_CONFLICT"),
            Some("CLIENT_UPGRADE_REQUIRED") => Some("CLIENT_UPGRADE_REQUIRED"),
            Some("SESSION_DELETED") => Some("SESSION_DELETED"),
            Some("SNAPSHOT_DELETED") => Some("SNAPSHOT_DELETED"),
            Some("LIBRARY_CORRUPT") => Some("LIBRARY_CORRUPT"),
            _ => None,
        };
        let server_revision = val.get("serverRevision").and_then(Value::as_u64);
        Self::Api {
            status,
            code,
            message: msg,
            server_revision,
            retry_after_secs: None,
        }
    }

    pub fn status_code(&self) -> StatusCode {
        match self {
            AppError::Api { status, .. } => *status,
            AppError::Database(err) => {
                let is_doc_validation_failure = match *err.kind {
                    mongodb::error::ErrorKind::Write(mongodb::error::WriteFailure::WriteError(
                        ref we,
                    )) => we.code == 121,
                    mongodb::error::ErrorKind::Command(ref ce) => ce.code == 121,
                    mongodb::error::ErrorKind::BulkWrite(ref bw) => {
                        bw.write_errors.values().any(|we| we.code == 121)
                    }
                    _ => false,
                };
                if is_doc_validation_failure {
                    StatusCode::BAD_REQUEST
                } else {
                    StatusCode::SERVICE_UNAVAILABLE
                }
            }
            AppError::Io(_) => StatusCode::SERVICE_UNAVAILABLE,
        }
    }
}

impl From<DomainError> for AppError {
    fn from(err: DomainError) -> Self {
        let status = StatusCode::from_u16(err.status()).unwrap_or(StatusCode::BAD_REQUEST);
        Self::coded(status, err.code(), err.to_string())
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        match self {
            AppError::Api {
                status,
                code,
                message,
                server_revision,
                retry_after_secs,
            } => {
                if status.is_server_error() {
                    tracing::error!(
                        status = status.as_u16(),
                        code = code.unwrap_or("-"),
                        "{message}"
                    );
                } else if status.is_client_error() && status != StatusCode::NOT_FOUND {
                    tracing::warn!(
                        status = status.as_u16(),
                        code = code.unwrap_or("-"),
                        "{message}"
                    );
                }
                let mut obj = json!({
                    "ok": false,
                    "error": message,
                });
                if let Some(c) = code {
                    obj["code"] = json!(c);
                }
                if let Some(rev) = server_revision {
                    obj["serverRevision"] = json!(rev);
                }
                let mut res =
                    (status, [(header::CACHE_CONTROL, "no-store")], Json(obj)).into_response();
                if let Some(secs) = retry_after_secs {
                    if let Ok(hv) = secs.to_string().parse() {
                        res.headers_mut().insert(header::RETRY_AFTER, hv);
                    }
                }
                res
            }
            AppError::Database(err) => {
                let is_doc_validation_failure = match *err.kind {
                    mongodb::error::ErrorKind::Write(mongodb::error::WriteFailure::WriteError(
                        ref we,
                    )) => we.code == 121,
                    mongodb::error::ErrorKind::Command(ref ce) => ce.code == 121,
                    mongodb::error::ErrorKind::BulkWrite(ref bw) => {
                        bw.write_errors.values().any(|we| we.code == 121)
                    }
                    _ => false,
                };
                if is_doc_validation_failure {
                    tracing::warn!(
                        error_kind = ?err.kind,
                        "MongoDB document validation failure (code 121)"
                    );
                    return (
                        StatusCode::BAD_REQUEST,
                        [(header::CACHE_CONTROL, "no-store")],
                        Json(json!({
                            "ok": false,
                            "error": "Documento recusado pela validação de schema do banco.",
                            "code": "INVALID_DOCUMENT"
                        })),
                    )
                        .into_response();
                }
                tracing::error!(
                    error_kind = ?err.kind,
                    "MongoDB error (sanitized from client)"
                );
                (
                    StatusCode::SERVICE_UNAVAILABLE,
                    [(header::CACHE_CONTROL, "no-store")],
                    Json(json!({
                        "ok": false,
                        "error": "Serviço temporariamente indisponível. Tente novamente.",
                        "code": "DATABASE_UNAVAILABLE"
                    })),
                )
                    .into_response()
            }
            AppError::Io(err) => {
                tracing::error!("Storage I/O error (sanitized from client): {:?}", err);
                (
                    StatusCode::SERVICE_UNAVAILABLE,
                    [(header::CACHE_CONTROL, "no-store")],
                    Json(json!({
                        "ok": false,
                        "error": "Serviço temporariamente indisponível. Tente novamente."
                    })),
                )
                    .into_response()
            }
        }
    }
}
