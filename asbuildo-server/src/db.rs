use crate::{
    config::resolve_asbuildo_db_name,
    error::AppError,
    mongo_docs::{
        collection_validator, collection_validator_json, join_and_verify_measurement_media_asset,
        join_session_from_mongo, library_entry_from_session_doc, media_doc_id, media_reference_ids,
        project_doc_from_sessions, snapshot_from_mongo_doc, snapshot_to_mongo_doc,
        split_measurement_media_chunks, split_session_for_mongo, ALL_COLLECTIONS, CATALOG_DOC_ID,
        MONGO_SCHEMA_REVISION,
    },
    store::{PutSessionOpts, MAX_STORE_SNAPSHOTS},
};
use asbuildo_core::{
    media::{merge_measurement_photo_state, validate_measurement_asset_upload},
    profiles::union_custom_profiles,
    session::{
        apply_deleted_media, build_session_file, check_expected_revision,
        check_sync_session_schema, deleted_session_result, dt_rfc3339_millis_z, is_safe_session_id,
        merge_stored_session_media, normalize_deleted_media, now_rfc3339_millis_z,
        parse_rfc3339_or_now, parse_session_file_value, raw_session_from_sync_body,
        should_prune_stored_media,
    },
    SESSION_SCHEMA_VERSION,
};
use bson::{doc, Bson, DateTime as BsonDateTime, Document};
use futures::TryStreamExt;
use mongodb::{
    error::{ErrorKind, WriteFailure},
    options::{
        ClientOptions, FindOptions, IndexOptions, ReadConcern, ReplaceOptions, TransactionOptions,
        ValidationAction, ValidationLevel, WriteConcern,
    },
    results::{CollectionType, DeleteResult, InsertOneResult, UpdateResult},
    Client, ClientSession, Collection, Database, IndexModel,
};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashSet, VecDeque};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex as StdMutex,
};

const MUTATION_IDEMPOTENCY_CACHE_CAP: usize = 512;

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct AcceptedMissingMedia {
    database: String,
    session_id: String,
    media_kind: String,
    reference_id: String,
}

impl AcceptedMissingMedia {
    fn for_audit() -> Result<Self, String> {
        serde_json::from_str(include_str!("audit-accepted-missing-media.json"))
            .map_err(|err| format!("Exceção de mídia da auditoria inválida: {err}"))
    }

    fn accepts(
        &self,
        database: &str,
        session_id: &str,
        kind: &str,
        reference_id: &str,
        has_media_record: bool,
    ) -> bool {
        !has_media_record
            && self.database == database
            && self.session_id == session_id
            && self.media_kind == kind
            && self.reference_id == reference_id
    }
}

fn extract_client_mutation_id(body: &Value) -> Option<String> {
    body.get("clientMutationId")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| is_safe_session_id(s))
        .map(str::to_string)
}

fn contains_embedded_image(value: &Bson) -> bool {
    match value {
        Bson::String(value) => value
            .as_bytes()
            .windows(11)
            .any(|part| part.eq_ignore_ascii_case(b"data:image/")),
        Bson::Array(values) => values.iter().any(contains_embedded_image),
        Bson::Document(doc) => doc.values().any(contains_embedded_image),
        _ => false,
    }
}
use std::time::Duration;
use tracing::{info, warn};
use uuid::Uuid;

fn is_mongo_dup_key(err: &mongodb::error::Error) -> bool {
    match *err.kind {
        ErrorKind::Write(WriteFailure::WriteError(ref we)) => we.code == 11000,
        ErrorKind::Command(ref ce) => ce.code == 11000,
        ErrorKind::BulkWrite(ref bw) => bw.write_errors.values().any(|we| we.code == 11000),
        _ => false,
    }
}

fn is_tx_unsupported_standalone(err: &mongodb::error::Error) -> bool {
    match *err.kind {
        ErrorKind::Command(ref ce) if matches!(ce.code, 20 | 72 | 263) => true,
        _ => {
            let custom_str = err
                .get_custom::<&str>()
                .copied()
                .or_else(|| err.get_custom::<String>().map(String::as_str))
                .unwrap_or("");
            let msg = format!("{err} {custom_str}");
            msg.contains("Transaction numbers are only allowed on a replica set")
                || msg.contains("Transactions are not supported")
        }
    }
}

fn is_unknown_commit_result(err: &mongodb::error::Error) -> bool {
    err.contains_label(mongodb::error::UNKNOWN_TRANSACTION_COMMIT_RESULT)
        && !err.contains_label(mongodb::error::TRANSIENT_TRANSACTION_ERROR)
}

fn is_transient_tx_error(err: &mongodb::error::Error) -> bool {
    if err.contains_label(mongodb::error::TRANSIENT_TRANSACTION_ERROR) {
        return true;
    }
    match *err.kind {
        ErrorKind::Write(WriteFailure::WriteError(ref we)) => matches!(we.code, 112 | 251),
        ErrorKind::Command(ref ce) => matches!(ce.code, 112 | 251),
        ErrorKind::BulkWrite(ref bw) => bw
            .write_errors
            .values()
            .any(|we| matches!(we.code, 112 | 251)),
        _ => false,
    }
}

fn is_retryable_tx_app_error(err: &AppError) -> bool {
    matches!(err, AppError::Database(ref e) if is_transient_tx_error(e))
}

fn bson_index_scalar_i64(val: &Bson) -> Option<i64> {
    match val {
        Bson::Int32(n) => Some(i64::from(*n)),
        Bson::Int64(n) => Some(*n),
        Bson::Double(f) if f.fract() == 0.0 && f.abs() <= 9_007_199_254_740_991.0 => {
            Some(*f as i64)
        }
        _ => None,
    }
}

fn same_ordered_index_keys(actual: &Document, expected: &Document) -> bool {
    if actual.len() != expected.len() {
        return false;
    }
    actual
        .iter()
        .zip(expected.iter())
        .all(|((ak, av), (ek, ev))| {
            if ak != ek {
                return false;
            }
            match (bson_index_scalar_i64(av), bson_index_scalar_i64(ev)) {
                (Some(a), Some(e)) => a == e,
                _ => av == ev,
            }
        })
}

fn index_options_match(actual: &IndexModel, expected: &IndexModel) -> bool {
    let exp_unique = expected
        .options
        .as_ref()
        .and_then(|o| o.unique)
        .unwrap_or(false);
    let act_unique = actual
        .options
        .as_ref()
        .and_then(|o| o.unique)
        .unwrap_or(false);
    if act_unique != exp_unique {
        return false;
    }
    let exp_pfe = expected
        .options
        .as_ref()
        .and_then(|o| o.partial_filter_expression.as_ref())
        .and_then(|d| bson::from_bson::<Value>(Bson::Document(d.clone())).ok())
        .unwrap_or(Value::Null);
    let act_pfe = actual
        .options
        .as_ref()
        .and_then(|o| o.partial_filter_expression.as_ref())
        .and_then(|d| bson::from_bson::<Value>(Bson::Document(d.clone())).ok())
        .unwrap_or(Value::Null);
    let exp_ttl = expected
        .options
        .as_ref()
        .and_then(|o| o.expire_after.map(|d| d.as_secs()));
    let act_ttl = actual
        .options
        .as_ref()
        .and_then(|o| o.expire_after.map(|d| d.as_secs()));
    act_ttl == exp_ttl && canonicalize_json(&act_pfe) == canonicalize_json(&exp_pfe)
}

const MAX_TX_ATTEMPTS: u32 = 4;

fn canonicalize_json(val: &Value) -> Value {
    match val {
        Value::Array(arr) => Value::Array(arr.iter().map(canonicalize_json).collect()),
        Value::Object(map) => {
            let mut sorted = BTreeMap::new();
            for (k, v) in map {
                sorted.insert(k.clone(), canonicalize_json(v));
            }
            let mut out = Map::new();
            for (k, v) in sorted {
                // Normalize whole integer floats (e.g. 1.0 -> 1) so BSON double/long roundtrips compare equal
                let norm_v = match v {
                    Value::Number(ref n) => {
                        if let Some(f) = n.as_f64() {
                            if f.fract() == 0.0 && f.abs() <= 9_007_199_254_740_991.0 {
                                json!(f as i64)
                            } else {
                                v
                            }
                        } else {
                            v
                        }
                    }
                    other => other,
                };
                out.insert(k, norm_v);
            }
            Value::Object(out)
        }
        other => other.clone(),
    }
}

async fn tx_find_one(
    coll: &Collection<Document>,
    filter: Document,
    tx: &mut Option<ClientSession>,
) -> Result<Option<Document>, mongodb::error::Error> {
    if let Some(ref mut s) = tx {
        coll.find_one(filter).session(s).await
    } else {
        coll.find_one(filter).await
    }
}

async fn tx_find_docs(
    coll: &Collection<Document>,
    filter: Document,
    opts: Option<FindOptions>,
    tx: &mut Option<ClientSession>,
) -> Result<Vec<Document>, mongodb::error::Error> {
    if let Some(ref mut s) = tx {
        let mut action = coll.find(filter);
        if let Some(o) = opts {
            action = action.with_options(o);
        }
        let mut cursor = action.session(&mut *s).await?;
        cursor.stream(s).try_collect().await
    } else {
        let mut action = coll.find(filter);
        if let Some(o) = opts {
            action = action.with_options(o);
        }
        action.await?.try_collect().await
    }
}

async fn tx_replace_one(
    coll: &Collection<Document>,
    filter: Document,
    replacement: Document,
    upsert: bool,
    tx: &mut Option<ClientSession>,
) -> Result<UpdateResult, mongodb::error::Error> {
    let opts = ReplaceOptions::builder().upsert(upsert).build();
    if let Some(ref mut s) = tx {
        coll.replace_one(filter, replacement)
            .with_options(opts)
            .session(s)
            .await
    } else {
        coll.replace_one(filter, replacement)
            .with_options(opts)
            .await
    }
}

async fn tx_insert_one(
    coll: &Collection<Document>,
    doc: Document,
    tx: &mut Option<ClientSession>,
) -> Result<InsertOneResult, mongodb::error::Error> {
    if let Some(ref mut s) = tx {
        coll.insert_one(doc).session(s).await
    } else {
        coll.insert_one(doc).await
    }
}

async fn tx_update_many(
    coll: &Collection<Document>,
    filter: Document,
    update: Document,
    tx: &mut Option<ClientSession>,
) -> Result<UpdateResult, mongodb::error::Error> {
    if let Some(ref mut s) = tx {
        coll.update_many(filter, update).session(s).await
    } else {
        coll.update_many(filter, update).await
    }
}

async fn tx_delete_one(
    coll: &Collection<Document>,
    filter: Document,
    tx: &mut Option<ClientSession>,
) -> Result<DeleteResult, mongodb::error::Error> {
    if let Some(ref mut s) = tx {
        coll.delete_one(filter).session(s).await
    } else {
        coll.delete_one(filter).await
    }
}

async fn tx_delete_many(
    coll: &Collection<Document>,
    filter: Document,
    tx: &mut Option<ClientSession>,
) -> Result<DeleteResult, mongodb::error::Error> {
    if let Some(ref mut s) = tx {
        coll.delete_many(filter).session(s).await
    } else {
        coll.delete_many(filter).await
    }
}

pub(crate) fn hello_supports_transactions(hello: &Document) -> bool {
    let has_replica_or_router = hello.get_str("setName").is_ok_and(|s| !s.trim().is_empty())
        || hello.get_str("msg").ok() == Some("isdbgrid");
    let has_sessions = hello
        .get("logicalSessionTimeoutMinutes")
        .is_some_and(|v| !matches!(v, Bson::Null));
    has_replica_or_router && has_sessions
}

type MutationCacheEntry = ((String, String), Value);
type MutationCache = Arc<StdMutex<VecDeque<MutationCacheEntry>>>;

#[derive(Clone)]
pub struct MongoStore {
    pub client: Client,
    pub db: Database,
    topology_verified: Arc<AtomicBool>,
    required_indexes_verified: Arc<AtomicBool>,
    mutation_cache: MutationCache,
}

