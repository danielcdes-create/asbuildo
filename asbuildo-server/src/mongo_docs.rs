use crate::error::AppError;
use asbuildo_core::{
    measure_ids::resolve_canonical_measure_id,
    media::{
        is_photo_id, is_safe_image_data_url, normalize_measurement_asset, raster_dimensions,
        sha256_hex, validate_measurement_asset_upload,
    },
    session::{
        count_filled_measures, derive_session_title, dt_rfc3339_millis_z, entry_from_session,
        hydrate_session, is_safe_session_id, lean_mirror_session, now_rfc3339_millis_z,
        parse_rfc3339_or_now, strip_embedded_media, DeletedMediaItem,
    },
    MAX_STEP_ATTACHMENTS, MAX_WIDE_PHOTOS, SESSION_SCHEMA_VERSION,
};
use base64::{engine::general_purpose::STANDARD as B64_STD, Engine as _};
use bson::{doc, spec::BinarySubtype, Binary, Bson, DateTime as BsonDateTime, Document};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashSet};

pub const MONGO_SCHEMA_REVISION: u32 = 7;
pub const CATALOG_DOC_ID: &str = "custom_profiles";
pub const MEDIA_CHUNK_BYTES: usize = 4 * 1024 * 1024;

pub const ALL_COLLECTIONS: &[&str] = &[
    "projects",
    "sessions",
    "media",
    "mediaChunks",
    "snapshots",
    "catalog",
    "sessionTombstones",
    "sessionMutationGuards",
    "measurementPhotoJobs",
];

pub fn media_doc_id(session_id: &str, kind: &str, local_id: &str) -> String {
    let raw = format!("{session_id}::{kind}::{local_id}");
    if raw.len() <= 80 {
        return raw;
    }
    let hash12 = &sha256_hex(raw.as_bytes())[..12];
    let sid48: String = session_id.chars().take(48).collect();
    let compact = format!("{sid48}::{kind}::{hash12}");
    compact.chars().take(80).collect()
}

pub fn attachment_media_doc_id(session_id: &str, step_id: &str, attachment_id: &str) -> String {
    let pair_json = serde_json::to_string(&(step_id, attachment_id)).unwrap_or_default();
    media_doc_id(session_id, "att", &pair_json)
}

pub fn media_reference_ids(session_id: &str, item: &DeletedMediaItem) -> Vec<String> {
    if !is_safe_session_id(session_id) || item.id.trim().is_empty() {
        return Vec::new();
    }
    if item.kind == "attachment" {
        let Some(step) = item.step_id.as_deref().filter(|s| !s.trim().is_empty()) else {
            return Vec::new();
        };
        let canon = resolve_canonical_measure_id(step);
        return vec![
            attachment_media_doc_id(session_id, canon, &item.id),
            media_doc_id(session_id, "att", &item.id),
        ];
    }
    if matches!(
        item.kind.as_str(),
        "wide" | "clarified" | "legacyWide" | "measurementOriginal" | "measurementImagine"
    ) {
        let lid = if item.kind == "legacyWide" {
            "legacy"
        } else {
            item.id.as_str()
        };
        return vec![media_doc_id(session_id, &item.kind, lid)];
    }
    Vec::new()
}

fn guess_content_type(data_url: &str) -> String {
    data_url
        .strip_prefix("data:")
        .and_then(|s| s.split([';', ',']).next())
        .map(|s| s.to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "application/octet-stream".to_string())
}

fn estimate_data_url_bytes(data_url: &str) -> usize {
    data_url
        .split_once(',')
        .and_then(|(_, b64)| B64_STD.decode(b64.as_bytes()).ok())
        .map(|b| b.len())
        .unwrap_or(0)
}

pub struct SplitSessionMongo {
    pub session_doc: Document,
    pub media_docs: Vec<Document>,
    pub referenced_media_ids: Vec<String>,
    pub entry: Value,
}

fn normalize_media_rows_with_stubs(
    raw: Option<&Value>,
    prefix: &str,
    limit: usize,
) -> Result<Vec<Value>, AppError> {
    let Some(arr) = raw.and_then(Value::as_array) else {
        return Ok(Vec::new());
    };
    let mut by_id: BTreeMap<String, Value> = BTreeMap::new();
    let mut order: Vec<String> = Vec::new();

    for item in arr {
        let Some(obj) = item.as_object() else {
            continue;
        };
        let durl_opt = obj.get("dataUrl").and_then(Value::as_str);
        let has_bytes = durl_opt.is_some_and(is_safe_image_data_url);
        let is_stub = obj.get("dataUrl").is_none_or(Value::is_null) || durl_opt == Some("");
        if !has_bytes && !is_stub {
            continue;
        }
        let supplied_id = obj
            .get("id")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("");
        if is_stub && supplied_id.is_empty() {
            continue;
        }
        let id = if supplied_id.is_empty() {
            format!("{prefix}_{}", by_id.len() + 1)
        } else {
            supplied_id.to_string()
        };
        let durl_str = if has_bytes {
            durl_opt.unwrap_or("").to_string()
        } else {
            String::new()
        };
        let fname = obj
            .get("fileName")
            .and_then(Value::as_str)
            .unwrap_or("foto.jpg");
        let added = dt_rfc3339_millis_z(parse_rfc3339_or_now(obj.get("addedAt")));

        let mut row = Map::new();
        row.insert("id".into(), json!(id));
        row.insert("dataUrl".into(), json!(durl_str));
        row.insert("fileName".into(), json!(fname));
        row.insert("addedAt".into(), json!(added));

        if prefix == "att" {
            if let Some(mpid) = obj.get("measurementPhotoId").filter(|v| !v.is_null()) {
                row.insert("measurementPhotoId".into(), mpid.clone());
            }
        } else if prefix == "wide" {
            let st = obj
                .get("stepId")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(|s| Value::String(s.to_string()))
                .unwrap_or(Value::Null);
            row.insert("stepId".into(), st);
        } else if prefix == "clarified" {
            let sidx = obj
                .get("sourceIndex")
                .and_then(Value::as_i64)
                .filter(|&i| i >= 0)
                .map(|i| json!(i))
                .unwrap_or(Value::Null);
            let sid = obj
                .get("sourceImageId")
                .and_then(Value::as_str)
                .map(|s| json!(s))
                .unwrap_or(Value::Null);
            row.insert("sourceIndex".into(), sidx);
            row.insert("sourceImageId".into(), sid);
            if let Some(gen_meta) = obj.get("generation").filter(|v| v.is_object()) {
                row.insert("generation".into(), gen_meta.clone());
            }
            if let Some(rhash) = obj
                .get("resultHash")
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty())
            {
                row.insert("resultHash".into(), json!(rhash));
            } else if !durl_str.is_empty() {
                row.insert(
                    "resultHash".into(),
                    json!(asbuildo_core::media::raster_content_hash(&durl_str)),
                );
            }
        }

        if let Some(prev) = by_id.get(&id) {
            let prev_durl = prev.get("dataUrl").and_then(Value::as_str).unwrap_or("");
            if !prev_durl.is_empty() && !durl_str.is_empty() && prev_durl != durl_str {
                return Err(AppError::bad_request(
                    "ID de mídia repetido com conteúdos diferentes.",
                ));
            }
            if prev_durl.is_empty() && !durl_str.is_empty() {
                by_id.insert(id, Value::Object(row));
            }
        } else {
            if by_id.len() >= limit {
                return Err(AppError::bad_request(
                    "Quantidade de fotos acima do limite da sessão.",
                ));
            }
            order.push(id.clone());
            by_id.insert(id, Value::Object(row));
        }
    }

    Ok(order.into_iter().filter_map(|k| by_id.remove(&k)).collect())
}

