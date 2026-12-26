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
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex as StdMutex,
};
use tokio::sync::Mutex as AsyncMutex;
use uuid::Uuid;

pub const JOB_TTL_SECS: i64 = 86_400;
pub const MAX_JOB_RESULT_BYTES: usize = 12 * 1024 * 1024;
pub const MAX_TOTAL_JOBS_DISK_BYTES: u64 = 256 * 1024 * 1024;
const EXPIRY_SWEEP_BATCH: usize = 8;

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

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ActiveJobIndexEntry {
    session_id: String,
    photo_id: String,
    request_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReadyJobIndexEntry {
    session_id: String,
    request_id: String,
    updated_at_epoch: i64,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ActiveJobsIndexFile {
    #[serde(default)]
    entries: Vec<ActiveJobIndexEntry>,
    #[serde(default)]
    has_ready_index: bool,
    #[serde(default)]
    ready: Vec<ReadyJobIndexEntry>,
}

#[derive(Default)]
struct JobsIndexState {
    initialized: bool,
    active_by_photo: HashMap<(String, String), String>,
    ready_deadlines: BTreeMap<(String, String), i64>,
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
    upstream_timeout_ms: u64,
    ai_gate: Arc<AiConcurrencyGate>,
    store: Option<SyncBackend>,
    provider: JobProviderFn,
    io_lock: AsyncMutex<JobsIndexState>,
    runtime: StdMutex<JobsRuntimeState>,
    fs_reads: AtomicU64,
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
        Self::with_timeout(
            root_dir,
            max_concurrent,
            ai_gate,
            store,
            xai_client,
            120_000,
        )
    }

    pub fn with_timeout(
        root_dir: PathBuf,
        max_concurrent: usize,
        ai_gate: Arc<AiConcurrencyGate>,
        store: Option<SyncBackend>,
        xai_client: XaiClient,
        upstream_timeout_ms: u64,
    ) -> Self {
        let timeout_dur = std::time::Duration::from_millis(upstream_timeout_ms.max(1));
        let provider: JobProviderFn = Arc::new(move |data_url, cfg| {
            let client = xai_client.clone();
            Box::pin(async move {
                client
                    .clarify_measurement_photo_with_timeout(&cfg, &data_url, timeout_dur)
                    .await
            })
        });
        Self::with_provider_and_timeout(
            root_dir,
            max_concurrent,
            ai_gate,
            store,
            provider,
            upstream_timeout_ms,
        )
    }

    pub fn with_provider(
        root_dir: PathBuf,
        max_concurrent: usize,
        ai_gate: Arc<AiConcurrencyGate>,
        store: Option<SyncBackend>,
        provider: JobProviderFn,
    ) -> Self {
        Self::with_provider_and_timeout(root_dir, max_concurrent, ai_gate, store, provider, 120_000)
    }

    pub fn with_provider_and_timeout(
        root_dir: PathBuf,
        max_concurrent: usize,
        ai_gate: Arc<AiConcurrencyGate>,
        store: Option<SyncBackend>,
        provider: JobProviderFn,
        upstream_timeout_ms: u64,
    ) -> Self {
        Self {
            inner: Arc::new(MeasurementPhotoJobsInner {
                root_dir,
                max_concurrent: max_concurrent.max(1),
                upstream_timeout_ms: upstream_timeout_ms.max(1),
                ai_gate,
                store,
                provider,
                io_lock: AsyncMutex::new(JobsIndexState::default()),
                runtime: StdMutex::new(JobsRuntimeState {
                    running: HashSet::new(),
                    queued_order: VecDeque::new(),
                    queued_map: HashMap::new(),
                }),
                fs_reads: AtomicU64::new(0),
            }),
        }
    }

    pub fn fs_read_count(&self) -> u64 {
        self.inner.fs_reads.load(Ordering::Relaxed)
    }

    async fn tracked_fs_read(&self, path: &std::path::Path) -> std::io::Result<Vec<u8>> {
        self.inner.fs_reads.fetch_add(1, Ordering::Relaxed);
        tokio::fs::read(path).await
    }

    fn active_index_path(&self) -> PathBuf {
        self.inner.root_dir.join("active-jobs.json")
    }

    fn session_dir(&self, sid: &str) -> Result<PathBuf, AppError> {
        if !is_safe_session_id(sid) {
            return Err(AppError::bad_request("ID de job inválido."));
        }
        let prefix: String = sid
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .take(32)
            .collect();
        let digest = sha256_hex(sid.as_bytes());
        Ok(self
            .inner
            .root_dir
            .join("sessions")
            .join(format!("{prefix}_{}", &digest[..32])))
    }

    fn job_path(&self, sid: &str, rid: &str, suffix: &str) -> Result<PathBuf, AppError> {
        if !is_safe_session_id(sid) || !is_photo_id(rid) {
            return Err(AppError::bad_request("ID de job inválido."));
        }
        let rid_stem = safe_request_file_stem(rid);
        Ok(self.session_dir(sid)?.join(format!("{rid_stem}.{suffix}")))
    }

    fn legacy_job_path(&self, sid: &str, rid: &str, suffix: &str) -> Result<PathBuf, AppError> {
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

    async fn persist_active_index(&self, idx: &JobsIndexState) -> Result<(), AppError> {
        tokio::fs::create_dir_all(&self.inner.root_dir).await?;
        let entries: Vec<ActiveJobIndexEntry> = idx
            .active_by_photo
            .iter()
            .map(|((sid, pid), rid)| ActiveJobIndexEntry {
                session_id: sid.clone(),
                photo_id: pid.clone(),
                request_id: rid.clone(),
            })
            .collect();
        let ready: Vec<ReadyJobIndexEntry> = idx
            .ready_deadlines
            .iter()
            .map(|((sid, rid), &ts)| ReadyJobIndexEntry {
                session_id: sid.clone(),
                request_id: rid.clone(),
                updated_at_epoch: ts,
            })
            .collect();
        let serialized = serde_json::to_vec(&ActiveJobsIndexFile {
            entries,
            has_ready_index: true,
            ready,
        })
        .map_err(|_| AppError::service_unavailable("Falha ao serializar índice de jobs."))?;
        let file = self.active_index_path();
        let temp = self
            .inner
            .root_dir
            .join(format!("active-jobs.{}.tmp", Uuid::new_v4()));
        tokio::fs::write(&temp, &serialized).await?;
        if let Err(e) = tokio::fs::rename(&temp, &file).await {
            let _ = tokio::fs::remove_file(&temp).await;
            return Err(AppError::Io(e));
        }
        Ok(())
    }

    async fn sync_job_index(&self, idx: &mut JobsIndexState, job: &JobRecord) {
        let pkey = (job.session_id.clone(), job.photo_id.clone());
        let rkey = (job.session_id.clone(), job.request_id.clone());
        let mut index_changed = false;
        if matches!(job.state.as_str(), "queued" | "sending") {
            if idx.active_by_photo.get(&pkey) != Some(&job.request_id) {
                idx.active_by_photo.insert(pkey, job.request_id.clone());
                index_changed = true;
            }
            if idx.ready_deadlines.remove(&rkey).is_some() {
                index_changed = true;
            }
        } else {
            if idx.active_by_photo.get(&pkey) == Some(&job.request_id) {
                idx.active_by_photo.remove(&pkey);
                index_changed = true;
            }
            if job.state == "ready" {
                let ts = DateTime::parse_from_rfc3339(&job.updated_at)
                    .map(|dt| dt.timestamp())
                    .unwrap_or_else(|_| Utc::now().timestamp());
                if idx.ready_deadlines.insert(rkey, ts) != Some(ts) {
                    index_changed = true;
                }
            } else if idx.ready_deadlines.remove(&rkey).is_some() {
                index_changed = true;
            }
        }
        if index_changed {
            let _ = self.persist_active_index(idx).await;
        }
    }

    async fn ensure_index_initialized(&self, idx: &mut JobsIndexState) -> Result<(), AppError> {
        if idx.initialized {
            return Ok(());
        }
        idx.initialized = true;
        tokio::fs::create_dir_all(&self.inner.root_dir).await?;
        match self.tracked_fs_read(&self.active_index_path()).await {
            Ok(bytes) => {
                if let Ok(parsed) = serde_json::from_slice::<ActiveJobsIndexFile>(&bytes) {
                    let mut dirty = false;
                    for e in parsed.entries {
                        if !is_safe_session_id(&e.session_id)
                            || !is_photo_id(&e.photo_id)
                            || !is_photo_id(&e.request_id)
                        {
                            dirty = true;
                            continue;
                        }
                        if let Ok(Some(mut j)) =
                            self.read_record(idx, &e.session_id, &e.request_id).await
                        {
                            let job_key = format!("{}:{}", j.session_id, j.request_id);
                            if j.state == "sending" && !self.is_running(&job_key) {
                                if let Some(recovered_mime) = self
                                    .try_recover_completed_result(&j.session_id, &j.request_id)
                                    .await
                                {
                                    j.state = "ready".to_string();
                                    j.result_mime = Some(recovered_mime);
                                    j.updated_at = now_rfc3339_millis_z();
                                    let _ = self.write_record_raw(&j).await;
                                    let _ = self
                                        .remove_rasters(&j.session_id, &j.request_id, &["source"])
                                        .await;
                                    let ts = Utc::now().timestamp();
                                    idx.ready_deadlines.insert((j.session_id, j.request_id), ts);
                                } else {
                                    j.state = "outcome_unknown".to_string();
                                    j.updated_at = now_rfc3339_millis_z();
                                    let _ = self.write_record_raw(&j).await;
                                    let _ = self
                                        .remove_rasters(
                                            &j.session_id,
                                            &j.request_id,
                                            &["source", "result"],
                                        )
                                        .await;
                                }
                                dirty = true;
                            } else if j.state == "queued" {
                                idx.active_by_photo
                                    .insert((e.session_id, e.photo_id), e.request_id);
                            } else {
                                dirty = true;
                                if j.state == "ready" {
                                    let ts = DateTime::parse_from_rfc3339(&j.updated_at)
                                        .map(|dt| dt.timestamp())
                                        .unwrap_or_else(|_| Utc::now().timestamp());
                                    idx.ready_deadlines.insert((j.session_id, j.request_id), ts);
                                }
                            }
                        } else {
                            dirty = true;
                        }
                    }

                    if parsed.has_ready_index {
                        for r in parsed.ready {
                            if is_safe_session_id(&r.session_id) && is_photo_id(&r.request_id) {
                                idx.ready_deadlines
                                    .insert((r.session_id, r.request_id), r.updated_at_epoch);
                            } else {
                                dirty = true;
                            }
                        }
                    } else {
                        // Legacy v1 active-jobs.json without `hasReadyIndex`: discover live `.result` rasters once
                        dirty = true;
                        let mut scan_dirs = vec![self.inner.root_dir.clone()];
                        if let Ok(mut sroot) =
                            tokio::fs::read_dir(self.inner.root_dir.join("sessions")).await
                        {
                            while let Ok(Some(entry)) = sroot.next_entry().await {
                                if entry.file_type().await.is_ok_and(|t| t.is_dir()) {
                                    scan_dirs.push(entry.path());
                                }
                            }
                        }
                        for dir_path in scan_dirs {
                            let Ok(mut rd) = tokio::fs::read_dir(&dir_path).await else {
                                continue;
                            };
                            while let Ok(Some(entry)) = rd.next_entry().await {
                                let fname = entry.file_name().to_string_lossy().to_string();
                                if !fname.ends_with(".result") {
                                    continue;
                                }
                                let json_path = entry.path().with_extension("json");
                                let Ok(jbytes) = self.tracked_fs_read(&json_path).await else {
                                    continue;
                                };
                                let Ok(j) = serde_json::from_slice::<JobRecord>(&jbytes) else {
                                    continue;
                                };
                                if j.state == "ready"
                                    && is_safe_session_id(&j.session_id)
                                    && is_photo_id(&j.request_id)
                                {
                                    let ts = DateTime::parse_from_rfc3339(&j.updated_at)
                                        .map(|dt| dt.timestamp())
                                        .unwrap_or_else(|_| Utc::now().timestamp());
                                    idx.ready_deadlines.insert((j.session_id, j.request_id), ts);
                                }
                            }
                        }
                    }

                    if dirty {
                        let _ = self.persist_active_index(idx).await;
                    }
                    return Ok(());
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(AppError::Io(e)),
        }

        // One-time migration when active-jobs.json does not exist yet
        let mut scan_dirs = vec![self.inner.root_dir.clone()];
        if let Ok(mut sroot) = tokio::fs::read_dir(self.inner.root_dir.join("sessions")).await {
            while let Ok(Some(entry)) = sroot.next_entry().await {
                if entry.file_type().await.is_ok_and(|t| t.is_dir()) {
                    scan_dirs.push(entry.path());
                }
            }
        }
        for dir_path in scan_dirs {
            let Ok(mut rd) = tokio::fs::read_dir(&dir_path).await else {
                continue;
            };
            while let Ok(Some(entry)) = rd.next_entry().await {
                let fname = entry.file_name().to_string_lossy().to_string();
                if !fname.ends_with(".json") || fname == "active-jobs.json" {
                    continue;
                }
                let Ok(bytes) = self.tracked_fs_read(&entry.path()).await else {
                    continue;
                };
                let Ok(mut j) = serde_json::from_slice::<JobRecord>(&bytes) else {
                    continue;
                };
                if !is_safe_session_id(&j.session_id) || !is_photo_id(&j.request_id) {
                    continue;
                }
                let job_key = format!("{}:{}", j.session_id, j.request_id);
                if j.state == "sending" && !self.is_running(&job_key) {
                    if let Some(recovered_mime) = self
                        .try_recover_completed_result(&j.session_id, &j.request_id)
                        .await
                    {
                        j.state = "ready".to_string();
                        j.result_mime = Some(recovered_mime);
                        j.updated_at = now_rfc3339_millis_z();
                        let _ = self.write_record_raw(&j).await;
                        let _ = self
                            .remove_rasters(&j.session_id, &j.request_id, &["source"])
                            .await;
                        let ts = Utc::now().timestamp();
                        idx.ready_deadlines.insert((j.session_id, j.request_id), ts);
                    } else {
                        j.state = "outcome_unknown".to_string();
                        j.updated_at = now_rfc3339_millis_z();
                        let _ = self.write_record_raw(&j).await;
                        let _ = self
                            .remove_rasters(&j.session_id, &j.request_id, &["source", "result"])
                            .await;
                    }
                } else if j.state == "queued" && is_photo_id(&j.photo_id) {
                    idx.active_by_photo
                        .insert((j.session_id.clone(), j.photo_id.clone()), j.request_id);
                } else if j.state == "ready" {
                    let ts = DateTime::parse_from_rfc3339(&j.updated_at)
                        .map(|dt| dt.timestamp())
                        .unwrap_or_else(|_| Utc::now().timestamp());
                    idx.ready_deadlines.insert((j.session_id, j.request_id), ts);
                }
            }
        }
        let _ = self.persist_active_index(idx).await;
        Ok(())
    }

    async fn write_intent(&self, job: &JobRecord) -> Result<(), AppError> {
        let sdir = self.session_dir(&job.session_id)?;
        tokio::fs::create_dir_all(&sdir).await?;
        let file = self.job_path(&job.session_id, &job.request_id, "intent")?;
        let rid_stem = safe_request_file_stem(&job.request_id);
        let temp = sdir.join(format!("{rid_stem}.intent.{}.tmp", Uuid::new_v4()));
        let serialized = serde_json::to_vec(job)
            .map_err(|_| AppError::service_unavailable("Falha ao serializar intenção de job."))?;
        tokio::fs::write(&temp, &serialized).await?;
        tokio::fs::rename(&temp, &file).await?;
        Ok(())
    }

    async fn read_intent(&self, sid: &str, rid: &str) -> Result<Option<JobRecord>, AppError> {
        let file = self.job_path(sid, rid, "intent")?;
        match self.tracked_fs_read(&file).await {
            Ok(bytes) => {
                let rec = serde_json::from_slice::<JobRecord>(&bytes)
                    .map_err(|_| AppError::service_unavailable("Intenção de job corrompida."))?;
                Ok(Some(rec))
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(AppError::Io(e)),
        }
    }

    async fn clear_intent_and_source_temps(&self, sid: &str, rid: &str) {
        if let Ok(intent_file) = self.job_path(sid, rid, "intent") {
            let _ = tokio::fs::remove_file(&intent_file).await;
        }
        if let Ok(sdir) = self.session_dir(sid) {
            let prefix = format!("{}.source.", safe_request_file_stem(rid));
            if let Ok(mut rd) = tokio::fs::read_dir(&sdir).await {
                while let Ok(Some(entry)) = rd.next_entry().await {
                    let fname = entry.file_name().to_string_lossy().to_string();
                    if fname.starts_with(&prefix) && fname.ends_with(".tmp") {
                        let _ = tokio::fs::remove_file(entry.path()).await;
                    }
                }
            }
        }
    }

    async fn write_record_raw(&self, job: &JobRecord) -> Result<(), AppError> {
        let sdir = self.session_dir(&job.session_id)?;
        tokio::fs::create_dir_all(&sdir).await?;
        let file = self.job_path(&job.session_id, &job.request_id, "json")?;
        let rid_stem = safe_request_file_stem(&job.request_id);
        let temp = sdir.join(format!("{rid_stem}.{}.tmp", Uuid::new_v4()));
        let serialized = serde_json::to_vec(job)
            .map_err(|_| AppError::service_unavailable("Falha ao serializar job."))?;
        tokio::fs::write(&temp, &serialized).await?;
        if let Err(e) = tokio::fs::rename(&temp, &file).await {
            let _ = tokio::fs::remove_file(&temp).await;
            return Err(AppError::Io(e));
        }
        if let Ok(legacy_json) = self.legacy_job_path(&job.session_id, &job.request_id, "json") {
            if let Ok(bytes) = self.tracked_fs_read(&legacy_json).await {
                if serde_json::from_slice::<JobRecord>(&bytes)
                    .map(|rec| rec.session_id == job.session_id && rec.request_id == job.request_id)
                    .unwrap_or(false)
                {
                    let _ = tokio::fs::remove_file(&legacy_json).await;
                }
            }
        }
        if let Some(store) = &self.inner.store {
            let val = serde_json::to_value(job).unwrap_or_else(|_| json!({}));
            store.save_photo_job_journal(&val).await?;
        }
        Ok(())
    }

    async fn write_record(
        &self,
        idx: &mut JobsIndexState,
        job: &JobRecord,
    ) -> Result<(), AppError> {
        self.write_record_raw(job).await?;
        self.sync_job_index(idx, job).await;
        Ok(())
    }

    async fn read_record(
        &self,
        idx: &mut JobsIndexState,
        sid: &str,
        rid: &str,
    ) -> Result<Option<JobRecord>, AppError> {
        let mut mongo_rec: Option<JobRecord> = None;
        if let Some(store) = &self.inner.store {
            if let Some(stored_val) = store.load_photo_job_journal(sid, rid).await? {
                if let Ok(rec) = serde_json::from_value::<JobRecord>(stored_val) {
                    if rec.session_id == sid && rec.request_id == rid {
                        mongo_rec = Some(rec);
                    }
                }
            }
        }

        let file = self.job_path(sid, rid, "json")?;
        let mut disk_rec: Option<JobRecord> = match self.tracked_fs_read(&file).await {
            Ok(bytes) => Some(
                serde_json::from_slice::<JobRecord>(&bytes)
                    .map_err(|_| AppError::service_unavailable("Journal de job corrompido."))?,
            ),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(e) => return Err(AppError::Io(e)),
        };

        if disk_rec.is_none() {
            let legacy = self.legacy_job_path(sid, rid, "json")?;
            match self.tracked_fs_read(&legacy).await {
                Ok(bytes) => {
                    let rec = serde_json::from_slice::<JobRecord>(&bytes)
                        .map_err(|_| AppError::service_unavailable("Journal de job corrompido."))?;
                    if rec.session_id == sid && rec.request_id == rid {
                        disk_rec = Some(rec);
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(AppError::Io(e)),
            }
        }

        let is_terminal = |st: &str| matches!(st, "ready" | "failed" | "cancelled");
        match (mongo_rec, disk_rec) {
            (Some(m), Some(d)) => {
                let m_term = is_terminal(&m.state);
                let d_term = is_terminal(&d.state);
                if d_term && !m_term {
                    return Ok(Some(d));
                }
                if m_term && !d_term {
                    return Ok(Some(m));
                }
                let m_ts = DateTime::parse_from_rfc3339(&m.updated_at)
                    .map(|dt| dt.timestamp_millis())
                    .unwrap_or(0);
                let d_ts = DateTime::parse_from_rfc3339(&d.updated_at)
                    .map(|dt| dt.timestamp_millis())
                    .unwrap_or(0);
                return Ok(Some(if d_ts >= m_ts { d } else { m }));
            }
            (Some(m), None) => return Ok(Some(m)),
            (None, Some(d)) => return Ok(Some(d)),
            (None, None) => {}
        }
        // Reconcile recoverable intent if `.source` was already promoted before interruption (AUD-15)
        if let Some(mut intent) = self.read_intent(sid, rid).await? {
            if intent.session_id == sid && intent.request_id == rid {
                if let Ok(src_path) = self.job_path(sid, rid, "source") {
                    if let Ok(src_bytes) = self.tracked_fs_read(&src_path).await {
                        if sha256_hex(&src_bytes) == intent.source_sha256 {
                            intent.state = "queued".to_string();
                            intent.updated_at = now_rfc3339_millis_z();
                            self.write_record(idx, &intent).await?;
                            self.clear_intent_and_source_temps(sid, rid).await;
                            return Ok(Some(intent));
                        }
                    }
                }
            }
        }
        Ok(None)
    }

    async fn read_raster(&self, sid: &str, rid: &str, suffix: &str) -> Result<Vec<u8>, AppError> {
        let path = self.job_path(sid, rid, suffix)?;
        match self.tracked_fs_read(&path).await {
            Ok(bytes) => return Ok(bytes),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(AppError::Io(e)),
        }
        let legacy = self.legacy_job_path(sid, rid, suffix)?;
        Ok(self.tracked_fs_read(&legacy).await?)
    }

    async fn remove_rasters(
        &self,
        sid: &str,
        rid: &str,
        suffixes: &[&str],
    ) -> Result<(), AppError> {
        let legacy_foreign = match self.legacy_job_path(sid, rid, "json") {
            Ok(lj) => match self.tracked_fs_read(&lj).await {
                Ok(bytes) => serde_json::from_slice::<JobRecord>(&bytes)
                    .map(|rec| rec.session_id != sid || rec.request_id != rid)
                    .unwrap_or(false),
                Err(_) => false,
            },
            Err(_) => true,
        };
        for suffix in suffixes {
            let path = self.job_path(sid, rid, suffix)?;
            match tokio::fs::remove_file(&path).await {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(AppError::Io(e)),
            }
            if !legacy_foreign {
                let legacy = self.legacy_job_path(sid, rid, suffix)?;
                match tokio::fs::remove_file(&legacy).await {
                    Ok(()) => {}
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                    Err(e) => return Err(AppError::Io(e)),
                }
            }
        }
        Ok(())
    }

    async fn try_recover_completed_result(&self, sid: &str, rid: &str) -> Option<String> {
        let bytes = self.read_raster(sid, rid, "result").await.ok()?;
        if bytes.is_empty() || bytes.len() > MAX_JOB_RESULT_BYTES {
            return None;
        }
        let mime = if bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
            "image/png"
        } else if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
            "image/jpeg"
        } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
            "image/webp"
        } else {
            return None;
        };
        let (w, h) = raster_dimensions(&bytes, mime).ok()?;
        if w == 0 || h == 0 || (w as u64) * (h as u64) > MAX_MEASUREMENT_PIXELS {
            return None;
        }
        Some(mime.to_string())
    }

    async fn total_rasters_disk_bytes(&self) -> u64 {
        let mut total = 0u64;
        let mut dirs = vec![self.inner.root_dir.clone()];
        if let Ok(mut sroot) = tokio::fs::read_dir(self.inner.root_dir.join("sessions")).await {
            while let Ok(Some(entry)) = sroot.next_entry().await {
                if entry.file_type().await.is_ok_and(|t| t.is_dir()) {
                    dirs.push(entry.path());
                }
            }
        }
        for dir in dirs {
            let Ok(mut rd) = tokio::fs::read_dir(&dir).await else {
                continue;
            };
            while let Ok(Some(entry)) = rd.next_entry().await {
                let fname = entry.file_name().to_string_lossy().to_string();
                if fname.ends_with(".source")
                    || fname.ends_with(".result")
                    || fname.ends_with(".tmp")
                {
                    if let Ok(meta) = entry.metadata().await {
                        total = total.saturating_add(meta.len());
                    }
                }
            }
        }
        total
    }

    async fn enforce_disk_quota_locked(
        &self,
        idx: &mut JobsIndexState,
        incoming_bytes: u64,
    ) -> Result<(), AppError> {
        let mut used = self.total_rasters_disk_bytes().await;
        if used.saturating_add(incoming_bytes) <= MAX_TOTAL_JOBS_DISK_BYTES {
            return Ok(());
        }
        // Evict oldest ready rasters first when global 256 MiB quota is reached
        let mut ready_by_age: Vec<((String, String), i64)> = idx
            .ready_deadlines
            .iter()
            .map(|(k, &ts)| (k.clone(), ts))
            .collect();
        ready_by_age.sort_by_key(|(_, ts)| *ts);
        for ((sid, rid), _) in ready_by_age {
            if used.saturating_add(incoming_bytes) <= MAX_TOTAL_JOBS_DISK_BYTES {
                break;
            }
            if let Ok(Some(mut j)) = self.read_record(idx, &sid, &rid).await {
                if j.state == "ready" {
                    j.state = "expired".to_string();
                    let _ = self.write_record(idx, &j).await;
                    let _ = self.remove_rasters(&sid, &rid, &["source", "result"]).await;
                }
            } else {
                idx.ready_deadlines.remove(&(sid.clone(), rid.clone()));
                let _ = self.remove_rasters(&sid, &rid, &["source", "result"]).await;
            }
            used = self.total_rasters_disk_bytes().await;
        }
        if used.saturating_add(incoming_bytes) > MAX_TOTAL_JOBS_DISK_BYTES {
            return Err(AppError::coded(
                axum::http::StatusCode::TOO_MANY_REQUESTS,
                "JOB_STORAGE_QUOTA_EXCEEDED",
                "Cota temporária de armazenamento de fotos da fila atingida. Conclua ou aguarde os jobs atuais.",
            ));
        }
        Ok(())
    }

    pub async fn sweep_expired_batch(&self, max_batch: usize) -> usize {
        let mut idx = self.inner.io_lock.lock().await;
        if self.ensure_index_initialized(&mut idx).await.is_err() {
            return 0;
        }
        let now_secs = Utc::now().timestamp();
        let mut expired_entries: Vec<((String, String), i64)> = idx
            .ready_deadlines
            .iter()
            .filter(|(_, &ts)| now_secs.saturating_sub(ts) > JOB_TTL_SECS)
            .map(|(k, &ts)| (k.clone(), ts))
            .collect();
        expired_entries.sort_by_key(|(_, ts)| *ts);
        expired_entries.truncate(max_batch.max(1));
        let mut expired_count = 0;
        for ((sid, rid), _) in expired_entries {
            if self
                .remove_rasters(&sid, &rid, &["source", "result"])
                .await
                .is_err()
            {
                continue;
            }
            match self.read_record(&mut idx, &sid, &rid).await {
                Ok(Some(mut j)) if j.state == "ready" => {
                    j.state = "expired".to_string();
                    if self.write_record(&mut idx, &j).await.is_ok() {
                        expired_count += 1;
                    }
                }
                Ok(_) => {
                    idx.ready_deadlines.remove(&(sid, rid));
                    let _ = self.persist_active_index(&idx).await;
                }
                Err(_) => {}
            }
        }
        // AF-22: Prune terminal expired/acknowledged/cancelled/failed .json job records older than 7 days
        let terminal_cutoff_secs = now_secs.saturating_sub(7 * 86_400);
        let mut scan_dirs = vec![self.inner.root_dir.clone()];
        if let Ok(mut sroot) = tokio::fs::read_dir(self.inner.root_dir.join("sessions")).await {
            while let Ok(Some(entry)) = sroot.next_entry().await {
                if entry.file_type().await.is_ok_and(|t| t.is_dir()) {
                    scan_dirs.push(entry.path());
                }
            }
        }
        let mut removed_terminal = 0usize;
        'outer: for dir_path in scan_dirs {
            let Ok(mut rd) = tokio::fs::read_dir(&dir_path).await else {
                continue;
            };
            while let Ok(Some(entry)) = rd.next_entry().await {
                let fname = entry.file_name().to_string_lossy().to_string();
                if !fname.ends_with(".json") || fname == "active-jobs.json" {
                    continue;
                }
                let is_older_than_7d = entry
                    .metadata()
                    .await
                    .ok()
                    .and_then(|m| m.modified().ok())
                    .and_then(|mtime| std::time::SystemTime::now().duration_since(mtime).ok())
                    .is_some_and(|age| age.as_secs() >= 7 * 86_400);
                if !is_older_than_7d {
                    continue;
                }
                let Ok(bytes) = self.tracked_fs_read(&entry.path()).await else {
                    continue;
                };
                let Ok(j) = serde_json::from_slice::<JobRecord>(&bytes) else {
                    continue;
                };
                if matches!(
                    j.state.as_str(),
                    "expired" | "acknowledged" | "cancelled" | "failed"
                ) {
                    let ts = DateTime::parse_from_rfc3339(&j.updated_at)
                        .map(|dt| dt.timestamp())
                        .unwrap_or(now_secs);
                    if ts < terminal_cutoff_secs {
                        let _ = tokio::fs::remove_file(entry.path()).await;
                        removed_terminal += 1;
                        if removed_terminal >= max_batch.max(1) {
                            break 'outer;
                        }
                    }
                }
            }
        }
        expired_count
    }

    fn is_running(&self, key: &str) -> bool {
        self.inner.runtime.lock().unwrap().running.contains(key)
    }

    fn running_plus_queued_count(&self) -> usize {
        let rt = self.inner.runtime.lock().unwrap();
        rt.running.len() + rt.queued_map.len()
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
            let _ = this.sweep_expired_batch(EXPIRY_SWEEP_BATCH).await;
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
            let mut idx = self.inner.io_lock.lock().await;
            async {
                let Some(latest) = self
                    .read_record(&mut idx, &job.session_id, &job.request_id)
                    .await?
                else {
                    return Ok::<bool, AppError>(false);
                };
                if latest.state != "queued" {
                    return Ok(false);
                }
                if self.is_deleted(&job.session_id).await? {
                    job.state = "cancelled".to_string();
                    self.write_record(&mut idx, &job).await?;
                    self.remove_rasters(&job.session_id, &job.request_id, &["source", "result"])
                        .await?;
                    return Ok(false);
                }
                job.state = "sending".to_string();
                job.updated_at = now_rfc3339_millis_z();
                self.write_record(&mut idx, &job).await?;
                Ok(true)
            }
            .await
        };

        let Ok(true) = step1 else {
            return;
        };

        type JobRunSuccess = (String, Vec<u8>, String, Option<String>);
        let timeout_dur = std::time::Duration::from_millis(self.inner.upstream_timeout_ms);
        let outcome: Result<JobRunSuccess, Option<&'static str>> = async {
            let src_bytes = self
                .read_raster(&job.session_id, &job.request_id, "source")
                .await
                .map_err(|_| None)?;
            let b64 = base64::engine::general_purpose::STANDARD.encode(&src_bytes);
            drop(src_bytes);
            let data_url = format!("data:{};base64,{b64}", job.mime);
            drop(b64);

            let fut = (self.inner.provider)(data_url, cfg);
            let res = tokio::time::timeout(timeout_dur, fut)
                .await
                .map_err(|_| None)?
                .map_err(|e| e.code)?;

            let (out_mime, out_bytes) = if !res.bytes.is_empty() && !res.mime.is_empty() {
                if res.bytes.len() > MAX_JOB_RESULT_BYTES {
                    return Err(None);
                }
                (res.mime, res.bytes)
            } else {
                let inspected = inspect_image_data_url(&res.data_url, MAX_JOB_RESULT_BYTES)
                    .map_err(|_| None)?;
                (inspected.mime, inspected.bytes)
            };
            let (w, h) = raster_dimensions(&out_bytes, &out_mime).map_err(|_| None)?;
            if w == 0 || h == 0 || (w as u64) * (h as u64) > MAX_MEASUREMENT_PIXELS {
                return Err(None);
            }
            Ok((out_mime, out_bytes, res.model_requested, res.model_returned))
        }
        .await;

        use base64::Engine as _;
        let mut idx = self.inner.io_lock.lock().await;
        match outcome {
            Ok((result_mime, bytes, model_req, model_ret)) => {
                let latest = self
                    .read_record(&mut idx, &job.session_id, &job.request_id)
                    .await
                    .ok()
                    .flatten();
                let deleted = self.is_deleted(&job.session_id).await.unwrap_or(false);
                if latest.as_ref().is_none_or(|l| l.state == "cancelled") || deleted {
                    if latest.is_some() {
                        job.state = "cancelled".to_string();
                        let _ = self.write_record(&mut idx, &job).await;
                    }
                    let _ = self
                        .remove_rasters(&job.session_id, &job.request_id, &["source", "result"])
                        .await;
                    return;
                }
                if let Ok(sdir) = self.session_dir(&job.session_id) {
                    let _ = tokio::fs::create_dir_all(&sdir).await;
                    if let Ok(res_path) = self.job_path(&job.session_id, &job.request_id, "result")
                    {
                        let rid_stem = safe_request_file_stem(&job.request_id);
                        let tmp_res =
                            sdir.join(format!("{rid_stem}.result.{}.tmp", Uuid::new_v4()));
                        if tokio::fs::write(&tmp_res, &bytes).await.is_ok()
                            && tokio::fs::rename(&tmp_res, &res_path).await.is_ok()
                        {
                            job.state = "ready".to_string();
                            job.result_mime = Some(result_mime);
                            job.model_requested = Some(model_req);
                            job.model_returned = model_ret;
                            job.updated_at = now_rfc3339_millis_z();
                            let _ = self.write_record(&mut idx, &job).await;
                            let _ = self
                                .remove_rasters(&job.session_id, &job.request_id, &["source"])
                                .await;
                        } else {
                            let _ = tokio::fs::remove_file(&tmp_res).await;
                        }
                    }
                }
            }
            Err(err_code) => {
                let latest = self
                    .read_record(&mut idx, &job.session_id, &job.request_id)
                    .await
                    .ok()
                    .flatten();
                if latest.as_ref().is_none_or(|l| l.state == "cancelled") {
                    let _ = self
                        .remove_rasters(&job.session_id, &job.request_id, &["source", "result"])
                        .await;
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
                let _ = self.write_record(&mut idx, &job).await;
                let _ = self
                    .remove_rasters(&job.session_id, &job.request_id, &["source"])
                    .await;
            }
        }
    }

    async fn status_locked(
        &self,
        idx: &mut JobsIndexState,
        sid: &str,
        rid: &str,
        cfg: Option<&XaiConfig>,
    ) -> Result<JobRecord, AppError> {
        let Some(mut j) = self.read_record(idx, sid, rid).await? else {
            return Err(AppError::not_found("Job não encontrado."));
        };
        if self.is_deleted(sid).await? {
            j.state = "cancelled".to_string();
            self.write_record(idx, &j).await?;
            self.remove_rasters(sid, rid, &["source", "result"]).await?;
            return Err(AppError::gone("SESSION_DELETED", "Sessão excluída."));
        }
        let key = format!("{sid}:{rid}");
        if j.state == "sending" && !self.is_running(&key) {
            if let Some(recovered_mime) = self.try_recover_completed_result(sid, rid).await {
                j.state = "ready".to_string();
                j.result_mime = Some(recovered_mime);
                j.updated_at = now_rfc3339_millis_z();
                self.write_record(idx, &j).await?;
                self.remove_rasters(sid, rid, &["source"]).await?;
            } else {
                j.state = "outcome_unknown".to_string();
                j.updated_at = now_rfc3339_millis_z();
                self.write_record(idx, &j).await?;
                self.remove_rasters(sid, rid, &["source", "result"]).await?;
            }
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
                self.write_record(idx, &j).await?;
                self.remove_rasters(sid, rid, &["source", "result"]).await?;
            }
        }
        Ok(j)
    }

    pub async fn create(&self, body: &Value, cfg: &XaiConfig) -> Result<Value, AppError> {
        let mut idx = self.inner.io_lock.lock().await;
        self.ensure_index_initialized(&mut idx).await?;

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

        if let Some(existing) = self.read_record(&mut idx, &session_id, &request_id).await? {
            if existing.parameter_hash != parameter_hash {
                return Err(AppError::conflict(
                    None,
                    "Request ID reutilizado com outra origem.",
                ));
            }
            let updated = self
                .status_locked(&mut idx, &session_id, &request_id, Some(cfg))
                .await?;
            return Ok(updated.public_json());
        }

        // Reconcile recoverable intent if interrupted before `.source` promotion (AUD-15)
        if let Some(intent) = self.read_intent(&session_id, &request_id).await? {
            if intent.parameter_hash != parameter_hash {
                return Err(AppError::conflict(
                    None,
                    "Request ID reutilizado com outra origem.",
                ));
            }
        }

        // O(1) active-by-photo check (AUD-24): never scan historical completed jobs
        let photo_key = (session_id.clone(), photo_id.clone());
        if let Some(active_rid) = idx.active_by_photo.get(&photo_key).cloned() {
            if active_rid != request_id {
                match self
                    .status_locked(&mut idx, &session_id, &active_rid, Some(cfg))
                    .await
                {
                    Ok(active_rec) if matches!(active_rec.state.as_str(), "queued" | "sending") => {
                        return Err(AppError::conflict(
                            None,
                            "Já existe uma geração pendente para esta foto.",
                        ));
                    }
                    _ => {
                        idx.active_by_photo.remove(&photo_key);
                        let _ = self.persist_active_index(&idx).await;
                    }
                }
            }
        }

        if self.running_plus_queued_count() >= self.inner.max_concurrent.saturating_mul(2) {
            return Err(AppError::rate_limited(1, "Aguarde a geração em andamento."));
        }
        self.enforce_disk_quota_locked(&mut idx, inspected.bytes.len() as u64)
            .await?;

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

        let sdir = self.session_dir(&session_id)?;
        tokio::fs::create_dir_all(&sdir).await?;
        let src_path = self.job_path(&session_id, &request_id, "source")?;

        // Check if an unjournaled `.source` already exists from an interrupted operation (AUD-15)
        let mut reuse_existing_source = false;
        match self.tracked_fs_read(&src_path).await {
            Ok(existing_bytes) => {
                if !existing_bytes.is_empty() && sha256_hex(&existing_bytes) != source_sha256 {
                    return Err(AppError::conflict(
                        None,
                        "Request ID reutilizado com outra origem.",
                    ));
                }
                if !existing_bytes.is_empty() {
                    reuse_existing_source = true;
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(AppError::Io(e)),
        }

        // 1. Persist recoverable intent BEFORE promoting `.source`
        self.write_intent(&job).await?;
        // Clean up any leftover `.source.*.tmp` from an interrupted attempt without touching `.source`
        let rid_stem = safe_request_file_stem(&request_id);
        let tmp_prefix = format!("{rid_stem}.source.");
        if let Ok(mut rd) = tokio::fs::read_dir(&sdir).await {
            while let Ok(Some(entry)) = rd.next_entry().await {
                let fname = entry.file_name().to_string_lossy().to_string();
                if fname.starts_with(&tmp_prefix) && fname.ends_with(".tmp") {
                    let _ = tokio::fs::remove_file(entry.path()).await;
                }
            }
        }

        // 2. Promote `.source` atomically if not already verified on disk
        if !reuse_existing_source {
            let tmp_src = sdir.join(format!("{rid_stem}.source.{}.tmp", Uuid::new_v4()));
            tokio::fs::write(&tmp_src, &inspected.bytes).await?;
            tokio::fs::rename(&tmp_src, &src_path).await?;
        }

        // 3. Commit durable `.json` record and clear temporary intent
        self.write_record(&mut idx, &job).await?;
        self.clear_intent_and_source_temps(&session_id, &request_id)
            .await;

        let resp = job.public_json();
        drop(idx);
        self.maybe_spawn(job, cfg.clone());
        let bg = self.clone();
        tokio::spawn(async move {
            let _ = bg.sweep_expired_batch(EXPIRY_SWEEP_BATCH).await;
        });
        Ok(resp)
    }

    pub async fn get(&self, sid: &str, rid: &str, cfg: &XaiConfig) -> Result<Value, AppError> {
        let mut idx = self.inner.io_lock.lock().await;
        self.ensure_index_initialized(&mut idx).await?;
        let j = self.status_locked(&mut idx, sid, rid, Some(cfg)).await?;
        Ok(j.public_json())
    }

    pub async fn result(&self, sid: &str, rid: &str) -> Result<JobBinaryResult, AppError> {
        let mut idx = self.inner.io_lock.lock().await;
        self.ensure_index_initialized(&mut idx).await?;
        let j = self.status_locked(&mut idx, sid, rid, None).await?;
        if j.state != "ready" {
            return Err(AppError::conflict(None, "Resultado indisponível."));
        }
        let bytes = self.read_raster(sid, rid, "result").await?;
        Ok(JobBinaryResult {
            mime: j
                .result_mime
                .unwrap_or_else(|| "application/octet-stream".to_string()),
            bytes,
        })
    }

    pub async fn ack(&self, sid: &str, rid: &str) -> Result<Value, AppError> {
        let mut idx = self.inner.io_lock.lock().await;
        self.ensure_index_initialized(&mut idx).await?;
        let mut j = self.status_locked(&mut idx, sid, rid, None).await?;
        if j.state == "acknowledged" {
            return Ok(j.public_json());
        }
        if j.state != "ready" && j.state != "expired" {
            return Err(AppError::conflict(
                None,
                "Somente jobs concluídos podem ser confirmados (/ack).",
            ));
        }
        j.state = "acknowledged".to_string();
        j.updated_at = now_rfc3339_millis_z();
        self.write_record(&mut idx, &j).await?;
        self.remove_rasters(sid, rid, &["source", "result"]).await?;
        Ok(j.public_json())
    }

    pub async fn cancel(&self, sid: &str, rid: &str) -> Result<Option<Value>, AppError> {
        let mut idx = self.inner.io_lock.lock().await;
        self.ensure_index_initialized(&mut idx).await?;
        let Some(mut j) = self.read_record(&mut idx, sid, rid).await? else {
            return Ok(None);
        };
        {
            let mut rt = self.inner.runtime.lock().unwrap();
            let key = format!("{sid}:{rid}");
            rt.queued_map.remove(&key);
            rt.queued_order.retain(|k| k != &key);
        }
        j.state = "cancelled".to_string();
        self.write_record(&mut idx, &j).await?;
        self.clear_intent_and_source_temps(sid, rid).await;
        self.remove_rasters(sid, rid, &["source", "result"]).await?;
        Ok(Some(j.public_json()))
    }

    pub async fn purge_session(&self, sid: &str) -> Result<(), AppError> {
        let mut idx = self.inner.io_lock.lock().await;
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
        let before_active = idx.active_by_photo.len();
        let before_ready = idx.ready_deadlines.len();
        idx.active_by_photo.retain(|(s, _), _| s != sid);
        idx.ready_deadlines.retain(|(s, _), _| s != sid);
        if (idx.active_by_photo.len() != before_active || idx.ready_deadlines.len() != before_ready)
            && idx.initialized
        {
            let _ = self.persist_active_index(&idx).await;
        }
        if let Ok(sdir) = self.session_dir(sid) {
            match tokio::fs::remove_dir_all(&sdir).await {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(AppError::Io(e)),
            }
        }
        let mut dir = match tokio::fs::read_dir(&self.inner.root_dir).await {
            Ok(d) => d,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(AppError::Io(e)),
        };
        while let Some(entry) = dir.next_entry().await? {
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.ends_with(".json") || name == "active-jobs.json" {
                continue;
            }
            let Ok(bytes) = self.tracked_fs_read(&entry.path()).await else {
                continue;
            };
            let Ok(rec) = serde_json::from_slice::<JobRecord>(&bytes) else {
                continue;
            };
            if rec.session_id == sid && is_photo_id(&rec.request_id) {
                for suffix in ["source", "result", "json"] {
                    if let Ok(legacy_path) =
                        self.legacy_job_path(&rec.session_id, &rec.request_id, suffix)
                    {
                        match tokio::fs::remove_file(&legacy_path).await {
                            Ok(()) => {}
                            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                            Err(e) => return Err(AppError::Io(e)),
                        }
                    }
                }
            }
        }
        Ok(())
    }
}