impl MongoStore {
    pub async fn connect(
        primary_uri: &str,
        direct_uri: Option<&str>,
        db_name: &str,
    ) -> Result<Self, String> {
        let validated_db = resolve_asbuildo_db_name(Some(db_name)).map_err(str::to_string)?;
        let client = match Self::try_connect_uri(primary_uri).await {
            Ok(c) => {
                info!("Conectado ao MongoDB Atlas via URI primária (db={validated_db})");
                c
            }
            Err(primary_err) => {
                if let Some(fallback) = direct_uri.filter(|s| !s.trim().is_empty()) {
                    warn!("URI primária MongoDB falhou ({primary_err}); tentando URI direta replica-set...");
                    let c = Self::try_connect_uri(fallback)
                        .await
                        .map_err(|e| format!("Falha na conexão MongoDB direta: {e}"))?;
                    info!("Conectado ao MongoDB Atlas via URI direta (db={validated_db})");
                    c
                } else {
                    return Err(format!(
                        "Falha na conexão MongoDB (código/rede): {primary_err}"
                    ));
                }
            }
        };
        let db = client.database(&validated_db);
        Ok(Self {
            client,
            db,
            topology_verified: Arc::new(AtomicBool::new(false)),
            required_indexes_verified: Arc::new(AtomicBool::new(false)),
            mutation_cache: Arc::new(StdMutex::new(VecDeque::new())),
        })
    }

    async fn try_connect_uri(uri: &str) -> Result<Client, mongodb::error::Error> {
        let mut opts = ClientOptions::parse(uri).await?;
        opts.max_pool_size = Some(10);
        opts.min_pool_size = Some(0);
        opts.max_idle_time = Some(Duration::from_secs(60));
        opts.server_selection_timeout = Some(Duration::from_secs(8));
        opts.connect_timeout = Some(Duration::from_secs(8));
        opts.app_name = Some("asbuildo".to_string());
        let client = Client::with_options(opts)?;
        client
            .database("admin")
            .run_command(doc! { "ping": 1 })
            .await?;
        Ok(client)
    }

    pub async fn unreachable_local_for_tests(db_name: &str) -> Self {
        let mut opts = ClientOptions::parse("mongodb://127.0.0.1:1")
            .await
            .expect("parse local uri");
        opts.server_selection_timeout = Some(Duration::from_millis(200));
        opts.connect_timeout = Some(Duration::from_millis(200));
        let client = Client::with_options(opts).expect("client");
        let db = client.database(db_name);
        Self {
            client,
            db,
            topology_verified: Arc::new(AtomicBool::new(false)),
            required_indexes_verified: Arc::new(AtomicBool::new(false)),
            mutation_cache: Arc::new(StdMutex::new(VecDeque::new())),
        }
    }

    pub fn sessions(&self) -> Collection<Document> {
        self.db.collection::<Document>("sessions")
    }
    pub fn media(&self) -> Collection<Document> {
        self.db.collection::<Document>("media")
    }
    pub fn media_chunks(&self) -> Collection<Document> {
        self.db.collection::<Document>("mediaChunks")
    }
    pub fn projects(&self) -> Collection<Document> {
        self.db.collection::<Document>("projects")
    }
    pub fn snapshots(&self) -> Collection<Document> {
        self.db.collection::<Document>("snapshots")
    }
    pub fn catalog(&self) -> Collection<Document> {
        self.db.collection::<Document>("catalog")
    }
    pub fn tombstones(&self) -> Collection<Document> {
        self.db.collection::<Document>("sessionTombstones")
    }
    pub fn guards(&self) -> Collection<Document> {
        self.db.collection::<Document>("sessionMutationGuards")
    }
    pub fn photo_jobs(&self) -> Collection<Document> {
        self.db.collection::<Document>("measurementPhotoJobs")
    }

    pub async fn ping(&self) -> bool {
        tokio::time::timeout(
            Duration::from_secs(2),
            self.db.run_command(doc! { "ping": 1 }),
        )
        .await
        .is_ok_and(|r| r.is_ok())
    }

    pub async fn ensure_transactional_topology(&self) -> Result<(), AppError> {
        if self.topology_verified.load(Ordering::Acquire) {
            return Ok(());
        }
        let hello = match self.db.run_command(doc! { "hello": 1 }).await {
            Ok(doc) => doc,
            Err(_) => self.db.run_command(doc! { "isMaster": 1 }).await?,
        };
        if !hello_supports_transactions(&hello) {
            return Err(AppError::service_unavailable(
                "Topologia MongoDB standalone recusada: o contrato de sincronização exige Replica Set ou mongos com transações ACID.",
            ));
        }
        self.topology_verified.store(true, Ordering::Release);
        Ok(())
    }

    pub fn invalidate_index_verification(&self) {
        self.required_indexes_verified
            .store(false, Ordering::Release);
    }

    pub async fn verify_required_unique_indexes(&self) -> Result<(), AppError> {
        if self.required_indexes_verified.load(Ordering::Acquire) {
            return Ok(());
        }
        for coll_name in ["mediaChunks", "measurementPhotoJobs", "media"] {
            let expected_uniques: Vec<IndexModel> = Self::expected_indexes(coll_name)
                .into_iter()
                .filter(|idx| idx.options.as_ref().and_then(|o| o.unique).unwrap_or(false))
                .collect();
            if expected_uniques.is_empty() {
                continue;
            }
            let actual: Vec<IndexModel> = self
                .db
                .collection::<Document>(coll_name)
                .list_indexes()
                .await?
                .try_collect()
                .await?;
            for exp in expected_uniques {
                let idx_name = exp
                    .options
                    .as_ref()
                    .and_then(|o| o.name.clone())
                    .unwrap_or_default();
                let key_matches: Vec<&IndexModel> = actual
                    .iter()
                    .filter(|i| same_ordered_index_keys(&i.keys, &exp.keys))
                    .collect();
                if key_matches.is_empty() {
                    return Err(AppError::service_unavailable(format!(
                        "Índice único obrigatório ausente em {coll_name} ({idx_name}). Execute --ensure-mongo antes de gravar."
                    )));
                }
                if !key_matches.iter().any(|i| index_options_match(i, &exp)) {
                    return Err(AppError::service_unavailable(format!(
                        "Índice obrigatório em {coll_name} ({idx_name}) apresenta opções de unicidade/filtro divergentes. Mutação bloqueada."
                    )));
                }
            }
        }
        self.required_indexes_verified
            .store(true, Ordering::Release);
        Ok(())
    }

    async fn start_snapshot_read_tx(&self) -> Result<Option<ClientSession>, AppError> {
        self.ensure_transactional_topology().await?;
        let mut s = self.client.start_session().await?;
        let tx_opts = TransactionOptions::builder()
            .read_concern(ReadConcern::snapshot())
            .write_concern(WriteConcern::majority())
            .build();
        match s.start_transaction().with_options(tx_opts).await {
            Ok(()) => Ok(Some(s)),
            Err(e) if is_tx_unsupported_standalone(&e) => {
                self.topology_verified.store(false, Ordering::Release);
                Err(AppError::service_unavailable(
                    "Topologia MongoDB sem suporte a leitura snapshot multi-documento (exige Replica Set ou mongos).",
                ))
            }
            Err(e) => Err(AppError::Database(e)),
        }
    }

    async fn start_acid_tx(&self) -> Result<Option<ClientSession>, AppError> {
        self.ensure_transactional_topology().await?;
        self.verify_required_unique_indexes().await?;
        self.start_snapshot_read_tx().await
    }

    async fn commit_acid_tx(tx: &mut Option<ClientSession>) -> Result<(), AppError> {
        let Some(ref mut s) = tx else {
            return Err(AppError::service_unavailable(
                "Sessão transacional MongoDB ausente ao confirmar mutação.",
            ));
        };
        for commit_attempt in 1..=MAX_TX_ATTEMPTS {
            match s.commit_transaction().await {
                Ok(()) => return Ok(()),
                Err(e) if commit_attempt < MAX_TX_ATTEMPTS && is_unknown_commit_result(&e) => {
                    tokio::time::sleep(Duration::from_millis(25 * u64::from(commit_attempt))).await;
                }
                Err(e) => return Err(AppError::Database(e)),
            }
        }
        unreachable!("MAX_TX_ATTEMPTS >= 1")
    }

    async fn abort_acid_tx(tx: &mut Option<ClientSession>) {
        if let Some(ref mut s) = tx {
            let _ = s.abort_transaction().await;
        }
    }

    async fn touch_guard_tx(
        &self,
        id: &str,
        tx: &mut Option<ClientSession>,
    ) -> Result<(), AppError> {
        if !is_safe_session_id(id) {
            return Err(AppError::bad_request("ID de sessão inválido."));
        }
        if tx.is_none() {
            return Err(AppError::service_unavailable(
                "Sessão transacional MongoDB obrigatória para mutação.",
            ));
        }
        let res = tx_replace_one(
            &self.guards(),
            doc! { "_id": id },
            doc! {
                "_id": id,
                "nonce": Uuid::new_v4().to_string(),
                "updatedAt": BsonDateTime::now(),
            },
            true,
            tx,
        )
        .await;
        match res {
            Ok(_) => Ok(()),
            Err(e) if is_tx_unsupported_standalone(&e) => {
                self.topology_verified.store(false, Ordering::Release);
                Self::abort_acid_tx(tx).await;
                Err(AppError::service_unavailable(
                    "Topologia MongoDB standalone recusada: mutação abortada sem escrita parcial.",
                ))
            }
            Err(e) => Err(AppError::Database(e)),
        }
    }

    fn expected_indexes(name: &str) -> Vec<IndexModel> {
        match name {
            "mediaChunks" => vec![IndexModel::builder()
                .keys(doc! { "sessionId": 1, "assetId": 1, "seq": 1 })
                .options(
                    IndexOptions::builder()
                        .name("media_chunk_unique".to_string())
                        .unique(true)
                        .build(),
                )
                .build()],
            "sessionMutationGuards" => vec![IndexModel::builder()
                .keys(doc! { "updatedAt": 1 })
                .options(
                    IndexOptions::builder()
                        .name("guard_updatedAt_ttl".to_string())
                        .expire_after(Duration::from_secs(7 * 24 * 3600))
                        .build(),
                )
                .build()],
            "measurementPhotoJobs" => vec![
                IndexModel::builder()
                    .keys(doc! { "sessionId": 1, "requestId": 1 })
                    .options(
                        IndexOptions::builder()
                            .name("session_request_unique".to_string())
                            .unique(true)
                            .build(),
                    )
                    .build(),
                IndexModel::builder()
                    .keys(doc! { "state": 1, "updatedAt": 1 })
                    .options(
                        IndexOptions::builder()
                            .name("job_state_updated".to_string())
                            .build(),
                    )
                    .build(),
            ],
            "projects" => vec![
                IndexModel::builder()
                    .keys(doc! { "updatedAt": -1 })
                    .options(
                        IndexOptions::builder()
                            .name("projects_updatedAt".to_string())
                            .build(),
                    )
                    .build(),
                IndexModel::builder()
                    .keys(doc! { "rooms.sessionId": 1 })
                    .options(
                        IndexOptions::builder()
                            .name("projects_room_sessionId".to_string())
                            .build(),
                    )
                    .build(),
            ],
            "sessions" => vec![
                IndexModel::builder()
                    .keys(doc! { "projectId": 1, "updatedAt": -1 })
                    .options(
                        IndexOptions::builder()
                            .name("sessions_project_updated".to_string())
                            .build(),
                    )
                    .build(),
                IndexModel::builder()
                    .keys(doc! { "updatedAt": -1 })
                    .options(
                        IndexOptions::builder()
                            .name("sessions_updatedAt".to_string())
                            .build(),
                    )
                    .build(),
            ],
            "media" => vec![
                IndexModel::builder()
                    .keys(doc! { "sessionId": 1, "kind": 1 })
                    .options(
                        IndexOptions::builder()
                            .name("media_session_kind".to_string())
                            .build(),
                    )
                    .build(),
                IndexModel::builder()
                    .keys(doc! { "sessionId": 1, "assetId": 1 })
                    .options(
                        IndexOptions::builder()
                            .name("measurement_asset_unique".to_string())
                            .unique(true)
                            .partial_filter_expression(doc! { "assetId": { "$type": "string" } })
                            .build(),
                    )
                    .build(),
            ],
            "snapshots" => vec![
                IndexModel::builder()
                    .keys(doc! { "sessionId": 1, "savedAt": -1 })
                    .options(
                        IndexOptions::builder()
                            .name("snapshots_session_saved".to_string())
                            .build(),
                    )
                    .build(),
                IndexModel::builder()
                    .keys(doc! { "savedAt": -1 })
                    .options(
                        IndexOptions::builder()
                            .name("snapshots_savedAt".to_string())
                            .build(),
                    )
                    .build(),
                IndexModel::builder()
                    .keys(doc! { "deletedSnapshot.version": 1, "savedAt": -1 })
                    .options(
                        IndexOptions::builder()
                            .name("snapshots_active_saved".to_string())
                            .build(),
                    )
                    .build(),
                IndexModel::builder()
                    .keys(doc! { "deletedSnapshot.expireAt": 1 })
                    .options(
                        IndexOptions::builder()
                            .name("snapshots_unseen_ttl".to_string())
                            .expire_after(Duration::ZERO)
                            .build(),
                    )
                    .build(),
            ],
            _ => Vec::new(),
        }
    }

