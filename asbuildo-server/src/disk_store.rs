use crate::{
    error::AppError,
    store::{PutSessionOpts, MAX_STORE_SNAPSHOTS},
};
use asbuildo_core::{
    media::{merge_measurement_photo_state, validate_measurement_asset_upload},
    profiles::union_custom_profiles,
    session::{
        apply_deleted_media, build_session_file, check_expected_revision,
        check_sync_session_schema, deleted_session_result, entry_from_session, hydrate_session,
        is_safe_session_id, merge_stored_session_media, normalize_deleted_media,
        parse_rfc3339_or_now, parse_session_file_str, parse_session_file_value,
        raw_session_from_sync_body, should_prune_stored_media, strip_embedded_media,
    },
};
use chrono::Utc;
use serde_json::{json, Map, Value};
use std::collections::VecDeque;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{
    atomic::{AtomicI64, Ordering},
    Arc, Mutex as StdMutex,
};
use std::time::Duration;
use tokio::sync::Mutex;
use uuid::Uuid;

const MUTATION_IDEMPOTENCY_CACHE_CAP: usize = 512;

fn extract_client_mutation_id(body: &Value) -> Option<String> {
    body.get("clientMutationId")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| is_safe_session_id(s))
        .map(str::to_string)
}

type MutationCacheEntry = ((String, String), Value);
type MutationCache = Arc<StdMutex<VecDeque<MutationCacheEntry>>>;

#[derive(Clone)]
pub struct DiskStore {
    root: PathBuf,
    lock: Arc<Mutex<()>>,
    mutation_cache: MutationCache,
    last_asset_sweep_at: Arc<AtomicI64>,
}

