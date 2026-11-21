use crate::{
    config::resolve_asbuildo_db_name,
    error::AppError,
    mongo_docs::{
        collection_validator, join_measurement_media_chunks, join_session_from_mongo,
        library_entry_from_session_doc, media_doc_id, media_reference_ids,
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
        check_sync_session_schema, deleted_session_result, is_safe_session_id,
        merge_stored_session_media, normalize_deleted_media, parse_rfc3339_or_now,
        parse_session_file_value, raw_session_from_sync_body, should_prune_stored_media,
    },
    SESSION_SCHEMA_VERSION,
};
use bson::{doc, Bson, DateTime as BsonDateTime, Document};
use futures::TryStreamExt;
use mongodb::{
    options::{ClientOptions, FindOptions, IndexOptions, ReplaceOptions, UpdateOptions},
    Client, Collection, Database, IndexModel,
};
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::time::Duration;
use tracing::{info, warn};
use uuid::Uuid;

#[derive(Clone)]
pub struct MongoStore {
    pub client: Client,
    pub db: Database,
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
        Ok(Self { client, db })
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
        Self { client, db }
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

    async fn touch_guard(&self, id: &str) -> Result<(), AppError> {
        if !is_safe_session_id(id) {
            return Err(AppError::bad_request("ID de sessão inválido."));
        }
        self.guards()
            .replace_one(
                doc! { "_id": id },
                doc! {
                    "_id": id,
                    "nonce": Uuid::new_v4().to_string(),
                    "updatedAt": BsonDateTime::now(),
                },
            )
            .with_options(ReplaceOptions::builder().upsert(true).build())
            .await?;
        Ok(())
    }

