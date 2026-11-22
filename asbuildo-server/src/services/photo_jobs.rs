use crate::{
    error::AppError,
    security::AiConcurrencyGate,
    services::xai::{MeasurementLineDrawingResult, XaiClient, XaiError},
    store::SyncBackend,
};
use asbuildo_core::{
    ai::XaiConfig,
    media::{
        inspect_image_data_url, is_photo_id, raster_dimensions, MAX_MEASUREMENT_IMAGE_BYTES,
        MAX_MEASUREMENT_PIXELS,
    },
    session::{is_safe_session_id, now_rfc3339_millis_z},
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet, VecDeque};
use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::{Arc, Mutex as StdMutex};
use tokio::sync::Mutex as AsyncMutex;
use uuid::Uuid;

pub const JOB_TTL_SECS: i64 = 86_400;
pub const MAX_JOB_RESULT_BYTES: usize = 12 * 1024 * 1024;

pub type JobProviderFn = Arc<
    dyn Fn(
            String,
            XaiConfig,
        )
            -> Pin<Box<dyn Future<Output = Result<MeasurementLineDrawingResult, XaiError>> + Send>>
        + Send
        + Sync,
>;

fn safe_request_file_stem(rid: &str) -> String {
    if rid
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
        && !rid.contains("..")
        && rid.len() <= 80
    {
        return rid.to_string();
    }
    let digest = sha256_hex(rid.as_bytes());
    let prefix: String = rid
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .take(24)
        .collect();
    format!("{prefix}_{}", &digest[..24])
}