    pub async fn ensure_mongo_schema(&self) -> Result<Vec<String>, String> {
        let db_name = self.db.name();
        resolve_asbuildo_db_name(Some(db_name)).map_err(str::to_string)?;

        let specs: Vec<_> = self
            .db
            .list_collections()
            .await
            .map_err(|e| format!("Falha ao listar coleções: {e}"))?
            .try_collect()
            .await
            .map_err(|e| format!("Falha ao ler coleções: {e}"))?;

        let mut report = Vec::new();
        for &name in ALL_COLLECTIONS {
            if let Some(found) = specs.iter().find(|c| c.name == name) {
                if found.collection_type != CollectionType::Collection {
                    return Err(format!("Coleção inesperada como view/timeseries: {name}"));
                }
            }
            let validator = collection_validator(name);
            let exists = specs.iter().any(|c| c.name == name);
            let status = if !exists {
                let create_res = self
                    .db
                    .run_command(doc! {
                        "create": name,
                        "validator": validator.clone(),
                        "validationLevel": "moderate",
                        "validationAction": "error",
                    })
                    .await;
                match create_res {
                    Ok(_) => "created",
                    Err(_) => {
                        let _ = self
                            .db
                            .run_command(doc! {
                                "collMod": name,
                                "validator": validator,
                                "validationLevel": "moderate",
                                "validationAction": "error",
                            })
                            .await
                            .map_err(|e| format!("collMod {name} falhou: {e}"))?;
                        "updated"
                    }
                }
            } else {
                self.db
                    .run_command(doc! {
                        "collMod": name,
                        "validator": validator,
                        "validationLevel": "moderate",
                        "validationAction": "error",
                    })
                    .await
                    .map_err(|e| format!("collMod {name} falhou: {e}"))?;
                "updated"
            };
            report.push(format!("{name}: {status}"));

            let coll = self.db.collection::<Document>(name);
            let indexes = Self::expected_indexes(name);
            if !indexes.is_empty() {
                coll.create_indexes(indexes)
                    .await
                    .map_err(|e| format!("create_indexes {name} falhou: {e}"))?;
                report.push(format!("  indexes verified for {name}"));
            }
        }
        self.invalidate_index_verification();
        self.verify_required_unique_indexes()
            .await
            .map_err(|e| format!("Falha ao confirmar índices únicos obrigatórios: {e:?}"))?;
        Ok(report)
    }