impl DiskStore {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self {
            root: root.into(),
            lock: Arc::new(Mutex::new(())),
            mutation_cache: Arc::new(StdMutex::new(VecDeque::new())),
            last_asset_sweep_at: Arc::new(AtomicI64::new(0)),
        }
    }

    fn sessions_dir(&self) -> PathBuf {
        self.root.join("sessions")
    }
    fn snapshots_dir(&self) -> PathBuf {
        self.root.join("snapshots")
    }
    fn assets_dir(&self) -> PathBuf {
        self.root.join("measurement-assets")
    }
    fn tombstones_dir(&self) -> PathBuf {
        self.root.join("session-tombstones")
    }
    fn snapshot_tombstones_dir(&self) -> PathBuf {
        self.root.join("snapshot-tombstones")
    }
    fn library_path(&self) -> PathBuf {
        self.root.join("library.json")
    }
    fn catalog_path(&self) -> PathBuf {
        self.root.join("catalog.json")
    }
    fn journal_path(&self) -> PathBuf {
        self.root.join("session-commit-journal.json")
    }

    fn session_path(&self, id: &str) -> Result<PathBuf, AppError> {
        if !is_safe_session_id(id) {
            return Err(AppError::bad_request("ID de sessão inválido."));
        }
        Ok(self.sessions_dir().join(format!("{id}.json")))
    }

    fn snapshot_path(&self, id: &str) -> Result<PathBuf, AppError> {
        if !is_safe_session_id(id) {
            return Err(AppError::bad_request("ID de snapshot inválido."));
        }
        Ok(self.snapshots_dir().join(format!("{id}.json")))
    }

    fn asset_dir(&self, sid: &str) -> Result<PathBuf, AppError> {
        if !is_safe_session_id(sid) {
            return Err(AppError::bad_request("ID de sessão inválido."));
        }
        Ok(self.assets_dir().join(sid))
    }

    fn asset_path(&self, sid: &str, aid: &str) -> Result<PathBuf, AppError> {
        if !is_safe_session_id(sid) || !asbuildo_core::media::is_photo_id(aid) {
            return Err(AppError::bad_request("ID de asset inválido."));
        }
        let stem = asbuildo_core::media::safe_asset_file_stem(aid);
        Ok(self.assets_dir().join(sid).join(format!("{stem}.json")))
    }

    fn asset_meta_path(&self, sid: &str, aid: &str) -> Result<PathBuf, AppError> {
        if !is_safe_session_id(sid) || !asbuildo_core::media::is_photo_id(aid) {
            return Err(AppError::bad_request("ID de asset inválido."));
        }
        let stem = asbuildo_core::media::safe_asset_file_stem(aid);
        Ok(self.assets_dir().join(sid).join(format!("{stem}.meta")))
    }

    fn legacy_asset_path(&self, sid: &str, aid: &str) -> Result<PathBuf, AppError> {
        if !is_safe_session_id(sid) || !asbuildo_core::media::is_photo_id(aid) {
            return Err(AppError::bad_request("ID de asset inválido."));
        }
        let stem = asbuildo_core::media::safe_asset_file_stem(aid);
        Ok(self.assets_dir().join(format!("{sid}.{stem}.json")))
    }

    async fn atomic_write_text(target: &Path, content: &str) -> Result<(), std::io::Error> {
        if let Some(parent) = target.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        let temp = target.with_extension(format!("json.{}.tmp", Uuid::new_v4()));
        let temp_clone = temp.clone();
        let text_owned = content.to_string();

        tokio::task::spawn_blocking(move || -> Result<(), std::io::Error> {
            let mut f = std::fs::File::create(&temp_clone)?;
            f.write_all(text_owned.as_bytes())?;
            f.sync_all()
        })
        .await
        .map_err(std::io::Error::other)??;

        let mut last_err = None;
        for attempt in 0..4 {
            match tokio::fs::rename(&temp, target).await {
                Ok(()) => return Ok(()),
                Err(e) => {
                    last_err = Some(e);
                    if attempt < 3 {
                        tokio::time::sleep(Duration::from_millis(15 * (1 << attempt))).await;
                    }
                }
            }
        }
        let _ = tokio::fs::remove_file(&temp).await;
        Err(last_err.unwrap_or_else(|| std::io::Error::other("rename failed")))
    }

    async fn ensure_layout_unlocked(&self) -> Result<(), AppError> {
        for d in [
            self.sessions_dir(),
            self.assets_dir(),
            self.tombstones_dir(),
            self.snapshots_dir(),
            self.snapshot_tombstones_dir(),
        ] {
            tokio::fs::create_dir_all(d).await?;
        }
        let lib_path = self.library_path();
        if tokio::fs::metadata(&lib_path).await.is_err() {
            let empty = json!({ "activeId": null, "entries": [] });
            Self::atomic_write_text(&lib_path, &serde_json::to_string_pretty(&empty).unwrap())
                .await?;
        }
        Ok(())
    }

    async fn is_session_deleted_unlocked(&self, id: &str) -> Result<bool, AppError> {
        if !is_safe_session_id(id) {
            return Ok(false);
        }
        let p = self.tombstones_dir().join(format!("{id}.json"));
        match tokio::fs::metadata(p).await {
            Ok(_) => Ok(true),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
            Err(e) => Err(AppError::Io(e)),
        }
    }

    async fn is_snapshot_deleted_unlocked(&self, id: &str) -> Result<bool, AppError> {
        if !is_safe_session_id(id) {
            return Ok(false);
        }
        let p = self.snapshot_tombstones_dir().join(format!("{id}.json"));
        match tokio::fs::metadata(p).await {
            Ok(_) => Ok(true),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
            Err(e) => Err(AppError::Io(e)),
        }
    }

    async fn remove_session_assets_unlocked(&self, id: &str) {
        if let Ok(dir) = self.asset_dir(id) {
            let _ = tokio::fs::remove_dir_all(dir).await;
        }
        if let Ok(mut rd) = tokio::fs::read_dir(self.assets_dir()).await {
            let prefix = format!("{id}.");
            while let Ok(Some(entry)) = rd.next_entry().await {
                let fname = entry.file_name().to_string_lossy().to_string();
                if !fname.starts_with(&prefix) || !fname.ends_with(".json") {
                    continue;
                }
                if !entry.file_type().await.is_ok_and(|kind| kind.is_file()) {
                    continue;
                }
                let path = entry.path();
                if let Ok(contents) = tokio::fs::read_to_string(&path).await {
                    if let Ok(row) = serde_json::from_str::<Value>(&contents) {
                        if row.get("sessionId").and_then(Value::as_str) == Some(id) {
                            let _ = tokio::fs::remove_file(path).await;
                        }
                    }
                }
            }
        }
    }

    async fn recover_unlocked(&self) -> Result<(), AppError> {
        let jpath = self.journal_path();
        let raw_journal = match tokio::fs::read_to_string(&jpath).await {
            Ok(t) => t,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(e) => return Err(AppError::Io(e)),
        };

        let Ok(journal) = serde_json::from_str::<Value>(&raw_journal) else {
            let corrupt = self.root.join(format!(
                "session-commit-journal.json.corrupt.{}.json",
                Utc::now().timestamp_millis()
            ));
            if tokio::fs::rename(&jpath, &corrupt).await.is_err() {
                let _ = tokio::fs::remove_file(&jpath).await;
            }
            return Ok(());
        };

        let Some(sid) = journal
            .get("id")
            .and_then(Value::as_str)
            .filter(|s| is_safe_session_id(s))
        else {
            let _ = tokio::fs::remove_file(&jpath).await;
            return Ok(());
        };

        if self.is_session_deleted_unlocked(sid).await? {
            if let Ok(sp) = self.session_path(sid) {
                let _ = tokio::fs::remove_file(sp).await;
            }
            if let Some(lib_str) = journal.get("library").and_then(Value::as_str) {
                if let Ok(mut lib_val) = serde_json::from_str::<Value>(lib_str) {
                    if let Some(arr) = lib_val.get_mut("entries").and_then(Value::as_array_mut) {
                        arr.retain(|e| e.get("id").and_then(Value::as_str) != Some(sid));
                    }
                    if lib_val.get("activeId").and_then(Value::as_str) == Some(sid) {
                        lib_val["activeId"] = Value::Null;
                    }
                    Self::atomic_write_text(
                        &self.library_path(),
                        &serde_json::to_string_pretty(&lib_val).unwrap(),
                    )
                    .await?;
                }
            }
            self.remove_session_assets_unlocked(sid).await;
            let _ = tokio::fs::remove_file(&jpath).await;
            return Ok(());
        }

        let sp = self.session_path(sid)?;
        match journal.get("previous") {
            None | Some(Value::Null) => {
                let _ = tokio::fs::remove_file(&sp).await;
            }
            Some(Value::String(prev_text)) => {
                Self::atomic_write_text(&sp, prev_text).await?;
            }
            _ => {}
        }
        if let Some(lib_str) = journal.get("library").and_then(Value::as_str) {
            Self::atomic_write_text(&self.library_path(), lib_str).await?;
        }
        let _ = tokio::fs::remove_file(&jpath).await;
        Ok(())
    }

    async fn read_library_unlocked(&self) -> Result<Value, AppError> {
        self.ensure_layout_unlocked().await?;
        let raw_str = tokio::fs::read_to_string(self.library_path())
            .await
            .map_err(|_| {
                AppError::coded(
                    axum::http::StatusCode::SERVICE_UNAVAILABLE,
                    "LIBRARY_CORRUPT",
                    "Índice library.json ilegível. Preserve o arquivo e recupere/reindexe antes de gravar.",
                )
            })?;
        let raw: Value = serde_json::from_str(&raw_str).map_err(|_| {
            AppError::coded(
                axum::http::StatusCode::SERVICE_UNAVAILABLE,
                "LIBRARY_CORRUPT",
                "Índice library.json ilegível. Preserve o arquivo e recupere/reindexe antes de gravar.",
            )
        })?;
        let Some(arr) = raw.get("entries").and_then(Value::as_array) else {
            return Err(AppError::coded(
                axum::http::StatusCode::SERVICE_UNAVAILABLE,
                "LIBRARY_CORRUPT",
                "Estrutura de índice inválida.",
            ));
        };
        let entries: Vec<Value> = arr
            .iter()
            .filter(|e| {
                e.get("id")
                    .and_then(Value::as_str)
                    .is_some_and(|s| !s.is_empty())
            })
            .cloned()
            .collect();
        let active_id = raw.get("activeId").cloned().unwrap_or(Value::Null);
        let projects = Self::normalize_library_projects_list(raw.get("projects"));
        let mut out = json!({ "activeId": active_id, "entries": entries });
        if !projects.is_empty() {
            if let Some(obj) = out.as_object_mut() {
                obj.insert("projects".into(), Value::Array(projects));
            }
        }
        Ok(out)
    }

    fn normalize_library_projects_list(raw_projects: Option<&Value>) -> Vec<Value> {
        let Some(arr) = raw_projects.and_then(Value::as_array) else {
            return Vec::new();
        };
        let mut out = Vec::new();
        for p in arr {
            let Some(id) = p
                .get("id")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
            else {
                continue;
            };
            let name = p
                .get("name")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or(id);
            let mut item = json!({ "id": id, "name": name });
            if let Some(arch) = p.get("archived").and_then(Value::as_bool) {
                if let Some(obj) = item.as_object_mut() {
                    obj.insert("archived".into(), json!(arch));
                }
            }
            out.push(item);
        }
        out
    }

    async fn write_library_unlocked(&self, library: &Value) -> Result<Value, AppError> {
        let active = library.get("activeId").cloned().unwrap_or(Value::Null);
        let entries = library
            .get("entries")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let projects = Self::normalize_library_projects_list(library.get("projects"));
        let mut payload = json!({ "activeId": active, "entries": entries });
        if !projects.is_empty() {
            if let Some(obj) = payload.as_object_mut() {
                obj.insert("projects".into(), Value::Array(projects));
            }
        }
        Self::atomic_write_text(
            &self.library_path(),
            &serde_json::to_string_pretty(&payload).unwrap(),
        )
        .await?;
        Ok(payload)
    }

    async fn read_stored_asset_row(&self, sid: &str, aid: &str) -> Result<Value, AppError> {
        let p = self.asset_path(sid, aid)?;
        match tokio::fs::read_to_string(&p).await {
            Ok(txt) => {
                let row: Value = serde_json::from_str(&txt)
                    .map_err(|_| AppError::service_unavailable("Asset ilegível no disco."))?;
                let is_old_sidecar = row.get("asset").is_none()
                    && row.get("sessionId").and_then(Value::as_str) == Some(sid)
                    && aid.strip_suffix(".meta").is_some_and(|base| {
                        row.get("assetId").and_then(Value::as_str) == Some(base)
                    });
                if !is_old_sidecar {
                    return Ok(row);
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(AppError::Io(e)),
        }
        let leg = self.legacy_asset_path(sid, aid)?;
        let txt = match tokio::fs::read_to_string(&leg).await {
            Ok(txt) => txt,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return Err(AppError::not_found("Imagem ainda não disponível."));
            }
            Err(e) => return Err(AppError::Io(e)),
        };
        let row: Value = serde_json::from_str(&txt)
            .map_err(|_| AppError::service_unavailable("Asset legado ilegível."))?;
        if row
            .get("sessionId")
            .and_then(Value::as_str)
            .is_some_and(|id| id != sid)
        {
            return Err(AppError::not_found("Imagem ainda não disponível."));
        }
        Ok(row)
    }

    async fn read_stored_asset_sha256(&self, sid: &str, aid: &str) -> Option<String> {
        let has_asset_file = match self.asset_path(sid, aid) {
            Ok(ap) => tokio::fs::try_exists(&ap).await.unwrap_or(false),
            Err(_) => false,
        } || match self.legacy_asset_path(sid, aid) {
            Ok(lp) => tokio::fs::try_exists(&lp).await.unwrap_or(false),
            Err(_) => false,
        };
        if has_asset_file {
            if let Ok(mp) = self.asset_meta_path(sid, aid) {
                if let Ok(txt) = tokio::fs::read_to_string(mp).await {
                    if let Ok(meta) = serde_json::from_str::<Value>(&txt) {
                        if meta.get("sessionId").and_then(Value::as_str) == Some(sid)
                            && meta.get("assetId").and_then(Value::as_str) == Some(aid)
                        {
                            if let Some(sha) = meta.get("sha256").and_then(Value::as_str) {
                                return Some(sha.to_string());
                            }
                        }
                    }
                }
            }
        }
        let stored = self.read_stored_asset_row(sid, aid).await.ok()?;
        let mut combined = stored.get("asset").and_then(Value::as_object)?.clone();
        if let Some(durl) = stored.get("dataUrl") {
            combined.insert("dataUrl".into(), durl.clone());
        }
        let verified =
            validate_measurement_asset_upload(sid, aid, &Value::Object(combined)).ok()?;
        Some(verified.sha256)
    }

    pub async fn is_session_deleted(&self, session_id: &str) -> Result<bool, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;
        self.is_session_deleted_unlocked(session_id).await
    }

    pub async fn read_library(&self) -> Result<Value, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;
        self.read_library_unlocked().await
    }

    pub async fn get_session(
        &self,
        session_id: &str,
        include_photo: bool,
    ) -> Result<Value, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;

        if !is_safe_session_id(session_id) {
            return Err(AppError::bad_request("ID inválido."));
        }
        if self.is_session_deleted_unlocked(session_id).await? {
            return Err(AppError::from_store_value(&deleted_session_result()));
        }
        let sp = self.session_path(session_id)?;
        let raw_txt = match tokio::fs::read_to_string(&sp).await {
            Ok(t) => t,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return Err(AppError::not_found("Ambiente não encontrado no PC."));
            }
            Err(_) => {
                return Err(AppError::coded(
                    axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                    "SESSION_UNREADABLE",
                    "O corpo do cômodo não pôde ser lido.",
                ));
            }
        };
        let raw_json: Value = serde_json::from_str(&raw_txt).map_err(|_| {
            AppError::status_msg(
                axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                "Sessão corrompida no disco.",
            )
        })?;
        let parsed = parse_session_file_value(&raw_json).map_err(|e| {
            AppError::status_msg(axum::http::StatusCode::INTERNAL_SERVER_ERROR, e.to_string())
        })?;
        if parsed.get("id").and_then(Value::as_str) != Some(session_id) {
            return Err(AppError::not_found("Ambiente não encontrado no PC."));
        }

        let mut availability = Map::new();
        if let Some(assets) = parsed
            .get("measurementPhotoAssets")
            .and_then(Value::as_object)
        {
            for asset in assets.values() {
                let Some(aid) = asset.get("id").and_then(Value::as_str) else {
                    continue;
                };
                let exp_sha = asset.get("sha256").and_then(Value::as_str).unwrap_or("");
                let state = match self.read_stored_asset_sha256(session_id, aid).await {
                    Some(sha) if sha == exp_sha => "committed",
                    _ => "pending",
                };
                availability.insert(aid.to_string(), json!(state));
            }
        }

        let mut env = build_session_file(&parsed, include_photo, false);
        let rev = raw_json
            .get("serverRevision")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        env["serverRevision"] = json!(rev);
        env["measurementMediaAvailability"] = Value::Object(availability);
        Ok(env)
    }

    pub async fn put_session(&self, body: &Value, opts: PutSessionOpts) -> Result<Value, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;

        let parsed_session = parse_session_file_value(body)?;
        if let Some(err) = check_sync_session_schema(body) {
            return Err(err.into());
        }
        let sid = parsed_session
            .get("id")
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string();
        if !is_safe_session_id(&sid) {
            return Err(AppError::bad_request("ID de sessão inválido."));
        }
        if self.is_session_deleted_unlocked(&sid).await? {
            return Err(AppError::from_store_value(&deleted_session_result()));
        }

        let library = self.read_library_unlocked().await?;
        let mut raw_session = apply_deleted_media(
            &raw_session_from_sync_body(body, &parsed_session),
            &opts.deleted_media,
        );

        let sp = self.session_path(&sid)?;
        let mut previous: Option<Value> = None;
        let mut previous_text: Option<String> = None;
        let mut revision: u64 = 0;

        match tokio::fs::read_to_string(&sp).await {
            Ok(existing) => {
                let existing_val: Value = serde_json::from_str(&existing).map_err(|_| {
                    AppError::status_msg(
                        axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                        "O arquivo do cômodo no PC está inválido. Recupere o backup antes de enviar.",
                    )
                })?;
                revision = existing_val
                    .get("serverRevision")
                    .and_then(Value::as_u64)
                    .unwrap_or(0);
                let prev_parsed = parse_session_file_value(&existing_val).map_err(|e| {
                    if e.code() == "CLIENT_UPGRADE_REQUIRED" {
                        AppError::conflict(
                            Some("CLIENT_UPGRADE_REQUIRED"),
                            "Atualize o servidor Asbuildo antes de alterar esta sessão.",
                        )
                    } else {
                        AppError::status_msg(
                            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                            "O arquivo do cômodo no PC está inválido. Recupere o backup antes de enviar.",
                        )
                    }
                })?;
                if prev_parsed.get("id").and_then(Value::as_str) != Some(sid.as_str()) {
                    return Err(AppError::conflict(
                        Some("CASE_COLLISION"),
                        "Colisão de identificador case-insensitive no armazenamento local.",
                    ));
                }
                previous = Some(prev_parsed);
                previous_text = Some(existing);
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => {
                return Err(AppError::status_msg(
                    axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                    "Não foi possível ler a versão gravada no PC. Nenhum dado foi sobrescrito.",
                ));
            }
        }

        if let Some(conflict) = check_expected_revision(body, revision) {
            if let Some(mut_id) = extract_client_mutation_id(body) {
                if let Ok(cache) = self.mutation_cache.lock() {
                    let key = (sid.clone(), mut_id);
                    if let Some((_, cached)) = cache.iter().find(|(k, _)| k == &key) {
                        if cached.get("serverRevision").and_then(Value::as_u64) == Some(revision) {
                            return Ok(cached.clone());
                        }
                    }
                }
            }
            return Err(AppError::from_store_value(&conflict));
        }

        let prev_tombstones =
            normalize_deleted_media(previous.as_ref().and_then(|p| p.get("mediaTombstones")));
        raw_session = apply_deleted_media(&raw_session, &prev_tombstones);

        let is_merge = opts.media_sync_mode.as_deref() == Some("merge");
        let prune = !is_merge && should_prune_stored_media(&raw_session, opts.prune_media);
        let inc_tombstones = normalize_deleted_media(raw_session.get("mediaTombstones"));
        let prev_cleaned = previous
            .as_ref()
            .map(|p| apply_deleted_media(p, &inc_tombstones));

        let mut merged_raw =
            merge_stored_session_media(&raw_session, prev_cleaned.as_ref(), prune, is_merge, false);
        let photo_merged = merge_measurement_photo_state(previous.as_ref(), &merged_raw)?;
        if let Some(mobj) = merged_raw.as_object_mut() {
            for (k, v) in photo_merged {
                mobj.insert(k, v);
            }
        }
        let has_meas_tombstones = inc_tombstones
            .iter()
            .chain(prev_tombstones.iter())
            .any(|d| {
                matches!(
                    d.kind.as_str(),
                    "measurementOriginal" | "measurementImagine"
                )
            });
        if has_meas_tombstones {
            merged_raw = apply_deleted_media(&merged_raw, &inc_tombstones);
            merged_raw = apply_deleted_media(&merged_raw, &prev_tombstones);
        }
        let session = hydrate_session(&merged_raw)?;

        let mut availability = Map::new();
        if let Some(assets) = session
            .get("measurementPhotoAssets")
            .and_then(Value::as_object)
        {
            for asset in assets.values() {
                let Some(aid) = asset.get("id").and_then(Value::as_str) else {
                    continue;
                };
                let exp_sha = asset.get("sha256").and_then(Value::as_str).unwrap_or("");
                match self.read_stored_asset_sha256(&sid, aid).await {
                    Some(stored_sha) if stored_sha != exp_sha => {
                        return Err(AppError::conflict(None, "Asset divergente."));
                    }
                    Some(_) => {
                        availability.insert(aid.to_string(), json!("committed"));
                    }
                    None => {
                        availability.insert(aid.to_string(), json!("pending"));
                    }
                }
            }
        }

        let next_rev = revision + 1;
        let mut envelope = build_session_file(&session, true, false);
        envelope["serverRevision"] = json!(next_rev);
        envelope["measurementMediaAvailability"] = Value::Object(availability.clone());

        let lib_raw_txt = tokio::fs::read_to_string(self.library_path()).await?;
        let journal = json!({
            "id": sid,
            "previous": previous_text,
            "library": lib_raw_txt,
        });
        Self::atomic_write_text(&self.journal_path(), &journal.to_string()).await?;
        Self::atomic_write_text(&sp, &serde_json::to_string_pretty(&envelope).unwrap()).await?;

        let prev_entry = library
            .get("entries")
            .and_then(Value::as_array)
            .and_then(|arr| {
                arr.iter()
                    .find(|e| e.get("id").and_then(Value::as_str) == Some(sid.as_str()))
            })
            .cloned();
        let mut entry = entry_from_session(&session);
        let meta = opts.library_meta.as_ref().and_then(Value::as_object);

        if let Some(eobj) = entry.as_object_mut() {
            let title = meta
                .and_then(|m| m.get("title"))
                .and_then(Value::as_str)
                .or_else(|| {
                    prev_entry
                        .as_ref()
                        .and_then(|p| p.get("title"))
                        .and_then(Value::as_str)
                })
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| {
                    eobj.get("title")
                        .and_then(Value::as_str)
                        .unwrap_or("Sem nome")
                        .to_string()
                });
            eobj.insert("title".into(), json!(title));

            if let Some(m_pid) = meta.and_then(|m| m.get("projectId")) {
                if m_pid.is_null() || m_pid.as_str().is_some_and(|s| s.trim().is_empty()) {
                    eobj.remove("projectId");
                    eobj.remove("projectName");
                } else {
                    eobj.insert("projectId".into(), m_pid.clone());
                    if let Some(m_pname) = meta.and_then(|m| m.get("projectName")) {
                        eobj.insert("projectName".into(), m_pname.clone());
                    }
                }
            } else if let Some(prev_pid) = prev_entry.as_ref().and_then(|p| p.get("projectId")) {
                eobj.insert("projectId".into(), prev_pid.clone());
                if let Some(prev_pname) = prev_entry.as_ref().and_then(|p| p.get("projectName")) {
                    eobj.insert("projectName".into(), prev_pname.clone());
                }
            }
            if let Some(arch) = meta
                .and_then(|m| m.get("archived"))
                .and_then(Value::as_bool)
                .or_else(|| {
                    prev_entry
                        .as_ref()
                        .and_then(|p| p.get("archived"))
                        .and_then(Value::as_bool)
                })
            {
                eobj.insert("archived".into(), json!(arch));
            }
            eobj.insert("serverRevision".into(), json!(next_rev));
        }

        let mut entries = vec![entry.clone()];
        if let Some(old_arr) = library.get("entries").and_then(Value::as_array) {
            for item in old_arr {
                if item.get("id").and_then(Value::as_str) != Some(sid.as_str()) {
                    entries.push(item.clone());
                }
            }
        }
        let next_lib = json!({
            "activeId": library.get("activeId").cloned().unwrap_or(Value::Null),
            "entries": entries,
            "projects": library.get("projects").cloned().unwrap_or(Value::Null),
        });
        self.write_library_unlocked(&next_lib).await?;
        tokio::fs::remove_file(self.journal_path()).await?;

        if has_meas_tombstones {
            for del in inc_tombstones.iter().chain(prev_tombstones.iter()) {
                if matches!(
                    del.kind.as_str(),
                    "measurementOriginal" | "measurementImagine"
                ) {
                    if let Ok(ap) = self.asset_path(&sid, &del.id) {
                        let _ = tokio::fs::remove_file(ap).await;
                    }
                    if let Ok(mp) = self.asset_meta_path(&sid, &del.id) {
                        let _ = tokio::fs::remove_file(mp).await;
                    }
                    if let Ok(lp) = self.legacy_asset_path(&sid, &del.id) {
                        let _ = tokio::fs::remove_file(lp).await;
                    }
                }
            }
        }

        let result = json!({
            "ok": true,
            "id": sid,
            "entry": entry,
            "serverRevision": next_rev,
            "measurementMediaAvailability": availability,
        });
        if let Some(mut_id) = extract_client_mutation_id(body) {
            if let Ok(mut cache) = self.mutation_cache.lock() {
                let key = (sid, mut_id);
                if !cache.iter().any(|(k, _)| k == &key) {
                    if cache.len() >= MUTATION_IDEMPOTENCY_CACHE_CAP {
                        cache.pop_front();
                    }
                    cache.push_back((key, result.clone()));
                }
            }
        }
        Ok(result)
    }

    pub async fn delete_session(&self, session_id: &str) -> Result<Value, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;

        if !is_safe_session_id(session_id) {
            return Err(AppError::bad_request("ID inválido."));
        }
        if let Ok(mut cache) = self.mutation_cache.lock() {
            cache.retain(|((sid, _), _)| sid != session_id);
        }
        if self.is_session_deleted_unlocked(session_id).await? {
            return Ok(json!({ "ok": true, "id": session_id }));
        }

        let sp = self.session_path(session_id)?;
        let prev_txt = match tokio::fs::read_to_string(&sp).await {
            Ok(txt) => Some(txt),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(e) => return Err(AppError::Io(e)),
        };
        let lib_txt = tokio::fs::read_to_string(self.library_path()).await?;

        let journal = json!({
            "id": session_id,
            "previous": prev_txt,
            "library": lib_txt,
        });
        Self::atomic_write_text(&self.journal_path(), &journal.to_string()).await?;

        let tomb_path = self.tombstones_dir().join(format!("{session_id}.json"));
        let tomb = json!({
            "id": session_id,
            "deletedAt": Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
            "operationId": Uuid::new_v4().to_string(),
        });
        Self::atomic_write_text(&tomb_path, &tomb.to_string()).await?;

        if let Err(e) = tokio::fs::remove_file(&sp).await {
            if e.kind() != std::io::ErrorKind::NotFound {
                return Err(AppError::Io(e));
            }
        }
        self.remove_session_assets_unlocked(session_id).await;

        let library = self.read_library_unlocked().await?;
        let active_id = match library.get("activeId").and_then(Value::as_str) {
            Some(a) if a == session_id => Value::Null,
            Some(a) => json!(a),
            None => Value::Null,
        };
        let entries: Vec<Value> = library
            .get("entries")
            .and_then(Value::as_array)
            .map(|arr| {
                arr.iter()
                    .filter(|e| e.get("id").and_then(Value::as_str) != Some(session_id))
                    .cloned()
                    .collect()
            })
            .unwrap_or_default();
        self.write_library_unlocked(&json!({
            "activeId": active_id,
            "entries": entries,
            "projects": library.get("projects").cloned().unwrap_or(Value::Null),
        }))
        .await?;
        tokio::fs::remove_file(self.journal_path()).await?;

        Ok(json!({ "ok": true, "id": session_id }))
    }

    async fn list_all_active_snapshots_unlocked(&self) -> Result<Vec<Value>, AppError> {
        self.ensure_layout_unlocked().await?;
        let mut items = Vec::new();
        let mut rd = match tokio::fs::read_dir(self.snapshots_dir()).await {
            Ok(r) => r,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) => return Err(AppError::Io(e)),
        };
        while let Ok(Some(entry)) = rd.next_entry().await {
            let fname = entry.file_name().to_string_lossy().to_string();
            if !fname.ends_with(".json") {
                continue;
            }
            let Ok(txt) = tokio::fs::read_to_string(entry.path()).await else {
                continue;
            };
            let Ok(val) = serde_json::from_str::<Value>(&txt) else {
                continue;
            };
            let Some(id) = val.get("id").and_then(Value::as_str) else {
                continue;
            };
            if val.get("session").is_some_and(Value::is_object)
                && !self.is_snapshot_deleted_unlocked(id).await?
            {
                items.push(val);
            }
        }
        items.sort_by(|a, b| {
            let tb = parse_rfc3339_or_now(b.get("savedAt")).timestamp_millis();
            let ta = parse_rfc3339_or_now(a.get("savedAt")).timestamp_millis();
            tb.cmp(&ta)
        });
        Ok(items)
    }

    pub async fn list_snapshots(&self) -> Result<Vec<Value>, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;
        let mut all = self.list_all_active_snapshots_unlocked().await?;
        all.truncate(MAX_STORE_SNAPSHOTS);
        Ok(all)
    }

    pub async fn put_snapshot(&self, snap: &Value) -> Result<Value, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;

        let Some(obj) = snap.as_object() else {
            return Err(AppError::bad_request("Snapshot inválido."));
        };
        let Some(id) = obj
            .get("id")
            .and_then(Value::as_str)
            .filter(|s| is_safe_session_id(s))
        else {
            return Err(AppError::bad_request("Snapshot inválido."));
        };
        if !obj.get("session").is_some_and(Value::is_object) {
            return Err(AppError::bad_request("Snapshot inválido."));
        }
        if self.is_snapshot_deleted_unlocked(id).await? {
            return Err(AppError::gone(
                "SNAPSHOT_DELETED",
                "Snapshot excluído; restaure como nova identidade.",
            ));
        }
        let sp = self.snapshot_path(id)?;
        if let Ok(existing_snap_txt) = tokio::fs::read_to_string(&sp).await {
            if let Ok(existing_snap) = serde_json::from_str::<Value>(&existing_snap_txt) {
                if let Some(stored_id) = existing_snap.get("id").and_then(Value::as_str) {
                    if stored_id != id {
                        return Err(AppError::conflict(
                            Some("CASE_COLLISION"),
                            "Colisão de identificador de snapshot no armazenamento local.",
                        ));
                    }
                }
            }
        }
        let mut clean_snap = obj.clone();
        if let Some(sess_val) = obj.get("session") {
            let mut stripped = strip_embedded_media(sess_val, 0);
            if let Some(sobj) = stripped.as_object_mut() {
                if sobj.get("widePhotoDataUrl").and_then(Value::as_str) == Some("") {
                    sobj.insert("widePhotoDataUrl".to_string(), Value::Null);
                }
            }
            clean_snap.insert("session".to_string(), stripped);
        }
        Self::atomic_write_text(
            &sp,
            &serde_json::to_string_pretty(&Value::Object(clean_snap)).unwrap(),
        )
        .await?;

        let all = self.list_all_active_snapshots_unlocked().await?;
        for excess in all.into_iter().skip(MAX_STORE_SNAPSHOTS) {
            if let Some(eid) = excess.get("id").and_then(Value::as_str) {
                if eid != id && is_safe_session_id(eid) {
                    if let Ok(ep) = self.snapshot_path(eid) {
                        let _ = tokio::fs::remove_file(ep).await;
                    }
                }
            }
        }
        Ok(json!({ "ok": true, "id": id }))
    }

    pub async fn delete_snapshot(&self, snap_id: &str) -> Result<Value, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;

        if !is_safe_session_id(snap_id) {
            return Err(AppError::bad_request("ID inválido."));
        }
        if !self.is_snapshot_deleted_unlocked(snap_id).await? {
            let tp = self
                .snapshot_tombstones_dir()
                .join(format!("{snap_id}.json"));
            let tomb = json!({
                "id": snap_id,
                "version": 1,
                "deletedAt": Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
            });
            Self::atomic_write_text(&tp, &tomb.to_string()).await?;
        }
        let sp = self.snapshot_path(snap_id)?;
        if tokio::fs::remove_file(&sp).await.is_err() {
            return Err(AppError::not_found("Snapshot não encontrado."));
        }
        Ok(json!({ "ok": true, "id": snap_id }))
    }

    async fn get_catalog_unlocked(&self) -> Result<Vec<Value>, AppError> {
        self.ensure_layout_unlocked().await?;
        let txt = match tokio::fs::read_to_string(self.catalog_path()).await {
            Ok(t) => t,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) => {
                return Err(AppError::coded(
                    axum::http::StatusCode::SERVICE_UNAVAILABLE,
                    "CATALOG_CORRUPT",
                    format!("Catálogo catalog.json ilegível ({e}). Arquivo preservado."),
                ));
            }
        };
        let val = serde_json::from_str::<Value>(&txt).map_err(|_| {
            AppError::coded(
                axum::http::StatusCode::SERVICE_UNAVAILABLE,
                "CATALOG_CORRUPT",
                "Catálogo catalog.json corrompido. Preserve ou restaure o arquivo antes de gravar.",
            )
        })?;
        let Some(items) = val.get("items").and_then(Value::as_array) else {
            return Err(AppError::coded(
                axum::http::StatusCode::SERVICE_UNAVAILABLE,
                "CATALOG_CORRUPT",
                "Estrutura de catalog.json inválida (items ausente). Arquivo preservado.",
            ));
        };
        Ok(union_custom_profiles(&[], items))
    }

    pub async fn ping_ready(&self) -> bool {
        // ASB-2026-24: avoid blocking `/api/health` behind long 16 MiB write locks.
        // Only run `ensure_layout_unlocked` under lock if `library.json` does not exist yet.
        let lib_path = self.library_path();
        if tokio::fs::metadata(&lib_path).await.is_err() {
            let Ok(_guard) =
                tokio::time::timeout(Duration::from_millis(500), self.lock.lock()).await
            else {
                return tokio::fs::metadata(&self.root)
                    .await
                    .is_ok_and(|m| m.is_dir());
            };
            if self.ensure_layout_unlocked().await.is_err() {
                return false;
            }
        }
        let Ok(lib_raw) = tokio::fs::read_to_string(&lib_path).await else {
            return false;
        };
        let Ok(lib_val) = serde_json::from_str::<Value>(&lib_raw) else {
            return false;
        };
        if !lib_val.get("entries").is_some_and(Value::is_array) {
            return false;
        }
        let probe = self
            .root
            .join(format!(".health-probe-{}.tmp", Uuid::new_v4()));
        if tokio::fs::write(&probe, b"ok").await.is_err() {
            return false;
        }
        tokio::fs::remove_file(&probe).await.is_ok()
    }

    pub async fn get_catalog(&self) -> Result<Vec<Value>, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;
        self.get_catalog_unlocked().await
    }

    pub async fn put_catalog(&self, body: &Value) -> Result<Vec<Value>, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;
        let incoming = body
            .get("items")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let current = self.get_catalog_unlocked().await?;
        let items = union_custom_profiles(&current, &incoming);
        Self::atomic_write_text(
            &self.catalog_path(),
            &serde_json::to_string_pretty(&json!({ "items": items })).unwrap(),
        )
        .await?;
        Ok(items)
    }

    async fn sweep_staged_assets(&self) -> Result<(), AppError> {
        let now = Utc::now().timestamp();
        if now.saturating_sub(self.last_asset_sweep_at.load(Ordering::Relaxed)) < 3_600 {
            return Ok(());
        }
        let cutoff = now - 86_400;
        let mut removed = 0;
        let mut rooms = tokio::fs::read_dir(self.assets_dir()).await?;
        while let Some(room) = rooms.next_entry().await? {
            let sid = room.file_name().to_string_lossy().into_owned();
            if !room.file_type().await?.is_dir() || !is_safe_session_id(&sid) {
                continue;
            }
            let mut references = None;
            let mut entries = tokio::fs::read_dir(room.path()).await?;
            while let Some(entry) = entries.next_entry().await? {
                let sidecar = entry.path();
                if sidecar.extension().and_then(|ext| ext.to_str()) != Some("meta")
                    || !entry.file_type().await?.is_file()
                    || entry
                        .metadata()
                        .await?
                        .modified()?
                        .elapsed()
                        .unwrap_or_default()
                        .as_secs()
                        < 86_400
                {
                    continue;
                }
                let Ok(meta) =
                    serde_json::from_str::<Value>(&tokio::fs::read_to_string(&sidecar).await?)
                else {
                    continue;
                };
                let Some(aid) = meta
                    .get("assetId")
                    .and_then(Value::as_str)
                    .filter(|id| asbuildo_core::media::is_photo_id(id))
                else {
                    continue;
                };
                if meta["sessionId"].as_str() != Some(sid.as_str())
                    || meta["state"].as_str() != Some("staged")
                    || self.asset_meta_path(&sid, aid)? != sidecar
                    || meta["addedAt"]
                        .as_str()
                        .and_then(|stamp| chrono::DateTime::parse_from_rfc3339(stamp).ok())
                        .is_some_and(|stamp| stamp.timestamp() >= cutoff)
                {
                    continue;
                }
                if references.is_none() {
                    references = Some(
                        match tokio::fs::read_to_string(self.session_path(&sid)?).await {
                            Ok(raw) => match parse_session_file_str(&raw) {
                                Ok(session) if session["id"].as_str() == Some(sid.as_str()) => {
                                    session
                                }
                                _ => break,
                            },
                            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                                Value::Null
                            }
                            Err(error) => return Err(error.into()),
                        },
                    );
                }
                if references
                    .as_ref()
                    .and_then(|session| session["measurementPhotoAssets"].get(aid))
                    .is_some()
                {
                    continue;
                }
                match tokio::fs::remove_file(self.asset_path(&sid, aid)?).await {
                    Ok(()) => {}
                    Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                    Err(error) => return Err(error.into()),
                }
                tokio::fs::remove_file(sidecar).await?;
                removed += 1;
                if removed >= 16 {
                    return Ok(());
                }
            }
        }
        self.last_asset_sweep_at.store(now, Ordering::Relaxed);
        Ok(())
    }

    pub async fn put_measurement_asset(
        &self,
        session_id: &str,
        asset_id: &str,
        body: &Value,
    ) -> Result<Value, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;

        if self.is_session_deleted_unlocked(session_id).await? {
            return Err(AppError::from_store_value(&deleted_session_result()));
        }
        let validated = validate_measurement_asset_upload(session_id, asset_id, body)?;
        if let Err(error) = self.sweep_staged_assets().await {
            tracing::warn!(%error, "Não foi possível podar uploads abandonados.");
        }

        match self.read_stored_asset_row(session_id, asset_id).await {
            Ok(old)
                if old.get("sha256").and_then(Value::as_str) == Some(validated.sha256.as_str())
                    && old.get("kind").and_then(Value::as_str) == Some(validated.kind.as_str()) =>
            {
                let st = old.get("state").and_then(Value::as_str).unwrap_or("staged");
                return Ok(json!({
                    "ok": true,
                    "id": asset_id,
                    "state": st,
                    "sha256": validated.sha256,
                }));
            }
            Ok(_) => return Err(AppError::conflict(None, "Asset imutável.")),
            Err(AppError::Api {
                status: axum::http::StatusCode::NOT_FOUND,
                ..
            }) => {}
            Err(error) => return Err(error),
        }

        let dir = self.asset_dir(session_id)?;
        tokio::fs::create_dir_all(&dir).await?;
        let ap = self.asset_path(session_id, asset_id)?;
        let added_at = asbuildo_core::session::now_rfc3339_millis_z();
        let row = json!({
            "sessionId": session_id,
            "assetId": asset_id,
            "kind": validated.kind,
            "asset": validated.asset,
            "dataUrl": validated.data_url,
            "sha256": validated.sha256,
            "byteLength": validated.byte_length,
            "contentType": validated.content_type,
            "state": "staged",
            "addedAt": added_at,
        });
        Self::atomic_write_text(&ap, &row.to_string()).await?;
        let mp = self.asset_meta_path(session_id, asset_id)?;
        let meta = json!({
            "sessionId": session_id,
            "assetId": asset_id,
            "sha256": validated.sha256,
            "state": "staged",
            "addedAt": added_at,
        });
        Self::atomic_write_text(&mp, &meta.to_string()).await?;

        Ok(json!({
            "ok": true,
            "id": asset_id,
            "state": "staged",
            "sha256": validated.sha256,
        }))
    }

    pub async fn get_measurement_asset(
        &self,
        session_id: &str,
        asset_id: &str,
    ) -> Result<Value, AppError> {
        let _guard = self.lock.lock().await;
        self.ensure_layout_unlocked().await?;
        self.recover_unlocked().await?;

        if self.is_session_deleted_unlocked(session_id).await? {
            return Err(AppError::from_store_value(&deleted_session_result()));
        }
        let mut row = self.read_stored_asset_row(session_id, asset_id).await?;
        let mut combined = row
            .as_object_mut()
            .and_then(|o| o.remove("asset"))
            .and_then(|v| match v {
                Value::Object(m) => Some(m),
                _ => None,
            })
            .ok_or_else(|| AppError::service_unavailable("Asset corrompido."))?;
        if let Some(durl) = row.as_object_mut().and_then(|o| o.remove("dataUrl")) {
            combined.insert("dataUrl".into(), durl);
        }
        let check_val = Value::Object(combined);
        let verified = validate_measurement_asset_upload(session_id, asset_id, &check_val)?;
        drop(check_val);

        let mut is_committed = false;
        if let Ok(sp) = self.session_path(session_id) {
            if let Ok(stxt) = tokio::fs::read_to_string(sp).await {
                if let Ok(parsed) = parse_session_file_str(&stxt) {
                    if parsed
                        .get("measurementPhotoAssets")
                        .and_then(|m| m.get(asset_id))
                        .and_then(|a| a.get("sha256"))
                        .and_then(Value::as_str)
                        == Some(verified.sha256.as_str())
                    {
                        is_committed = true;
                    }
                }
            }
        }

        let mut asset_out = verified.asset;
        if let Some(aobj) = asset_out.as_object_mut() {
            aobj.insert("dataUrl".into(), json!(verified.data_url));
        }

        Ok(json!({
            "ok": true,
            "asset": asset_out,
            "state": if is_committed { "committed" } else { "staged" },
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::{engine::general_purpose::STANDARD, Engine};
    use tempfile::tempdir;

    #[tokio::test]
    async fn deleting_session_preserves_legacy_assets_for_another_owner_with_the_same_prefix() {
        let dir = tempdir().unwrap();
        let store = DiskStore::new(dir.path());
        store.ensure_layout_unlocked().await.unwrap();
        let own = store.legacy_asset_path("room_001", "photo_1").unwrap();
        let other = store
            .legacy_asset_path("room_001.annex", "photo_2")
            .unwrap();
        for (path, session_id) in [(&own, "room_001"), (&other, "room_001.annex")] {
            tokio::fs::write(path, json!({ "sessionId": session_id }).to_string())
                .await
                .unwrap();
        }
        store.delete_session("room_001").await.unwrap();
        assert!(!own.exists());
        assert!(other.exists());
    }

    #[tokio::test]
    async fn asset_named_with_meta_suffix_can_replace_only_a_legacy_sidecar() {
        let dir = tempdir().unwrap();
        let store = DiskStore::new(dir.path());
        let sid = "room_001";
        let aid = "photo_1";
        let adjacent = "photo_1.meta";
        let data_url = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3ioAAAAASUVORK5CYII=";
        let bytes = STANDARD
            .decode(data_url.split_once(',').unwrap().1)
            .unwrap();
        let body = |id| {
            json!({
                "id": id, "sessionId": sid, "photoId": "picture_1", "kind": "original",
                "mime": "image/png", "width": 1, "height": 1, "dataUrl": data_url,
                "byteLength": bytes.len(), "sha256": asbuildo_core::ota::sha256_hex_lower(&bytes),
                "createdAt": "2026-11-27T12:00:00.000Z",
            })
        };
        store
            .put_measurement_asset(sid, aid, &body(aid))
            .await
            .unwrap();
        let sidecar = store.asset_meta_path(sid, aid).unwrap();
        let legacy_path = store.asset_path(sid, adjacent).unwrap();
        tokio::fs::rename(&sidecar, &legacy_path).await.unwrap();
        store
            .put_measurement_asset(sid, adjacent, &body(adjacent))
            .await
            .unwrap();
        for id in [aid, adjacent] {
            let loaded = store.get_measurement_asset(sid, id).await.unwrap();
            assert_eq!(loaded["asset"]["id"], id);
        }
    }

    #[tokio::test]
    async fn disk_store_occ_tombstone_and_snapshot_contracts() {
        let dir = tempdir().unwrap();
        let store = DiskStore::new(dir.path());

        let put1 = store
            .put_session(
                &json!({
                    "id": "sess_alpha_001",
                    "sessionSchemaVersion": 10,
                    "expectedServerRevision": 0,
                    "roomName": "Sala Estar",
                    "stage": "intake",
                    "measures": { "wall_1_length": { "asBuiltMm": 4100, "status": "ok" } }
                }),
                PutSessionOpts::default(),
            )
            .await
            .unwrap();
        assert_eq!(put1["serverRevision"], 1);

        // Stale revision must fail with VERSION_CONFLICT
        let stale = store
            .put_session(
                &json!({
                    "id": "sess_alpha_001",
                    "sessionSchemaVersion": 10,
                    "expectedServerRevision": 0,
                    "stage": "intake",
                    "roomName": "Sala Estar 2"
                }),
                PutSessionOpts::default(),
            )
            .await
            .unwrap_err();
        match stale {
            AppError::Api {
                status,
                code,
                server_revision,
                ..
            } => {
                assert_eq!(status, axum::http::StatusCode::CONFLICT);
                assert_eq!(code, Some("VERSION_CONFLICT"));
                assert_eq!(server_revision, Some(1));
            }
            _ => panic!("expected VERSION_CONFLICT"),
        }

        // Delete creates tombstone; subsequent PUT/GET returns 410 SESSION_DELETED
        store.delete_session("sess_alpha_001").await.unwrap();
        let gone = store
            .get_session("sess_alpha_001", false)
            .await
            .unwrap_err();
        match gone {
            AppError::Api { status, code, .. } => {
                assert_eq!(status, axum::http::StatusCode::GONE);
                assert_eq!(code, Some("SESSION_DELETED"));
            }
            _ => panic!("expected SESSION_DELETED"),
        }
    }
}