fn sha256_hex(bytes: &[u8]) -> String {
    hex_encode(&Sha256::digest(bytes))
}

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobRecord {
    pub session_id: String,
    pub request_id: String,
    pub photo_id: String,
    pub source_asset_id: String,
    pub source_sha256: String,
    pub parameter_hash: String,
    pub mime: String,
    pub state: String,
    pub updated_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result_mime: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model_requested: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model_returned: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl JobRecord {
    pub fn public_json(&self) -> Value {
        let mut obj = json!({
            "requestId": self.request_id,
            "sessionId": self.session_id,
            "photoId": self.photo_id,
            "sourceSha256": self.source_sha256,
            "state": self.state,
            "promptVersion": "measurement-line-drawing-v1",
            "error": self.error,
        });
        if let Some(mr) = &self.model_requested {
            obj["modelRequested"] = json!(mr);
        }
        if let Some(mret) = &self.model_returned {
            obj["modelReturned"] = json!(mret);
        }
        obj
    }
}

#[derive(Clone)]
struct QueuedEntry {
    job: JobRecord,
    cfg: XaiConfig,
}

struct JobsRuntimeState {
    running: HashSet<String>,
    queued_order: VecDeque<String>,
    queued_map: HashMap<String, QueuedEntry>,
}

#[derive(Clone)]
pub struct MeasurementPhotoJobs {
    inner: Arc<MeasurementPhotoJobsInner>,
}

struct MeasurementPhotoJobsInner {
    root_dir: PathBuf,
    max_concurrent: usize,
    ai_gate: Arc<AiConcurrencyGate>,
    store: Option<SyncBackend>,
    provider: JobProviderFn,
    io_lock: AsyncMutex<()>,
    runtime: StdMutex<JobsRuntimeState>,
}

pub struct JobBinaryResult {
    pub mime: String,
    pub bytes: Vec<u8>,
}

impl MeasurementPhotoJobs {
    pub fn new(
        root_dir: PathBuf,
        max_concurrent: usize,
        ai_gate: Arc<AiConcurrencyGate>,
        store: Option<SyncBackend>,
        xai_client: XaiClient,
    ) -> Self {
        let provider: JobProviderFn = Arc::new(move |data_url, cfg| {
            let client = xai_client.clone();
            Box::pin(async move {
                client
                    .clarify_measurement_photo_to_line_drawing(&cfg, &data_url)
                    .await
            })
        });
        Self::with_provider(root_dir, max_concurrent, ai_gate, store, provider)
    }

    pub fn with_provider(
        root_dir: PathBuf,
        max_concurrent: usize,
        ai_gate: Arc<AiConcurrencyGate>,
        store: Option<SyncBackend>,
        provider: JobProviderFn,
    ) -> Self {
        Self {
            inner: Arc::new(MeasurementPhotoJobsInner {
                root_dir,
                max_concurrent: max_concurrent.max(1),
                ai_gate,
                store,
                provider,
                io_lock: AsyncMutex::new(()),
                runtime: StdMutex::new(JobsRuntimeState {
                    running: HashSet::new(),
                    queued_order: VecDeque::new(),
                    queued_map: HashMap::new(),
                }),
            }),
        }
    }

    fn job_path(&self, sid: &str, rid: &str, suffix: &str) -> Result<PathBuf, AppError> {
        if !is_safe_session_id(sid) || !is_photo_id(rid) {
            return Err(AppError::bad_request("ID de job inválido."));
        }
        let rid_stem = safe_request_file_stem(rid);
        Ok(self
            .inner
            .root_dir
            .join(format!("{sid}.{rid_stem}.{suffix}")))
    }

    async fn is_deleted(&self, sid: &str) -> Result<bool, AppError> {
        match &self.inner.store {
            Some(s) => s.is_session_deleted(sid).await,
            None => Ok(false),
        }
    }

    async fn write_record(&self, job: &JobRecord) -> Result<(), AppError> {
        tokio::fs::create_dir_all(&self.inner.root_dir).await?;
        let file = self.job_path(&job.session_id, &job.request_id, "json")?;
        let rid_stem = safe_request_file_stem(&job.request_id);
        let temp = self.inner.root_dir.join(format!(
            "{}.{}.{}.tmp",
            job.session_id,
            rid_stem,
            Uuid::new_v4()
        ));
        let serialized = serde_json::to_vec(job)
            .map_err(|_| AppError::service_unavailable("Falha ao serializar job."))?;
        tokio::fs::write(&temp, &serialized).await?;
        tokio::fs::rename(&temp, &file).await?;
        if let Some(store) = &self.inner.store {
            let val = serde_json::to_value(job).unwrap_or_else(|_| json!({}));
            store.save_photo_job_journal(&val).await?;
        }
        Ok(())
    }

    async fn read_record(&self, sid: &str, rid: &str) -> Result<Option<JobRecord>, AppError> {
        let file = self.job_path(sid, rid, "json")?;
        if let Some(store) = &self.inner.store {
            if let Some(stored_val) = store.load_photo_job_journal(sid, rid).await? {
                if let Ok(rec) = serde_json::from_value::<JobRecord>(stored_val) {
                    return Ok(Some(rec));
                }
            }
        }
        match tokio::fs::read(&file).await {
            Ok(bytes) => {
                let rec = serde_json::from_slice::<JobRecord>(&bytes)
                    .map_err(|_| AppError::service_unavailable("Journal de job corrompido."))?;
                Ok(Some(rec))
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(AppError::Io(e)),
        }
    }

    async fn remove_rasters(
        &self,
        sid: &str,
        rid: &str,
        suffixes: &[&str],
    ) -> Result<(), AppError> {
        for suffix in suffixes {
            let path = self.job_path(sid, rid, suffix)?;
            match tokio::fs::remove_file(&path).await {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(AppError::Io(e)),
            }
        }
        Ok(())
    }

    fn is_running(&self, key: &str) -> bool {
        self.inner.runtime.lock().unwrap().running.contains(key)
    }

    fn running_count(&self) -> usize {
        self.inner.runtime.lock().unwrap().running.len()
    }

    fn maybe_spawn(&self, job: JobRecord, cfg: XaiConfig) {
        let key = format!("{}:{}", job.session_id, job.request_id);
        {
            let mut rt = self.inner.runtime.lock().unwrap();
            if rt.running.contains(&key) {
                return;
            }
            if rt.running.len() >= self.inner.max_concurrent || !self.inner.ai_gate.can_start() {
                if !rt.queued_map.contains_key(&key) {
                    rt.queued_order.push_back(key.clone());
                }
                rt.queued_map.insert(key, QueuedEntry { job, cfg });
                return;
            }
            rt.running.insert(key.clone());
        }

        let Some(owned_permit) = self.inner.ai_gate.try_acquire_owned() else {
            let mut rt = self.inner.runtime.lock().unwrap();
            rt.running.remove(&key);
            if !rt.queued_map.contains_key(&key) {
                rt.queued_order.push_back(key.clone());
            }
            rt.queued_map.insert(key, QueuedEntry { job, cfg });
            return;
        };

        let this = self.clone();
        tokio::spawn(async move {
            let _permit = owned_permit;
            this.execute_job(job, cfg).await;
            drop(_permit);
            this.finish_and_drain(&key);
        });
    }

    fn finish_and_drain(&self, finished_key: &str) {
        let mut to_start = Vec::new();
        {
            let mut rt = self.inner.runtime.lock().unwrap();
            rt.running.remove(finished_key);
            while rt.running.len() + to_start.len() < self.inner.max_concurrent {
                let Some(next_key) = rt.queued_order.pop_front() else {
                    break;
                };
                if let Some(entry) = rt.queued_map.remove(&next_key) {
                    if !rt.running.contains(&next_key) {
                        to_start.push(entry);
                    }
                }
            }
        }
        for entry in to_start {
            self.maybe_spawn(entry.job, entry.cfg);
        }
    }

    async fn execute_job(&self, mut job: JobRecord, cfg: XaiConfig) {
        let step1 = {
            let _guard = self.inner.io_lock.lock().await;
            async {
                let Some(latest) = self.read_record(&job.session_id, &job.request_id).await? else {
                    return Ok::<bool, AppError>(false);
                };
                if latest.state != "queued" {
                    return Ok(false);
                }
                if self.is_deleted(&job.session_id).await? {
                    job.state = "cancelled".to_string();
                    self.write_record(&job).await?;
                    self.remove_rasters(&job.session_id, &job.request_id, &["source", "result"])
                        .await?;
                    return Ok(false);
                }
                job.state = "sending".to_string();
                job.updated_at = now_rfc3339_millis_z();
                self.write_record(&job).await?;
                Ok(true)
            }
            .await
        };

        let Ok(true) = step1 else {
            return;
        };

        type JobRunSuccess = (String, Vec<u8>, String, Option<String>);
        let outcome: Result<JobRunSuccess, Option<&'static str>> = async {
            let src_path = self
                .job_path(&job.session_id, &job.request_id, "source")
                .map_err(|_| None)?;
            let src_bytes = tokio::fs::read(&src_path).await.map_err(|_| None)?;
            let b64 = base64::engine::general_purpose::STANDARD.encode(&src_bytes);
            let data_url = format!("data:{};base64,{b64}", job.mime);

            let fut = (self.inner.provider)(data_url, cfg);
            let res = tokio::time::timeout(std::time::Duration::from_secs(120), fut)
                .await
                .map_err(|_| None)?
                .map_err(|e| e.code)?;

            let inspected =
                inspect_image_data_url(&res.data_url, MAX_JOB_RESULT_BYTES).map_err(|_| None)?;
            let (w, h) = raster_dimensions(&inspected.bytes, &inspected.mime).map_err(|_| None)?;
            if w == 0 || h == 0 || (w as u64) * (h as u64) > MAX_MEASUREMENT_PIXELS {
                return Err(None);
            }
            Ok((
                inspected.mime,
                inspected.bytes,
                res.model_requested,
                res.model_returned,
            ))
        }
        .await;

        use base64::Engine as _;
        let _guard = self.inner.io_lock.lock().await;
        match outcome {
            Ok((result_mime, bytes, model_req, model_ret)) => {
                let latest = self
                    .read_record(&job.session_id, &job.request_id)
                    .await
                    .ok()
                    .flatten();
                let deleted = self.is_deleted(&job.session_id).await.unwrap_or(false);
                if latest.as_ref().is_some_and(|l| l.state == "cancelled") || deleted {
                    job.state = "cancelled".to_string();
                    let _ = self.write_record(&job).await;
                    let _ = self
                        .remove_rasters(&job.session_id, &job.request_id, &["source", "result"])
                        .await;
                    return;
                }
                if let Ok(res_path) = self.job_path(&job.session_id, &job.request_id, "result") {
                    if tokio::fs::write(&res_path, &bytes).await.is_ok() {
                        job.state = "ready".to_string();
                        job.result_mime = Some(result_mime);
                        job.model_requested = Some(model_req);
                        job.model_returned = model_ret;
                        job.updated_at = now_rfc3339_millis_z();
                        let _ = self.write_record(&job).await;
                        let _ = self
                            .remove_rasters(&job.session_id, &job.request_id, &["source"])
                            .await;
                    }
                }
            }
            Err(err_code) => {
                let latest = self
                    .read_record(&job.session_id, &job.request_id)
                    .await
                    .ok()
                    .flatten();
                if latest.as_ref().is_some_and(|l| l.state == "cancelled") {
                    return;
                }
                job.state = if matches!(err_code, Some("XAI_EDIT_REJECTED" | "XAI_NOT_CONFIGURED"))
                {
                    "failed".to_string()
                } else {
                    "outcome_unknown".to_string()
                };
                job.error = Some(
                    "A geração não foi concluída. Consulte o estado antes de tentar outra geração."
                        .to_string(),
                );
                job.updated_at = now_rfc3339_millis_z();
                let _ = self.write_record(&job).await;
                let _ = self
                    .remove_rasters(&job.session_id, &job.request_id, &["source"])
                    .await;
            }
        }
    }

    async fn status_locked(
        &self,
        sid: &str,
        rid: &str,
        cfg: Option<&XaiConfig>,
    ) -> Result<JobRecord, AppError> {
        let Some(mut j) = self.read_record(sid, rid).await? else {
            return Err(AppError::not_found("Job não encontrado."));
        };
        if self.is_deleted(sid).await? {
            j.state = "cancelled".to_string();
            self.write_record(&j).await?;
            self.remove_rasters(sid, rid, &["source", "result"]).await?;
            return Err(AppError::gone("SESSION_DELETED", "Sessão excluída."));
        }
        let key = format!("{sid}:{rid}");
        if j.state == "sending" && !self.is_running(&key) {
            j.state = "outcome_unknown".to_string();
            j.updated_at = now_rfc3339_millis_z();
            self.write_record(&j).await?;
            self.remove_rasters(sid, rid, &["source"]).await?;
        }
        if j.state == "queued" {
            if let Some(c) = cfg {
                self.maybe_spawn(j.clone(), c.clone());
            }
        }
        if j.state == "ready" {
            let expired = DateTime::parse_from_rfc3339(&j.updated_at)
                .map(|dt| (Utc::now() - dt.with_timezone(&Utc)).num_seconds() > JOB_TTL_SECS)
                .unwrap_or(false);
            if expired {
                j.state = "expired".to_string();
                self.write_record(&j).await?;
                self.remove_rasters(sid, rid, &["source", "result"]).await?;
            }
        }
        Ok(j)
    }

    pub async fn create(&self, body: &Value, cfg: &XaiConfig) -> Result<Value, AppError> {
        let _guard = self.inner.io_lock.lock().await;
        tokio::fs::create_dir_all(&self.inner.root_dir).await?;

        let session_id = body
            .get("sessionId")
            .and_then(Value::as_str)
            .filter(|s| is_safe_session_id(s))
            .map(str::to_string);
        let get_photo_id = |k: &str| {
            body.get(k)
                .and_then(Value::as_str)
                .filter(|s| is_photo_id(s))
                .map(str::to_string)
        };
        let (Some(session_id), Some(request_id), Some(photo_id), Some(source_asset_id)) = (
            session_id,
            get_photo_id("requestId"),
            get_photo_id("photoId"),
            get_photo_id("sourceAssetId"),
        ) else {
            return Err(AppError::bad_request("Identidade do job inválida."));
        };

        if self.is_deleted(&session_id).await? {
            return Err(AppError::gone("SESSION_DELETED", "Sessão excluída."));
        }

        let source_data_url = body
            .get("sourceDataUrl")
            .and_then(Value::as_str)
            .unwrap_or("");
        let inspected = inspect_image_data_url(source_data_url, MAX_MEASUREMENT_IMAGE_BYTES)
            .map_err(|_| AppError::bad_request("Imagem de origem inválida."))?;
        let (w, h) = raster_dimensions(&inspected.bytes, &inspected.mime)
            .map_err(|_| AppError::bad_request("Dimensões de imagem inválidas."))?;
        if w == 0 || h == 0 || (w as u64) * (h as u64) > MAX_MEASUREMENT_PIXELS {
            return Err(AppError::bad_request("Dimensões de imagem inválidas."));
        }

        let source_sha256 = body
            .get("sourceSha256")
            .and_then(Value::as_str)
            .unwrap_or("");
        if sha256_hex(&inspected.bytes) != source_sha256 {
            return Err(AppError::bad_request("Hash de origem divergente."));
        }

        let param_json = serde_json::to_string(&json!([
            session_id,
            photo_id,
            source_asset_id,
            source_sha256,
            "measurement-line-drawing-v1"
        ]))
        .unwrap_or_default();
        let parameter_hash = sha256_hex(param_json.as_bytes());

        if let Some(existing) = self.read_record(&session_id, &request_id).await? {
            if existing.parameter_hash != parameter_hash {
                return Err(AppError::conflict(
                    None,
                    "Request ID reutilizado com outra origem.",
                ));
            }
            let updated = self
                .status_locked(&session_id, &request_id, Some(cfg))
                .await?;
            return Ok(updated.public_json());
        }

        let mut dir = tokio::fs::read_dir(&self.inner.root_dir).await?;
        while let Some(entry) = dir.next_entry().await? {
            let fname = entry.file_name().to_string_lossy().to_string();
            if !fname.ends_with(".json") {
                continue;
            }
            let Ok(bytes) = tokio::fs::read(entry.path()).await else {
                continue;
            };
            let Ok(mut j) = serde_json::from_slice::<JobRecord>(&bytes) else {
                continue;
            };
            let job_key = format!("{}:{}", j.session_id, j.request_id);
            if j.state == "sending"
                && !self.is_running(&job_key)
                && is_safe_session_id(&j.session_id)
                && is_photo_id(&j.request_id)
            {
                j.state = "outcome_unknown".to_string();
                j.updated_at = now_rfc3339_millis_z();
                let _ = self.write_record(&j).await;
                let _ = self
                    .remove_rasters(&j.session_id, &j.request_id, &["source"])
                    .await;
            }
            if j.state == "ready" && is_safe_session_id(&j.session_id) && is_photo_id(&j.request_id)
            {
                let expired = DateTime::parse_from_rfc3339(&j.updated_at)
                    .map(|dt| (Utc::now() - dt.with_timezone(&Utc)).num_seconds() > JOB_TTL_SECS)
                    .unwrap_or(true);
                if expired {
                    j.state = "expired".to_string();
                    let _ = self.write_record(&j).await;
                    let _ = self
                        .remove_rasters(&j.session_id, &j.request_id, &["source", "result"])
                        .await;
                }
            }
            if j.session_id == session_id
                && j.photo_id == photo_id
                && matches!(j.state.as_str(), "queued" | "sending")
            {
                return Err(AppError::conflict(
                    None,
                    "Já existe uma geração pendente para esta foto.",
                ));
            }
        }

        if self.running_count() >= self.inner.max_concurrent {
            return Err(AppError::rate_limited(1, "Aguarde a geração em andamento."));
        }

        let job = JobRecord {
            session_id: session_id.clone(),
            request_id: request_id.clone(),
            photo_id,
            source_asset_id,
            source_sha256: source_sha256.to_string(),
            parameter_hash,
            mime: inspected.mime,
            state: "queued".to_string(),
            updated_at: now_rfc3339_millis_z(),
            result_mime: None,
            model_requested: None,
            model_returned: None,
            error: None,
        };

        let src_path = self.job_path(&session_id, &request_id, "source")?;
        let mut f = tokio::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&src_path)
            .await?;
        use tokio::io::AsyncWriteExt;
        f.write_all(&inspected.bytes).await?;
        f.flush().await?;
        drop(f);

        self.write_record(&job).await?;
        let resp = job.public_json();
        self.maybe_spawn(job, cfg.clone());
        Ok(resp)
    }

    pub async fn get(&self, sid: &str, rid: &str, cfg: &XaiConfig) -> Result<Value, AppError> {
        let _guard = self.inner.io_lock.lock().await;
        let j = self.status_locked(sid, rid, Some(cfg)).await?;
        Ok(j.public_json())
    }

    pub async fn result(&self, sid: &str, rid: &str) -> Result<JobBinaryResult, AppError> {
        let _guard = self.inner.io_lock.lock().await;
        let j = self.status_locked(sid, rid, None).await?;
        if j.state != "ready" {
            return Err(AppError::conflict(None, "Resultado indisponível."));
        }
        let res_path = self.job_path(sid, rid, "result")?;
        let bytes = tokio::fs::read(&res_path).await?;
        Ok(JobBinaryResult {
            mime: j
                .result_mime
                .unwrap_or_else(|| "application/octet-stream".to_string()),
            bytes,
        })
    }

    pub async fn cancel(&self, sid: &str, rid: &str) -> Result<Option<Value>, AppError> {
        let _guard = self.inner.io_lock.lock().await;
        let Some(mut j) = self.read_record(sid, rid).await? else {
            return Ok(None);
        };
        {
            let mut rt = self.inner.runtime.lock().unwrap();
            let key = format!("{sid}:{rid}");
            rt.queued_map.remove(&key);
            rt.queued_order.retain(|k| k != &key);
        }
        j.state = "cancelled".to_string();
        self.write_record(&j).await?;
        self.remove_rasters(sid, rid, &["source", "result"]).await?;
        Ok(Some(j.public_json()))
    }

    pub async fn purge_session(&self, sid: &str) -> Result<(), AppError> {
        let _guard = self.inner.io_lock.lock().await;
        if !is_safe_session_id(sid) {
            return Ok(());
        }
        if let Some(store) = &self.inner.store {
            let _ = store.purge_photo_job_journals(sid).await;
        }
        {
            let mut rt = self.inner.runtime.lock().unwrap();
            let prefix = format!("{sid}:");
            rt.queued_map.retain(|k, _| !k.starts_with(&prefix));
            rt.queued_order.retain(|k| !k.starts_with(&prefix));
        }
        let mut dir = match tokio::fs::read_dir(&self.inner.root_dir).await {
            Ok(d) => d,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(AppError::Io(e)),
        };
        let prefix = format!("{sid}.");
        while let Some(entry) = dir.next_entry().await? {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with(&prefix) {
                match tokio::fs::remove_file(entry.path()).await {
                    Ok(()) => {}
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                    Err(e) => return Err(AppError::Io(e)),
                }
            }
        }
        Ok(())
    }
}