    pub async fn audit_mongo(&self) -> Result<Value, String> {
        let accepted_missing_media = AcceptedMissingMedia::for_audit()?;
        let specs: Vec<_> = self
            .db
            .list_collections()
            .await
            .map_err(|e| e.to_string())?
            .try_collect()
            .await
            .map_err(|e| e.to_string())?;
        let mut collections_map = Map::new();
        let mut findings = Vec::new();
        let mut warnings = Vec::new();

        for &name in ALL_COLLECTIONS {
            let Some(spec) = specs.iter().find(|s| s.name == name) else {
                findings.push(json!({ "kind": "missing_collection", "collection": name }));
                continue;
            };
            if spec.collection_type != CollectionType::Collection {
                findings.push(json!({
                    "kind": "unexpected_collection_type",
                    "collection": name,
                }));
                continue;
            }
            let coll = self.db.collection::<Document>(name);
            let count = coll
                .count_documents(doc! {})
                .await
                .map_err(|e| e.to_string())?;
            let expected_val = collection_validator(name);
            let invalid_count = coll
                .count_documents(doc! { "$nor": [expected_val] })
                .await
                .map_err(|e| format!("Falha ao auditar documentos inválidos em {name}: {e}"))?;
            if invalid_count > 0 {
                findings.push(json!({
                    "kind": "invalid_documents",
                    "collection": name,
                    "count": invalid_count,
                }));
            }

            let actual_validator_json = spec
                .options
                .validator
                .as_ref()
                .and_then(|d| bson::from_bson::<Value>(Bson::Document(d.clone())).ok())
                .unwrap_or_else(|| json!({}));
            if canonicalize_json(&actual_validator_json)
                != canonicalize_json(&collection_validator_json(name))
            {
                findings.push(json!({ "kind": "validator_drift", "collection": name }));
            }

            let action_ok = spec.options.validation_action == Some(ValidationAction::Error);
            let level_ok = matches!(
                spec.options.validation_level,
                Some(ValidationLevel::Moderate | ValidationLevel::Strict)
            );
            if !action_ok || !level_ok {
                findings.push(json!({ "kind": "validation_options_drift", "collection": name }));
            }

            let actual_indexes: Vec<IndexModel> = coll
                .list_indexes()
                .await
                .map_err(|e| e.to_string())?
                .try_collect()
                .await
                .map_err(|e| e.to_string())?;
            for expected_idx in Self::expected_indexes(name) {
                let idx_name = expected_idx
                    .options
                    .as_ref()
                    .and_then(|o| o.name.clone())
                    .unwrap_or_default();
                let key_matches: Vec<&IndexModel> = actual_indexes
                    .iter()
                    .filter(|i| same_ordered_index_keys(&i.keys, &expected_idx.keys))
                    .collect();
                if key_matches.is_empty() {
                    findings.push(json!({
                        "kind": "missing_index",
                        "collection": name,
                        "name": idx_name,
                    }));
                } else if !key_matches
                    .iter()
                    .any(|i| index_options_match(i, &expected_idx))
                {
                    findings.push(json!({
                        "kind": "index_options_drift",
                        "collection": name,
                        "name": idx_name,
                    }));
                }
            }

            collections_map.insert(
                name.to_string(),
                json!({
                    "count": count,
                    "invalidCount": invalid_count,
                }),
            );
        }

        // Cross-collection referential checks
        if collections_map.contains_key("sessions")
            && collections_map.contains_key("sessionTombstones")
            && collections_map.contains_key("media")
            && collections_map.contains_key("mediaChunks")
        {
            let sess_docs: Vec<Document> = self
                .sessions()
                .find(doc! {})
                .with_options(
                    FindOptions::builder()
                        .projection(doc! {
                            "_id": 1,
                            "projectId": 1,
                            "title": 1,
                            "stage": 1,
                            "measureCount": 1,
                        })
                        .build(),
                )
                .await
                .map_err(|e| e.to_string())?
                .try_collect()
                .await
                .map_err(|e| e.to_string())?;
            let tomb_docs: Vec<Document> = self
                .tombstones()
                .find(doc! {})
                .with_options(FindOptions::builder().projection(doc! { "_id": 1 }).build())
                .await
                .map_err(|e| e.to_string())?
                .try_collect()
                .await
                .map_err(|e| e.to_string())?;
            let tomb_ids: HashSet<String> = tomb_docs
                .iter()
                .filter_map(|d| d.get_str("_id").ok().map(str::to_string))
                .collect();
            let sess_ids: HashSet<String> = sess_docs
                .iter()
                .filter_map(|d| d.get_str("_id").ok().map(str::to_string))
                .collect();
            let summaries: BTreeMap<_, _> = sess_docs
                .iter()
                .filter_map(|doc| Some((doc.get_str("_id").ok()?, doc)))
                .collect();

            for sid in &sess_ids {
                if tomb_ids.contains(sid) {
                    findings.push(json!({ "kind": "deleted_session_resurrected", "id": sid }));
                }
            }

            let mut sess_count_by_project: BTreeMap<String, i64> = BTreeMap::new();
            for sdoc in &sess_docs {
                if let Ok(pid) = sdoc.get_str("projectId") {
                    if !pid.is_empty() {
                        *sess_count_by_project.entry(pid.to_string()).or_insert(0) += 1;
                    }
                }
            }

            // AF-17: Do not project `dataUrl` across all media documents at once; stream legacy inline docs separately.
            let mut media_cursor = self
                .media()
                .find(doc! {})
                .with_options(
                    FindOptions::builder()
                        .projection(doc! {
                            "_id": 1,
                            "sessionId": 1,
                            "assetId": 1,
                            "state": 1,
                            "kind": 1,
                            "stepId": 1,
                            "storage": 1,
                        })
                        .build(),
                )
                .await
                .map_err(|e| e.to_string())?;
            let mut media_session_assets: HashSet<(String, String)> = HashSet::new();
            let mut committed_media = BTreeMap::new();
            let mut measurement_media_by_asset = BTreeMap::new();
            let mut valid_media_by_id: std::collections::HashMap<String, (String, String, String)> =
                std::collections::HashMap::new();
            let accepted_media_id = media_doc_id(
                &accepted_missing_media.session_id,
                &accepted_missing_media.media_kind,
                &accepted_missing_media.reference_id,
            );
            let mut accepted_media_has_record = false;
            while let Some(m) = media_cursor.try_next().await.map_err(|e| e.to_string())? {
                accepted_media_has_record |=
                    m.get_str("_id").ok() == Some(accepted_media_id.as_str());
                let msid = m.get_str("sessionId").unwrap_or("");
                let is_staged_asset =
                    m.get_str("state").ok() == Some("staged") && m.get_str("assetId").is_ok();
                if !sess_ids.contains(msid) && !is_staged_asset {
                    findings.push(json!({
                        "kind": "orphan_media",
                        "id": m.get_str("_id").unwrap_or(""),
                        "sessionId": msid,
                    }));
                } else if !is_staged_asset {
                    if let Ok(mid) = m.get_str("_id") {
                        committed_media.insert(mid.to_string(), msid.to_string());
                    }
                }
                if let Ok(aid) = m.get_str("assetId") {
                    media_session_assets.insert((msid.to_string(), aid.to_string()));
                    if let Ok(mid) = m.get_str("_id") {
                        measurement_media_by_asset
                            .insert((msid.to_string(), aid.to_string()), mid.to_string());
                    }
                }
                if m.get_str("storage").ok() == Some("chunks-v1") {
                    if let Ok(mid) = m.get_str("_id") {
                        valid_media_by_id.insert(
                            mid.to_string(),
                            (
                                msid.to_string(),
                                m.get_str("kind").unwrap_or("").to_string(),
                                m.get_str("stepId").unwrap_or("").to_string(),
                            ),
                        );
                    }
                }
            }

            let mut inline_media_cursor = self
                .media()
                .find(doc! { "storage": { "$ne": "chunks-v1" } })
                .with_options(
                    FindOptions::builder()
                        .projection(doc! {
                            "_id": 1,
                            "sessionId": 1,
                            "kind": 1,
                            "stepId": 1,
                            "dataUrl": 1,
                            "byteLength": 1,
                        })
                        .build(),
                )
                .await
                .map_err(|e| e.to_string())?;
            while let Some(m) = inline_media_cursor
                .try_next()
                .await
                .map_err(|e| e.to_string())?
            {
                if let Some(inspected) = m.get_str("dataUrl").ok().and_then(|url| {
                    asbuildo_core::media::inspect_image_data_url(
                        url,
                        asbuildo_core::media::MAX_MEASUREMENT_IMAGE_BYTES,
                    )
                    .ok()
                }) {
                    if let Ok(mid) = m.get_str("_id") {
                        let actual = m.get("byteLength").and_then(bson_index_scalar_i64);
                        if actual != Some(inspected.bytes.len() as i64) {
                            findings.push(json!({
                                "kind": "media_size_mismatch",
                                "id": mid,
                                "expected": inspected.bytes.len(),
                                "actual": actual,
                            }));
                        }
                        valid_media_by_id.insert(
                            mid.to_string(),
                            (
                                m.get_str("sessionId").unwrap_or("").to_string(),
                                m.get_str("kind").unwrap_or("").to_string(),
                                m.get_str("stepId").unwrap_or("").to_string(),
                            ),
                        );
                    }
                }
            }

            let mut bodies = self.sessions().find(doc! {}).with_options(
                FindOptions::builder().projection(doc! {
                    "schemaVersion": 1, "stage": 1, "body.id": 1, "body.stage": 1,
                    "body.sessionSchemaVersion": 1, "body.measurementPhotoAssets": 1,
                    "body.widePhotos": 1, "body.clarifiedPhotos": 1, "body.widePhotoDataUrl": 1,
                    "body.measures": 1, "body.measureConflicts": 1,
                }).batch_size(8).build()
            ).await.map_err(|e| e.to_string())?;
            while let Some(sdoc) = bodies.try_next().await.map_err(|e| e.to_string())? {
                let sid = sdoc.get_str("_id").unwrap_or("");
                if let Ok(bdoc) = sdoc.get_document("body") {
                    if bdoc.get_str("id").ok() != Some(sid) {
                        findings.push(json!({ "kind": "session_id_mismatch", "id": sid }));
                    }
                    if bdoc.get_str("stage").ok() != sdoc.get_str("stage").ok() {
                        findings.push(json!({ "kind": "session_stage_mismatch", "id": sid }));
                    }
                    if bdoc
                        .get("sessionSchemaVersion")
                        .and_then(bson_index_scalar_i64)
                        != sdoc.get("schemaVersion").and_then(bson_index_scalar_i64)
                    {
                        findings.push(json!({ "kind": "session_version_mismatch", "id": sid }));
                    }
                    if bdoc
                        .get("measureConflicts")
                        .is_some_and(contains_embedded_image)
                    {
                        findings.push(json!({ "kind": "embedded_conflict_media", "id": sid }));
                    }
                    if let Ok(amap) = bdoc.get_document("measurementPhotoAssets") {
                        for (aid, _) in amap {
                            if let Some(mid) =
                                measurement_media_by_asset.get(&(sid.to_string(), aid.clone()))
                            {
                                committed_media.remove(mid);
                            } else {
                                warnings.push(json!({
                                    "kind": "measurement_asset_pending",
                                    "id": aid,
                                    "sessionId": sid,
                                }));
                            }
                        }
                    }
                    if bdoc.get_str("widePhotoDataUrl").ok() == Some("") {
                        committed_media.remove(&media_doc_id(sid, "legacyWide", "legacy"));
                    }
                    // ASB-2026-13: inspect raw session_doc.body stubs BEFORE hydrate_session
                    for (arr_field, mkind) in
                        [("widePhotos", "wide"), ("clarifiedPhotos", "clarified")]
                    {
                        if let Ok(arr) = bdoc.get_array(arr_field) {
                            for item in arr {
                                let Some(pdoc) = item.as_document() else {
                                    continue;
                                };
                                let Ok(pid) = pdoc.get_str("id") else {
                                    continue;
                                };
                                if pid.trim().is_empty() {
                                    continue;
                                }
                                let mid = media_doc_id(sid, mkind, pid);
                                let found = valid_media_by_id.get(&mid).is_some_and(
                                    |(r_sid, r_kind, _)| r_sid == sid && r_kind == mkind,
                                );
                                if found {
                                    committed_media.remove(&mid);
                                } else if !accepted_missing_media.accepts(
                                    self.db.name(),
                                    sid,
                                    mkind,
                                    pid,
                                    accepted_media_has_record,
                                ) {
                                    findings.push(json!({
                                        "kind": "missing_media",
                                        "sessionId": sid,
                                        "mediaKind": mkind,
                                        "referenceId": pid,
                                    }));
                                }
                            }
                        }
                    }
                    if let Ok(mdocs) = bdoc.get_document("measures") {
                        for (mkey, mval) in mdocs {
                            let Some(mobj) = mval.as_document() else {
                                continue;
                            };
                            let Ok(atts) = mobj.get_array("attachments") else {
                                continue;
                            };
                            let canon_step =
                                asbuildo_core::measure_ids::resolve_canonical_measure_id(mkey);
                            for att in atts {
                                let Some(adoc) = att.as_document() else {
                                    continue;
                                };
                                if adoc
                                    .get_str("measurementPhotoId")
                                    .ok()
                                    .is_some_and(|s| !s.is_empty())
                                {
                                    continue;
                                }
                                let Ok(aid) = adoc.get_str("id") else {
                                    continue;
                                };
                                if aid.trim().is_empty() {
                                    continue;
                                }
                                let cand_a = crate::mongo_docs::attachment_media_doc_id(
                                    sid, canon_step, aid,
                                );
                                let cand_b = media_doc_id(sid, "att", aid);
                                let found = [&cand_a, &cand_b].into_iter().find(|cid| {
                                    valid_media_by_id.get(*cid).is_some_and(
                                        |(r_sid, r_kind, r_step)| {
                                            r_sid == sid
                                                && r_kind == "attachment"
                                                && asbuildo_core::measure_ids::resolve_canonical_measure_id(
                                                    r_step,
                                                ) == canon_step
                                        },
                                    )
                                });
                                if let Some(mid) = found {
                                    committed_media.remove(mid);
                                } else {
                                    findings.push(json!({
                                        "kind": "missing_media",
                                        "sessionId": sid,
                                        "mediaKind": "attachment",
                                        "stepId": canon_step,
                                        "referenceId": aid,
                                    }));
                                }
                            }
                        }
                    }
                }
            }
            for (mid, sid) in committed_media {
                findings.push(json!({ "kind": "unreferenced_media", "id": mid, "sessionId": sid }));
            }

            if collections_map.contains_key("projects") {
                let proj_docs: Vec<Document> = self
                    .projects()
                    .find(doc! {})
                    .with_options(
                        FindOptions::builder()
                            .projection(
                                doc! { "_id": 1, "rooms": 1, "roomCount": 1, "totalRoomCount": 1 },
                            )
                            .build(),
                    )
                    .await
                    .map_err(|e| e.to_string())?
                    .try_collect()
                    .await
                    .map_err(|e| e.to_string())?;
                for pdoc in &proj_docs {
                    let pid = pdoc.get_str("_id").unwrap_or("");
                    if let Ok(rooms) = pdoc.get_array("rooms") {
                        let matching_sessions =
                            sess_count_by_project.get(pid).copied().unwrap_or(0);
                        let expected_capped = matching_sessions.min(2000);
                        let actual_room_count = pdoc
                            .get_i32("roomCount")
                            .map(i64::from)
                            .or_else(|_| pdoc.get_i64("roomCount"))
                            .unwrap_or(rooms.len() as i64);
                        let actual_total = pdoc
                            .get_i32("totalRoomCount")
                            .map(i64::from)
                            .or_else(|_| pdoc.get_i64("totalRoomCount"))
                            .ok();
                        if rooms.len() as i64 != expected_capped
                            || actual_room_count != expected_capped
                        {
                            findings.push(json!({
                                "kind": "stale_project_room_count",
                                "projectId": pid,
                                "expected": expected_capped,
                                "actual": actual_room_count,
                            }));
                        } else if let Some(tot) = actual_total {
                            if tot != matching_sessions {
                                findings.push(json!({
                                    "kind": "stale_project_room_count",
                                    "projectId": pid,
                                    "expected": matching_sessions,
                                    "actual": tot,
                                }));
                            }
                        }
                        for r in rooms {
                            if let Some(rdoc) = r.as_document() {
                                let rsid = rdoc.get_str("sessionId").unwrap_or("");
                                if tomb_ids.contains(rsid) || !sess_ids.contains(rsid) {
                                    findings.push(json!({
                                        "kind": "stale_project_room_reference",
                                        "projectId": pid,
                                        "sessionId": rsid,
                                    }));
                                }
                                if let Some(source) = summaries.get(rsid) {
                                    let number = |doc: &Document| {
                                        doc.get("measureCount").and_then(bson_index_scalar_i64)
                                    };
                                    if number(rdoc) != number(source)
                                        || rdoc.get_str("stage").ok()
                                            != source.get_str("stage").ok()
                                        || rdoc.get_str("title").ok()
                                            != source.get_str("title").ok()
                                    {
                                        findings.push(json!({
                                            "kind": "project_room_summary_mismatch",
                                            "projectId": pid,
                                            "sessionId": rsid,
                                        }));
                                    }
                                }
                            }
                        }
                    }
                }
            }

            let chunk_docs: Vec<Document> = self
                .media_chunks()
                .find(doc! {})
                .with_options(
                    FindOptions::builder()
                        .projection(doc! { "_id": 1, "sessionId": 1, "assetId": 1 })
                        .build(),
                )
                .await
                .map_err(|e| e.to_string())?
                .try_collect()
                .await
                .map_err(|e| e.to_string())?;
            for c in &chunk_docs {
                let csid = c.get_str("sessionId").unwrap_or("").to_string();
                let caid = c.get_str("assetId").unwrap_or("").to_string();
                if !media_session_assets.contains(&(csid, caid)) {
                    findings.push(json!({
                        "kind": "orphan_media_chunk",
                        "id": c.get_str("_id").unwrap_or(""),
                    }));
                }
            }
        }

        let is_ok = findings.is_empty();
        Ok(json!({
            "capturedAt": now_rfc3339_millis_z(),
            "database": self.db.name(),
            "expectedSchemaRevision": MONGO_SCHEMA_REVISION,
            "collections": collections_map,
            "findings": findings,
            "warnings": warnings,
            "ok": is_ok,
        }))
    }

    pub async fn is_session_deleted(&self, session_id: &str) -> Result<bool, AppError> {
        let mut none_tx = None;
        self.is_session_deleted_tx(session_id, &mut none_tx).await
    }

    async fn is_session_deleted_tx(
        &self,
        session_id: &str,
        tx: &mut Option<ClientSession>,
    ) -> Result<bool, AppError> {
        if !is_safe_session_id(session_id) {
            return Ok(false);
        }
        let hit = tx_find_one(&self.tombstones(), doc! { "_id": session_id }, tx).await?;
        Ok(hit.is_some())
    }

    pub async fn read_library(&self) -> Result<Value, AppError> {
        let opts = FindOptions::builder()
            .projection(doc! { "body": 0 })
            .sort(doc! { "updatedAt": -1 })
            .build();
        let cursor = self.sessions().find(doc! {}).with_options(opts).await?;
        let mut docs: Vec<Document> = cursor.try_collect().await?;

        let all_ids: Vec<String> = docs
            .iter()
            .filter_map(|d| d.get_str("_id").ok().map(str::to_string))
            .collect();
        if !all_ids.is_empty() {
            let tomb_docs: Vec<Document> = self
                .tombstones()
                .find(doc! { "_id": { "$in": &all_ids } })
                .with_options(FindOptions::builder().projection(doc! { "_id": 1 }).build())
                .await?
                .try_collect()
                .await?;
            let tomb_set: HashSet<String> = tomb_docs
                .into_iter()
                .filter_map(|d| d.get_str("_id").ok().map(str::to_string))
                .collect();
            if !tomb_set.is_empty() {
                docs.retain(|d| {
                    d.get_str("_id")
                        .ok()
                        .is_none_or(|id| !tomb_set.contains(id))
                });
            }
        }

        let legacy_ids: Vec<String> = docs
            .iter()
            .filter(|d| !d.contains_key("surveyProjects"))
            .filter_map(|d| d.get_str("_id").ok().map(str::to_string))
            .collect();
        if !legacy_ids.is_empty() {
            let full_legacy: Vec<Document> = self
                .sessions()
                .find(doc! { "_id": { "$in": &legacy_ids } })
                .await?
                .try_collect()
                .await?;
            let mut by_id: BTreeMap<String, Document> = full_legacy
                .into_iter()
                .filter_map(|d| d.get_str("_id").ok().map(str::to_string).map(|id| (id, d)))
                .collect();
            for d in &mut docs {
                if let Ok(id) = d.get_str("_id") {
                    if let Some(full) = by_id.remove(id) {
                        *d = full;
                    }
                }
            }
        }

        let mut entries: Vec<Value> = docs.iter().map(library_entry_from_session_doc).collect();
        entries.sort_by(|a, b| {
            let ub = b.get("updatedAt").and_then(Value::as_str).unwrap_or("");
            let ua = a.get("updatedAt").and_then(Value::as_str).unwrap_or("");
            ub.cmp(ua)
        });
        Ok(json!({ "activeId": null, "entries": entries }))
    }