    pub async fn ensure_mongo_schema(&self) -> Result<Vec<String>, String> {
        let db_name = self.db.name();
        resolve_asbuildo_db_name(Some(db_name)).map_err(str::to_string)?;

        let existing = self
            .db
            .list_collection_names()
            .await
            .map_err(|e| format!("Falha ao listar coleções: {e}"))?;

        let mut report = Vec::new();
        for &name in ALL_COLLECTIONS {
            let validator = collection_validator(name);
            let status = if !existing.iter().any(|c| c == name) {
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
            let indexes: Vec<IndexModel> = match name {
                "mediaChunks" => vec![IndexModel::builder()
                    .keys(doc! { "sessionId": 1, "assetId": 1, "seq": 1 })
                    .options(
                        IndexOptions::builder()
                            .name("media_chunk_unique".to_string())
                            .unique(true)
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
                "projects" => vec![IndexModel::builder()
                    .keys(doc! { "updatedAt": -1 })
                    .options(
                        IndexOptions::builder()
                            .name("projects_updatedAt".to_string())
                            .build(),
                    )
                    .build()],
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
                                .partial_filter_expression(
                                    doc! { "assetId": { "$type": "string" } },
                                )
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
                ],
                _ => Vec::new(),
            };
            if !indexes.is_empty() {
                coll.create_indexes(indexes)
                    .await
                    .map_err(|e| format!("create_indexes {name} falhou: {e}"))?;
                report.push(format!("  indexes verified for {name}"));
            }
        }
        Ok(report)
    }

    pub async fn audit_mongo(&self) -> Result<Value, String> {
        let existing = self
            .db
            .list_collection_names()
            .await
            .map_err(|e| e.to_string())?;
        let mut collections_map = Map::new();
        let mut findings = Vec::new();

        for &name in ALL_COLLECTIONS {
            if !existing.iter().any(|c| c == name) {
                findings.push(json!({ "kind": "missing_collection", "collection": name }));
                continue;
            }
            let coll = self.db.collection::<Document>(name);
            let count = coll
                .count_documents(doc! {})
                .await
                .map_err(|e| e.to_string())?;
            collections_map.insert(name.to_string(), json!({ "count": count }));
        }

        Ok(json!({
            "capturedAt": chrono::Utc::now().to_rfc3339(),
            "database": self.db.name(),
            "expectedSchemaRevision": MONGO_SCHEMA_REVISION,
            "collections": collections_map,
            "findings": findings,
        }))
    }

    pub async fn is_session_deleted(&self, session_id: &str) -> Result<bool, AppError> {
        if !is_safe_session_id(session_id) {
            return Ok(false);
        }
        let hit = self
            .tombstones()
            .find_one(doc! { "_id": session_id })
            .await?;
        Ok(hit.is_some())
    }

    pub async fn read_library(&self) -> Result<Value, AppError> {
        let opts = FindOptions::builder()
            .projection(doc! { "body": 0 })
            .sort(doc! { "updatedAt": -1 })
            .build();
        let cursor = self.sessions().find(doc! {}).with_options(opts).await?;
        let docs: Vec<Document> = cursor.try_collect().await?;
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
        if self.is_session_deleted(session_id).await? {
            return Err(AppError::from_store_value(&deleted_session_result()));
        }
        let Some(session_doc) = self.sessions().find_one(doc! { "_id": session_id }).await? else {
            return Err(AppError::not_found("Ambiente não encontrado no MongoDB."));
        };

        let media_docs: Vec<Document> = if include_photo {
            self.media()
                .find(doc! { "sessionId": session_id })
                .await?
                .try_collect()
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
            for asset in assets.values() {
                if let Some(aid) = asset.get("id").and_then(Value::as_str) {
                    let exp_sha = asset.get("sha256").and_then(Value::as_str).unwrap_or("");
                    let stored = self
                        .media()
                        .find_one(doc! { "sessionId": session_id, "assetId": aid })
                        .await?;
                    let ok =
                        stored.as_ref().and_then(|d| d.get_str("sha256").ok()) == Some(exp_sha);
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

    async fn rebuild_one_project(
        &self,
        project_id: &str,
        project_name: &str,
    ) -> Result<(), AppError> {
        if !is_safe_session_id(project_id) {
            return Ok(());
        }
        let opts = FindOptions::builder()
            .projection(doc! { "body": 0 })
            .build();
        let docs: Vec<Document> = self
            .sessions()
            .find(doc! { "projectId": project_id })
            .with_options(opts)
            .await?
            .try_collect()
            .await?;

        if docs.is_empty() {
            if let Some(mut prev) = self.projects().find_one(doc! { "_id": project_id }).await? {
                prev.insert("roomCount", 0_i32);
                prev.insert("rooms", Bson::Array(vec![]));
                prev.insert("updatedAt", BsonDateTime::now());
                self.projects()
                    .replace_one(doc! { "_id": project_id }, prev)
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
        if let Some(prev) = self.projects().find_one(doc! { "_id": project_id }).await? {
            if let (Ok(prev_c), Ok(cur_c)) = (
                prev.get_datetime("createdAt"),
                proj.get_datetime("createdAt"),
            ) {
                if prev_c.timestamp_millis() < cur_c.timestamp_millis() {
                    proj.insert("createdAt", *prev_c);
                }
            }
        }
        self.projects()
            .replace_one(doc! { "_id": project_id }, proj)
            .with_options(ReplaceOptions::builder().upsert(true).build())
            .await?;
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

        self.touch_guard(&sid).await?;
        if self.is_session_deleted(&sid).await? {
            return Err(AppError::from_store_value(&deleted_session_result()));
        }

        let prev_doc = self.sessions().find_one(doc! { "_id": &sid }).await?;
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
            return Err(AppError::from_store_value(&conflict));
        }

        let mut all_deleted = opts.deleted_media.clone();
        if let Some(ref pb) = prev_body_val {
            all_deleted.extend(normalize_deleted_media(pb.get("mediaTombstones")));
        }
        let mut raw_session = apply_deleted_media(
            &raw_session_from_sync_body(body, &parsed_session),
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
            let found: Vec<Document> = self
                .media()
                .find(doc! { "sessionId": &sid, "assetId": { "$in": &incoming_asset_ids } })
                .await?
                .try_collect()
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
        let photo_merged = merge_measurement_photo_state(prev_body_val.as_ref(), &for_split)?;
        if let Some(fobj) = for_split.as_object_mut() {
            for (k, v) in photo_merged {
                fobj.insert(k, v);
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
                doc! { "_id": &sid, "serverRevision": revision as i64 }
            } else {
                doc! { "_id": &sid, "serverRevision": { "$exists": false } }
            };
            let res = self
                .sessions()
                .replace_one(filter, split.session_doc.clone())
                .await?;
            if res.matched_count == 0 {
                return Err(AppError::version_conflict(revision, "Conflito de revisão."));
            }
        } else {
            self.sessions()
                .insert_one(split.session_doc.clone())
                .await?;
        }

        if !incoming_asset_ids.is_empty() {
            self.media()
                .update_many(
                    doc! { "sessionId": &sid, "assetId": { "$in": &incoming_asset_ids } },
                    doc! { "$set": { "state": "committed" } },
                )
                .await?;
        }

        for mrow in &split.media_docs {
            let mid = mrow.get_str("_id").unwrap_or("");
            self.media()
                .replace_one(doc! { "_id": mid }, mrow.clone())
                .with_options(ReplaceOptions::builder().upsert(true).build())
                .await?;
        }

        for desc in &all_deleted {
            let ref_ids = media_reference_ids(&sid, desc);
            if !ref_ids.is_empty() {
                let mut filter = doc! {
                    "sessionId": &sid,
                    "kind": &desc.kind,
                    "_id": { "$in": ref_ids },
                };
                if desc.kind == "attachment" {
                    if let Some(ref st) = desc.step_id {
                        filter.insert("stepId", st);
                    }
                }
                self.media().delete_many(filter).await?;
            }
        }

        if prune {
            self.media()
                .delete_many(doc! {
                    "sessionId": &sid,
                    "_id": { "$nin": &split.referenced_media_ids },
                })
                .await?;
        }

        let kept_media: Vec<Document> = self
            .media()
            .find(doc! { "sessionId": &sid })
            .with_options(
                FindOptions::builder()
                    .projection(doc! { "assetId": 1 })
                    .build(),
            )
            .await?
            .try_collect()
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
            doc! { "sessionId": &sid }
        } else {
            doc! { "sessionId": &sid, "assetId": { "$nin": kept_asset_ids } }
        };
        self.media_chunks().delete_many(chunk_filter).await?;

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
                self.rebuild_one_project(pp, "").await?;
            }
        }
        if let Some(ref np) = next_project_id {
            self.rebuild_one_project(np, &next_project_name).await?;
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
        self.touch_guard(session_id).await?;
        if self.is_session_deleted(session_id).await? {
            return Ok(json!({ "ok": true, "id": session_id }));
        }
        let existing = self.sessions().find_one(doc! { "_id": session_id }).await?;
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

        self.tombstones()
            .replace_one(
                doc! { "_id": session_id },
                doc! {
                    "_id": session_id,
                    "deletedAt": BsonDateTime::now(),
                    "deletionRevision": prev_rev + 1,
                    "operationId": Uuid::new_v4().to_string(),
                },
            )
            .with_options(ReplaceOptions::builder().upsert(true).build())
            .await?;

        self.photo_jobs()
            .delete_many(doc! { "sessionId": session_id })
            .await?;
        self.media()
            .delete_many(doc! { "sessionId": session_id })
            .await?;
        self.media_chunks()
            .delete_many(doc! { "sessionId": session_id })
            .await?;
        self.sessions()
            .delete_one(doc! { "_id": session_id })
            .await?;

        if let Some(pid) = prev_pid {
            self.rebuild_one_project(&pid, "").await?;
        }
        Ok(json!({ "ok": true, "id": session_id }))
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
        let Some(doc) = snapshot_to_mongo_doc(snap) else {
            return Err(AppError::bad_request("Snapshot inválido."));
        };
        let id = doc.get_str("_id").unwrap_or("").to_string();
        self.touch_guard(&id).await?;
        if let Some(prev) = self.snapshots().find_one(doc! { "_id": &id }).await? {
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
        self.snapshots()
            .replace_one(doc! { "_id": &id }, doc)
            .with_options(ReplaceOptions::builder().upsert(true).build())
            .await?;
        Ok(json!({ "ok": true, "id": id }))
    }

    pub async fn delete_snapshot(&self, snap_id: &str) -> Result<Value, AppError> {
        if !is_safe_session_id(snap_id) {
            return Err(AppError::bad_request("ID inválido."));
        }
        self.touch_guard(snap_id).await?;
        let prev = self.snapshots().find_one(doc! { "_id": snap_id }).await?;
        if let Some(ref pd) = prev {
            if pd.get_document("deletedSnapshot").ok().and_then(|d| {
                d.get_i32("version")
                    .map(i64::from)
                    .or_else(|_| d.get_i64("version"))
                    .ok()
            }) == Some(1)
            {
                return Ok(json!({ "ok": true, "id": snap_id }));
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
        self.snapshots()
            .replace_one(doc! { "_id": snap_id }, retired)
            .with_options(ReplaceOptions::builder().upsert(true).build())
            .await?;

        if prev.is_none() {
            return Err(AppError::not_found(
                "Snapshot não encontrado; intenção de exclusão preservada.",
            ));
        }
        Ok(json!({ "ok": true, "id": snap_id }))
    }

    pub async fn get_catalog(&self) -> Result<Vec<Value>, AppError> {
        let Some(doc) = self
            .catalog()
            .find_one(doc! { "_id": CATALOG_DOC_ID })
            .await?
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
        let current = self.get_catalog().await?;
        let items = union_custom_profiles(&current, &incoming);
        let items_bson = bson::to_bson(&items).unwrap_or(Bson::Array(vec![]));
        self.catalog()
            .replace_one(
                doc! { "_id": CATALOG_DOC_ID },
                doc! {
                    "_id": CATALOG_DOC_ID,
                    "items": items_bson,
                    "updatedAt": BsonDateTime::now(),
                },
            )
            .with_options(ReplaceOptions::builder().upsert(true).build())
            .await?;
        Ok(items)
    }

    pub async fn put_measurement_asset(
        &self,
        session_id: &str,
        asset_id: &str,
        body: &Value,
    ) -> Result<Value, AppError> {
        self.touch_guard(session_id).await?;
        if self.is_session_deleted(session_id).await? {
            return Err(AppError::from_store_value(&deleted_session_result()));
        }
        let validated = validate_measurement_asset_upload(session_id, asset_id, body)?;
        let doc_id = media_doc_id(session_id, &validated.kind, asset_id);

        if let Some(existing) = self.media().find_one(doc! { "_id": &doc_id }).await? {
            if existing.get_str("sha256").unwrap_or("") != validated.sha256 {
                return Err(AppError::conflict(None, "Asset imutável: ID já utilizado."));
            }
        } else {
            let created_dt =
                BsonDateTime::from_chrono(parse_rfc3339_or_now(validated.asset.get("createdAt")));
            let asset_bson = bson::to_bson(&validated.asset).unwrap_or(Bson::Document(doc! {}));
            let mut row = doc! {
                "_id": &doc_id,
                "sessionId": session_id,
                "assetId": asset_id,
                "kind": &validated.kind,
                "asset": asset_bson,
                "sha256": &validated.sha256,
                "byteLength": validated.byte_length as i64,
                "contentType": &validated.content_type,
                "addedAt": created_dt,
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
                    self.media_chunks()
                        .replace_one(doc! { "_id": &cid }, chunk)
                        .with_options(ReplaceOptions::builder().upsert(true).build())
                        .await?;
                }
            } else {
                row.insert("dataUrl", &validated.data_url);
            }

            self.media()
                .replace_one(doc! { "_id": &doc_id }, row)
                .with_options(ReplaceOptions::builder().upsert(true).build())
                .await?;
        }

        let referenced = self.sessions().find_one(doc! { "_id": session_id }).await?;
        let is_committed = referenced
            .as_ref()
            .and_then(|d| d.get_document("body").ok())
            .and_then(|b| b.get_document("measurementPhotoAssets").ok())
            .and_then(|m| m.get_document(asset_id).ok())
            .and_then(|a| a.get_str("sha256").ok())
            == Some(validated.sha256.as_str());

        Ok(json!({
            "ok": true,
            "id": asset_id,
            "state": if is_committed { "committed" } else { "staged" },
            "sha256": validated.sha256,
        }))
    }

    pub async fn get_measurement_asset(
        &self,
        session_id: &str,
        asset_id: &str,
    ) -> Result<Value, AppError> {
        if self.is_session_deleted(session_id).await? {
            return Err(AppError::from_store_value(&deleted_session_result()));
        }
        let Some(row) = self
            .media()
            .find_one(doc! { "sessionId": session_id, "assetId": asset_id })
            .await?
        else {
            return Err(AppError::not_found("Imagem ainda não disponível."));
        };

        let chunks = if row.get_str("storage").ok() == Some("chunks-v1") {
            self.media_chunks()
                .find(doc! { "sessionId": session_id, "assetId": asset_id })
                .await?
                .try_collect()
                .await?
        } else {
            Vec::new()
        };
        let durl = join_measurement_media_chunks(&row, chunks)?;
        let asset_val: Value = row
            .get("asset")
            .and_then(|b| bson::from_bson(b.clone()).ok())
            .ok_or_else(|| AppError::service_unavailable("Metadados de asset ausentes."))?;
        let mut check_body = asset_val.as_object().cloned().unwrap_or_default();
        check_body.insert("dataUrl".into(), json!(durl.clone()));
        let verified =
            validate_measurement_asset_upload(session_id, asset_id, &Value::Object(check_body))?;

        let referenced = self.sessions().find_one(doc! { "_id": session_id }).await?;
        let is_committed = referenced
            .as_ref()
            .and_then(|d| d.get_document("body").ok())
            .and_then(|b| b.get_document("measurementPhotoAssets").ok())
            .and_then(|m| m.get_document(asset_id).ok())
            .and_then(|a| a.get_str("sha256").ok())
            == Some(verified.sha256.as_str());

        let mut asset_out = verified.asset;
        if let Some(aobj) = asset_out.as_object_mut() {
            aobj.insert("dataUrl".into(), json!(durl));
        }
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
        self.touch_guard(sid).await?;
        if self.is_session_deleted(sid).await? {
            return Ok(());
        }
        let mut doc = bson::to_document(job).map_err(|_| AppError::bad_request("Job inválido."))?;
        let updated_dt = BsonDateTime::from_chrono(parse_rfc3339_or_now(job.get("updatedAt")));
        doc.insert("updatedAt", updated_dt);

        self.photo_jobs()
            .update_one(
                doc! { "sessionId": sid, "requestId": rid },
                doc! { "$set": doc },
            )
            .with_options(UpdateOptions::builder().upsert(true).build())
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
            .map(|d| d.to_chrono().to_rfc3339())
            .unwrap_or_else(|_| chrono::Utc::now().to_rfc3339());
        let mut val: Value = bson::from_bson(Bson::Document(doc))
            .map_err(|_| AppError::service_unavailable("Job BSON inválido."))?;
        val["updatedAt"] = json!(updated_iso);
        Ok(Some(val))
    }
}