pub fn split_session_for_mongo(
    raw_session: &Value,
    library_meta: Option<&Value>,
) -> Result<SplitSessionMongo, AppError> {
    let sid = raw_session
        .get("id")
        .and_then(Value::as_str)
        .filter(|s| is_safe_session_id(s))
        .ok_or_else(|| AppError::bad_request("ID de sessão inválido."))?
        .to_string();

    let wide_stubs =
        normalize_media_rows_with_stubs(raw_session.get("widePhotos"), "wide", MAX_WIDE_PHOTOS)?;
    let clarified_stubs = normalize_media_rows_with_stubs(
        raw_session.get("clarifiedPhotos"),
        "clarified",
        MAX_WIDE_PHOTOS,
    )?;

    let mut att_stubs_by_step: BTreeMap<String, Vec<Value>> = BTreeMap::new();
    if let Some(m_map) = raw_session.get("measures").and_then(Value::as_object) {
        for (mkey, mval) in m_map {
            if let Some(mobj) = mval.as_object() {
                let atts = normalize_media_rows_with_stubs(
                    mobj.get("attachments"),
                    "att",
                    MAX_STEP_ATTACHMENTS,
                )?;
                let canon = resolve_canonical_measure_id(mkey).to_string();
                att_stubs_by_step.entry(canon).or_default().extend(atts);
            }
        }
    }

    let mut hydrated = hydrate_session(raw_session)?;
    let mut media_docs = Vec::new();
    let mut referenced_ids = HashSet::new();

    if let Some(assets) = hydrated
        .get("measurementPhotoAssets")
        .and_then(Value::as_object)
    {
        for asset in assets.values() {
            if let Some(aid) = asset.get("id").and_then(Value::as_str) {
                let kind = if asset.get("kind").and_then(Value::as_str) == Some("original") {
                    "measurementOriginal"
                } else {
                    "measurementImagine"
                };
                referenced_ids.insert(media_doc_id(&sid, kind, aid));
            }
        }
    }

    let mut separate_row = |row: &Value, kind: &str, step_id: Option<&str>| -> Value {
        let Some(mut robj) = row.as_object().cloned() else {
            return row.clone();
        };
        if robj
            .get("measurementPhotoId")
            .and_then(Value::as_str)
            .is_some_and(|s| !s.is_empty())
        {
            robj.insert("dataUrl".into(), json!(""));
            return Value::Object(robj);
        }
        let rid = robj.get("id").and_then(Value::as_str).unwrap_or("");
        let key = if kind == "attachment" {
            attachment_media_doc_id(&sid, step_id.unwrap_or(""), rid)
        } else {
            media_doc_id(&sid, kind, rid)
        };
        referenced_ids.insert(key.clone());
        let durl = robj.get("dataUrl").and_then(Value::as_str).unwrap_or("");
        if kind == "attachment" && durl.is_empty() {
            referenced_ids.insert(media_doc_id(&sid, "att", rid));
        }
        if !durl.is_empty() && is_safe_image_data_url(durl) {
            let added_dt = BsonDateTime::from_chrono(parse_rfc3339_or_now(robj.get("addedAt")));
            let step_bson = if kind == "wide" {
                robj.get("stepId")
                    .and_then(Value::as_str)
                    .map(|s| Bson::String(s.to_string()))
                    .unwrap_or(Bson::Null)
            } else {
                step_id
                    .map(|s| Bson::String(s.to_string()))
                    .unwrap_or(Bson::Null)
            };
            let src_idx = if kind == "clarified" {
                robj.get("sourceIndex")
                    .and_then(Value::as_i64)
                    .map(Bson::Int64)
                    .unwrap_or(Bson::Null)
            } else {
                Bson::Null
            };
            media_docs.push(doc! {
                "_id": key,
                "sessionId": &sid,
                "kind": kind,
                "stepId": step_bson,
                "fileName": robj.get("fileName").and_then(Value::as_str).unwrap_or("foto.jpg"),
                "contentType": guess_content_type(durl),
                "byteLength": estimate_data_url_bytes(durl) as i64,
                "dataUrl": durl,
                "addedAt": added_dt,
                "sourceIndex": src_idx,
            });
        }
        robj.insert("dataUrl".into(), json!(""));
        Value::Object(robj)
    };

    let wide_effective = if !wide_stubs.is_empty() {
        wide_stubs
    } else {
        hydrated["widePhotos"]
            .as_array()
            .cloned()
            .unwrap_or_default()
    };
    let separated_wide: Vec<Value> = wide_effective
        .iter()
        .map(|r| separate_row(r, "wide", None))
        .collect();
    let separated_clarified: Vec<Value> = clarified_stubs
        .iter()
        .map(|r| separate_row(r, "clarified", None))
        .collect();

    if let Some(m_map) = hydrated.get_mut("measures").and_then(Value::as_object_mut) {
        for (mkey, mval) in m_map.iter_mut() {
            if let Some(mobj) = mval.as_object_mut() {
                let source_atts = att_stubs_by_step.remove(mkey).unwrap_or_else(|| {
                    mobj.get("attachments")
                        .and_then(Value::as_array)
                        .cloned()
                        .unwrap_or_default()
                });
                let sep_atts: Vec<Value> = source_atts
                    .iter()
                    .take(MAX_STEP_ATTACHMENTS)
                    .map(|a| separate_row(a, "attachment", Some(mkey)))
                    .collect();
                mobj.insert("attachments".into(), Value::Array(sep_atts));
            }
        }
    }

    let mut legacy_wide_durl = Value::Null;
    if separated_wide.is_empty()
        && raw_session.get("widePhotoDataUrl").and_then(Value::as_str) == Some("")
    {
        referenced_ids.insert(media_doc_id(&sid, "legacyWide", "legacy"));
        legacy_wide_durl = json!("");
    }

    let summary_entry = entry_from_session(&hydrated);
    let has_photo = !separated_wide.is_empty() || legacy_wide_durl == json!("");

    if let Some(hobj) = hydrated.as_object_mut() {
        hobj.insert("widePhotos".into(), Value::Array(separated_wide));
        hobj.insert("clarifiedPhotos".into(), Value::Array(separated_clarified));
        hobj.insert("widePhotoDataUrl".into(), legacy_wide_durl);
        if let Some(mc) = hobj.get("measureConflicts").cloned() {
            hobj.insert("measureConflicts".into(), strip_embedded_media(&mc, 0));
        }
    }

    let meta_obj = library_meta.and_then(Value::as_object);
    let pid_raw = if let Some(m) = meta_obj.filter(|m| m.contains_key("projectId")) {
        m.get("projectId").and_then(Value::as_str).unwrap_or("")
    } else {
        hydrated.get("workId").and_then(Value::as_str).unwrap_or("")
    }
    .trim();
    let project_id = if is_safe_session_id(pid_raw) {
        Some(pid_raw.to_string())
    } else {
        None
    };
    let project_name = if project_id.is_some() {
        meta_obj
            .and_then(|m| m.get("projectName"))
            .and_then(Value::as_str)
            .or_else(|| hydrated.get("workName").and_then(Value::as_str))
            .unwrap_or("")
            .trim()
            .chars()
            .take(120)
            .collect::<String>()
    } else {
        String::new()
    };

    let title = meta_obj
        .and_then(|m| m.get("title"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.chars().take(160).collect::<String>())
        .unwrap_or_else(|| derive_session_title(&hydrated));

    let room_name = hydrated
        .get("roomName")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .chars()
        .take(80)
        .collect::<String>();
    let room_type = hydrated
        .get("roomType")
        .and_then(Value::as_str)
        .unwrap_or("generic")
        .to_string();
    let profile_id = hydrated
        .get("surveyScope")
        .and_then(|s| s.get("profileId"))
        .and_then(Value::as_str)
        .unwrap_or(&room_type)
        .to_string();
    let stage = hydrated
        .get("stage")
        .and_then(Value::as_str)
        .unwrap_or("intake")
        .to_string();
    let measure_count = count_filled_measures(hydrated.get("measures")) as i64;
    let loc_kind = hydrated
        .get("locationKind")
        .and_then(Value::as_str)
        .unwrap_or("room")
        .to_string();
    let room_archived = meta_obj
        .and_then(|m| m.get("archived"))
        .and_then(Value::as_bool)
        .or_else(|| hydrated.get("archived").and_then(Value::as_bool))
        .unwrap_or(false);
    let sp_count = summary_entry
        .get("surveyProjectCount")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    let sp_bson = bson::to_bson(&summary_entry["surveyProjects"]).unwrap_or(Bson::Array(vec![]));
    let body_bson = bson::to_bson(&hydrated)
        .map_err(|_| AppError::bad_request("Falha ao converter corpo da sessão para BSON."))?;

    let now_dt = BsonDateTime::now();
    let created_dt = BsonDateTime::from_chrono(parse_rfc3339_or_now(hydrated.get("createdAt")));

    let session_doc = doc! {
        "_id": &sid,
        "projectId": match &project_id { Some(p) => Bson::String(p.clone()), None => Bson::Null },
        "projectName": &project_name,
        "title": &title,
        "roomName": &room_name,
        "roomType": &room_type,
        "profileId": &profile_id,
        "stage": &stage,
        "schemaVersion": SESSION_SCHEMA_VERSION as i32,
        "measureCount": measure_count,
        "locationKind": &loc_kind,
        "archived": room_archived,
        "surveyProjectCount": sp_count,
        "surveyProjects": sp_bson,
        "hasPhoto": has_photo,
        "guideViewMode": "pro",
        "body": body_bson,
        "updatedAt": now_dt,
        "createdAt": created_dt,
    };

    let bson_bytes = bson::to_vec(&session_doc)
        .map_err(|_| AppError::bad_request("Documento BSON inválido."))?;
    if bson_bytes.len() > 15 * 1024 * 1024 {
        return Err(AppError::bad_request(
            "Documento do cômodo excede o limite seguro BSON. Exporte um backup antes de dividir o levantamento.",
        ));
    }

    let entry = library_entry_from_session_doc(&session_doc);
    Ok(SplitSessionMongo {
        session_doc,
        media_docs,
        referenced_media_ids: referenced_ids.into_iter().collect(),
        entry,
    })
}

pub fn join_session_from_mongo(session_doc: &Document, media_docs: &[Document]) -> Option<Value> {
    let sid = session_doc.get_str("_id").ok()?;
    if !is_safe_session_id(sid) {
        return None;
    }
    let body_doc = session_doc.get_document("body").ok()?;
    let mut body_val: Value = bson::from_bson(Bson::Document(body_doc.clone())).ok()?;

    let mut media_by_id: BTreeMap<String, &Document> = BTreeMap::new();
    for m in media_docs {
        if m.get_str("sessionId").ok() != Some(sid) {
            continue;
        }
        let Ok(durl) = m.get_str("dataUrl") else {
            continue;
        };
        if !is_safe_image_data_url(durl) {
            continue;
        }
        if let Ok(mid) = m.get_str("_id") {
            media_by_id.insert(mid.to_string(), m);
        }
    }

    let restore = |photo: &Value, kind: &str, step_id: Option<&str>| -> Value {
        let Some(mut pobj) = photo.as_object().cloned() else {
            return photo.clone();
        };
        let pid = pobj.get("id").and_then(Value::as_str).unwrap_or("");
        let keys = if kind == "attachment" {
            vec![
                attachment_media_doc_id(sid, step_id.unwrap_or(""), pid),
                media_doc_id(sid, "att", pid),
            ]
        } else {
            vec![media_doc_id(sid, kind, pid)]
        };
        for k in keys {
            if let Some(hit) = media_by_id.get(&k) {
                if hit.get_str("kind").ok() == Some(kind) {
                    if kind == "attachment" {
                        let row_step = hit.get_str("stepId").unwrap_or("");
                        if resolve_canonical_measure_id(row_step) != step_id.unwrap_or("") {
                            continue;
                        }
                    }
                    if let Ok(durl) = hit.get_str("dataUrl") {
                        pobj.insert("dataUrl".into(), json!(durl));
                        break;
                    }
                }
            }
        }
        Value::Object(pobj)
    };

    if let Some(bobj) = body_val.as_object_mut() {
        let mut any_wide_has_data = false;
        if let Some(warr) = bobj.get("widePhotos").and_then(Value::as_array) {
            let restored: Vec<Value> = warr.iter().map(|p| restore(p, "wide", None)).collect();
            any_wide_has_data = restored.iter().any(|p| {
                p.get("dataUrl")
                    .and_then(Value::as_str)
                    .is_some_and(|s| !s.is_empty())
            });
            bobj.insert("widePhotos".into(), Value::Array(restored));
        }
        if !any_wide_has_data {
            let legacy_key = media_doc_id(sid, "legacyWide", "legacy");
            if let Some(legacy_doc) = media_by_id
                .get(&legacy_key)
                .filter(|d| d.get_str("kind").ok() == Some("legacyWide"))
            {
                if let Ok(durl) = legacy_doc.get_str("dataUrl") {
                    bobj.insert("widePhotoDataUrl".into(), json!(durl));
                }
                if let Ok(fname) = legacy_doc.get_str("fileName") {
                    bobj.insert("widePhotoName".into(), json!(fname));
                }
            }
        }
        if let Some(carr) = bobj.get("clarifiedPhotos").and_then(Value::as_array) {
            let restored: Vec<Value> = carr.iter().map(|p| restore(p, "clarified", None)).collect();
            bobj.insert("clarifiedPhotos".into(), Value::Array(restored));
        }
        if let Some(mmap) = bobj.get_mut("measures").and_then(Value::as_object_mut) {
            for (mkey, mval) in mmap.iter_mut() {
                let canon = resolve_canonical_measure_id(mkey).to_string();
                if let Some(mobj) = mval.as_object_mut() {
                    if let Some(aarr) = mobj.get("attachments").and_then(Value::as_array) {
                        let restored: Vec<Value> = aarr
                            .iter()
                            .map(|a| restore(a, "attachment", Some(&canon)))
                            .collect();
                        mobj.insert("attachments".into(), Value::Array(restored));
                    }
                }
            }
        }

        bobj.insert("id".into(), json!(sid));
        match session_doc.get_str("projectId") {
            Ok(pid) if !pid.is_empty() => {
                bobj.insert("workId".into(), json!(pid));
            }
            _ => {
                bobj.insert("workId".into(), Value::Null);
            }
        }
        bobj.insert(
            "workName".into(),
            json!(session_doc.get_str("projectName").unwrap_or("")),
        );
        if let Ok(rn) = session_doc.get_str("roomName") {
            if !rn.is_empty() {
                bobj.insert("roomName".into(), json!(rn));
            }
        }
    }

    hydrate_session(&body_val).ok()
}

pub fn library_entry_from_session_doc(doc: &Document) -> Value {
    let id = doc.get_str("_id").unwrap_or("").to_string();
    let title = doc
        .get_str("title")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("Sem nome");
    let updated_iso = doc
        .get_datetime("updatedAt")
        .map(|dt| dt_rfc3339_millis_z(dt.to_chrono()))
        .unwrap_or_else(|_| now_rfc3339_millis_z());
    let stage = doc.get_str("stage").unwrap_or("intake");
    let profile_id = doc
        .get_str("profileId")
        .or_else(|_| doc.get_str("roomType"))
        .unwrap_or("generic");
    let measure_count = doc
        .get_i64("measureCount")
        .or_else(|_| doc.get_i32("measureCount").map(i64::from))
        .unwrap_or(0);
    let (sp_count, sp_val) = if let Some(b) = doc.get("surveyProjects") {
        let parsed = bson::from_bson::<Value>(b.clone()).unwrap_or_else(|_| json!([]));
        let count = doc
            .get_i64("surveyProjectCount")
            .or_else(|_| doc.get_i32("surveyProjectCount").map(i64::from))
            .unwrap_or_else(|_| {
                parsed
                    .as_array()
                    .map(|arr| {
                        arr.iter()
                            .filter(|p| {
                                p.get("status").and_then(Value::as_str) != Some("not_started")
                                    && p.get("archived").and_then(Value::as_bool) != Some(true)
                            })
                            .count() as i64
                    })
                    .unwrap_or(0)
            });
        (count, parsed)
    } else if let Ok(body_doc) = doc.get_document("body") {
        let body_val = bson::from_bson::<Value>(Bson::Document(body_doc.clone()))
            .ok()
            .and_then(|v| hydrate_session(&v).ok());
        if let Some(ref hyd) = body_val {
            let derived = entry_from_session(hyd);
            (
                derived
                    .get("surveyProjectCount")
                    .and_then(Value::as_i64)
                    .unwrap_or(0),
                derived
                    .get("surveyProjects")
                    .cloned()
                    .unwrap_or_else(|| json!([])),
            )
        } else {
            (0, json!([]))
        }
    } else {
        (0, json!([]))
    };
    let has_photo = doc.get_bool("hasPhoto").unwrap_or(false);
    let server_rev = doc
        .get_i64("serverRevision")
        .or_else(|_| doc.get_i32("serverRevision").map(i64::from))
        .unwrap_or(0);

    let location_kind = match doc.get_str("locationKind").ok() {
        Some("work") => "work",
        _ => "room",
    };
    let room_archived = doc.get_bool("archived").unwrap_or(false);

    let mut out = Map::new();
    out.insert("id".into(), json!(id));
    out.insert("title".into(), json!(title));
    out.insert("profileId".into(), json!(profile_id));
    out.insert("locationKind".into(), json!(location_kind));
    out.insert("archived".into(), json!(room_archived));
    out.insert("updatedAt".into(), json!(updated_iso));
    out.insert("stage".into(), json!(stage));
    out.insert("measureCount".into(), json!(measure_count));
    out.insert("surveyProjectCount".into(), json!(sp_count));
    out.insert("surveyProjects".into(), sp_val);
    out.insert("hasPhoto".into(), json!(has_photo));
    out.insert("serverRevision".into(), json!(server_rev));

    if let Ok(pid) = doc.get_str("projectId") {
        if !pid.is_empty() {
            out.insert("projectId".into(), json!(pid));
            out.insert(
                "projectName".into(),
                json!(doc.get_str("projectName").unwrap_or(pid)),
            );
        }
    }
    Value::Object(out)
}

pub fn project_doc_from_sessions(
    project_id: &str,
    project_name: &str,
    docs: &[Document],
) -> Document {
    let mut matching: Vec<&Document> = docs
        .iter()
        .filter(|d| d.get_str("projectId").ok() == Some(project_id))
        .collect();
    matching.sort_by(|a, b| {
        let tb = b
            .get_datetime("updatedAt")
            .map(|d| d.timestamp_millis())
            .unwrap_or(0);
        let ta = a
            .get_datetime("updatedAt")
            .map(|d| d.timestamp_millis())
            .unwrap_or(0);
        tb.cmp(&ta)
    });

    let total_matching = matching.len();
    let rooms: Vec<Document> = matching
        .iter()
        .take(2000)
        .map(|d| {
            let upd = d
                .get_datetime("updatedAt")
                .copied()
                .unwrap_or_else(|_| BsonDateTime::now());
            let mc = d
                .get_i64("measureCount")
                .or_else(|_| d.get_i32("measureCount").map(i64::from))
                .unwrap_or(0);
            doc! {
                "sessionId": d.get_str("_id").unwrap_or(""),
                "title": d.get_str("title").unwrap_or(""),
                "roomName": d.get_str("roomName").unwrap_or(""),
                "stage": d.get_str("stage").unwrap_or("intake"),
                "updatedAt": upd,
                "measureCount": mc,
                "hasPhoto": d.get_bool("hasPhoto").unwrap_or(false),
            }
        })
        .collect();

    let latest = rooms
        .first()
        .and_then(|r| r.get_datetime("updatedAt").ok().copied())
        .unwrap_or_else(BsonDateTime::now);
    let oldest = matching
        .iter()
        .filter_map(|d| d.get_datetime("createdAt").ok().copied())
        .min_by_key(|dt| dt.timestamp_millis())
        .unwrap_or_else(BsonDateTime::now);

    let name_clean: String = project_name.trim().chars().take(120).collect();
    let final_name = if name_clean.is_empty() {
        project_id.to_string()
    } else {
        name_clean
    };

    doc! {
        "_id": project_id,
        "name": final_name,
        "roomCount": total_matching.min(2000) as i32,
        "totalRoomCount": total_matching as i32,
        "rooms": rooms,
        "updatedAt": latest,
        "createdAt": oldest,
    }
}

pub fn split_measurement_media_chunks(
    base_doc_id: &str,
    session_id: &str,
    asset_id: &str,
    bytes: &[u8],
) -> Vec<Document> {
    let mut chunks = Vec::new();
    for (seq, slice) in bytes.chunks(MEDIA_CHUNK_BYTES).enumerate() {
        chunks.push(doc! {
            "_id": format!("{base_doc_id}:{seq}"),
            "sessionId": session_id,
            "assetId": asset_id,
            "seq": seq as i32,
            "payload": Binary {
                subtype: BinarySubtype::Generic,
                bytes: slice.to_vec(),
            },
        });
    }
    chunks
}

pub fn join_measurement_media_chunks(
    row: &Document,
    mut chunks: Vec<Document>,
) -> Result<String, AppError> {
    if row.get_str("storage").ok() != Some("chunks-v1") {
        return row
            .get_str("dataUrl")
            .map(str::to_string)
            .map_err(|_| AppError::service_unavailable("Mídia inválida no Atlas."));
    }
    let expected_count = row
        .get_i64("chunkCount")
        .or_else(|_| row.get_i32("chunkCount").map(i64::from))
        .unwrap_or(0) as usize;
    let sid = row.get_str("sessionId").unwrap_or("");
    let aid = row.get_str("assetId").unwrap_or("");

    chunks.sort_by_key(|c| {
        c.get_i32("seq")
            .map(i64::from)
            .or_else(|_| c.get_i64("seq"))
            .unwrap_or(-1)
    });

    if chunks.len() != expected_count {
        return Err(AppError::service_unavailable(
            "Imagem incompleta no Atlas. Tente sincronizar novamente.",
        ));
    }

    let mut out_bytes = Vec::new();
    for (idx, c) in chunks.iter().enumerate() {
        let seq = c
            .get_i32("seq")
            .map(i64::from)
            .or_else(|_| c.get_i64("seq"))
            .unwrap_or(-1);
        if seq != idx as i64
            || c.get_str("sessionId").ok() != Some(sid)
            || c.get_str("assetId").ok() != Some(aid)
        {
            return Err(AppError::service_unavailable(
                "Imagem incompleta no Atlas. Tente sincronizar novamente.",
            ));
        }
        let Some(Bson::Binary(bin)) = c.get("payload") else {
            return Err(AppError::service_unavailable(
                "Chunk binário ausente no Atlas.",
            ));
        };
        out_bytes.extend_from_slice(&bin.bytes);
    }

    let expected_len = row
        .get_i64("byteLength")
        .or_else(|_| row.get_i32("byteLength").map(i64::from))
        .unwrap_or(0) as usize;
    let expected_sha = row.get_str("sha256").unwrap_or("");
    if out_bytes.len() != expected_len || sha256_hex(&out_bytes) != expected_sha {
        return Err(AppError::service_unavailable(
            "Imagem corrompida no Atlas: hash divergente.",
        ));
    }
    let ct = row
        .get_str("contentType")
        .unwrap_or("application/octet-stream");
    Ok(format!("data:{ct};base64,{}", B64_STD.encode(&out_bytes)))
}

/// AF-17: Reassembles and validates a measurement asset from MongoDB `media` + `mediaChunks`
/// without cloning the ~21.3 MiB base64 `dataUrl` or re-decoding base64 back into raw bytes.
pub fn join_and_verify_measurement_media_asset(
    session_id: &str,
    asset_id: &str,
    row: &Document,
    mut chunks: Vec<Document>,
) -> Result<(Value, String), AppError> {
    if !is_safe_session_id(session_id) || !is_photo_id(asset_id) {
        return Err(AppError::bad_request("Identidade do asset inválida."));
    }
    let asset_raw: Value = row
        .get("asset")
        .and_then(|b| bson::from_bson(b.clone()).ok())
        .ok_or_else(|| AppError::service_unavailable("Metadados de asset ausentes."))?;
    if asset_raw.get("id").and_then(Value::as_str) != Some(asset_id) {
        return Err(AppError::bad_request("Identidade do asset inválida."));
    }

    if row.get_str("storage").ok() != Some("chunks-v1") {
        let durl = join_measurement_media_chunks(row, chunks)?;
        let mut check_body = asset_raw.as_object().cloned().unwrap_or_default();
        check_body.insert("dataUrl".into(), Value::String(durl));
        let verified =
            validate_measurement_asset_upload(session_id, asset_id, &Value::Object(check_body))?;
        let sha = verified.sha256;
        let mut asset_out = verified.asset;
        if let Some(aobj) = asset_out.as_object_mut() {
            aobj.insert("dataUrl".into(), Value::String(verified.data_url));
        }
        return Ok((asset_out, sha));
    }

    let mut asset_out = normalize_measurement_asset(&asset_raw)?;
    let expected_sha = asset_out["sha256"].as_str().unwrap_or("").to_string();
    let expected_mime = asset_out["mime"].as_str().unwrap_or("").to_string();
    let expected_len = asset_out["byteLength"].as_u64().unwrap_or(0) as usize;
    let expected_w = asset_out["width"].as_u64().unwrap_or(0) as u32;
    let expected_h = asset_out["height"].as_u64().unwrap_or(0) as u32;

    let expected_count = row
        .get_i64("chunkCount")
        .or_else(|_| row.get_i32("chunkCount").map(i64::from))
        .unwrap_or(0) as usize;
    let sid = row.get_str("sessionId").unwrap_or("");
    let aid = row.get_str("assetId").unwrap_or("");

    chunks.sort_by_key(|c| {
        c.get_i32("seq")
            .map(i64::from)
            .or_else(|_| c.get_i64("seq"))
            .unwrap_or(-1)
    });
    if chunks.len() != expected_count {
        return Err(AppError::service_unavailable(
            "Imagem incompleta no Atlas. Tente sincronizar novamente.",
        ));
    }

    let mut out_bytes = Vec::with_capacity(expected_len);
    for (idx, c) in chunks.iter().enumerate() {
        let seq = c
            .get_i32("seq")
            .map(i64::from)
            .or_else(|_| c.get_i64("seq"))
            .unwrap_or(-1);
        if seq != idx as i64
            || c.get_str("sessionId").ok() != Some(sid)
            || c.get_str("assetId").ok() != Some(aid)
        {
            return Err(AppError::service_unavailable(
                "Imagem incompleta no Atlas. Tente sincronizar novamente.",
            ));
        }
        let Some(Bson::Binary(bin)) = c.get("payload") else {
            return Err(AppError::service_unavailable(
                "Chunk binário ausente no Atlas.",
            ));
        };
        out_bytes.extend_from_slice(&bin.bytes);
    }
    drop(chunks);

    let row_len = row
        .get_i64("byteLength")
        .or_else(|_| row.get_i32("byteLength").map(i64::from))
        .unwrap_or(0) as usize;
    let row_sha = row.get_str("sha256").unwrap_or("");
    let ct = row
        .get_str("contentType")
        .unwrap_or("application/octet-stream");
    if out_bytes.len() != row_len
        || out_bytes.len() != expected_len
        || row_sha != expected_sha
        || ct != expected_mime
        || sha256_hex(&out_bytes) != expected_sha
    {
        return Err(AppError::service_unavailable(
            "Imagem corrompida no Atlas: hash divergente.",
        ));
    }
    let (w, h) = raster_dimensions(&out_bytes, &expected_mime)?;
    if w != expected_w || h != expected_h {
        return Err(AppError::bad_request(
            "Hash ou metadados do asset divergentes.",
        ));
    }

    let durl = format!("data:{expected_mime};base64,{}", B64_STD.encode(&out_bytes));
    drop(out_bytes);
    if let Some(aobj) = asset_out.as_object_mut() {
        aobj.insert("dataUrl".into(), Value::String(durl));
    }
    Ok((asset_out, expected_sha))
}

pub fn snapshot_to_mongo_doc(snap: &Value) -> Option<Document> {
    let obj = snap.as_object()?;
    let id = obj.get("id").and_then(Value::as_str)?.trim();
    let session_id = obj.get("sessionId").and_then(Value::as_str)?.trim();
    if !is_safe_session_id(id) || !is_safe_session_id(session_id) {
        return None;
    }
    let raw_sess = obj.get("session")?;
    if raw_sess.get("id").and_then(Value::as_str) != Some(session_id) {
        return None;
    }
    let hydrated = hydrate_session(raw_sess).ok()?;
    let lean = lean_mirror_session(&hydrated);
    let saved_at = BsonDateTime::from_chrono(parse_rfc3339_or_now(obj.get("savedAt")));
    let title: String = obj
        .get("title")
        .and_then(Value::as_str)
        .unwrap_or("")
        .chars()
        .take(120)
        .collect();
    let reason: String = obj
        .get("reason")
        .and_then(Value::as_str)
        .unwrap_or("manual")
        .chars()
        .take(80)
        .collect();
    let desc: String = obj
        .get("description")
        .and_then(Value::as_str)
        .unwrap_or("")
        .chars()
        .take(200)
        .collect();
    let mc = count_filled_measures(lean.get("measures")) as i64;
    let sess_bson = bson::to_bson(&lean).ok()?;

    Some(doc! {
        "_id": id,
        "sessionId": session_id,
        "savedAt": saved_at,
        "title": title,
        "reason": reason,
        "description": desc,
        "measureCount": mc,
        "session": sess_bson,
    })
}

pub fn snapshot_from_mongo_doc(doc: &Document) -> Option<Value> {
    if let Ok(del) = doc.get_document("deletedSnapshot") {
        let ver = del
            .get_i32("version")
            .map(i64::from)
            .or_else(|_| del.get_i64("version"))
            .unwrap_or(0);
        if ver == 1 {
            return None;
        }
    }
    let id = doc.get_str("_id").ok()?;
    let session_id = doc.get_str("sessionId").ok()?;
    let saved_iso = doc
        .get_datetime("savedAt")
        .map(|d| dt_rfc3339_millis_z(d.to_chrono()))
        .unwrap_or_else(|_| now_rfc3339_millis_z());
    let sess_val: Value = bson::from_bson(doc.get("session")?.clone()).ok()?;
    let hydrated = hydrate_session(&sess_val).ok()?;
    let lean = lean_mirror_session(&hydrated);

    Some(json!({
        "id": id,
        "sessionId": session_id,
        "savedAt": saved_iso,
        "title": doc.get_str("title").unwrap_or(""),
        "reason": doc.get_str("reason").unwrap_or("manual"),
        "description": doc.get_str("description").unwrap_or(""),
        "measureCount": count_filled_measures(lean.get("measures")),
        "session": lean,
    }))
}

pub fn collection_validator_json(name: &str) -> Value {
    let pat = "^[A-Za-z0-9._-]{6,80}$";
    let max_safe = 9007199254740991_i64;
    let nonneg_int = json!({
        "bsonType": ["int", "long", "double"],
        "minimum": 0,
        "maximum": max_safe,
        "multipleOf": 1
    });
    let signed_int = json!({
        "bsonType": ["int", "long", "double"],
        "minimum": -max_safe,
        "maximum": max_safe,
        "multipleOf": 1
    });
    let survey_project_schema = json!({
        "bsonType": "array",
        "items": {
            "bsonType": "object",
            "required": ["id", "name", "kind", "archived"],
            "properties": {
                "id": { "bsonType": "string", "pattern": "^[a-zA-Z0-9_-]{1,100}$" },
                "name": { "bsonType": "string", "maxLength": 160 },
                "kind": { "enum": ["room", "niche", "wall", "sink", "curtain", "blind"] },
                "archived": { "bsonType": "bool" },
                "status": { "enum": ["not_started", "started", "in_progress", "completed"] },
                "startedAt": { "bsonType": "string", "maxLength": 40 },
                "completedAt": { "bsonType": "string", "maxLength": 40 },
                "statusUpdatedAt": { "bsonType": "string", "maxLength": 40 },
                "completionSignature": { "bsonType": "string", "maxLength": 80 },
                "ceiling": { "enum": ["unknown", "none", "lining", "recess", "planned"] },
                "mounting": { "enum": ["unknown", "inside", "outside", "ceiling"] },
                "electricalCount": nonneg_int.clone(),
                "obstacleCount": nonneg_int.clone(),
                "openingCount": nonneg_int.clone(),
                "intervention": { "bsonType": ["object", "null"] },
                "installationVerified": { "bsonType": "bool" },
                "docRevisionState": { "bsonType": ["object", "null"] }
            }
        }
    });
    let mm_rule = json!({
        "bsonType": ["int", "long", "double", "null"],
        "multipleOf": 0.1,
        "minimum": -max_safe,
        "maximum": max_safe
    });

    match name {
        "mediaChunks" => json!({
            "$jsonSchema": {
                "bsonType": "object",
                "required": ["_id", "sessionId", "assetId", "seq", "payload"],
                "properties": {
                    "_id": { "bsonType": "string" },
                    "sessionId": { "bsonType": "string", "pattern": pat },
                    "assetId": { "bsonType": "string" },
                    "seq": { "bsonType": ["int", "long", "double"], "minimum": 0, "maximum": 3, "multipleOf": 1 },
                    "payload": { "bsonType": "binData" }
                }
            }
        }),
        "sessionMutationGuards" => json!({
            "$jsonSchema": {
                "bsonType": "object",
                "required": ["_id", "nonce", "updatedAt"],
                "properties": {
                    "_id": { "bsonType": "string", "pattern": pat },
                    "nonce": { "bsonType": "string" },
                    "updatedAt": { "bsonType": "date" }
                }
            }
        }),
        "sessionTombstones" => json!({
            "$jsonSchema": {
                "bsonType": "object",
                "required": ["_id", "deletedAt", "deletionRevision", "operationId"],
                "properties": {
                    "_id": { "bsonType": "string", "pattern": pat },
                    "deletedAt": { "bsonType": "date" },
                    "deletionRevision": nonneg_int,
                    "operationId": { "bsonType": "string" }
                }
            }
        }),
        "measurementPhotoJobs" => json!({
            "$jsonSchema": {
                "bsonType": "object",
                "required": ["sessionId", "requestId", "state", "updatedAt"],
                "properties": {
                    "sessionId": { "bsonType": "string", "pattern": pat },
                    "requestId": { "bsonType": "string" },
                    "state": { "enum": ["queued", "sending", "ready", "acknowledged", "failed", "cancelled", "outcome_unknown", "expired"] },
                    "updatedAt": { "bsonType": "date" }
                }
            }
        }),
        "projects" => json!({
            "$jsonSchema": {
                "bsonType": "object",
                "required": ["_id", "name", "roomCount", "rooms", "updatedAt", "createdAt"],
                "properties": {
                    "_id": { "bsonType": "string", "pattern": pat },
                    "name": { "bsonType": "string", "maxLength": 120 },
                    "roomCount": { "bsonType": ["int", "long", "double"], "minimum": 0, "maximum": 2000, "multipleOf": 1 },
                    "totalRoomCount": nonneg_int,
                    "rooms": {
                        "bsonType": "array",
                        "maxItems": 2000,
                        "items": {
                            "bsonType": "object",
                            "required": ["sessionId"],
                            "properties": {
                                "sessionId": { "bsonType": "string", "pattern": pat },
                                "title": { "bsonType": "string", "maxLength": 160 },
                                "roomName": { "bsonType": "string", "maxLength": 80 },
                                "stage": { "enum": ["intake", "guided_measure", "review"] },
                                "updatedAt": { "bsonType": "date" },
                                "measureCount": nonneg_int,
                                "hasPhoto": { "bsonType": "bool" }
                            }
                        }
                    },
                    "updatedAt": { "bsonType": "date" },
                    "createdAt": { "bsonType": "date" }
                }
            }
        }),
        "sessions" => {
            let survey_points_schema = json!({
                "bsonType": "object",
                "additionalProperties": {
                    "bsonType": "object",
                    "required": ["id", "wallId", "x", "y", "z", "source", "accepted", "version"],
                    "properties": {
                        "x": signed_int,
                        "y": signed_int,
                        "z": signed_int,
                        "source": { "enum": ["photo"] },
                        "accepted": { "enum": [false] }
                    }
                }
            });
            let photo_overlays_schema = json!({
                "bsonType": "object",
                "additionalProperties": {
                    "bsonType": "object",
                    "required": ["id", "width", "height", "view", "annotations", "version"],
                    "properties": {
                        "id": { "bsonType": "string" },
                        "width": { "bsonType": ["int", "long", "double"], "minimum": 1, "maximum": 32000, "multipleOf": 1 },
                        "height": { "bsonType": ["int", "long", "double"], "minimum": 1, "maximum": 32000, "multipleOf": 1 },
                        "wallId": { "bsonType": ["string", "null"] },
                        "view": { "bsonType": "object" },
                        "calibration": { "bsonType": ["object", "null"] },
                        "annotations": { "bsonType": "object" },
                        "version": { "bsonType": "object" }
                    }
                }
            });
            let measures_schema = json!({
                "bsonType": "object",
                "additionalProperties": {
                    "bsonType": "object",
                    "properties": {
                        "asBuiltMm": mm_rule,
                        "safeMm": mm_rule,
                        "finalMm": mm_rule,
                        "designMm": mm_rule
                    }
                }
            });
            let body_schema = json!({
                "bsonType": "object",
                "properties": {
                    "guideViewMode": { "enum": ["wizard", "list", "pro"] },
                    "locationKind": { "enum": ["room", "work"] },
                    "activeProjectId": { "bsonType": "string" },
                    "surveyProjects": survey_project_schema,
                    "finishedFloorStatus": { "enum": ["existing", "pending", ""] },
                    "workCondition": {
                        "bsonType": "object",
                        "properties": { "floor": { "enum": ["subfloor", "finished", "mixed", ""] } }
                    },
                    "widePhotos": { "bsonType": "array", "maxItems": 5 },
                    "surveyPoints": survey_points_schema,
                    "finishedFloorThicknessMm": {
                        "bsonType": ["int", "long", "double", "null"],
                        "minimum": 0,
                        "maximum": max_safe,
                        "multipleOf": 1
                    },
                    "photoOverlays": photo_overlays_schema,
                    "measures": measures_schema
                }
            });
            json!({
                "$jsonSchema": {
                    "bsonType": "object",
                    "required": ["_id", "stage", "schemaVersion", "body", "updatedAt", "createdAt"],
                    "properties": {
                        "_id": { "bsonType": "string", "pattern": pat },
                        "projectId": { "bsonType": ["string", "null"], "pattern": pat },
                        "projectName": { "bsonType": "string", "maxLength": 120 },
                        "title": { "bsonType": "string", "maxLength": 160 },
                        "roomName": { "bsonType": "string", "maxLength": 80 },
                        "roomType": { "bsonType": "string" },
                        "profileId": { "bsonType": "string" },
                        "stage": { "enum": ["intake", "guided_measure", "review"] },
                        "schemaVersion": { "bsonType": ["int", "long", "double"], "minimum": 1, "maximum": max_safe, "multipleOf": 1 },
                        "serverRevision": nonneg_int,
                        "measureCount": nonneg_int,
                        "hasPhoto": { "bsonType": "bool" },
                        "guideViewMode": { "enum": ["wizard", "list", "pro"] },
                        "locationKind": { "enum": ["room", "work"] },
                        "archived": { "bsonType": "bool" },
                        "surveyProjectCount": nonneg_int,
                        "surveyProjects": survey_project_schema,
                        "surveyType": { "enum": ["preliminary", "check", "final", "", null] },
                        "surveyRevision": { "bsonType": ["int", "long", "double"], "minimum": 1, "maximum": max_safe, "multipleOf": 1 },
                        "body": body_schema,
                        "updatedAt": { "bsonType": "date" },
                        "createdAt": { "bsonType": "date" }
                    }
                }
            })
        }
        "media" => json!({
            "$jsonSchema": {
                "bsonType": "object",
                "required": ["_id", "sessionId", "kind", "dataUrl"],
                "properties": {
                    "_id": { "bsonType": "string", "maxLength": 80 },
                    "sessionId": { "bsonType": "string", "pattern": pat },
                    "kind": { "enum": ["wide", "clarified", "attachment", "legacyWide", "measurementOriginal", "measurementImagine"] },
                    "stepId": { "bsonType": ["string", "null"] },
                    "fileName": { "bsonType": "string" },
                    "contentType": { "bsonType": "string" },
                    "byteLength": nonneg_int,
                    "dataUrl": { "bsonType": "string" },
                    "addedAt": { "bsonType": "date" },
                    "sourceIndex": {
                        "bsonType": ["int", "long", "double", "null"],
                        "minimum": 0,
                        "maximum": max_safe,
                        "multipleOf": 1
                    }
                }
            }
        }),
        "snapshots" => json!({
            "$jsonSchema": {
                "bsonType": "object",
                "required": ["_id", "sessionId", "savedAt", "session"],
                "properties": {
                    "_id": { "bsonType": "string", "pattern": pat },
                    "sessionId": { "bsonType": "string", "pattern": pat },
                    "savedAt": { "bsonType": "date" },
                    "title": { "bsonType": "string" },
                    "reason": { "bsonType": "string" },
                    "description": { "bsonType": "string" },
                    "measureCount": nonneg_int,
                    "session": { "bsonType": "object" }
                }
            }
        }),
        _ => json!({
            "$jsonSchema": {
                "bsonType": "object",
                "required": ["_id", "items", "updatedAt"],
                "properties": {
                    "_id": { "bsonType": "string", "pattern": pat },
                    "items": { "bsonType": "array" },
                    "updatedAt": { "bsonType": "date" }
                }
            }
        }),
    }
}

pub fn collection_validator(name: &str) -> Document {
    bson::to_document(&collection_validator_json(name)).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;
    use std::process::Command;

    fn canonicalize_for_parity(val: &Value) -> Value {
        match val {
            Value::Array(arr) => Value::Array(arr.iter().map(canonicalize_for_parity).collect()),
            Value::Object(map) => {
                let mut sorted = BTreeMap::new();
                for (k, v) in map {
                    sorted.insert(k.clone(), canonicalize_for_parity(v));
                }
                let mut out = Map::new();
                for (k, v) in sorted {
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

    #[test]
    fn ddl7_validators_include_strict_body_signed_survey_points_and_design_mm() {
        for &name in ALL_COLLECTIONS {
            let v = collection_validator_json(name);
            assert!(
                v.get("$jsonSchema").is_some(),
                "missing $jsonSchema for {name}"
            );
            let doc = collection_validator(name);
            assert!(doc.contains_key("$jsonSchema"));
        }
        let sessions = &collection_validator_json("sessions")["$jsonSchema"]["properties"];
        let pts = &sessions["body"]["properties"]["surveyPoints"]["additionalProperties"]
            ["properties"]["x"];
        assert_eq!(pts["minimum"], -9007199254740991_i64);
        assert_eq!(pts["maximum"], 9007199254740991_i64);

        let design_mm = &sessions["body"]["properties"]["measures"]["additionalProperties"]
            ["properties"]["designMm"];
        assert_eq!(design_mm["multipleOf"], 0.1);
    }

    #[test]
    fn ddl7_validators_match_node_ensure_mongo_one_to_one() {
        let repo_root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .expect("workspace root");
        let output = Command::new("node")
            .current_dir(repo_root)
            .args([
                "--input-type=module",
                "-e",
                "import { register } from 'node:module'; register('data:text/javascript,' + encodeURIComponent('export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (s === \"mongodb\") return { shortCircuit: true, url: \"data:text/javascript,export class MongoClient {} export class Binary {} export const BSON = { calculateObjectSize: () => 0 }; export default {};\" }; throw e; } }')); const { VALIDATORS, MONGO_SCHEMA_REVISION } = await import('./scripts/ensure-mongo.mjs'); console.log(JSON.stringify({ rev: MONGO_SCHEMA_REVISION, validators: VALIDATORS }));",
            ])
            .output()
            .expect("node must be available to verify DDL v7 parity");
        assert!(
            output.status.success(),
            "node ensure-mongo import failed: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        let parsed: Value = serde_json::from_slice(&output.stdout).expect("valid JSON from node");
        assert_eq!(parsed["rev"], MONGO_SCHEMA_REVISION);

        let node_validators = parsed["validators"].as_object().expect("VALIDATORS object");
        assert_eq!(node_validators.len(), ALL_COLLECTIONS.len());
        for &name in ALL_COLLECTIONS {
            let node_val = node_validators
                .get(name)
                .unwrap_or_else(|| panic!("Node VALIDATORS missing {name}"));
            let rust_val = collection_validator_json(name);
            assert_eq!(
                canonicalize_for_parity(&rust_val),
                canonicalize_for_parity(node_val),
                "DDL v7 validator drift detected between Rust and Node for collection `{name}`"
            );
        }
    }

    #[test]
    fn split_and_join_session_roundtrips_bson_signed_points_projects_and_legacy_wide() {
        let tiny_png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
        let raw = json!({
            "id": "sess_roundtrip_01",
            "roomName": "Cozinha Gourmet",
            "roomType": "kitchen",
            "stage": "guided_measure",
            "locationKind": "work",
            "widePhotos": [{
                "id": "wide_01",
                "fileName": "panoramica.png",
                "dataUrl": tiny_png,
                "addedAt": "2026-11-22T12:00:00.000Z"
            }],
            "surveyProjects": [{
                "id": "proj_niche_1",
                "name": "Nicho Pia",
                "kind": "niche",
                "archived": false,
                "status": "not_started",
                "startedAt": null,
                "completedAt": null
            }],
            "surveyPoints": {
                "pt_neg": {
                    "id": "pt_neg",
                    "wallId": "wall_1",
                    "x": -25,
                    "y": 0,
                    "z": 1200,
                    "source": "photo",
                    "accepted": false,
                    "version": { "v": 1 }
                }
            },
            "measures": {
                "wall_1_length": {
                    "asBuiltMm": 3450,
                    "designMm": 3400.5,
                    "status": "ok",
                    "attachments": [{
                        "id": "att_01",
                        "fileName": "detalhe.png",
                        "dataUrl": tiny_png
                    }]
                }
            }
        });

        let meta = json!({
            "projectId": "obra_apt_402",
            "projectName": "Apto 402",
            "title": "Apto 402 — Cozinha"
        });
        let split = split_session_for_mongo(&raw, Some(&meta)).unwrap();
        assert_eq!(split.media_docs.len(), 2);

        // Ensure null timestamps are omitted in surveyProjects so MongoDB DDL v7 string schema accepts it
        let sp_arr = split
            .session_doc
            .get_array("surveyProjects")
            .expect("surveyProjects array");
        let sp0 = sp_arr[0].as_document().expect("survey project doc");
        assert!(!sp0.contains_key("startedAt"));
        assert!(!sp0.contains_key("completedAt"));

        // Verify full BSON binary serialization & deserialization
        let encoded = bson::to_vec(&split.session_doc).unwrap();
        let decoded_doc: Document = bson::from_slice(&encoded).unwrap();
        let joined = join_session_from_mongo(&decoded_doc, &split.media_docs).unwrap();
        assert_eq!(joined["id"], "sess_roundtrip_01");
        assert_eq!(joined["workId"], "obra_apt_402");
        assert_eq!(joined["workName"], "Apto 402");
        assert_eq!(joined["widePhotos"][0]["dataUrl"], tiny_png);
        assert_eq!(
            joined["measures"]["wall_1_length"]["attachments"][0]["dataUrl"],
            tiny_png
        );
        assert_eq!(joined["surveyPoints"]["pt_neg"]["x"], -25);

        // BUG-08 regression: legacyWide separated document restores widePhotoDataUrl -> widePhotos[0]
        let legacy_raw = json!({
            "id": "sess_legacy_wide",
            "roomName": "Sala Antiga",
            "widePhotos": [],
            "widePhotoDataUrl": "",
            "widePhotoName": "sala-antiga.png"
        });
        let legacy_split = split_session_for_mongo(&legacy_raw, None).unwrap();
        let legacy_media_id = media_doc_id("sess_legacy_wide", "legacyWide", "legacy");
        assert!(legacy_split.referenced_media_ids.contains(&legacy_media_id));
        let legacy_media_doc = doc! {
            "_id": legacy_media_id,
            "sessionId": "sess_legacy_wide",
            "kind": "legacyWide",
            "fileName": "sala-antiga.png",
            "contentType": "image/png",
            "byteLength": 68_i64,
            "dataUrl": tiny_png,
            "addedAt": BsonDateTime::now(),
        };
        let legacy_joined =
            join_session_from_mongo(&legacy_split.session_doc, &[legacy_media_doc]).unwrap();
        assert_eq!(legacy_joined["widePhotos"][0]["dataUrl"], tiny_png);
    }

    #[test]
    fn measurement_media_chunks_roundtrip_multi_chunk_and_reject_tampering() {
        let payload: Vec<u8> = (0..(MEDIA_CHUNK_BYTES + 256_000))
            .map(|i| (i % 251) as u8)
            .collect();
        let sha = sha256_hex(&payload);
        let base_id = media_doc_id("sess_chunk_01", "measurementOriginal", "ma_big:01");
        let chunks =
            split_measurement_media_chunks(&base_id, "sess_chunk_01", "ma_big:01", &payload);
        assert_eq!(chunks.len(), 2);

        let row = doc! {
            "_id": &base_id,
            "sessionId": "sess_chunk_01",
            "assetId": "ma_big:01",
            "storage": "chunks-v1",
            "chunkCount": 2_i32,
            "byteLength": payload.len() as i64,
            "sha256": &sha,
            "contentType": "image/jpeg",
        };
        // Out-of-order chunks should still sort by seq and reassemble cleanly
        let reversed = vec![chunks[1].clone(), chunks[0].clone()];
        let durl = join_measurement_media_chunks(&row, reversed).unwrap();
        assert!(durl.starts_with("data:image/jpeg;base64,"));
        let b64_part = durl.split_once(',').unwrap().1;
        let decoded = B64_STD.decode(b64_part).unwrap();
        assert_eq!(decoded, payload);

        // Missing chunk rejected
        assert!(join_measurement_media_chunks(&row, vec![chunks[0].clone()]).is_err());

        // Tampered byte rejected by SHA-256 check
        let mut tampered_chunks = chunks;
        if let Some(Bson::Binary(bin)) = tampered_chunks[1].get_mut("payload") {
            bin.bytes[0] ^= 0xFF;
        }
        assert!(join_measurement_media_chunks(&row, tampered_chunks).is_err());
    }
}