    pub async fn get_session(
        &self,
        session_id: &str,
        include_photo: bool,
    ) -> Result<Value, AppError> {
        if !is_safe_session_id(session_id) {
            return Err(AppError::bad_request("ID inválido."));
        }
        for attempt in 1..=MAX_TX_ATTEMPTS {
            let mut tx = self.start_snapshot_read_tx().await?;
            let res = self
                .get_session_tx(session_id, include_photo, &mut tx)
                .await;
            let final_res = match res {
                Ok(val) => match Self::commit_acid_tx(&mut tx).await {
                    Ok(()) => Ok(val),
                    Err(e) => {
                        Self::abort_acid_tx(&mut tx).await;
                        Err(e)
                    }
                },
                Err(e) => {
                    Self::abort_acid_tx(&mut tx).await;
                    Err(e)
                }
            };
            match final_res {
                Ok(val) => return Ok(val),
                Err(e) if attempt < MAX_TX_ATTEMPTS && is_retryable_tx_app_error(&e) => {
                    tokio::time::sleep(Duration::from_millis(25 * u64::from(attempt))).await;
                }
                Err(e) => return Err(e),
            }
        }
        unreachable!("MAX_TX_ATTEMPTS >= 1")
    }

    async fn get_session_tx(
        &self,
        session_id: &str,
        include_photo: bool,
        tx: &mut Option<ClientSession>,
    ) -> Result<Value, AppError> {
        if self.is_session_deleted_tx(session_id, tx).await? {
            return Err(AppError::from_store_value(&deleted_session_result()));
        }
        let Some(session_doc) =
            tx_find_one(&self.sessions(), doc! { "_id": session_id }, tx).await?
        else {
            return Err(AppError::not_found("Ambiente não encontrado no MongoDB."));
        };

        let media_docs: Vec<Document> = if include_photo {
            tx_find_docs(
                &self.media(),
                doc! {
                    "sessionId": session_id,
                    "kind": { "$in": ["wide", "clarified", "attachment", "legacyWide"] },
                },
                None,
                tx,
            )
            .await?
        } else {
            Vec::new()
        };

        let Some(session) = join_session_from_mongo(&session_doc, &media_docs) else {
            return Err(AppError::status_msg(
                axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                "Documento de sessão ilegível.",
            ));
        };

        let mut availability = Map::new();
        if let Some(assets) = session
            .get("measurementPhotoAssets")
            .and_then(Value::as_object)
        {
            let asset_ids: Vec<String> = assets
                .values()
                .filter_map(|a| a.get("id").and_then(Value::as_str).map(str::to_string))
                .collect();
            let mut stored_sha_by_id: BTreeMap<String, String> = BTreeMap::new();
            if !asset_ids.is_empty() {
                let stored_rows: Vec<Document> = tx_find_docs(
                    &self.media(),
                    doc! { "sessionId": session_id, "assetId": { "$in": &asset_ids } },
                    Some(
                        FindOptions::builder()
                            .projection(doc! { "assetId": 1, "sha256": 1 })
                            .build(),
                    ),
                    tx,
                )
                .await?;
                for d in stored_rows {
                    if let (Ok(aid), Ok(sha)) = (d.get_str("assetId"), d.get_str("sha256")) {
                        stored_sha_by_id.insert(aid.to_string(), sha.to_string());
                    }
                }
            }
            for asset in assets.values() {
                if let Some(aid) = asset.get("id").and_then(Value::as_str) {
                    let exp_sha = asset.get("sha256").and_then(Value::as_str).unwrap_or("");
                    let ok = stored_sha_by_id.get(aid).map(String::as_str) == Some(exp_sha);
                    availability.insert(
                        aid.to_string(),
                        json!(if ok { "committed" } else { "pending" }),
                    );
                }
            }
        }

        let rev = session_doc
            .get_i64("serverRevision")
            .or_else(|_| session_doc.get_i32("serverRevision").map(i64::from))
            .unwrap_or(0);
        let mut env = build_session_file(&session, include_photo, false);
        env["serverRevision"] = json!(rev);
        env["measurementMediaAvailability"] = Value::Object(availability);
        Ok(env)
    }

    async fn rebuild_one_project_tx(
        &self,
        project_id: &str,
        project_name: &str,
        tx: &mut Option<ClientSession>,
    ) -> Result<(), AppError> {
        if !is_safe_session_id(project_id) {
            return Ok(());
        }
        let opts = FindOptions::builder()
            .projection(doc! { "body": 0 })
            .build();
        let mut docs = tx_find_docs(
            &self.sessions(),
            doc! { "projectId": project_id },
            Some(opts),
            tx,
        )
        .await?;
        let candidate_ids: Vec<String> = docs
            .iter()
            .filter_map(|d| d.get_str("_id").ok().map(str::to_string))
            .collect();
        if !candidate_ids.is_empty() {
            let tomb_docs = tx_find_docs(
                &self.tombstones(),
                doc! { "_id": { "$in": &candidate_ids } },
                Some(FindOptions::builder().projection(doc! { "_id": 1 }).build()),
                tx,
            )
            .await?;
            let tomb_set: HashSet<String> = tomb_docs
                .into_iter()
                .filter_map(|d| d.get_str("_id").ok().map(str::to_string))
                .collect();
            if !tomb_set.is_empty() {
                docs.retain(|d| {
                    d.get_str("_id")
                        .ok()
                        .is_none_or(|id| !tomb_set.contains(id))
                });
            }
        }

        if docs.is_empty() {
            if let Some(mut prev) =
                tx_find_one(&self.projects(), doc! { "_id": project_id }, tx).await?
            {
                prev.insert("roomCount", 0_i32);
                prev.insert("totalRoomCount", 0_i32);
                prev.insert("rooms", Bson::Array(vec![]));
                prev.insert("updatedAt", BsonDateTime::now());
                tx_replace_one(
                    &self.projects(),
                    doc! { "_id": project_id },
                    prev,
                    false,
                    tx,
                )
                .await?;
            }
            return Ok(());
        }

        let fallback_name = docs
            .iter()
            .find_map(|d| d.get_str("projectName").ok().filter(|s| !s.is_empty()))
            .unwrap_or(project_id);
        let chosen_name = if project_name.trim().is_empty() {
            fallback_name
        } else {
            project_name.trim()
        };
        let mut proj = project_doc_from_sessions(project_id, chosen_name, &docs);
        if let Some(prev) = tx_find_one(&self.projects(), doc! { "_id": project_id }, tx).await? {
            if let (Ok(prev_c), Ok(cur_c)) = (
                prev.get_datetime("createdAt"),
                proj.get_datetime("createdAt"),
            ) {
                if prev_c.timestamp_millis() < cur_c.timestamp_millis() {
                    proj.insert("createdAt", *prev_c);
                }
            }
        }
        tx_replace_one(&self.projects(), doc! { "_id": project_id }, proj, true, tx).await?;
        Ok(())
    }

    pub async fn put_session(&self, body: &Value, opts: PutSessionOpts) -> Result<Value, AppError> {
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

        let client_mut_id = extract_client_mutation_id(body);

        for attempt in 1..=MAX_TX_ATTEMPTS {
            let mut tx = self.start_acid_tx().await?;
            let res = self
                .put_session_inner(&sid, body, &parsed_session, opts.clone(), &mut tx)
                .await;
            let final_res = match res {
                Ok(val) => match Self::commit_acid_tx(&mut tx).await {
                    Ok(()) => Ok(val),
                    Err(e) => {
                        Self::abort_acid_tx(&mut tx).await;
                        Err(e)
                    }
                },
                Err(e) => {
                    Self::abort_acid_tx(&mut tx).await;
                    Err(e)
                }
            };
            match final_res {
                Ok(val) => {
                    if let Some(ref mut_id) = client_mut_id {
                        if let Ok(mut cache) = self.mutation_cache.lock() {
                            let key = (sid.clone(), mut_id.clone());
                            if !cache.iter().any(|(k, _)| k == &key) {
                                if cache.len() >= MUTATION_IDEMPOTENCY_CACHE_CAP {
                                    cache.pop_front();
                                }
                                cache.push_back((key, val.clone()));
                            }
                        }
                    }
                    return Ok(val);
                }
                Err(e) if attempt < MAX_TX_ATTEMPTS && is_retryable_tx_app_error(&e) => {
                    tokio::time::sleep(Duration::from_millis(25 * u64::from(attempt))).await;
                }
                Err(e) => return Err(e),
            }
        }
        unreachable!("MAX_TX_ATTEMPTS >= 1")
    }

    async fn put_session_inner(
        &self,
        sid: &str,
        body: &Value,
        parsed_session: &Value,
        opts: PutSessionOpts,
        tx: &mut Option<ClientSession>,
    ) -> Result<Value, AppError> {
        self.touch_guard_tx(sid, tx).await?;
        if self.is_session_deleted_tx(sid, tx).await? {
            return Err(AppError::from_store_value(&deleted_session_result()));
        }

        let prev_doc = tx_find_one(&self.sessions(), doc! { "_id": sid }, tx).await?;
        if let Some(ref pd) = prev_doc {
            let pver = pd
                .get_i32("schemaVersion")
                .map(i64::from)
                .or_else(|_| pd.get_i64("schemaVersion"))
                .unwrap_or(0);
            if pver > SESSION_SCHEMA_VERSION as i64 {
                return Err(AppError::conflict(
                    Some("CLIENT_UPGRADE_REQUIRED"),
                    "Atualize o servidor Asbuildo antes de alterar esta sessão.",
                ));
            }
        }

        let prev_body_val: Option<Value> = prev_doc
            .as_ref()
            .and_then(|d| d.get_document("body").ok())
            .and_then(|b| bson::from_bson(Bson::Document(b.clone())).ok());

        let revision = prev_doc
            .as_ref()
            .and_then(|d| {
                d.get_i64("serverRevision")
                    .or_else(|_| d.get_i32("serverRevision").map(i64::from))
                    .ok()
            })
            .unwrap_or(0)
            .max(0) as u64;

        if let Some(conflict) = check_expected_revision(body, revision) {
            if let Some(mut_id) = extract_client_mutation_id(body) {
                if let Ok(cache) = self.mutation_cache.lock() {
                    let key = (sid.to_string(), mut_id);
                    if let Some((_, cached)) = cache.iter().find(|(k, _)| k == &key) {
                        if cached.get("serverRevision").and_then(Value::as_u64) == Some(revision) {
                            return Ok(cached.clone());
                        }
                    }
                }
            }
            return Err(AppError::from_store_value(&conflict));
        }

        let mut all_deleted = opts.deleted_media.clone();
        if let Some(ref pb) = prev_body_val {
            all_deleted.extend(normalize_deleted_media(pb.get("mediaTombstones")));
        }
        let mut raw_session = apply_deleted_media(
            &raw_session_from_sync_body(body, parsed_session),
            &all_deleted,
        );
        let inc_tombstones = normalize_deleted_media(raw_session.get("mediaTombstones"));
        all_deleted.extend(inc_tombstones);
        raw_session = apply_deleted_media(&raw_session, &all_deleted);

        let mut existing_assets_by_id: BTreeMap<String, Document> = BTreeMap::new();
        let incoming_asset_ids: Vec<String> = raw_session
            .get("measurementPhotoAssets")
            .and_then(Value::as_object)
            .map(|m| {
                m.values()
                    .filter_map(|a| a.get("id").and_then(Value::as_str).map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();

        if !incoming_asset_ids.is_empty() {
            let found = tx_find_docs(
                &self.media(),
                doc! { "sessionId": sid, "assetId": { "$in": &incoming_asset_ids } },
                Some(
                    FindOptions::builder()
                        .projection(doc! { "assetId": 1, "sha256": 1 })
                        .build(),
                ),
                tx,
            )
            .await?;
            for st in found {
                if let Ok(aid) = st.get_str("assetId") {
                    existing_assets_by_id.insert(aid.to_string(), st);
                }
            }
        }
        if let Some(amap) = raw_session
            .get("measurementPhotoAssets")
            .and_then(Value::as_object)
        {
            for asset in amap.values() {
                let aid = asset.get("id").and_then(Value::as_str).unwrap_or("");
                let sha = asset.get("sha256").and_then(Value::as_str).unwrap_or("");
                if let Some(st) = existing_assets_by_id.get(aid) {
                    if st.get_str("sha256").unwrap_or("") != sha {
                        return Err(AppError::conflict(None, "Asset divergente."));
                    }
                }
            }
        }

        let incoming_meta = opts.library_meta.as_ref().and_then(Value::as_object);
        let mut effective_meta = Map::new();
        if let Some(t) = incoming_meta
            .and_then(|m| m.get("title"))
            .cloned()
            .or_else(|| {
                prev_doc
                    .as_ref()
                    .and_then(|d| d.get_str("title").ok().map(|s| json!(s)))
            })
        {
            effective_meta.insert("title".into(), t);
        }
        if let Some(m) = incoming_meta.filter(|m| m.contains_key("projectId")) {
            effective_meta.insert(
                "projectId".into(),
                m.get("projectId").cloned().unwrap_or(Value::Null),
            );
            if let Some(pn) = m.get("projectName") {
                effective_meta.insert("projectName".into(), pn.clone());
            }
        } else if let Some(prev_pid) = prev_doc
            .as_ref()
            .and_then(|d| d.get_str("projectId").ok())
            .filter(|s| !s.is_empty())
        {
            effective_meta.insert("projectId".into(), json!(prev_pid));
            effective_meta.insert(
                "projectName".into(),
                json!(prev_doc
                    .as_ref()
                    .and_then(|d| d.get_str("projectName").ok())
                    .unwrap_or("")),
            );
        }
        if let Some(arch) = incoming_meta
            .and_then(|m| m.get("archived"))
            .and_then(Value::as_bool)
            .or_else(|| prev_doc.as_ref().and_then(|d| d.get_bool("archived").ok()))
        {
            effective_meta.insert("archived".into(), json!(arch));
        }

        let is_merge = opts.media_sync_mode.as_deref() == Some("merge");
        let prune = !is_merge && should_prune_stored_media(&raw_session, opts.prune_media);
        let prev_cleaned = prev_body_val
            .as_ref()
            .map(|pb| apply_deleted_media(pb, &all_deleted));

        let mut for_split = if !prune && prev_cleaned.is_some() {
            merge_stored_session_media(&raw_session, prev_cleaned.as_ref(), false, is_merge, true)
        } else {
            raw_session.clone()
        };
        let mut photo_merged = merge_measurement_photo_state(prev_body_val.as_ref(), &for_split)?;
        // ASB-2026-14: enforce measurementOriginal/measurementImagine tombstones after merge_measurement_photo_state
        if all_deleted.iter().any(|d| {
            matches!(
                d.kind.as_str(),
                "measurementOriginal" | "measurementImagine"
            )
        }) {
            if let Some(fobj) = for_split.as_object_mut() {
                for (k, v) in photo_merged {
                    fobj.insert(k, v);
                }
            }
            for_split = apply_deleted_media(&for_split, &all_deleted);
            photo_merged = Map::new();
        }
        if let Some(fobj) = for_split.as_object_mut() {
            for (k, v) in photo_merged {
                fobj.insert(k, v);
            }
        }

        // Query stored status for any merged assets from previous revision not in incoming_asset_ids (AUD-09)
        let extra_merged_ids: Vec<String> = for_split
            .get("measurementPhotoAssets")
            .and_then(Value::as_object)
            .map(|m| {
                m.values()
                    .filter_map(|a| a.get("id").and_then(Value::as_str))
                    .filter(|id| !id.is_empty() && !existing_assets_by_id.contains_key(*id))
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default();
        if !extra_merged_ids.is_empty() {
            let extra_found = tx_find_docs(
                &self.media(),
                doc! { "sessionId": sid, "assetId": { "$in": &extra_merged_ids } },
                Some(
                    FindOptions::builder()
                        .projection(doc! { "assetId": 1, "sha256": 1 })
                        .build(),
                ),
                tx,
            )
            .await?;
            for st in extra_found {
                if let Ok(aid) = st.get_str("assetId") {
                    existing_assets_by_id.insert(aid.to_string(), st);
                }
            }
        }

        let meta_val = Value::Object(effective_meta);
        let mut split = split_session_for_mongo(&for_split, Some(&meta_val))?;
        if let Some(prev_created) = prev_doc
            .as_ref()
            .and_then(|d| d.get_datetime("createdAt").ok().copied())
        {
            split.session_doc.insert("createdAt", prev_created);
        }

        let prev_project_id = prev_doc
            .as_ref()
            .and_then(|d| d.get_str("projectId").ok())
            .filter(|s| !s.is_empty())
            .map(str::to_string);

        let next_rev = revision + 1;
        split.session_doc.insert("serverRevision", next_rev as i64);

        let mut availability = Map::new();
        if let Ok(bdoc) = split.session_doc.get_document("body") {
            if let Ok(amap) = bdoc.get_document("measurementPhotoAssets") {
                for (aid, _) in amap {
                    let committed = existing_assets_by_id.contains_key(aid);
                    availability.insert(
                        aid.clone(),
                        json!(if committed { "committed" } else { "pending" }),
                    );
                }
            }
        }
        split.session_doc.insert(
            "measurementMediaAvailability",
            bson::to_bson(&availability).unwrap_or(Bson::Document(doc! {})),
        );

        if let Some(ref pd) = prev_doc {
            let filter = if pd.contains_key("serverRevision") {
                doc! { "_id": sid, "serverRevision": revision as i64 }
            } else {
                doc! { "_id": sid, "serverRevision": { "$exists": false } }
            };
            let res = tx_replace_one(
                &self.sessions(),
                filter,
                split.session_doc.clone(),
                false,
                tx,
            )
            .await?;
            if res.matched_count == 0 {
                return Err(AppError::version_conflict(revision, "Conflito de revisão."));
            }
        } else {
            match tx_insert_one(&self.sessions(), split.session_doc.clone(), tx).await {
                Ok(_) => {}
                Err(e) if is_mongo_dup_key(&e) => {
                    return Err(AppError::version_conflict(
                        0,
                        "Conflito de revisão (criação concorrente).",
                    ));
                }
                Err(e) => return Err(AppError::Database(e)),
            }
        }

        if !incoming_asset_ids.is_empty() {
            tx_update_many(
                &self.media(),
                doc! { "sessionId": sid, "assetId": { "$in": &incoming_asset_ids } },
                doc! { "$set": { "state": "committed" } },
                tx,
            )
            .await?;
        }

        for mrow in &split.media_docs {
            let mid = mrow.get_str("_id").unwrap_or("");
            tx_replace_one(&self.media(), doc! { "_id": mid }, mrow.clone(), true, tx).await?;
        }

        for desc in &all_deleted {
            let ref_ids = media_reference_ids(sid, desc);
            if !ref_ids.is_empty() {
                let filter = doc! {
                    "sessionId": sid,
                    "kind": &desc.kind,
                    "_id": { "$in": ref_ids },
                };
                tx_delete_many(&self.media(), filter, tx).await?;
            }
        }

        if prune {
            tx_delete_many(
                &self.media(),
                doc! {
                    "sessionId": sid,
                    "_id": { "$nin": &split.referenced_media_ids },
                },
                tx,
            )
            .await?;
        }

        let kept_media = tx_find_docs(
            &self.media(),
            doc! { "sessionId": sid },
            Some(
                FindOptions::builder()
                    .projection(doc! { "assetId": 1 })
                    .build(),
            ),
            tx,
        )
        .await?;
        let kept_asset_ids: Vec<String> = kept_media
            .iter()
            .filter_map(|d| {
                d.get_str("assetId")
                    .ok()
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
            })
            .collect();
        let chunk_filter = if kept_asset_ids.is_empty() {
            doc! { "sessionId": sid }
        } else {
            doc! { "sessionId": sid, "assetId": { "$nin": kept_asset_ids } }
        };
        tx_delete_many(&self.media_chunks(), chunk_filter, tx).await?;

        let next_project_id = split
            .session_doc
            .get_str("projectId")
            .ok()
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        let next_project_name = split
            .session_doc
            .get_str("projectName")
            .unwrap_or("")
            .to_string();

        if let Some(ref pp) = prev_project_id {
            if Some(pp) != next_project_id.as_ref() {
                self.rebuild_one_project_tx(pp, "", tx).await?;
            }
        }
        if let Some(ref np) = next_project_id {
            self.rebuild_one_project_tx(np, &next_project_name, tx)
                .await?;
        }

        let mut entry = split.entry;
        entry["serverRevision"] = json!(next_rev);
        Ok(json!({
            "ok": true,
            "id": sid,
            "entry": entry,
            "serverRevision": next_rev,
            "measurementMediaAvailability": availability,
        }))
    }

    pub async fn delete_session(&self, session_id: &str) -> Result<Value, AppError> {
        if !is_safe_session_id(session_id) {
            return Err(AppError::bad_request("ID inválido."));
        }
        if let Ok(mut cache) = self.mutation_cache.lock() {
            cache.retain(|((sid, _), _)| sid != session_id);
        }
        for attempt in 1..=MAX_TX_ATTEMPTS {
            let mut tx = self.start_acid_tx().await?;
            let res = async {
                self.touch_guard_tx(session_id, &mut tx).await?;
                let already_tombstoned = self.is_session_deleted_tx(session_id, &mut tx).await?;
                let existing =
                    tx_find_one(&self.sessions(), doc! { "_id": session_id }, &mut tx).await?;
                let prev_rev = existing
                    .as_ref()
                    .and_then(|d| {
                        d.get_i64("serverRevision")
                            .or_else(|_| d.get_i32("serverRevision").map(i64::from))
                            .ok()
                    })
                    .unwrap_or(0);
                let prev_pid = existing
                    .as_ref()
                    .and_then(|d| d.get_str("projectId").ok())
                    .filter(|s| !s.is_empty())
                    .map(str::to_string);

                if !already_tombstoned {
                    tx_replace_one(
                        &self.tombstones(),
                        doc! { "_id": session_id },
                        doc! {
                            "_id": session_id,
                            "deletedAt": BsonDateTime::now(),
                            "deletionRevision": prev_rev + 1,
                            "operationId": Uuid::new_v4().to_string(),
                        },
                        true,
                        &mut tx,
                    )
                    .await?;
                }

                tx_delete_many(
                    &self.photo_jobs(),
                    doc! { "sessionId": session_id },
                    &mut tx,
                )
                .await?;
                tx_delete_many(&self.media(), doc! { "sessionId": session_id }, &mut tx).await?;
                tx_delete_many(
                    &self.media_chunks(),
                    doc! { "sessionId": session_id },
                    &mut tx,
                )
                .await?;
                tx_delete_one(&self.sessions(), doc! { "_id": session_id }, &mut tx).await?;

                if let Some(pid) = prev_pid {
                    self.rebuild_one_project_tx(&pid, "", &mut tx).await?;
                } else {
                    let stale_projects = tx_find_docs(
                        &self.projects(),
                        doc! { "rooms.sessionId": session_id },
                        Some(FindOptions::builder().projection(doc! { "_id": 1 }).build()),
                        &mut tx,
                    )
                    .await?;
                    for pdoc in stale_projects {
                        if let Ok(pid) = pdoc.get_str("_id") {
                            self.rebuild_one_project_tx(pid, "", &mut tx).await?;
                        }
                    }
                }
                Ok::<Value, AppError>(json!({ "ok": true, "id": session_id }))
            }
            .await;

            let final_res = match res {
                Ok(val) => match Self::commit_acid_tx(&mut tx).await {
                    Ok(()) => Ok(val),
                    Err(e) => {
                        Self::abort_acid_tx(&mut tx).await;
                        Err(e)
                    }
                },
                Err(e) => {
                    Self::abort_acid_tx(&mut tx).await;
                    Err(e)
                }
            };
            match final_res {
                Ok(val) => return Ok(val),
                Err(e) if attempt < MAX_TX_ATTEMPTS && is_retryable_tx_app_error(&e) => {
                    tokio::time::sleep(Duration::from_millis(25 * u64::from(attempt))).await;
                }
                Err(e) => return Err(e),
            }
        }
        unreachable!("MAX_TX_ATTEMPTS >= 1")
    }

    pub async fn reconcile_partial_deletions(&self) -> Result<usize, AppError> {
        let tomb_docs: Vec<Document> = self
            .tombstones()
            .find(doc! {})
            .with_options(FindOptions::builder().projection(doc! { "_id": 1 }).build())
            .await?
            .try_collect()
            .await?;
        let tomb_ids: Vec<String> = tomb_docs
            .into_iter()
            .filter_map(|d| d.get_str("_id").ok().map(str::to_string))
            .filter(|id| is_safe_session_id(id))
            .collect();
        if tomb_ids.is_empty() {
            return Ok(0);
        }
        let mut lingering = HashSet::new();
        for d in self
            .sessions()
            .find(doc! { "_id": { "$in": &tomb_ids } })
            .with_options(FindOptions::builder().projection(doc! { "_id": 1 }).build())
            .await?
            .try_collect::<Vec<Document>>()
            .await?
        {
            if let Ok(id) = d.get_str("_id") {
                lingering.insert(id.to_string());
            }
        }
        for coll in [self.media(), self.media_chunks(), self.photo_jobs()] {
            for d in coll
                .find(doc! { "sessionId": { "$in": &tomb_ids } })
                .with_options(
                    FindOptions::builder()
                        .projection(doc! { "sessionId": 1 })
                        .build(),
                )
                .await?
                .try_collect::<Vec<Document>>()
                .await?
            {
                if let Ok(id) = d.get_str("sessionId") {
                    lingering.insert(id.to_string());
                }
            }
        }
        let count = lingering.len();
        for sid in lingering {
            self.delete_session(&sid).await?;
        }
        Ok(count)
    }

    pub async fn list_snapshots(&self) -> Result<Vec<Value>, AppError> {
        let opts = FindOptions::builder()
            .sort(doc! { "savedAt": -1 })
            .limit(MAX_STORE_SNAPSHOTS as i64)
            .build();
        let docs: Vec<Document> = self
            .snapshots()
            .find(doc! { "deletedSnapshot.version": { "$ne": 1 } })
            .with_options(opts)
            .await?
            .try_collect()
            .await?;
        Ok(docs
            .iter()
            .filter_map(snapshot_from_mongo_doc)
            .take(MAX_STORE_SNAPSHOTS)
            .collect())
    }

    pub async fn put_snapshot(&self, snap: &Value) -> Result<Value, AppError> {
        let Some(base_doc) = snapshot_to_mongo_doc(snap) else {
            return Err(AppError::bad_request("Snapshot inválido."));
        };
        let id = base_doc.get_str("_id").unwrap_or("").to_string();
        for attempt in 1..=MAX_TX_ATTEMPTS {
            let doc = base_doc.clone();
            let mut tx = self.start_acid_tx().await?;
            let res = async {
                self.touch_guard_tx(&id, &mut tx).await?;
                if let Some(prev) =
                    tx_find_one(&self.snapshots(), doc! { "_id": &id }, &mut tx).await?
                {
                    if prev.get_document("deletedSnapshot").ok().and_then(|d| {
                        d.get_i32("version")
                            .map(i64::from)
                            .or_else(|_| d.get_i64("version"))
                            .ok()
                    }) == Some(1)
                    {
                        return Err(AppError::gone(
                            "SNAPSHOT_DELETED",
                            "Snapshot excluído; restaure como nova identidade.",
                        ));
                    }
                }
                tx_replace_one(&self.snapshots(), doc! { "_id": &id }, doc, true, &mut tx).await?;
                // ASB-2026-24: prune excess active snapshots beyond MAX_STORE_SNAPSHOTS (40)
                let active_snaps = tx_find_docs(
                    &self.snapshots(),
                    doc! { "deletedSnapshot.version": { "$ne": 1 } },
                    Some(
                        FindOptions::builder()
                            .projection(doc! { "_id": 1 })
                            .sort(doc! { "savedAt": -1 })
                            .build(),
                    ),
                    &mut tx,
                )
                .await?;
                if active_snaps.len() > MAX_STORE_SNAPSHOTS {
                    let stale_ids: Vec<String> = active_snaps
                        .into_iter()
                        .skip(MAX_STORE_SNAPSHOTS)
                        .filter_map(|d| d.get_str("_id").ok().map(str::to_string))
                        .filter(|sid| sid != &id)
                        .collect();
                    if !stale_ids.is_empty() {
                        tx_delete_many(
                            &self.snapshots(),
                            doc! { "_id": { "$in": stale_ids } },
                            &mut tx,
                        )
                        .await?;
                    }
                }
                Ok::<Value, AppError>(json!({ "ok": true, "id": &id }))
            }
            .await;

            let final_res = match res {
                Ok(val) => match Self::commit_acid_tx(&mut tx).await {
                    Ok(()) => Ok(val),
                    Err(e) => {
                        Self::abort_acid_tx(&mut tx).await;
                        Err(e)
                    }
                },
                Err(e) => {
                    Self::abort_acid_tx(&mut tx).await;
                    Err(e)
                }
            };
            match final_res {
                Ok(val) => return Ok(val),
                Err(e) if attempt < MAX_TX_ATTEMPTS && is_retryable_tx_app_error(&e) => {
                    tokio::time::sleep(Duration::from_millis(25 * u64::from(attempt))).await;
                }
                Err(e) => return Err(e),
            }
        }
        unreachable!("MAX_TX_ATTEMPTS >= 1")
    }

    pub async fn delete_snapshot(&self, snap_id: &str) -> Result<Value, AppError> {
        if !is_safe_session_id(snap_id) {
            return Err(AppError::bad_request("ID inválido."));
        }
        for attempt in 1..=MAX_TX_ATTEMPTS {
            let mut tx = self.start_acid_tx().await?;
            let res = async {
                self.touch_guard_tx(snap_id, &mut tx).await?;
                let prev = tx_find_one(&self.snapshots(), doc! { "_id": snap_id }, &mut tx).await?;
                if let Some(ref pd) = prev {
                    if pd.get_document("deletedSnapshot").ok().and_then(|d| {
                        d.get_i32("version")
                            .map(i64::from)
                            .or_else(|_| d.get_i64("version"))
                            .ok()
                    }) == Some(1)
                    {
                        return Ok((true, json!({ "ok": true, "id": snap_id })));
                    }
                }
                let mut retired = prev.clone().unwrap_or_else(|| {
                    snapshot_to_mongo_doc(&json!({
                        "id": snap_id,
                        "sessionId": snap_id,
                        "session": { "id": snap_id },
                        "reason": "deleted_identity"
                    }))
                    .unwrap_or_else(|| doc! { "_id": snap_id, "sessionId": snap_id, "savedAt": BsonDateTime::now(), "session": {} })
                });
                retired.insert(
                    "deletedSnapshot",
                    doc! {
                        "version": 1_i32,
                        "deletedAt": BsonDateTime::now(),
                        "operationId": Uuid::new_v4().to_string(),
                    },
                );
                if prev.is_none() {
                    retired.get_document_mut("deletedSnapshot").expect("marker just created").insert(
                        "expireAt",
                        BsonDateTime::from_millis(BsonDateTime::now().timestamp_millis() + 30 * 86_400_000),
                    );
                }
                tx_replace_one(
                    &self.snapshots(),
                    doc! { "_id": snap_id },
                    retired,
                    true,
                    &mut tx,
                )
                .await?;
                Ok::<(bool, Value), AppError>((prev.is_some(), json!({ "ok": true, "id": snap_id })))
            }
            .await;

            let final_res = match res {
                Ok((existed, val)) => match Self::commit_acid_tx(&mut tx).await {
                    Ok(()) => Ok((existed, val)),
                    Err(e) => {
                        Self::abort_acid_tx(&mut tx).await;
                        Err(e)
                    }
                },
                Err(e) => {
                    Self::abort_acid_tx(&mut tx).await;
                    Err(e)
                }
            };
            match final_res {
                Ok((existed, val)) => {
                    if !existed {
                        return Err(AppError::not_found(
                            "Snapshot não encontrado; intenção de exclusão preservada.",
                        ));
                    }
                    return Ok(val);
                }
                Err(e) if attempt < MAX_TX_ATTEMPTS && is_retryable_tx_app_error(&e) => {
                    tokio::time::sleep(Duration::from_millis(25 * u64::from(attempt))).await;
                }
                Err(e) => return Err(e),
            }
        }
        unreachable!("MAX_TX_ATTEMPTS >= 1")
    }

    pub async fn get_catalog(&self) -> Result<Vec<Value>, AppError> {
        let mut none_tx = None;
        self.get_catalog_tx(&mut none_tx).await
    }

    async fn get_catalog_tx(&self, tx: &mut Option<ClientSession>) -> Result<Vec<Value>, AppError> {
        let Some(doc) = tx_find_one(&self.catalog(), doc! { "_id": CATALOG_DOC_ID }, tx).await?
        else {
            return Ok(Vec::new());
        };
        let items: Vec<Value> = doc
            .get("items")
            .and_then(|b| bson::from_bson(b.clone()).ok())
            .unwrap_or_default();
        Ok(union_custom_profiles(&[], &items))
    }

    pub async fn put_catalog(&self, body: &Value) -> Result<Vec<Value>, AppError> {
        let incoming = body
            .get("items")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        for attempt in 1..=MAX_TX_ATTEMPTS {
            let mut tx = self.start_acid_tx().await?;
            let res = async {
                self.touch_guard_tx(CATALOG_DOC_ID, &mut tx).await?;
                let current = self.get_catalog_tx(&mut tx).await?;
                let items = union_custom_profiles(&current, &incoming);
                let items_bson = bson::to_bson(&items).unwrap_or(Bson::Array(vec![]));
                tx_replace_one(
                    &self.catalog(),
                    doc! { "_id": CATALOG_DOC_ID },
                    doc! {
                        "_id": CATALOG_DOC_ID,
                        "items": items_bson,
                        "updatedAt": BsonDateTime::now(),
                    },
                    true,
                    &mut tx,
                )
                .await?;
                Ok::<Vec<Value>, AppError>(items)
            }
            .await;

            let final_res = match res {
                Ok(items) => match Self::commit_acid_tx(&mut tx).await {
                    Ok(()) => Ok(items),
                    Err(e) => {
                        Self::abort_acid_tx(&mut tx).await;
                        Err(e)
                    }
                },
                Err(e) => {
                    Self::abort_acid_tx(&mut tx).await;
                    Err(e)
                }
            };
            match final_res {
                Ok(items) => return Ok(items),
                Err(e) if attempt < MAX_TX_ATTEMPTS && is_retryable_tx_app_error(&e) => {
                    tokio::time::sleep(Duration::from_millis(25 * u64::from(attempt))).await;
                }
                Err(e) => return Err(e),
            }
        }
        unreachable!("MAX_TX_ATTEMPTS >= 1")
    }

    pub async fn put_measurement_asset(
        &self,
        session_id: &str,
        asset_id: &str,
        body: &Value,
    ) -> Result<Value, AppError> {
        let validated = validate_measurement_asset_upload(session_id, asset_id, body)?;
        let doc_id = media_doc_id(session_id, &validated.kind, asset_id);

        for attempt in 1..=MAX_TX_ATTEMPTS {
            let mut tx = self.start_acid_tx().await?;
            let res = async {
                self.touch_guard_tx(session_id, &mut tx).await?;
                if self.is_session_deleted_tx(session_id, &mut tx).await? {
                    return Err(AppError::from_store_value(&deleted_session_result()));
                }

                if let Some(existing) = tx_find_one(
                    &self.media(),
                    doc! { "sessionId": session_id, "assetId": asset_id },
                    &mut tx,
                )
                .await?
                {
                    if existing.get_str("_id").unwrap_or("") != doc_id
                        || existing.get_str("kind").unwrap_or("") != validated.kind
                        || existing.get_str("sha256").unwrap_or("") != validated.sha256
                    {
                        return Err(AppError::conflict(None, "Asset imutável: ID já utilizado."));
                    }
                } else {
                    let asset_bson =
                        bson::to_bson(&validated.asset).unwrap_or(Bson::Document(doc! {}));
                    let mut row = doc! {
                        "_id": &doc_id,
                        "sessionId": session_id,
                        "assetId": asset_id,
                        "kind": &validated.kind,
                        "asset": asset_bson,
                        "sha256": &validated.sha256,
                        "byteLength": validated.byte_length as i64,
                        "contentType": &validated.content_type,
                        "addedAt": BsonDateTime::now(),
                        "state": "staged",
                    };

                    if validated.byte_length > 750_000 {
                        let chunks = split_measurement_media_chunks(
                            &doc_id,
                            session_id,
                            asset_id,
                            &validated.decoded_bytes,
                        );
                        row.insert("dataUrl", "");
                        row.insert("storage", "chunks-v1");
                        row.insert("chunkCount", chunks.len() as i32);
                        for chunk in chunks {
                            let cid = chunk.get_str("_id").unwrap_or("").to_string();
                            tx_replace_one(
                                &self.media_chunks(),
                                doc! { "_id": &cid },
                                chunk,
                                true,
                                &mut tx,
                            )
                            .await?;
                        }
                    } else {
                        row.insert("dataUrl", &validated.data_url);
                    }

                    tx_replace_one(&self.media(), doc! { "_id": &doc_id }, row, true, &mut tx)
                        .await?;
                }

                let referenced =
                    tx_find_one(&self.sessions(), doc! { "_id": session_id }, &mut tx).await?;
                let is_committed = referenced
                    .as_ref()
                    .and_then(|d| d.get_document("body").ok())
                    .and_then(|b| b.get_document("measurementPhotoAssets").ok())
                    .and_then(|m| m.get_document(asset_id).ok())
                    .and_then(|a| a.get_str("sha256").ok())
                    == Some(validated.sha256.as_str());

                let state = if is_committed { "committed" } else { "staged" };
                if is_committed {
                    tx_update_many(
                        &self.media(),
                        doc! { "sessionId": session_id, "assetId": asset_id },
                        doc! { "$set": { "state": "committed" } },
                        &mut tx,
                    )
                    .await?;
                }
                // AF-22: Opportunistically prune abandoned staged media older than 24h
                let cutoff_staged = BsonDateTime::from_millis(
                    BsonDateTime::now()
                        .timestamp_millis()
                        .saturating_sub(86_400_000),
                );
                if let Ok(stale_staged) = tx_find_docs(
                    &self.media(),
                    doc! { "state": "staged", "addedAt": { "$lt": cutoff_staged } },
                    Some(
                        FindOptions::builder()
                            .projection(doc! { "_id": 1, "sessionId": 1, "assetId": 1 })
                            .limit(16)
                            .build(),
                    ),
                    &mut tx,
                )
                .await
                {
                    for st in stale_staged {
                        if let (Ok(st_id), Ok(st_sid), Ok(st_aid)) = (
                            st.get_str("_id"),
                            st.get_str("sessionId"),
                            st.get_str("assetId"),
                        ) {
                            let _ = tx_delete_one(
                                &self.media(),
                                doc! { "_id": st_id, "state": "staged" },
                                &mut tx,
                            )
                            .await;
                            let _ = tx_delete_many(
                                &self.media_chunks(),
                                doc! { "sessionId": st_sid, "assetId": st_aid },
                                &mut tx,
                            )
                            .await;
                        }
                    }
                }

                Ok::<Value, AppError>(json!({
                    "ok": true,
                    "id": asset_id,
                    "state": state,
                    "sha256": validated.sha256,
                }))
            }
            .await;

            let final_res = match res {
                Ok(val) => match Self::commit_acid_tx(&mut tx).await {
                    Ok(()) => Ok(val),
                    Err(e) => {
                        Self::abort_acid_tx(&mut tx).await;
                        Err(e)
                    }
                },
                Err(e) => {
                    Self::abort_acid_tx(&mut tx).await;
                    Err(e)
                }
            };
            match final_res {
                Ok(val) => return Ok(val),
                Err(e) if attempt < MAX_TX_ATTEMPTS && is_retryable_tx_app_error(&e) => {
                    tokio::time::sleep(Duration::from_millis(25 * u64::from(attempt))).await;
                }
                Err(e) => return Err(e),
            }
        }
        unreachable!("MAX_TX_ATTEMPTS >= 1")
    }

    pub async fn get_measurement_asset(
        &self,
        session_id: &str,
        asset_id: &str,
    ) -> Result<Value, AppError> {
        for attempt in 1..=MAX_TX_ATTEMPTS {
            let mut tx = self.start_snapshot_read_tx().await?;
            let res = self
                .get_measurement_asset_tx(session_id, asset_id, &mut tx)
                .await;
            let final_res = match res {
                Ok(val) => match Self::commit_acid_tx(&mut tx).await {
                    Ok(()) => Ok(val),
                    Err(e) => {
                        Self::abort_acid_tx(&mut tx).await;
                        Err(e)
                    }
                },
                Err(e) => {
                    Self::abort_acid_tx(&mut tx).await;
                    Err(e)
                }
            };
            match final_res {
                Ok(val) => return Ok(val),
                Err(e) if attempt < MAX_TX_ATTEMPTS && is_retryable_tx_app_error(&e) => {
                    tokio::time::sleep(Duration::from_millis(25 * u64::from(attempt))).await;
                }
                Err(e) => return Err(e),
            }
        }
        unreachable!("MAX_TX_ATTEMPTS >= 1")
    }

    async fn get_measurement_asset_tx(
        &self,
        session_id: &str,
        asset_id: &str,
        tx: &mut Option<ClientSession>,
    ) -> Result<Value, AppError> {
        if self.is_session_deleted_tx(session_id, tx).await? {
            return Err(AppError::from_store_value(&deleted_session_result()));
        }
        let Some(row) = tx_find_one(
            &self.media(),
            doc! { "sessionId": session_id, "assetId": asset_id },
            tx,
        )
        .await?
        else {
            return Err(AppError::not_found("Imagem ainda não disponível."));
        };

        let chunks = if row.get_str("storage").ok() == Some("chunks-v1") {
            tx_find_docs(
                &self.media_chunks(),
                doc! { "sessionId": session_id, "assetId": asset_id },
                None,
                tx,
            )
            .await?
        } else {
            Vec::new()
        };
        let (asset_out, verified_sha) =
            join_and_verify_measurement_media_asset(session_id, asset_id, &row, chunks)?;

        let referenced = tx_find_one(&self.sessions(), doc! { "_id": session_id }, tx).await?;
        let is_committed = referenced
            .as_ref()
            .and_then(|d| d.get_document("body").ok())
            .and_then(|b| b.get_document("measurementPhotoAssets").ok())
            .and_then(|m| m.get_document(asset_id).ok())
            .and_then(|a| a.get_str("sha256").ok())
            == Some(verified_sha.as_str());

        Ok(json!({
            "ok": true,
            "asset": asset_out,
            "state": if is_committed { "committed" } else { "staged" },
        }))
    }

    pub async fn save_measurement_photo_job(&self, job: &Value) -> Result<(), AppError> {
        let Some(sid) = job.get("sessionId").and_then(Value::as_str) else {
            return Ok(());
        };
        let Some(rid) = job.get("requestId").and_then(Value::as_str) else {
            return Ok(());
        };
        let mut doc = bson::to_document(job).map_err(|_| AppError::bad_request("Job inválido."))?;
        let updated_dt = BsonDateTime::from_chrono(parse_rfc3339_or_now(job.get("updatedAt")));
        doc.insert("updatedAt", updated_dt);

        for attempt in 1..=MAX_TX_ATTEMPTS {
            let mut tx = self.start_acid_tx().await?;
            let res = async {
                self.touch_guard_tx(sid, &mut tx).await?;
                if self.is_session_deleted_tx(sid, &mut tx).await? {
                    return Ok(());
                }
                tx_replace_one(
                    &self.photo_jobs(),
                    doc! { "sessionId": sid, "requestId": rid },
                    doc.clone(),
                    true,
                    &mut tx,
                )
                .await?;
                // AF-22: Prune terminal photo jobs older than 7 days
                let cutoff_jobs = BsonDateTime::from_millis(
                    BsonDateTime::now()
                        .timestamp_millis()
                        .saturating_sub(7 * 86_400_000),
                );
                let _ = tx_delete_many(
                    &self.photo_jobs(),
                    doc! {
                        "state": { "$in": ["expired", "acknowledged", "cancelled", "failed"] },
                        "updatedAt": { "$lt": cutoff_jobs },
                    },
                    &mut tx,
                )
                .await;
                Ok::<(), AppError>(())
            }
            .await;

            let final_res = match res {
                Ok(()) => match Self::commit_acid_tx(&mut tx).await {
                    Ok(()) => Ok(()),
                    Err(e) => {
                        Self::abort_acid_tx(&mut tx).await;
                        Err(e)
                    }
                },
                Err(e) => {
                    Self::abort_acid_tx(&mut tx).await;
                    Err(e)
                }
            };
            match final_res {
                Ok(()) => return Ok(()),
                Err(e) if attempt < MAX_TX_ATTEMPTS && is_retryable_tx_app_error(&e) => {
                    tokio::time::sleep(Duration::from_millis(25 * u64::from(attempt))).await;
                }
                Err(e) => return Err(e),
            }
        }
        unreachable!("MAX_TX_ATTEMPTS >= 1")
    }

    pub async fn purge_measurement_photo_jobs(&self, session_id: &str) -> Result<(), AppError> {
        if !is_safe_session_id(session_id) {
            return Ok(());
        }
        self.photo_jobs()
            .delete_many(doc! { "sessionId": session_id })
            .await?;
        Ok(())
    }

    pub async fn load_measurement_photo_job(
        &self,
        session_id: &str,
        request_id: &str,
    ) -> Result<Option<Value>, AppError> {
        let Some(mut doc) = self
            .photo_jobs()
            .find_one(doc! { "sessionId": session_id, "requestId": request_id })
            .await?
        else {
            return Ok(None);
        };
        doc.remove("_id");
        let updated_iso = doc
            .get_datetime("updatedAt")
            .map(|d| dt_rfc3339_millis_z(d.to_chrono()))
            .unwrap_or_else(|_| now_rfc3339_millis_z());
        let mut val: Value = bson::from_bson(Bson::Document(doc))
            .map_err(|_| AppError::service_unavailable("Job BSON inválido."))?;
        val["updatedAt"] = json!(updated_iso);
        Ok(Some(val))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn audit_excludes_only_the_accepted_absence_in_production() {
        let rule = AcceptedMissingMedia::for_audit().expect("valid audit exception");
        let sid = &rule.session_id;
        let rid = &rule.reference_id;
        assert!(rule.accepts("asbuildo", sid, "clarified", rid, false));
        assert!(!rule.accepts("asbuildo_test", sid, "clarified", rid, false));
        assert!(!rule.accepts("asbuildo", "sess_other", "clarified", rid, false));
        assert!(!rule.accepts("asbuildo", sid, "wide", rid, false));
        assert!(!rule.accepts("asbuildo", sid, "clarified", "clar_other", false));
        assert!(!rule.accepts("asbuildo", sid, "clarified", rid, true));
    }

    #[test]
    fn canonicalize_json_normalizes_key_order_and_integer_floats() {
        let a = json!({ "b": 1.0, "a": { "y": 200, "x": 0.1 } });
        let b = json!({ "a": { "x": 0.1, "y": 200.0 }, "b": 1 });
        assert_eq!(canonicalize_json(&a), canonicalize_json(&b));
    }

    #[test]
    fn expected_indexes_and_standalone_error_detection_cover_all_ddl7_collections() {
        assert_eq!(MongoStore::expected_indexes("mediaChunks").len(), 1);
        assert_eq!(
            MongoStore::expected_indexes("sessionMutationGuards").len(),
            1
        );
        assert_eq!(
            MongoStore::expected_indexes("measurementPhotoJobs").len(),
            2
        );
        assert_eq!(MongoStore::expected_indexes("projects").len(), 2);
        assert_eq!(MongoStore::expected_indexes("sessions").len(), 2);
        assert_eq!(MongoStore::expected_indexes("media").len(), 2);
        assert_eq!(MongoStore::expected_indexes("snapshots").len(), 4);
        assert!(MongoStore::expected_indexes("catalog").is_empty());

        let standalone_err = mongodb::error::Error::custom(
            "Transaction numbers are only allowed on a replica set member or mongos",
        );
        assert!(is_tx_unsupported_standalone(&standalone_err));
        assert!(!is_transient_tx_error(&standalone_err));

        let generic_err = mongodb::error::Error::custom("socket timeout");
        assert!(!is_tx_unsupported_standalone(&generic_err));
        assert!(!is_mongo_dup_key(&generic_err));
    }
}
