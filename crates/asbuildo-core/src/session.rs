use crate::{
    geometry::round_tenth_mm,
    is_forbidden_key,
    measure_ids::{migrate_measure_ids, resolve_canonical_measure_id},
    media::{is_local_media_ref, is_stored_image_payload, raster_content_hash, stable_photo_json},
    profiles::{create_survey_scope, normalize_survey_scope},
    DomainError, MAX_STEP_ATTACHMENTS, MAX_WIDE_PHOTOS, SESSION_SCHEMA_VERSION,
};
use chrono::{DateTime, Utc};
use regex::Regex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashSet};
use std::sync::OnceLock;

pub const SESSION_FILE_FORMAT: &str = "asbuildo-session-v1";
pub const SESSION_NOTE: &str = "Arquivo de sessão Asbuildo. Importe no app (Abrir arquivo de sessão) para continuar o levantamento. Não é o relatório CAD/BIM — é o estado completo da sessão.";

pub fn is_safe_session_id(id: &str) -> bool {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^[A-Za-z0-9._-]{6,80}$").unwrap())
        .is_match(id)
}

pub fn clamp_survey_text(raw: Option<&Value>, max_chars: usize) -> String {
    raw.and_then(Value::as_str)
        .map(|s| s.trim().chars().take(max_chars).collect())
        .unwrap_or_default()
}

pub fn clean_object_deep(val: &Value, depth: usize) -> Value {
    if depth > 64 {
        return val.clone();
    }
    match val {
        Value::Array(items) => Value::Array(
            items
                .iter()
                .map(|v| clean_object_deep(v, depth + 1))
                .collect(),
        ),
        Value::Object(map) => {
            let mut out = Map::new();
            for (k, v) in map {
                if !is_forbidden_key(k) {
                    out.insert(k.clone(), clean_object_deep(v, depth + 1));
                }
            }
            Value::Object(out)
        }
        _ => val.clone(),
    }
}

pub fn strip_embedded_media(val: &Value, depth: usize) -> Value {
    if depth > 64 {
        return Value::Null;
    }
    match val {
        Value::String(s) => {
            let t = s.trim();
            if (t.len() >= 11 && t.as_bytes()[..11].eq_ignore_ascii_case(b"data:image/"))
                || is_local_media_ref(s)
            {
                Value::String(String::new())
            } else {
                Value::String(s.clone())
            }
        }
        Value::Array(items) => Value::Array(
            items
                .iter()
                .map(|v| strip_embedded_media(v, depth + 1))
                .collect(),
        ),
        Value::Object(map) => {
            let mut out = Map::new();
            for (k, v) in map {
                if !is_forbidden_key(k) {
                    out.insert(k.clone(), strip_embedded_media(v, depth + 1));
                }
            }
            Value::Object(out)
        }
        _ => val.clone(),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeletedMediaItem {
    pub kind: String,
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub step_id: Option<String>,
}

pub fn normalize_deleted_media(raw: Option<&Value>) -> Vec<DeletedMediaItem> {
    let Some(arr) = raw.and_then(Value::as_array) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for item in arr {
        let Some(obj) = item.as_object() else {
            continue;
        };
        let Some(kind) = obj.get("kind").and_then(Value::as_str) else {
            continue;
        };
        if !matches!(
            kind,
            "wide"
                | "clarified"
                | "attachment"
                | "legacyWide"
                | "measurementOriginal"
                | "measurementImagine"
        ) {
            continue;
        }
        let Some(id) = obj
            .get("id")
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty() && s.len() <= 500)
        else {
            continue;
        };
        if kind == "legacyWide" && id != "wide_legacy" {
            continue;
        }
        let step_id = if kind == "attachment" {
            let Some(st) = obj
                .get("stepId")
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty() && s.len() <= 500)
            else {
                continue;
            };
            Some(resolve_canonical_measure_id(st).to_string())
        } else {
            None
        };
        let key = format!("{kind}::{id}::{}", step_id.as_deref().unwrap_or(""));
        if seen.insert(key) {
            out.push(DeletedMediaItem {
                kind: kind.to_string(),
                id: id.to_string(),
                step_id,
            });
        }
    }
    out
}

pub fn apply_deleted_media(session: &Value, extra_deleted: &[DeletedMediaItem]) -> Value {
    let Some(mut obj) = session.as_object().cloned() else {
        return session.clone();
    };
    let mut combined = normalize_deleted_media(obj.get("mediaTombstones"));
    let mut seen: HashSet<String> = combined
        .iter()
        .map(|d| {
            format!(
                "{}::{}::{}",
                d.kind,
                d.id,
                d.step_id.as_deref().unwrap_or("")
            )
        })
        .collect();
    for item in extra_deleted {
        let key = format!(
            "{}::{}::{}",
            item.kind,
            item.id,
            item.step_id.as_deref().unwrap_or("")
        );
        if seen.insert(key) {
            combined.push(item.clone());
        }
    }
    if combined.is_empty() {
        return Value::Object(obj);
    }

    let wide_ids: HashSet<&str> = combined
        .iter()
        .filter(|d| d.kind == "wide")
        .map(|d| d.id.as_str())
        .collect();
    let clarified_ids: HashSet<&str> = combined
        .iter()
        .filter(|d| d.kind == "clarified")
        .map(|d| d.id.as_str())
        .collect();
    let meas_orig_ids: HashSet<&str> = combined
        .iter()
        .filter(|d| d.kind == "measurementOriginal")
        .map(|d| d.id.as_str())
        .collect();
    let meas_imag_ids: HashSet<&str> = combined
        .iter()
        .filter(|d| d.kind == "measurementImagine")
        .map(|d| d.id.as_str())
        .collect();
    let has_legacy_wide = combined.iter().any(|d| d.kind == "legacyWide");

    if !meas_orig_ids.is_empty() || !meas_imag_ids.is_empty() {
        if let Some(assets) = obj
            .get_mut("measurementPhotoAssets")
            .and_then(Value::as_object_mut)
        {
            assets.retain(|aid, aval| {
                let akind = aval.get("kind").and_then(Value::as_str).unwrap_or("");
                if akind == "original" && meas_orig_ids.contains(aid.as_str()) {
                    return false;
                }
                if akind != "original" && meas_imag_ids.contains(aid.as_str()) {
                    return false;
                }
                true
            });
        }
        let mut purged_photo_ids: HashSet<String> = HashSet::new();
        if let Some(photos) = obj
            .get_mut("measurementPhotos")
            .and_then(Value::as_object_mut)
        {
            photos.retain(|pid, pval| {
                let Some(pobj) = pval.as_object_mut() else {
                    return true;
                };
                let orig_id = pobj
                    .get("originalAssetId")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                if !orig_id.is_empty() && meas_orig_ids.contains(orig_id.as_str()) {
                    purged_photo_ids.insert(pid.clone());
                    return false;
                }
                if let Some(base_arr) = pobj.get("baseIds").and_then(Value::as_array).cloned() {
                    let removed_bases: Vec<String> = base_arr
                        .iter()
                        .filter_map(Value::as_str)
                        .filter(|bid| *bid != orig_id && meas_imag_ids.contains(*bid))
                        .map(str::to_string)
                        .collect();
                    if !removed_bases.is_empty() {
                        let kept_bases: Vec<Value> = base_arr
                            .into_iter()
                            .filter(|v| {
                                v.as_str().is_none_or(|bid| {
                                    bid == orig_id || !meas_imag_ids.contains(bid)
                                })
                            })
                            .collect();
                        let mut rem_set: Vec<String> = pobj
                            .get("removedBaseIds")
                            .and_then(Value::as_array)
                            .map(|a| {
                                a.iter()
                                    .filter_map(Value::as_str)
                                    .map(str::to_string)
                                    .collect()
                            })
                            .unwrap_or_default();
                        for rb in removed_bases {
                            if !rem_set.contains(&rb) {
                                rem_set.push(rb);
                            }
                        }
                        rem_set.sort();
                        let active_still_kept = pobj
                            .get("activeBaseId")
                            .and_then(Value::as_str)
                            .is_some_and(|ab| kept_bases.iter().any(|kb| kb.as_str() == Some(ab)));
                        pobj.insert("baseIds".into(), Value::Array(kept_bases));
                        pobj.insert(
                            "removedBaseIds".into(),
                            Value::Array(rem_set.into_iter().map(Value::String).collect()),
                        );
                        if !active_still_kept && !orig_id.is_empty() {
                            pobj.insert("activeBaseId".into(), Value::String(orig_id));
                        }
                    }
                }
                if pobj
                    .get("imagineAssetId")
                    .and_then(Value::as_str)
                    .is_some_and(|id| meas_imag_ids.contains(id))
                {
                    pobj.insert("imagineAssetId".into(), Value::Null);
                    if pobj.get("activeView").and_then(Value::as_str) == Some("imagine") {
                        pobj.insert("activeView".into(), json!("original"));
                    }
                }
                true
            });
        }
        let mut purged_dim_ids: HashSet<String> = HashSet::new();
        if let Some(dims) = obj
            .get_mut("photoDimensions")
            .and_then(Value::as_object_mut)
        {
            dims.retain(|did, dval| {
                let Some(dobj) = dval.as_object_mut() else {
                    return true;
                };
                if dobj
                    .get("photoId")
                    .and_then(Value::as_str)
                    .is_some_and(|pid| purged_photo_ids.contains(pid))
                {
                    purged_dim_ids.insert(did.clone());
                    return false;
                }
                if let Some(placements) = dobj
                    .get_mut("placementsByBaseId")
                    .and_then(Value::as_object_mut)
                {
                    placements.retain(|bid, _| !meas_imag_ids.contains(bid.as_str()));
                }
                true
            });
        }
        if !purged_photo_ids.is_empty() || !purged_dim_ids.is_empty() {
            if let Some(conflicts) = obj
                .get_mut("photoDimensionConflicts")
                .and_then(Value::as_object_mut)
            {
                conflicts.retain(|_, cval| {
                    cval.get("entityId")
                        .and_then(Value::as_str)
                        .is_none_or(|eid| {
                            !purged_photo_ids.contains(eid) && !purged_dim_ids.contains(eid)
                        })
                });
            }
        }
    }

    let mut wide_changed = false;
    if let Some(arr) = obj.get_mut("widePhotos").and_then(Value::as_array_mut) {
        let before = arr.len();
        arr.retain(|p| {
            let pid = p.get("id").and_then(Value::as_str).unwrap_or("");
            !wide_ids.contains(pid)
        });
        wide_changed = arr.len() != before;
    }

    if let Some(arr) = obj.get_mut("clarifiedPhotos").and_then(Value::as_array_mut) {
        arr.retain(|p| {
            let pid = p.get("id").and_then(Value::as_str).unwrap_or("");
            !clarified_ids.contains(pid)
        });
    }

    if let Some(measures) = obj.get_mut("measures").and_then(Value::as_object_mut) {
        for del in combined.iter().filter(|d| d.kind == "attachment") {
            let Some(target_step) = del.step_id.as_deref() else {
                continue;
            };
            for (mkey, mval) in measures.iter_mut() {
                if resolve_canonical_measure_id(mkey) == target_step {
                    if let Some(atts) = mval
                        .as_object_mut()
                        .and_then(|m| m.get_mut("attachments"))
                        .and_then(Value::as_array_mut)
                    {
                        atts.retain(|a| {
                            a.get("id").and_then(Value::as_str) != Some(del.id.as_str())
                        });
                    }
                }
            }
        }
    }

    if has_legacy_wide || wide_changed {
        let first_wide = obj
            .get("widePhotos")
            .and_then(Value::as_array)
            .and_then(|a| a.first())
            .cloned();
        if let Some(fw) = first_wide {
            obj.insert(
                "widePhotoDataUrl".into(),
                fw.get("dataUrl").cloned().unwrap_or(Value::Null),
            );
            obj.insert(
                "widePhotoName".into(),
                fw.get("fileName").cloned().unwrap_or(Value::Null),
            );
        } else {
            obj.insert("widePhotoDataUrl".into(), Value::Null);
            obj.insert("widePhotoName".into(), Value::Null);
        }
    }

    obj.insert(
        "mediaTombstones".into(),
        serde_json::to_value(&combined).unwrap_or_else(|_| json!([])),
    );
    Value::Object(obj)
}

pub fn session_lists_media_meta(raw: &Value) -> bool {
    let has_id = |arr: Option<&Vec<Value>>| {
        arr.is_some_and(|list| {
            list.iter().any(|item| {
                item.get("id")
                    .and_then(Value::as_str)
                    .is_some_and(|s| !s.is_empty())
            })
        })
    };
    if has_id(raw.get("widePhotos").and_then(Value::as_array))
        || has_id(raw.get("clarifiedPhotos").and_then(Value::as_array))
    {
        return true;
    }
    if let Some(measures) = raw.get("measures").and_then(Value::as_object) {
        for m in measures.values() {
            if has_id(m.get("attachments").and_then(Value::as_array)) {
                return true;
            }
        }
    }
    false
}

pub fn should_prune_stored_media(raw_session: &Value, prune_media_flag: bool) -> bool {
    prune_media_flag || session_lists_media_meta(raw_session)
}

fn restore_photo_bytes_from_prev(
    inc: &Value,
    prev_by_id: &BTreeMap<String, Value>,
    keep_photo_meta: bool,
) -> Option<Value> {
    let mut obj = inc.as_object()?.clone();
    if obj
        .get("measurementPhotoId")
        .and_then(Value::as_str)
        .is_some_and(|s| !s.is_empty())
    {
        obj.insert("dataUrl".into(), Value::String(String::new()));
        return Some(Value::Object(obj));
    }
    let id = obj
        .get("id")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let inc_url = obj.get("dataUrl").and_then(Value::as_str).unwrap_or("");
    let prev_obj = prev_by_id.get(&id).and_then(Value::as_object);
    let prev_url = prev_obj
        .and_then(|p| p.get("dataUrl"))
        .and_then(Value::as_str)
        .unwrap_or("");

    let chosen = if is_stored_image_payload(inc_url) {
        Some(inc_url.to_string())
    } else if is_stored_image_payload(prev_url) {
        Some(prev_url.to_string())
    } else {
        None
    };

    let mut merged = prev_obj.cloned().unwrap_or_default();
    for (k, v) in obj {
        merged.insert(k, v);
    }
    match chosen {
        Some(url) => {
            merged.insert("dataUrl".into(), Value::String(url));
            Some(Value::Object(merged))
        }
        None if keep_photo_meta && !id.is_empty() => {
            merged.insert("dataUrl".into(), Value::String(String::new()));
            Some(Value::Object(merged))
        }
        None => None,
    }
}

fn merge_photo_array(
    inc_arr: Option<&Vec<Value>>,
    prev_arr: Option<&Vec<Value>>,
    prune: bool,
    merge: bool,
    keep_photo_meta: bool,
    limit: usize,
) -> Vec<Value> {
    let mut prev_by_id = BTreeMap::new();
    if let Some(pa) = prev_arr {
        for item in pa {
            if let Some(id) = item
                .get("id")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            {
                prev_by_id.insert(id.to_string(), item.clone());
            }
        }
    }

    if !merge && !prune {
        if let Some(pa) = prev_arr {
            if !pa.is_empty() && inc_arr.is_none_or(|ia| ia.is_empty()) {
                return pa.iter().take(limit).cloned().collect();
            }
        }
    }

    let mut out = Vec::new();
    let mut seen_ids = HashSet::new();
    if let Some(ia) = inc_arr {
        for item in ia {
            if let Some(restored) =
                restore_photo_bytes_from_prev(item, &prev_by_id, keep_photo_meta)
            {
                if let Some(id) = restored.get("id").and_then(Value::as_str) {
                    seen_ids.insert(id.to_string());
                }
                out.push(restored);
                if out.len() >= limit {
                    return out;
                }
            }
        }
    }

    if merge {
        if let Some(pa) = prev_arr {
            for item in pa {
                let id = item.get("id").and_then(Value::as_str).unwrap_or("");
                if !id.is_empty() && !seen_ids.contains(id) {
                    out.push(item.clone());
                    if out.len() >= limit {
                        break;
                    }
                }
            }
        }
    }
    out
}

pub fn merge_stored_session_media(
    incoming: &Value,
    previous: Option<&Value>,
    prune: bool,
    merge: bool,
    keep_photo_meta: bool,
) -> Value {
    let Some(prev) = previous else {
        return incoming.clone();
    };
    let Some(mut out) = incoming.as_object().cloned() else {
        return incoming.clone();
    };

    let wide = merge_photo_array(
        out.get("widePhotos").and_then(Value::as_array),
        prev.get("widePhotos").and_then(Value::as_array),
        prune,
        merge,
        keep_photo_meta,
        MAX_WIDE_PHOTOS,
    );
    out.insert("widePhotos".into(), Value::Array(wide));

    let clarified = merge_photo_array(
        out.get("clarifiedPhotos").and_then(Value::as_array),
        prev.get("clarifiedPhotos").and_then(Value::as_array),
        prune,
        merge,
        keep_photo_meta,
        MAX_WIDE_PHOTOS,
    );
    out.insert("clarifiedPhotos".into(), Value::Array(clarified));

    if !prune {
        if out.get("widePhotoDataUrl").is_none_or(Value::is_null) {
            if let Some(prev_durl) = prev.get("widePhotoDataUrl") {
                if !prev_durl.is_null() {
                    out.insert("widePhotoDataUrl".into(), prev_durl.clone());
                }
            }
        }
        if out.get("widePhotoName").is_none_or(Value::is_null) {
            if let Some(prev_name) = prev.get("widePhotoName") {
                if !prev_name.is_null() {
                    out.insert("widePhotoName".into(), prev_name.clone());
                }
            }
        }
    }

    let prev_measures = prev.get("measures").and_then(Value::as_object);
    let mut measures = out
        .get("measures")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();

    for (step_id, mval) in &mut measures {
        let Some(mobj) = mval.as_object_mut() else {
            continue;
        };
        let prev_atts = prev_measures
            .and_then(|pm| pm.get(step_id))
            .and_then(|pm| pm.get("attachments"))
            .and_then(Value::as_array);
        let merged_atts = merge_photo_array(
            mobj.get("attachments").and_then(Value::as_array),
            prev_atts,
            prune,
            merge,
            keep_photo_meta,
            MAX_STEP_ATTACHMENTS,
        );
        mobj.insert("attachments".into(), Value::Array(merged_atts));
    }

    // ASB-2026-06: never resurrect measures omitted from `incoming.measures` just because they
    // previously carried photo attachments (prevents resurrecting deleted proSequence/ceilingPanels).
    out.insert("measures".into(), Value::Object(measures));
    Value::Object(out)
}

fn safe_survey_project_re() -> &'static Regex {
    static SAFE_PROJ_RE: OnceLock<Regex> = OnceLock::new();
    SAFE_PROJ_RE.get_or_init(|| Regex::new(r"^[a-zA-Z0-9_-]{1,100}$").unwrap())
}

fn extract_removed_survey_project_ids(session_obj: &Map<String, Value>) -> HashSet<String> {
    let re = safe_survey_project_re();
    session_obj
        .get("surveyProjectRemovedIds")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(Value::as_str)
                .map(str::trim)
                .filter(|s| re.is_match(s))
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

fn parse_optional_rfc3339_ms(val: Option<&Value>) -> Option<i64> {
    let s = val.and_then(Value::as_str)?.trim();
    if s.is_empty() {
        return None;
    }
    DateTime::parse_from_rfc3339(s)
        .ok()
        .map(|dt| dt.timestamp_millis())
}

fn is_measure_tombstoned_by_project(
    step_id: &str,
    mval: &Value,
    removed_proj_ids: &HashSet<String>,
    whole_reset_ms: Option<i64>,
) -> bool {
    if step_id.starts_with("target_") {
        for rem in removed_proj_ids {
            if rem != "whole"
                && (step_id.starts_with(&format!("target_{rem}::"))
                    || step_id.starts_with(&format!("target_{rem}_")))
            {
                return true;
            }
        }
        return false;
    }
    if removed_proj_ids.contains("whole") {
        return true;
    }
    if let Some(reset_ms) = whole_reset_ms {
        let upd_ms = parse_optional_rfc3339_ms(mval.get("updatedAt")).unwrap_or(0);
        if upd_ms <= reset_ms {
            return true;
        }
    }
    false
}

pub const MAX_SAFE_CANONICAL_MM: f64 = 900_719_925_474_099.0;

pub fn dt_rfc3339_millis_z(dt: DateTime<Utc>) -> String {
    dt.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn now_rfc3339_millis_z() -> String {
    dt_rfc3339_millis_z(Utc::now())
}

fn parse_canonical_mm(val: Option<&Value>, key: &str) -> Result<Value, DomainError> {
    let fail = || {
        DomainError::bad_request(
            "INVALID_SESSION",
            format!("Medida canônica inválida: {key}"),
        )
    };
    match val {
        None | Some(Value::Null) => Ok(Value::Null),
        Some(Value::String(s)) => {
            let t = s.trim();
            if t.is_empty() {
                return Ok(Value::Null);
            }
            static NUM_RE: OnceLock<Regex> = OnceLock::new();
            if !NUM_RE
                .get_or_init(|| Regex::new(r"^[+-]?\d+(?:\.\d+)?$").unwrap())
                .is_match(t)
            {
                return Err(fail());
            }
            let n: f64 = t.parse().map_err(|_| fail())?;
            if !n.is_finite() || n.abs() > MAX_SAFE_CANONICAL_MM {
                return Err(fail());
            }
            Ok(json!(round_tenth_mm(n)))
        }
        Some(Value::Number(num)) => {
            let n = num.as_f64().ok_or_else(fail)?;
            if !n.is_finite() || n.abs() > MAX_SAFE_CANONICAL_MM {
                return Err(fail());
            }
            Ok(json!(round_tenth_mm(n)))
        }
        _ => Err(fail()),
    }
}

fn measure_entry_has_evidence(v: &Value) -> bool {
    v.get("asBuiltMm").is_some_and(|x| !x.is_null())
        || v.get("designMm").is_some_and(|x| !x.is_null())
        || v.get("reading1").is_some_and(|x| !x.is_null())
        || v.get("reading2").is_some_and(|x| !x.is_null())
        || v.get("reading3").is_some_and(|x| !x.is_null())
        || v.get("stationMm").is_some_and(|x| !x.is_null())
        || v.get("notApplicable").and_then(Value::as_bool) == Some(true)
        || v.get("pointFunction")
            .and_then(Value::as_str)
            .is_some_and(|s| !s.trim().is_empty())
        || v.get("notes")
            .and_then(Value::as_str)
            .is_some_and(|s| !s.trim().is_empty())
        || v.get("evidenceRef")
            .and_then(Value::as_str)
            .is_some_and(|s| !s.trim().is_empty())
        || v.get("attachments")
            .and_then(Value::as_array)
            .is_some_and(|attachments| !attachments.is_empty())
        || v.get("status")
            .and_then(Value::as_str)
            .is_some_and(|s| matches!(s, "ok" | "absent" | "unmeasured" | "recollect" | "later"))
}

fn completion_evidence(value: &Value, depth: usize, remove_transport_fields: bool) -> Value {
    if depth > 64 {
        return Value::Null;
    }
    match value {
        Value::Array(items) => Value::Array(
            items
                .iter()
                .map(|v| completion_evidence(v, depth + 1, remove_transport_fields))
                .collect(),
        ),
        Value::Object(map) => Value::Object(
            map.iter()
                .filter(|(key, item)| {
                    !(item.is_null()
                        || (remove_transport_fields
                            && matches!(
                                key.as_str(),
                                "updatedAt" | "addedAt" | "dataUrl" | "attachments"
                            ))
                        || (key.as_str() == "notes" && item.as_str() == Some(""))
                        || (key.as_str() == "finalMm"
                            && item.as_f64().is_some()
                            && item.as_f64() == map.get("asBuiltMm").and_then(Value::as_f64)))
                })
                .map(|(key, value)| {
                    (
                        key.clone(),
                        completion_evidence(value, depth + 1, remove_transport_fields),
                    )
                })
                .collect(),
        ),
        Value::Number(n) => {
            let number = n.as_f64().unwrap_or(0.0);
            let bits = if number == 0.0 { 0 } else { number.to_bits() };
            json!({ "$number": format!("{bits:016x}") })
        }
        _ => value.clone(),
    }
}

fn project_completion_signature(
    raw: &Value,
    project: &Map<String, Value>,
    project_ids: &[String],
) -> String {
    let id = project["id"].as_str().unwrap_or("whole");
    let is_room = project["kind"].as_str() == Some("room");
    let prefix = format!("target_{id}::");
    let owns = |mid: &str| {
        if is_room {
            !mid.starts_with("target_")
        } else {
            mid.starts_with(&prefix)
        }
    };
    let measures = raw
        .get("measures")
        .and_then(Value::as_object)
        .map(|entries| {
            migrate_legacy_target_measure_keys(entries, project_ids)
                .into_iter()
                .filter(|(key, _)| owns(key))
                .map(|(key, value)| json!([key, completion_evidence(&value, 0, true)]))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let conflicts = raw
        .get("measureConflicts")
        .and_then(Value::as_object)
        .map(|entries| {
            entries
                .values()
                .filter(|conflict| {
                    conflict
                        .get("measureId")
                        .and_then(Value::as_str)
                        .is_some_and(owns)
                })
                .map(|conflict| completion_evidence(conflict, 0, true))
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let count = |key: &str| {
        project
            .get(key)
            .and_then(Value::as_f64)
            .unwrap_or(0.0)
            .floor()
            .clamp(0.0, 12.0)
    };
    let mounting = project
        .get("mounting")
        .and_then(Value::as_str)
        .filter(|value| matches!(*value, "inside" | "outside" | "ceiling"))
        .unwrap_or("unknown");
    let intervention = project
        .get("intervention")
        .filter(|value| value.is_object())
        .cloned()
        .unwrap_or(Value::Null);
    let electrical = count("electricalCount");
    let mut payload = completion_evidence(
        &json!({
            "kind": project["kind"],
            "ceiling": project["ceiling"],
            "mounting": mounting,
            "openingCount": count("openingCount"),
            "obstacleCount": count("obstacleCount"),
            "electricalCount": if electrical == 0.0 && intervention["electrical"] == "yes" { 1.0 } else { electrical },
            "notes": clamp_survey_text(project.get("notes"), 4000),
            "reviewedShared": clamp_survey_text(project.get("reviewedShared"), 20000),
            "installationVerified": project.get("installationVerified").and_then(Value::as_bool) == Some(true),
            "intervention": intervention,
        }),
        0,
        false,
    );
    payload["measures"] = json!(measures);
    payload["conflicts"] = json!(conflicts);
    if is_room {
        payload["proSequence"] = completion_evidence(
            raw.get("proSequence")
                .filter(|value| value.is_array())
                .unwrap_or(&json!([])),
            0,
            true,
        );
    }
    let mut hashes = [2166136261_u32, 2246822507, 3266489909, 668265263];
    for unit in stable_photo_json(&payload, 0).encode_utf16() {
        for (index, hash) in hashes.iter_mut().enumerate() {
            *hash = (*hash ^ u32::from(unit)).wrapping_mul(16777619 + 2 * index as u32);
        }
    }
    format!(
        "v3:{:08x}{:08x}{:08x}{:08x}",
        hashes[0], hashes[1], hashes[2], hashes[3]
    )
}

fn normalize_survey_projects(
    session_obj: &Map<String, Value>,
    raw: &Value,
    project_ids: &[String],
) -> Vec<Value> {
    let re = safe_survey_project_re();
    let valid_kinds = ["room", "niche", "wall", "sink", "curtain", "blind"];
    let valid_ceilings = ["unknown", "none", "lining", "recess", "planned"];
    let removed_proj_ids = extract_removed_survey_project_ids(session_obj);
    let whole_tombstoned = removed_proj_ids.contains("whole");

    let mut raw_list = session_obj
        .get("surveyProjects")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();

    if !raw_list
        .iter()
        .any(|p| p.get("id").and_then(Value::as_str) == Some("whole"))
    {
        raw_list.insert(
            0,
            json!({
                "id": "whole",
                "name": "Levantamento completo",
                "kind": "room",
                "archived": false,
                "status": "not_started",
                "ceiling": "unknown"
            }),
        );
    }

    let measures = session_obj.get("measures").and_then(Value::as_object);
    let conflicts = session_obj
        .get("measureConflicts")
        .and_then(Value::as_object);
    let has_room_evidence = !whole_tombstoned
        && (session_obj
            .get("proSequence")
            .and_then(Value::as_array)
            .is_some_and(|a| !a.is_empty())
            || session_obj
                .get("ceilingPanels")
                .and_then(Value::as_array)
                .is_some_and(|a| !a.is_empty())
            || measures.is_some_and(|m| {
                m.iter()
                    .any(|(k, v)| !k.starts_with("target_") && measure_entry_has_evidence(v))
            }));

    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for item in raw_list {
        let Some(pobj) = item.as_object() else {
            continue;
        };
        let Some(id) = pobj
            .get("id")
            .and_then(Value::as_str)
            .filter(|s| re.is_match(s))
        else {
            continue;
        };
        if id != "whole" && removed_proj_ids.contains(id) {
            continue;
        }
        if !seen.insert(id.to_string()) {
            continue;
        }
        let is_whole = id == "whole";
        if is_whole && whole_tombstoned {
            let mut reset_whole = Map::new();
            reset_whole.insert("id".into(), json!("whole"));
            reset_whole.insert("name".into(), json!("Levantamento completo"));
            reset_whole.insert("kind".into(), json!("room"));
            reset_whole.insert("archived".into(), json!(false));
            reset_whole.insert("status".into(), json!("not_started"));
            reset_whole.insert("ceiling".into(), json!("unknown"));
            if let Some(upd) = pobj
                .get("updatedAt")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                reset_whole.insert(
                    "updatedAt".into(),
                    json!(upd.chars().take(40).collect::<String>()),
                );
            }
            out.push(Value::Object(reset_whole));
            continue;
        }
        let kind = if is_whole {
            "room"
        } else {
            pobj.get("kind")
                .and_then(Value::as_str)
                .filter(|k| valid_kinds.contains(k))
                .unwrap_or("wall")
        };
        let name = clamp_survey_text(pobj.get("name"), 160);
        let name = if name.is_empty() {
            if is_whole {
                "Levantamento completo".to_string()
            } else {
                id.to_string()
            }
        } else {
            name
        };
        let archived = !is_whole
            && pobj
                .get("archived")
                .and_then(Value::as_bool)
                .unwrap_or(false);
        let ceiling = pobj
            .get("ceiling")
            .and_then(Value::as_str)
            .filter(|c| valid_ceilings.contains(c))
            .unwrap_or("unknown");

        let prefix = format!("target_{id}::");
        let mounting = pobj
            .get("mounting")
            .and_then(Value::as_str)
            .unwrap_or("unknown");
        let has_intervention = pobj
            .get("intervention")
            .and_then(Value::as_object)
            .is_some_and(|m| !m.is_empty());
        let has_counts_or_flags = pobj
            .get("obstacleCount")
            .and_then(Value::as_i64)
            .is_some_and(|n| n > 0)
            || pobj
                .get("electricalCount")
                .and_then(Value::as_i64)
                .is_some_and(|n| n > 0)
            || is_whole
                && pobj
                    .get("openingCount")
                    .and_then(Value::as_i64)
                    .is_some_and(|n| n > 0)
            || pobj.get("installationVerified").and_then(Value::as_bool) == Some(true)
            || pobj
                .get("reviewedShared")
                .and_then(Value::as_array)
                .is_some_and(|a| !a.is_empty())
            || pobj
                .get("reviewedShared")
                .and_then(Value::as_str)
                .is_some_and(|s| !s.trim().is_empty());
        let has_conflict = conflicts.is_some_and(|entries| {
            entries.values().any(|conflict| {
                conflict
                    .get("measureId")
                    .and_then(Value::as_str)
                    .is_some_and(|mid| {
                        if is_whole {
                            !mid.starts_with("target_")
                        } else {
                            mid.starts_with(&prefix)
                        }
                    })
            })
        });
        let has_measure_evidence = if is_whole {
            has_room_evidence
        } else {
            measures.is_some_and(|m| {
                m.iter()
                    .any(|(k, v)| k.starts_with(&prefix) && measure_entry_has_evidence(v))
            })
        };
        let has_proj_evidence = has_measure_evidence
            || has_conflict
            || ceiling != "unknown"
            || mounting != "unknown"
            || has_intervention
            || has_counts_or_flags
            || pobj
                .get("notes")
                .and_then(Value::as_str)
                .is_some_and(|s| !s.trim().is_empty());

        let raw_status = pobj.get("status").and_then(Value::as_str).unwrap_or("");
        let explicit = matches!(raw_status, "started" | "in_progress" | "completed")
            || pobj
                .get("startedAt")
                .and_then(Value::as_str)
                .is_some_and(|s| !s.is_empty());
        let legacy_named =
            is_whole && !pobj.contains_key("status") && name != "Levantamento completo";
        let real = !is_whole || explicit || has_proj_evidence || legacy_named;

        let status = if !real {
            "not_started"
        } else if raw_status == "completed" {
            "completed"
        } else if has_proj_evidence || raw_status == "in_progress" {
            "in_progress"
        } else {
            "started"
        };

        let mut clean = pobj.clone();
        clean.insert("id".into(), json!(id));
        clean.insert("name".into(), json!(name));
        clean.insert("kind".into(), json!(kind));
        clean.insert("archived".into(), json!(archived));
        clean.insert("status".into(), json!(status));
        clean.insert("ceiling".into(), json!(ceiling));
        for (opt_key, max_chars) in [
            ("startedAt", 40_usize),
            ("completedAt", 40_usize),
            ("statusUpdatedAt", 40_usize),
            ("completionSignature", 80_usize),
        ] {
            match clean.get(opt_key).and_then(Value::as_str).map(str::trim) {
                Some(s) if !s.is_empty() => {
                    let truncated: String = s.chars().take(max_chars).collect();
                    clean.insert(opt_key.into(), json!(truncated));
                }
                _ => {
                    clean.remove(opt_key);
                }
            }
        }
        if status == "completed" {
            let signature = project_completion_signature(raw, &clean, project_ids);
            match clean.get("completionSignature").and_then(Value::as_str) {
                Some(previous) if previous.starts_with("v3:") && previous != signature => {
                    clean.insert("status".into(), json!("in_progress"));
                }
                None => {
                    clean.insert("completionSignature".into(), json!(signature));
                }
                _ => {}
            }
        }
        out.push(Value::Object(clean));
    }
    out
}

pub fn list_survey_projects(session: &Value, include_archived: bool) -> Vec<Value> {
    session
        .get("surveyProjects")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter(|p| {
                    let id = p.get("id").and_then(Value::as_str).unwrap_or("");
                    let st = p
                        .get("status")
                        .and_then(Value::as_str)
                        .unwrap_or("not_started");
                    let arch = p.get("archived").and_then(Value::as_bool).unwrap_or(false);
                    let is_real = st != "not_started" || (id != "whole" && !id.is_empty());
                    is_real && (include_archived || !arch)
                })
                .cloned()
                .collect()
        })
        .unwrap_or_default()
}

fn migrate_legacy_target_measure_keys(
    measures: &Map<String, Value>,
    project_ids: &[String],
) -> Map<String, Value> {
    if project_ids.is_empty() {
        return measures.clone();
    }
    let mut out = Map::new();
    for (k, v) in measures {
        if k.starts_with("target_") && !k.contains("::") {
            let mut matches: Vec<&String> = project_ids
                .iter()
                .filter(|pid| {
                    let pfx = format!("target_{pid}_");
                    k.starts_with(&pfx) && k.len() > pfx.len()
                })
                .collect();
            if matches.len() == 1 {
                let pid = matches.pop().unwrap();
                let field = &k[format!("target_{pid}_").len()..];
                let canonical = format!("target_{pid}::{field}");
                if !measures.contains_key(&canonical) && !out.contains_key(&canonical) {
                    out.insert(canonical, v.clone());
                    continue;
                }
            }
        }
        out.insert(k.clone(), v.clone());
    }
    out
}

pub fn hydrate_session(raw: &Value) -> Result<Value, DomainError> {
    let cleaned = clean_object_deep(raw, 0);
    let Some(mut obj) = cleaned.as_object().cloned() else {
        return Err(DomainError::bad_request(
            "INVALID_SESSION",
            "Conteúdo vazio ou não é um objeto JSON.",
        ));
    };

    let raw_ver = obj
        .get("sessionSchemaVersion")
        .and_then(Value::as_f64)
        .filter(|n| n.is_finite())
        .map(|n| n.max(0.0).floor() as u32)
        .unwrap_or(0);
    if raw_ver > SESSION_SCHEMA_VERSION {
        return Err(DomainError::upgrade_required(
            "Atualize o Asbuildo para abrir esta sessão.",
        ));
    }

    let now_iso = now_rfc3339_millis_z();
    let id = obj
        .get("id")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("sess_{}", Utc::now().timestamp_millis()));
    obj.insert("id".into(), Value::String(id));
    obj.insert("sessionSchemaVersion".into(), json!(SESSION_SCHEMA_VERSION));

    let stage = match obj.get("stage").and_then(Value::as_str) {
        Some("guided_measure") => "guided_measure",
        Some("review") => "review",
        _ => "intake",
    };
    obj.insert("stage".into(), json!(stage));
    obj.insert("guideViewMode".into(), json!("pro"));

    let scope = if let Some(s) = obj.get("surveyScope") {
        normalize_survey_scope(Some(s))
    } else {
        let rt = obj
            .get("roomType")
            .and_then(Value::as_str)
            .unwrap_or("essential");
        create_survey_scope(rt)
    };
    obj.insert("roomType".into(), json!(scope.profile_id));
    obj.insert(
        "surveyScope".into(),
        serde_json::to_value(&scope).unwrap_or_else(|_| json!({})),
    );

    obj.insert(
        "roomName".into(),
        json!(clamp_survey_text(obj.get("roomName"), 80)),
    );
    obj.insert(
        "basicDescription".into(),
        json!(clamp_survey_text(obj.get("basicDescription"), 4000)),
    );
    obj.insert(
        "surveyorName".into(),
        json!(clamp_survey_text(obj.get("surveyorName"), 80)),
    );
    obj.insert(
        "workName".into(),
        json!(clamp_survey_text(obj.get("workName"), 80)),
    );

    // Normalize surveyProjectRemovedIds + wholeResetAt before measures and surveyProjects
    let survey_proj_removed = extract_removed_survey_project_ids(&obj);
    let whole_reset_ms = parse_optional_rfc3339_ms(obj.get("wholeResetAt"));
    if survey_proj_removed.is_empty() {
        if obj.contains_key("surveyProjectRemovedIds") {
            obj.insert("surveyProjectRemovedIds".into(), json!([]));
        }
    } else {
        let mut sorted_proj_removed: Vec<String> = survey_proj_removed.iter().cloned().collect();
        sorted_proj_removed.sort();
        obj.insert("surveyProjectRemovedIds".into(), json!(sorted_proj_removed));
    }
    if whole_reset_ms.is_none() {
        obj.remove("wholeResetAt");
    }

    // Normalize measures + canonical fields + alias migration
    let known_proj_ids: Vec<String> = obj
        .get("surveyProjects")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(|p| p.get("id").and_then(Value::as_str))
                .filter(|id| *id != "whole" && safe_survey_project_re().is_match(id))
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    let raw_measures = obj
        .get("measures")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    let target_migrated = migrate_legacy_target_measure_keys(&raw_measures, &known_proj_ids);
    let migrated_measures = migrate_measure_ids(&target_migrated);
    let mut normalized_measures = Map::new();

    for (mkey, mval) in migrated_measures {
        if is_measure_tombstoned_by_project(&mkey, &mval, &survey_proj_removed, whole_reset_ms) {
            continue;
        }
        let Some(mut mobj) = mval.as_object().cloned() else {
            continue;
        };
        mobj.insert("id".into(), json!(mkey));

        for ckey in ["asBuiltMm", "safeMm", "finalMm", "adoptedValueMm"] {
            let parsed = parse_canonical_mm(mobj.get(ckey), ckey)?;
            mobj.insert(ckey.into(), parsed);
        }
        if mobj.contains_key("designMm") {
            let parsed = parse_canonical_mm(mobj.get("designMm"), "designMm")?;
            mobj.insert("designMm".into(), parsed);
        }

        let na = mobj
            .get("notApplicable")
            .and_then(Value::as_bool)
            .unwrap_or(false)
            || mobj.get("status").and_then(Value::as_str) == Some("absent");
        let field_tail = mkey.rsplit("::").next().unwrap_or(&mkey);
        if field_tail.starts_with("electrical_")
            && field_tail.ends_with("_function")
            && mobj.get("status").and_then(Value::as_str) == Some("ok")
            && mobj.get("asBuiltMm").is_none_or(Value::is_null)
            && mobj
                .get("pointFunction")
                .and_then(Value::as_str)
                .is_none_or(|s| s.trim().is_empty())
        {
            mobj.remove("status");
        }
        let raw_status = mobj.get("status").and_then(Value::as_str).unwrap_or("");
        let is_unmeasured_or_later = matches!(raw_status, "unmeasured" | "later");
        let needs_recollect = mobj
            .get("needsRecollect")
            .and_then(Value::as_bool)
            .unwrap_or(false)
            || raw_status == "recollect";
        let is_uncollected_status = is_unmeasured_or_later || needs_recollect;
        if na {
            mobj.insert("notApplicable".into(), json!(true));
            mobj.insert("status".into(), json!("absent"));
            mobj.insert("face".into(), Value::Null);
            for clear_key in [
                "reading1",
                "reading2",
                "reading3",
                "minMm",
                "maxMm",
                "meanMm",
                "medianMm",
                "spreadMm",
                "asBuiltMm",
                "safeMm",
                "finalMm",
                "adoptedValueMm",
                "adoptionMethod",
                "adoptionReason",
                "alertAcknowledgedSignature",
                "alertAcknowledgedAt",
            ] {
                if mobj.contains_key(clear_key)
                    || matches!(
                        clear_key,
                        "asBuiltMm" | "safeMm" | "finalMm" | "adoptedValueMm"
                    )
                {
                    mobj.insert(clear_key.into(), Value::Null);
                }
            }
            mobj.insert("needsRecollect".into(), json!(false));
        } else if is_uncollected_status {
            for clear_key in ["asBuiltMm", "finalMm", "adoptedValueMm"] {
                mobj.insert(clear_key.into(), Value::Null);
            }
            let has_all_readings = ["reading1", "reading2", "reading3"].iter().all(|rk| {
                mobj.get(*rk)
                    .and_then(Value::as_f64)
                    .is_some_and(f64::is_finite)
            });
            let valid_min_mm = mobj
                .get("minMm")
                .and_then(Value::as_f64)
                .filter(|n| n.is_finite());
            if needs_recollect
                && !is_unmeasured_or_later
                && has_all_readings
                && valid_min_mm.is_some()
                && mobj.get("spreadAccepted").and_then(Value::as_bool) == Some(true)
            {
                let min_mm = valid_min_mm.unwrap_or(0.0);
                if is_signed_measure_id(&mkey) {
                    let cur_safe = mobj.get("safeMm").and_then(Value::as_f64).unwrap_or(min_mm);
                    mobj.insert("safeMm".into(), json!(round_tenth_mm(cur_safe)));
                } else {
                    mobj.insert("safeMm".into(), json!(floor_tenth_mm(min_mm)));
                }
            } else {
                mobj.insert("safeMm".into(), Value::Null);
            }
        } else if let Some(as_built) = mobj.get("asBuiltMm").and_then(Value::as_f64) {
            if mobj.get("finalMm").is_none_or(Value::is_null) {
                mobj.insert("finalMm".into(), json!(as_built));
            }
            if is_signed_measure_id(&mkey) {
                let cur_safe = mobj
                    .get("safeMm")
                    .and_then(Value::as_f64)
                    .unwrap_or(as_built);
                mobj.insert("safeMm".into(), json!(round_tenth_mm(cur_safe)));
            } else {
                // ASB-2026-16 & R2-04: persisted `entry.safeMm` matches JS canonical `floorTenthMm`
                // (`floorTenthMm(Math.min(minMm, asBuiltMm))`), preventing sync ping-pong and
                // preserving conservative 0.1 mm quantization (`multipleOf: 0.1`).
                let min_mm = mobj
                    .get("minMm")
                    .and_then(Value::as_f64)
                    .unwrap_or(as_built);
                let cur_safe = mobj.get("safeMm").and_then(Value::as_f64);
                let capped = match cur_safe {
                    Some(s) if !is_obstacle_extent_measure_id(&mkey) => s.min(min_mm).min(as_built),
                    _ => min_mm.min(as_built),
                };
                mobj.insert("safeMm".into(), json!(floor_tenth_mm(capped)));
            }
        }

        mobj.insert(
            "notes".into(),
            json!(clamp_survey_text(mobj.get("notes"), 500)),
        );
        normalized_measures.insert(mkey, Value::Object(mobj));
    }
    obj.insert("measures".into(), Value::Object(normalized_measures));
    if let Some(conflicts) = obj
        .get_mut("measureConflicts")
        .and_then(Value::as_object_mut)
    {
        conflicts.retain(|_, conflict| {
            let id = conflict
                .get("measureId")
                .and_then(Value::as_str)
                .unwrap_or("");
            if id.starts_with("target_") {
                return !is_measure_tombstoned_by_project(id, conflict, &survey_proj_removed, None);
            }
            !survey_proj_removed.contains("whole")
                && whole_reset_ms.is_none_or(|reset| {
                    conflict
                        .get("variants")
                        .and_then(Value::as_array)
                        .is_some_and(|variants| {
                            variants.iter().all(|variant| {
                                parse_optional_rfc3339_ms(variant.get("updatedAt"))
                                    .is_some_and(|stamp| stamp > reset)
                            })
                        })
                })
        });
    }

    // Normalize widePhotos & clarifiedPhotos
    let mut wide_out = Vec::new();
    let mut seen_wide = HashSet::new();
    if let Some(warr) = obj.get("widePhotos").and_then(Value::as_array) {
        for (idx, item) in warr.iter().enumerate() {
            let Some(pobj) = item.as_object() else {
                continue;
            };
            let durl = pobj.get("dataUrl").and_then(Value::as_str).unwrap_or("");
            if !is_stored_image_payload(durl) {
                continue;
            }
            if !seen_wide.insert(durl.to_string()) {
                continue;
            }
            let pid = pobj
                .get("id")
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| format!("wide_{}", idx + 1));
            let fname = pobj
                .get("fileName")
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| format!("foto-{}.jpg", idx + 1));
            let added = pobj
                .get("addedAt")
                .and_then(Value::as_str)
                .filter(|s| !s.trim().is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| now_iso.clone());
            let step_id = pobj
                .get("stepId")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(|s| Value::String(s.to_string()))
                .unwrap_or(Value::Null);
            wide_out.push(json!({
                "id": pid,
                "dataUrl": durl,
                "fileName": fname,
                "addedAt": added,
                "stepId": step_id,
            }));
            if wide_out.len() >= MAX_WIDE_PHOTOS {
                break;
            }
        }
    }
    if wide_out.is_empty() {
        if let Some(legacy_durl) = obj
            .get("widePhotoDataUrl")
            .and_then(Value::as_str)
            .filter(|s| is_stored_image_payload(s))
        {
            let fname = obj
                .get("widePhotoName")
                .and_then(Value::as_str)
                .unwrap_or("foto-ampla.jpg");
            wide_out.push(json!({
                "id": "wide_legacy",
                "dataUrl": legacy_durl,
                "fileName": fname,
                "addedAt": obj.get("createdAt").and_then(Value::as_str).unwrap_or(&now_iso),
                "stepId": Value::Null,
            }));
        }
    }
    if let Some(first) = wide_out.first().cloned() {
        obj.insert("widePhotoDataUrl".into(), first["dataUrl"].clone());
        obj.insert("widePhotoName".into(), first["fileName"].clone());
    } else if obj.get("widePhotoDataUrl").and_then(Value::as_str) != Some("") {
        obj.insert("widePhotoDataUrl".into(), Value::Null);
    }
    obj.insert("widePhotos".into(), Value::Array(wide_out));

    let mut clarified_out = Vec::new();
    if let Some(carr) = obj.get("clarifiedPhotos").and_then(Value::as_array) {
        for (idx, item) in carr.iter().enumerate() {
            let Some(mut cobj) = item.as_object().cloned() else {
                continue;
            };
            let durl = cobj
                .get("dataUrl")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let has_durable = cobj
                .get("generation")
                .and_then(|g| g.get("provider"))
                .and_then(Value::as_str)
                == Some("xai")
                && cobj
                    .get("resultHash")
                    .and_then(Value::as_str)
                    .is_some_and(|h| h.len() >= 8);
            if !is_stored_image_payload(&durl) && !has_durable {
                continue;
            }
            if !is_stored_image_payload(&durl) {
                cobj.insert("dataUrl".into(), json!(""));
            } else if !cobj.contains_key("resultHash") {
                cobj.insert("resultHash".into(), json!(raster_content_hash(&durl)));
            }
            if !cobj.contains_key("id") {
                cobj.insert("id".into(), json!(format!("clarified_{}", idx + 1)));
            }
            clarified_out.push(Value::Object(cobj));
            if clarified_out.len() >= MAX_WIDE_PHOTOS {
                break;
            }
        }
    }
    obj.insert("clarifiedPhotos".into(), Value::Array(clarified_out));

    let projects = normalize_survey_projects(&obj, &cleaned, &known_proj_ids);
    obj.insert("surveyProjects".into(), Value::Array(projects));

    if survey_proj_removed.contains("whole") || !obj.get("proSequence").is_some_and(Value::is_array)
    {
        obj.insert("proSequence".into(), json!([]));
    }
    let planning_zone_removed: HashSet<String> = obj
        .get("planningZoneRemovedIds")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    if planning_zone_removed.is_empty() {
        if obj.contains_key("planningZoneRemovedIds") {
            obj.insert("planningZoneRemovedIds".into(), json!([]));
        }
    } else {
        let mut sorted_zone_removed: Vec<String> = planning_zone_removed.iter().cloned().collect();
        sorted_zone_removed.sort();
        obj.insert("planningZoneRemovedIds".into(), json!(sorted_zone_removed));
    }
    if let Some(zones) = obj.get_mut("planningZones").and_then(Value::as_array_mut) {
        if !planning_zone_removed.is_empty() {
            zones.retain(|z| {
                z.get("id")
                    .and_then(Value::as_str)
                    .is_none_or(|id| !planning_zone_removed.contains(id))
            });
        }
    } else {
        obj.insert("planningZones".into(), json!([]));
    }

    let slope_removed: HashSet<String> = obj
        .get("slopeRemovedIds")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .filter_map(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    if slope_removed.is_empty() {
        if obj.contains_key("slopeRemovedIds") {
            obj.insert("slopeRemovedIds".into(), json!([]));
        }
    } else {
        let mut sorted_slope_removed: Vec<String> = slope_removed.iter().cloned().collect();
        sorted_slope_removed.sort();
        obj.insert("slopeRemovedIds".into(), json!(sorted_slope_removed));
    }
    if let Some(slopes) = obj.get_mut("slopes").and_then(Value::as_array_mut) {
        if !slope_removed.is_empty() {
            slopes.retain(|s| {
                s.get("id")
                    .and_then(Value::as_str)
                    .is_none_or(|id| !slope_removed.contains(id))
            });
        }
    }
    if let Some(revs) = obj
        .get_mut("documentRevisions")
        .and_then(Value::as_array_mut)
    {
        if revs.len() > 50 {
            let drain_count = revs.len() - 50;
            revs.drain(0..drain_count);
        }
    }
    if !obj.contains_key("locationKind") {
        obj.insert("locationKind".into(), json!("room"));
    }
    if !obj.contains_key("createdAt") {
        obj.insert("createdAt".into(), json!(now_iso));
    }
    obj.remove("__evaluation");

    Ok(Value::Object(obj))
}

pub fn check_sync_session_schema(body: &Value) -> Option<DomainError> {
    let obj = body.as_object()?;
    let raw = obj.get("session").and_then(Value::as_object).unwrap_or(obj);
    let mut versions = vec![raw.get("sessionSchemaVersion").and_then(Value::as_u64)];
    if obj.contains_key("session") && obj.contains_key("sessionSchemaVersion") {
        versions.push(obj.get("sessionSchemaVersion").and_then(Value::as_u64));
    }
    if versions
        .into_iter()
        .all(|v| v == Some(SESSION_SCHEMA_VERSION as u64))
    {
        None
    } else {
        Some(DomainError::upgrade_required(
            "Atualize o Asbuildo e abra a sessão na versão atual antes de sincronizar.",
        ))
    }
}

pub fn parse_session_file_value(data: &Value) -> Result<Value, DomainError> {
    let Some(obj) = data.as_object() else {
        return Err(DomainError::bad_request(
            "INVALID_SESSION",
            "Conteúdo vazio ou não é um objeto JSON.",
        ));
    };
    let fmt = obj.get("format").and_then(Value::as_str).unwrap_or("");
    if fmt == SESSION_FILE_FORMAT {
        let Some(mut sess_obj) = obj.get("session").and_then(Value::as_object).cloned() else {
            return Err(DomainError::bad_request(
                "INVALID_SESSION",
                "Arquivo de sessão sem campo “session”. Exporte de novo pelo Asbuildo.",
            ));
        };
        let Some(sid) = sess_obj
            .get("id")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
        else {
            return Err(DomainError::bad_request(
                "INVALID_SESSION",
                "Sessão no arquivo sem ID. O Asbuildo não cria identidade silenciosamente durante a importação.",
            ));
        };
        sess_obj.insert("id".into(), Value::String(sid));
        return hydrate_session(&Value::Object(sess_obj));
    }
    if fmt == "asbuildo-library-backup-v1" || fmt == "asbuildo-cad-bim-v1" {
        return Err(DomainError::bad_request(
            "INVALID_SESSION",
            "Formato de arquivo incorreto para importação de sessão individual.",
        ));
    }

    let has_session_shape = obj.contains_key("stage")
        || obj.contains_key("measures")
        || obj.contains_key("basicDescription");
    if has_session_shape {
        let Some(sid) = obj
            .get("id")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
        else {
            return Err(DomainError::bad_request(
                "INVALID_SESSION",
                "Sessão crua sem ID.",
            ));
        };
        let mut cloned = obj.clone();
        cloned.insert("id".into(), Value::String(sid));
        return hydrate_session(&Value::Object(cloned));
    }

    Err(DomainError::bad_request(
        "INVALID_SESSION",
        "JSON não reconhecido como sessão Asbuildo. Esperado format “asbuildo-session-v1” ou objeto de sessão.",
    ))
}

pub fn parse_session_file_str(raw: &str) -> Result<Value, DomainError> {
    let val: Value = serde_json::from_str(raw).map_err(|_| {
        DomainError::bad_request("INVALID_JSON", "Arquivo JSON inválido (não deu para ler).")
    })?;
    parse_session_file_value(&val)
}

pub fn raw_session_from_sync_body(body: &Value, parsed_session: &Value) -> Value {
    if let Some(mut env_sess) = body
        .as_object()
        .and_then(|b| b.get("session"))
        .and_then(Value::as_object)
        .cloned()
    {
        let sid = env_sess
            .get("id")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .or_else(|| {
                parsed_session
                    .get("id")
                    .and_then(Value::as_str)
                    .map(str::to_string)
            })
            .unwrap_or_default();
        env_sess.insert("id".into(), Value::String(sid));
        return Value::Object(env_sess);
    }
    parsed_session.clone()
}

pub fn build_session_file(session: &Value, include_photo: bool, keep_photo_meta: bool) -> Value {
    let mut body = session.clone();
    if let Some(bobj) = body.as_object_mut() {
        bobj.remove("__evaluation");
        bobj.insert("sessionSchemaVersion".into(), json!(SESSION_SCHEMA_VERSION));

        if !include_photo {
            let strip_bytes = |item: &Value| -> Value {
                if let Some(mut o) = item.as_object().cloned() {
                    o.insert("dataUrl".into(), json!(""));
                    Value::Object(o)
                } else {
                    item.clone()
                }
            };

            if let Some(measures) = bobj.get_mut("measures").and_then(Value::as_object_mut) {
                for mval in measures.values_mut() {
                    if let Some(mobj) = mval.as_object_mut() {
                        let next_atts = mobj
                            .get("attachments")
                            .and_then(Value::as_array)
                            .map(|arr| {
                                arr.iter()
                                    .filter(|a| {
                                        keep_photo_meta
                                            || a.get("measurementPhotoId")
                                                .and_then(Value::as_str)
                                                .is_some_and(|s| !s.is_empty())
                                    })
                                    .map(strip_bytes)
                                    .collect::<Vec<_>>()
                            })
                            .unwrap_or_default();
                        mobj.insert("attachments".into(), Value::Array(next_atts));
                    }
                }
            }

            let prev_wide_url = bobj.get("widePhotoDataUrl").and_then(Value::as_str);
            bobj.insert(
                "widePhotoDataUrl".into(),
                if keep_photo_meta && prev_wide_url.is_some() {
                    json!("")
                } else {
                    Value::Null
                },
            );

            let prev_name = bobj
                .get("widePhotoName")
                .and_then(Value::as_str)
                .unwrap_or("");
            if !keep_photo_meta {
                let omitted = if !prev_name.is_empty() {
                    format!("{prev_name} (foto omitida no arquivo)")
                } else {
                    "(foto omitida no arquivo)".to_string()
                };
                bobj.insert("widePhotoName".into(), json!(omitted));
            }

            let next_wide = if keep_photo_meta {
                bobj.get("widePhotos")
                    .and_then(Value::as_array)
                    .map(|a| a.iter().map(strip_bytes).collect())
                    .unwrap_or_default()
            } else {
                Vec::new()
            };
            bobj.insert("widePhotos".into(), Value::Array(next_wide));

            let next_clarified = if keep_photo_meta {
                bobj.get("clarifiedPhotos")
                    .and_then(Value::as_array)
                    .map(|a| a.iter().map(strip_bytes).collect())
                    .unwrap_or_default()
            } else {
                Vec::new()
            };
            bobj.insert("clarifiedPhotos".into(), Value::Array(next_clarified));

            body = strip_embedded_media(&Value::Object(bobj.clone()), 0);
        }
    }

    json!({
        "format": SESSION_FILE_FORMAT,
        "app": crate::APP_NAME,
        "sessionSchemaVersion": SESSION_SCHEMA_VERSION,
        "exportedAt": now_rfc3339_millis_z(),
        "note": SESSION_NOTE,
        "session": body,
    })
}

pub fn derive_session_title(session: &Value) -> String {
    let truncate_48 = |s: &str| -> String {
        let chars: Vec<char> = s.chars().collect();
        if chars.len() > 48 {
            let prefix: String = chars[..45].iter().collect();
            format!("{prefix}…")
        } else {
            s.to_string()
        }
    };

    if let Some(room) = session
        .get("roomName")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return truncate_48(room);
    }
    if let Some(desc) = session
        .get("basicDescription")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return truncate_48(desc);
    }
    let locale = session
        .get("settings")
        .and_then(|s| s.get("locale"))
        .and_then(Value::as_str)
        .unwrap_or("pt-BR");
    if locale == "en-US" {
        "Unnamed room".to_string()
    } else {
        "Sem nome".to_string()
    }
}

pub fn count_filled_measures(measures: Option<&Value>) -> usize {
    let Some(map) = measures.and_then(Value::as_object) else {
        return 0;
    };
    map.values()
        .filter(|m| {
            let Some(obj) = m.as_object() else {
                return false;
            };
            let later = obj
                .get("measureLater")
                .and_then(Value::as_bool)
                .unwrap_or(false)
                || obj.get("status").and_then(Value::as_str) == Some("later");
            if later {
                return false;
            }
            let has_val = obj.get("asBuiltMm").is_some_and(|v| !v.is_null());
            let absent = obj
                .get("notApplicable")
                .and_then(Value::as_bool)
                .unwrap_or(false)
                || obj.get("status").and_then(Value::as_str) == Some("absent");
            let unmeasured = obj.get("status").and_then(Value::as_str) == Some("unmeasured");
            let has_point_fn = obj
                .get("pointFunction")
                .and_then(Value::as_str)
                .is_some_and(|s| !s.trim().is_empty());
            has_val || absent || unmeasured || has_point_fn
        })
        .count()
}

pub fn entry_from_session(session: &Value) -> Value {
    let id = session
        .get("id")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let active_projects = list_survey_projects(session, false);
    let all_projects: Vec<Value> = list_survey_projects(session, true)
        .into_iter()
        .map(|p| {
            let mut row = Map::new();
            row.insert("id".into(), p["id"].clone());
            row.insert("name".into(), p["name"].clone());
            row.insert("kind".into(), p["kind"].clone());
            row.insert(
                "archived".into(),
                json!(p.get("archived").and_then(Value::as_bool).unwrap_or(false)),
            );
            row.insert("status".into(), p["status"].clone());
            for opt_key in [
                "startedAt",
                "completedAt",
                "statusUpdatedAt",
                "completionSignature",
            ] {
                if let Some(s) = p
                    .get(opt_key)
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    row.insert(opt_key.into(), json!(s));
                }
            }
            if let Some(c) = p
                .get("ceiling")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
            {
                row.insert("ceiling".into(), json!(c));
            }
            if let Some(mf) = p.get("movedFrom").filter(|v| v.is_object()) {
                row.insert("movedFrom".into(), mf.clone());
            }
            Value::Object(row)
        })
        .collect();

    let has_photo = session
        .get("widePhotos")
        .and_then(Value::as_array)
        .is_some_and(|arr| {
            arr.iter().any(|p| {
                p.get("dataUrl")
                    .and_then(Value::as_str)
                    .is_some_and(is_stored_image_payload)
            })
        })
        || session
            .get("widePhotoDataUrl")
            .and_then(Value::as_str)
            .is_some_and(is_stored_image_payload);

    let profile_id = session
        .get("surveyScope")
        .and_then(|s| s.get("profileId"))
        .and_then(Value::as_str)
        .or_else(|| session.get("roomType").and_then(Value::as_str))
        .unwrap_or("generic");

    let stage = session
        .get("stage")
        .and_then(Value::as_str)
        .unwrap_or("intake");

    let mut out = Map::new();
    out.insert("id".into(), json!(id));
    if let Some(wid) = session
        .get("workId")
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
    {
        let wname = session
            .get("workName")
            .and_then(Value::as_str)
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(wid);
        out.insert("projectId".into(), json!(wid));
        out.insert("projectName".into(), json!(wname));
    }
    let location_kind = match session.get("locationKind").and_then(Value::as_str) {
        Some("work") => "work",
        _ => "room",
    };
    let room_archived = session
        .get("archived")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    out.insert("locationKind".into(), json!(location_kind));
    out.insert("archived".into(), json!(room_archived));
    out.insert("surveyProjectCount".into(), json!(active_projects.len()));
    out.insert("surveyProjects".into(), Value::Array(all_projects));
    out.insert("title".into(), json!(derive_session_title(session)));
    out.insert("profileId".into(), json!(profile_id));
    out.insert("updatedAt".into(), json!(now_rfc3339_millis_z()));
    out.insert("stage".into(), json!(stage));
    out.insert(
        "measureCount".into(),
        json!(count_filled_measures(session.get("measures"))),
    );
    out.insert("hasPhoto".into(), json!(has_photo));
    Value::Object(out)
}

pub fn effective_safe_mm(entry: &Map<String, Value>, id: &str) -> Option<f64> {
    if entry.get("notApplicable").and_then(Value::as_bool) == Some(true)
        || entry.get("measureLater").and_then(Value::as_bool) == Some(true)
    {
        return None;
    }
    if let Some(status) = entry.get("status").and_then(Value::as_str) {
        if matches!(status, "absent" | "unmeasured" | "later") {
            return None;
        }
    }
    if entry
        .get("evidenceIssues")
        .and_then(Value::as_array)
        .is_some_and(|arr| !arr.is_empty())
    {
        return None;
    }
    let is_recollect = entry.get("needsRecollect").and_then(Value::as_bool) == Some(true)
        || entry.get("status").and_then(Value::as_str) == Some("recollect");
    if is_recollect && entry.get("spreadAccepted").and_then(Value::as_bool) != Some(true) {
        return None;
    }
    let mm = |key: &str| {
        entry
            .get(key)
            .and_then(Value::as_f64)
            .filter(|v| v.is_finite())
    };
    let safe = mm("safeMm")?;
    let as_built = mm("asBuiltMm");
    let field = id.rsplit("::").next().unwrap_or(id);
    let is_ext_appliance = (field.starts_with("washer_") || field.starts_with("stove_"))
        && matches!(
            field.rsplit('_').next().unwrap_or(""),
            "width" | "depth" | "height"
        )
        && entry.get("face").and_then(Value::as_str) == Some("ext");
    let role = match entry.get("geometricRole").and_then(Value::as_str) {
        Some(
            role @ ("qualitative"
            | "geometric_deviation"
            | "obstacle_extent"
            | "position"
            | "clearance"
            | "other"),
        ) => role,
        _ if field.contains("electrical_") && field.ends_with("_function") => "qualitative",
        _ if is_geometric_deviation_measure_id(id) => "geometric_deviation",
        _ if is_ext_appliance || is_obstacle_extent_measure_id(id) => "obstacle_extent",
        _ if field.ends_with("ceiling_drop_start")
            || field.contains("_position_")
            || is_signed_position_measure_id(id) =>
        {
            "position"
        }
        _ if [
            "width",
            "height",
            "length",
            "depth",
            "clearance",
            "diagonal",
            "opening",
            "underside_corner",
        ]
        .iter()
        .any(|token| field.contains(token)) =>
        {
            "clearance"
        }
        _ => "other",
    };
    let readings: Vec<_> = ["reading1", "reading2", "reading3"]
        .into_iter()
        .filter_map(mm)
        .collect();
    let extreme = |reducer: fn(f64, f64) -> f64, fallback: &str| {
        readings
            .iter()
            .copied()
            .reduce(reducer)
            .or_else(|| mm(fallback))
            .or(as_built)
    };
    match role {
        "qualitative" => None,
        "obstacle_extent" => Some(extreme(f64::max, "maxMm").unwrap_or(safe)),
        "geometric_deviation" => {
            let observed = if readings.is_empty() {
                [mm("minMm"), mm("maxMm"), as_built]
                    .into_iter()
                    .flatten()
                    .map(f64::abs)
                    .reduce(f64::max)
            } else {
                readings.iter().copied().map(f64::abs).reduce(f64::max)
            };
            Some(observed.unwrap_or(safe))
        }
        _ if role == "clearance"
            || (role == "position" && field.ends_with("ceiling_drop_start")) =>
        {
            Some(safe.min(extreme(f64::min, "minMm").unwrap_or(safe)))
        }
        _ => Some(safe),
    }
}

fn floor_tenth_mm(v: f64) -> f64 {
    let r = round_tenth_mm(v);
    if r <= v + 1e-12 {
        r
    } else {
        round_tenth_mm(r - 0.1)
    }
}

fn is_geometric_deviation_measure_id(id: &str) -> bool {
    let field = id.split("::").last().unwrap_or(id);
    field == "plumb"
        || field.ends_with("_plumb")
        || field.ends_with("_delta_x")
        || field.ends_with("_plumb_delta")
        || field.starts_with("flatness_")
        || field == "surface_regularity"
        || field == "support_level"
        || id.starts_with("level_")
        || id.contains("ceiling_slope")
}

fn is_signed_position_measure_id(id: &str) -> bool {
    id.contains("_sink_") && (id.ends_with("_x") || id.ends_with("_z"))
}

fn is_signed_measure_id(id: &str) -> bool {
    is_geometric_deviation_measure_id(id) || is_signed_position_measure_id(id)
}

fn is_obstacle_extent_measure_id(id: &str) -> bool {
    let id = id.rsplit("::").next().unwrap_or(id);
    if id.contains("_underside") || id.contains("_inner_") || id.contains("_cutout_") {
        return false;
    }
    let field = id;
    static EXTENT_FIELDS: OnceLock<Regex> = OnceLock::new();
    if EXTENT_FIELDS.get_or_init(|| Regex::new(concat!(
        r"(?:^sink_\d+_outer|^pro_counter_\d+_slab_thickness",
        r"|^(?:drain|gas_valve|water_valve|water_tap|other)_\d+_(?:width|depth|diameter)",
        r"|^pro_(?:drain_point|gas_valve|water_valve|water_tap|other)_\d+_(?:width|height|depth|diameter)",
        r"|^pro_sink_\d+_(?:backsplash|rim|apron|faucet|obstacle|wall_support|drain_point|water_point)(?:_[a-z0-9]+)*_(?:width|height|depth|thickness|section_width|section_thickness))$",
    )).unwrap()).is_match(field) {
        return true;
    }
    if field.starts_with("threshold_")
        && matches!(field.rsplit('_').next().unwrap_or(""), "height" | "depth")
    {
        return true;
    }
    if field.starts_with("table_")
        && matches!(
            field.rsplit('_').next().unwrap_or(""),
            "width" | "height" | "depth" | "length"
        )
    {
        return true;
    }
    if field.starts_with("rug_") && field.ends_with("_thickness") {
        return true;
    }
    if field.starts_with("opening_") && field.ends_with("_projection") {
        return true;
    }
    if (field.starts_with("outlet_") || field.starts_with("switch_")) && field.contains("_plate_") {
        return true;
    }
    if id.starts_with("pro_sink_") && (id.ends_with("_body_height") || id.ends_with("_body_depth"))
    {
        return true;
    }
    if id.starts_with("pro_ceiling_panel_") && id.ends_with("_drop") {
        return true;
    }
    if field.starts_with("baseboard_")
        || field.contains("_baseboard_")
        || field.starts_with("obstacle_")
            && matches!(
                field.rsplit('_').next().unwrap_or(""),
                "width" | "height" | "depth" | "projection"
            )
        || field.ends_with("_plate")
        || field.ends_with("_plate_width")
        || field.ends_with("_plate_height")
        || field.ends_with("_plate_depth")
        || field.ends_with("_plate_projection")
    {
        return true;
    }
    if id.contains("_sink_")
        && !id.contains("_inner_")
        && !id.contains("_cutout_")
        && (id.contains("_bracket_")
            || id.contains("_siphon_")
            || id.contains("_basin_")
            || id.contains("_support_")
            || id.contains("_shaft_")
            || id.contains("_pipe_")
            || id.contains("_trap_")
            || id.contains("_bowl_"))
        && (field.ends_with("_width")
            || field.ends_with("_height")
            || field.ends_with("_depth")
            || field.ends_with("_diameter")
            || field.ends_with("_arm_horizontal")
            || field.ends_with("_arm_vertical")
            || field.ends_with("_section_width")
            || field.ends_with("_section_thickness"))
    {
        return true;
    }
    if (field.starts_with("bowl_")
        || field.starts_with("trap_")
        || field.starts_with("pipe_")
        || field.starts_with("support_")
        || field.starts_with("bracket_"))
        && (field.ends_with("_width")
            || field.ends_with("_depth")
            || field.ends_with("_diameter")
            || field.ends_with("_arm_horizontal")
            || field.ends_with("_arm_vertical")
            || field.ends_with("_section_width")
            || field.ends_with("_section_thickness"))
    {
        return true;
    }
    if field.starts_with("beam_") && !field.ends_with("_to_wall") {
        return true;
    }
    if field.starts_with("shaft_") && !field.ends_with("_to_corner") {
        return matches!(
            field.rsplit('_').next().unwrap_or(""),
            "width" | "height" | "depth"
        );
    }
    if field.starts_with("ac_unit_")
        || field.starts_with("hood_")
        || field.starts_with("fridge_")
        || field.starts_with("panel_")
    {
        return matches!(
            field.rsplit('_').next().unwrap_or(""),
            "width" | "height" | "depth"
        );
    }
    if field.starts_with("cornice_")
        || field.starts_with("curtain_box_")
        || field.ends_with("_sill_depth")
        || field.ends_with("_frame_depth")
        || field == "structural_frame_depth"
        || field.ends_with("_thickness")
            && (field.starts_with("door_")
                || field.starts_with("window_")
                || field.starts_with("railing_")
                || field.contains("_slab_thickness"))
    {
        return true;
    }
    if id.starts_with("pillar_") && (id.ends_with("_width") || id.ends_with("_depth")) {
        return true;
    }
    if id.starts_with("pro_pillar_")
        || id.starts_with("pro_beam_")
        || id.starts_with("pro_shaft_")
        || id.starts_with("pro_ac_unit_")
        || id.starts_with("pro_electrical_panel_")
        || id.starts_with("pro_outlet_")
        || id.starts_with("pro_switch_")
        || id.starts_with("pro_water_point_")
        || id.starts_with("pro_gas_point_")
        || id.starts_with("pro_drain_")
    {
        return !id.contains("_position_")
            && (id.ends_with("_width")
                || id.ends_with("_height")
                || id.ends_with("_depth")
                || id.ends_with("_diameter"));
    }
    if id.contains("ceiling_drop")
        && !id.ends_with("_height_useful")
        && !id.contains("_underside_corner_")
        && !id.ends_with("_start")
        && !id.contains("_position_")
    {
        return true;
    }
    false
}

pub fn lean_mirror_session(session: &Value) -> Value {
    let Some(mut obj) = session.as_object().cloned() else {
        return session.clone();
    };
    obj.insert("widePhotoDataUrl".into(), Value::Null);
    obj.insert("widePhotos".into(), json!([]));
    obj.insert("clarifiedPhotos".into(), json!([]));
    // AF-14: Strip heavy nested frozen snapshots and revision histories from lean local/snapshot mirrors
    obj.insert("frozenSnapshot".into(), Value::Null);
    obj.insert("previousFrozenRevision".into(), Value::Null);
    obj.insert("documentRevisions".into(), json!([]));
    if let Some(projects) = obj.get_mut("surveyProjects").and_then(Value::as_array_mut) {
        for proj in projects.iter_mut() {
            if let Some(doc_state) = proj
                .as_object_mut()
                .and_then(|p| p.get_mut("docRevisionState"))
                .and_then(Value::as_object_mut)
            {
                doc_state.insert("frozenSnapshot".into(), Value::Null);
                doc_state.insert("previousFrozenRevision".into(), Value::Null);
                doc_state.insert("documentRevisions".into(), json!([]));
            }
        }
    }
    if let Some(measures) = obj.get_mut("measures").and_then(Value::as_object_mut) {
        for mval in measures.values_mut() {
            if let Some(mobj) = mval.as_object_mut() {
                mobj.insert("attachments".into(), json!([]));
            }
        }
    }
    if let Some(conflicts) = obj
        .get_mut("measureConflicts")
        .and_then(Value::as_object_mut)
    {
        for cval in conflicts.values_mut() {
            if let Some(variants) = cval
                .as_object_mut()
                .and_then(|c| c.get_mut("variants"))
                .and_then(Value::as_array_mut)
            {
                for variant in variants.iter_mut() {
                    if let Some(vobj) = variant.as_object_mut() {
                        vobj.insert("attachments".into(), json!([]));
                    }
                }
            }
        }
    }
    strip_embedded_media(&Value::Object(obj), 0)
}

pub fn check_expected_revision(body: &Value, previous_revision: u64) -> Option<Value> {
    let expected = body.get("expectedServerRevision").and_then(Value::as_i64);
    let Some(exp) = expected.filter(|&n| n >= 0) else {
        return Some(json!({
            "ok": false,
            "status": 409,
            "code": "CLIENT_UPGRADE_REQUIRED",
            "error": "Atualize o app e puxe a revisão do cômodo antes de enviar."
        }));
    };
    if exp as u64 != previous_revision {
        return Some(json!({
            "ok": false,
            "status": 409,
            "code": "VERSION_CONFLICT",
            "serverRevision": previous_revision,
            "error": "Outro aparelho alterou esta sessão. Puxe e revise antes de enviar."
        }));
    }
    None
}

pub fn deleted_session_result() -> Value {
    json!({
        "ok": false,
        "status": 410,
        "code": "SESSION_DELETED",
        "error": "Sessão excluída no servidor. Restaure como novo ambiente."
    })
}

pub fn parse_rfc3339_or_now(raw: Option<&Value>) -> DateTime<Utc> {
    raw.and_then(Value::as_str)
        .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|dt| dt.with_timezone(&Utc))
        .unwrap_or_else(Utc::now)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn focused_completion_matches_js_and_reopens_after_a_reading_changes() {
        let id = "target_p_focused::width_1";
        let raw = json!({
            "id": "sess_completion_contract",
            "activeProjectId": "p_focused",
            "surveyProjects": [{
                "id": "p_focused", "kind": "curtain", "name": "Cortina",
                "openingCount": 1, "status": "completed",
                "completionSignature": "v3:9db6a56e80c092f627574b02ad94384e"
            }],
            "measures": { (id): { "id": id, "status": "ok", "asBuiltMm": 1200.1, "safeMm": 1200.1 } }
        });
        let hydrated = hydrate_session(&raw).unwrap();
        assert_eq!(
            list_survey_projects(&hydrated, false)[0]["status"],
            "completed"
        );
        let mut changed = hydrated.clone();
        changed["measures"][id]["asBuiltMm"] = json!(1198.1);
        assert_eq!(
            list_survey_projects(&hydrate_session(&changed).unwrap(), false)[0]["status"],
            "in_progress"
        );
        let mut started = raw.clone();
        started["surveyProjects"][0]["status"] = json!("started");
        started["measures"] = json!({});
        assert_eq!(
            list_survey_projects(&hydrate_session(&started).unwrap(), false)[0]["status"],
            "started"
        );
    }

    #[test]
    fn rejected_spread_with_three_readings_keeps_safe_mm_empty() {
        let id = "target_p_wall::pro_pillar_1_width";
        let raw = json!({
            "id": "sess_recollect_contract",
            "measures": { (id): {
                "status": "recollect", "needsRecollect": true, "reading1": 20,
                "reading2": 24, "reading3": 31, "minMm": 20, "safeMm": 20
            }}
        });
        let hydrated = hydrate_session(&raw).unwrap();
        assert!(hydrated["measures"][id]["safeMm"].is_null());
        assert_eq!(
            effective_safe_mm(hydrated["measures"][id].as_object().unwrap(), id),
            None
        );
        assert!(is_obstacle_extent_measure_id(id));
    }

    #[test]
    fn session_envelope_roundtrip_and_schema_gate() {
        let raw = json!({
            "id": "sess_test_12345",
            "sessionSchemaVersion": 10,
            "roomName": "Cozinha Gourmet",
            "stage": "guided_measure",
            "measures": {
                "wall_A_length": { "asBuiltMm": 3421, "minMm": 3420, "status": "ok" }
            }
        });
        assert!(check_sync_session_schema(&raw).is_none());

        let old = json!({ "id": "sess_test_12345", "sessionSchemaVersion": 9 });
        assert_eq!(
            check_sync_session_schema(&old).unwrap().code(),
            "CLIENT_UPGRADE_REQUIRED"
        );

        let hydrated = parse_session_file_value(&raw).unwrap();
        assert_eq!(hydrated["measures"]["wall_1_length"]["asBuiltMm"], 3421.0);
        assert_eq!(hydrated["measures"]["wall_1_length"]["safeMm"], 3420.0);

        let env = build_session_file(&hydrated, false, false);
        let reparsed = parse_session_file_value(&env).unwrap();
        assert_eq!(reparsed["roomName"], "Cozinha Gourmet");
        assert_eq!(count_filled_measures(reparsed.get("measures")), 1);
    }

    #[test]
    fn survey_projects_omit_null_lifecycle_fields_and_normalize_design_mm_and_z_timestamps() {
        let raw = json!({
            "id": "sess_ddl7_parity",
            "sessionSchemaVersion": 10,
            "roomName": "Sala DDL7",
            "stage": "guided_measure",
            "surveyProjects": [{
                "id": "proj_niche_1",
                "name": "Nicho TV",
                "kind": "niche",
                "archived": false,
                "status": "in_progress",
                "startedAt": null,
                "completedAt": null,
                "statusUpdatedAt": "2026-11-22T12:00:00.000Z"
            }],
            "measures": {
                "wall_1_length": {
                    "asBuiltMm": 2500.04,
                    "designMm": 2500.06,
                    "status": "ok"
                }
            }
        });
        let hydrated = hydrate_session(&raw).unwrap();
        assert_eq!(hydrated["measures"]["wall_1_length"]["designMm"], 2500.1);
        let sp_niche = hydrated["surveyProjects"]
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["id"] == "proj_niche_1")
            .unwrap();
        assert!(sp_niche.get("startedAt").is_none());
        assert!(sp_niche.get("completedAt").is_none());
        assert_eq!(sp_niche["statusUpdatedAt"], "2026-11-22T12:00:00.000Z");

        let entry = entry_from_session(&hydrated);
        let esp_niche = entry["surveyProjects"]
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["id"] == "proj_niche_1")
            .unwrap();
        assert!(esp_niche.get("startedAt").is_none());
        assert!(esp_niche.get("completedAt").is_none());
        assert!(entry["updatedAt"].as_str().unwrap().ends_with('Z'));
    }

    #[test]
    fn occ_revision_schema_guard_deleted_media_and_millis_z_timestamp_contracts() {
        let ts = now_rfc3339_millis_z();
        assert_eq!(
            ts.len(),
            24,
            "expected strict YYYY-MM-DDTHH:MM:SS.sssZ: {ts}"
        );
        assert!(ts.ends_with('Z') && ts.as_bytes()[19] == b'.');

        // Missing or negative expectedServerRevision -> CLIENT_UPGRADE_REQUIRED
        let missing_rev = check_expected_revision(&json!({ "id": "room_1" }), 0).unwrap();
        assert_eq!(missing_rev["code"], "CLIENT_UPGRADE_REQUIRED");

        // Revision mismatch -> VERSION_CONFLICT with current serverRevision
        let conflict = check_expected_revision(&json!({ "expectedServerRevision": 2 }), 5).unwrap();
        assert_eq!(conflict["code"], "VERSION_CONFLICT");
        assert_eq!(conflict["serverRevision"], 5);
        assert!(check_expected_revision(&json!({ "expectedServerRevision": 5 }), 5).is_none());

        // Future sessionSchemaVersion rejected
        let future_schema = check_sync_session_schema(
            &json!({ "sessionSchemaVersion": SESSION_SCHEMA_VERSION + 1 }),
        )
        .unwrap();
        assert_eq!(future_schema.code(), "CLIENT_UPGRADE_REQUIRED");

        // DeletedMediaItem tombstones strip wide and step attachment entries
        let tiny_png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
        let raw = json!({
            "id": "room_del_media",
            "widePhotos": [
                { "id": "w_keep", "dataUrl": tiny_png },
                { "id": "w_drop", "dataUrl": tiny_png }
            ],
            "measures": {
                "wall_1_length": {
                    "asBuiltMm": 3000,
                    "attachments": [
                        { "id": "att_drop", "dataUrl": tiny_png }
                    ]
                }
            }
        });
        let tombstones = normalize_deleted_media(Some(&json!([
            { "kind": "wide", "id": "w_drop" },
            { "kind": "attachment", "id": "att_drop", "stepId": "wall_1_length" }
        ])));
        let cleaned = apply_deleted_media(&raw, &tombstones);
        assert_eq!(cleaned["widePhotos"].as_array().unwrap().len(), 1);
        assert_eq!(cleaned["widePhotos"][0]["id"], "w_keep");
        assert!(cleaned["measures"]["wall_1_length"]["attachments"]
            .as_array()
            .unwrap()
            .is_empty());
    }

    #[test]
    fn survey_project_tombstones_and_whole_reset_strip_deleted_projects_and_measures() {
        let tiny_png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
        let prev_stored = json!({
            "id": "room_suite_2304",
            "measures": {
                "wall_1_length": {
                    "asBuiltMm": 3400,
                    "status": "ok",
                    "updatedAt": "2026-11-30T01:00:00.000Z",
                    "attachments": [{ "id": "att_w1", "dataUrl": tiny_png }]
                },
                "target_p_drop::width_1": {
                    "asBuiltMm": 1800,
                    "status": "ok",
                    "updatedAt": "2026-11-30T01:05:00.000Z",
                    "attachments": [{ "id": "att_drop", "dataUrl": tiny_png }]
                },
                "target_p_keep::width_1": {
                    "asBuiltMm": 2420,
                    "status": "ok",
                    "updatedAt": "2026-11-30T01:10:00.000Z",
                    "attachments": [{ "id": "att_keep", "dataUrl": tiny_png }]
                }
            }
        });
        let incoming_deleted = json!({
            "id": "room_suite_2304",
            "wholeResetAt": "2026-11-30T01:30:00.000Z",
            "surveyProjectRemovedIds": ["whole", "p_drop"],
            "proSequence": [{ "id": "pro_wall_1", "kind": "wall", "order": 1 }],
            "surveyProjects": [
                {
                    "id": "whole",
                    "name": "Levantamento completo",
                    "kind": "room",
                    "archived": false,
                    "status": "in_progress",
                    "startedAt": "2026-11-30T00:50:00.000Z"
                },
                {
                    "id": "p_drop",
                    "name": "Descartado",
                    "kind": "wall",
                    "archived": false,
                    "status": "in_progress"
                },
                {
                    "id": "p_keep",
                    "name": "Painel TV Suíte",
                    "kind": "wall",
                    "archived": false,
                    "status": "in_progress"
                }
            ],
            "measures": {
                "wall_1_length": {
                    "asBuiltMm": 3400,
                    "status": "ok",
                    "updatedAt": "2026-11-30T01:00:00.000Z"
                },
                "target_p_keep::width_1": {
                    "asBuiltMm": 2420,
                    "status": "ok",
                    "updatedAt": "2026-11-30T01:10:00.000Z",
                    "attachments": []
                }
            }
        });

        let media_merged =
            merge_stored_session_media(&incoming_deleted, Some(&prev_stored), false, true, true);
        let hydrated = hydrate_session(&media_merged).unwrap();
        let visible = list_survey_projects(&hydrated, true);
        assert_eq!(visible.len(), 1);
        assert_eq!(visible[0]["id"], "p_keep");
        assert!(hydrated["proSequence"].as_array().unwrap().is_empty());
        let m_obj = hydrated["measures"].as_object().unwrap();
        assert!(!m_obj.contains_key("wall_1_length"));
        assert!(!m_obj.contains_key("target_p_drop::width_1"));
        assert_eq!(m_obj["target_p_keep::width_1"]["asBuiltMm"], json!(2420.0));
        assert_eq!(
            m_obj["target_p_keep::width_1"]["attachments"]
                .as_array()
                .unwrap()
                .len(),
            1
        );
    }

    #[test]
    fn hydrate_preserves_obstacle_max_and_signed_plumb_and_cleans_na_uncollected() {
        let raw = json!({
            "id": "sess_v225_parity",
            "surveyProjects": [
                {
                    "id": "p_curtain",
                    "name": "Cortina Sala",
                    "kind": "curtain",
                    "archived": false,
                    "mounting": "ceiling"
                }
            ],
            "measures": {
                "target_p_curtain::obstacle_1_depth": {
                    "reading1": 40,
                    "reading2": 45,
                    "reading3": 42,
                    "minMm": 40,
                    "maxMm": 45,
                    "asBuiltMm": 42,
                    "safeMm": 45,
                    "status": "ok"
                },
                "target_p_curtain::plumb": {
                    "reading1": -8,
                    "reading2": -6,
                    "reading3": -7,
                    "minMm": -8,
                    "maxMm": -6,
                    "asBuiltMm": -7,
                    "safeMm": -7,
                    "status": "ok"
                },
                "target_p_curtain::baseboard_height": {
                    "reading1": 70,
                    "minMm": 70,
                    "asBuiltMm": 70,
                    "notApplicable": true,
                    "status": "absent",
                    "alertAcknowledgedSignature": "sig_old"
                },
                "target_p_curtain::width_1": {
                    "asBuiltMm": 1800,
                    "safeMm": 1798,
                    "status": "later"
                }
            },
            "measureConflicts": {
                "target_p_curtain::width_2": {
                    "variants": [
                        {
                            "asBuiltMm": 1800,
                            "attachments": [{"id": "att_c1", "dataUrl": "data:image/png;base64,AAAA"}]
                        }
                    ]
                }
            }
        });
        let hydrated = hydrate_session(&raw).unwrap();
        let m = hydrated["measures"].as_object().unwrap();
        assert_eq!(
            m["target_p_curtain::obstacle_1_depth"]["safeMm"],
            json!(40.0)
        );
        assert_eq!(
            effective_safe_mm(
                m["target_p_curtain::obstacle_1_depth"].as_object().unwrap(),
                "target_p_curtain::obstacle_1_depth"
            ),
            Some(45.0)
        );
        assert_eq!(m["target_p_curtain::plumb"]["safeMm"], json!(-7.0));
        assert!(m["target_p_curtain::baseboard_height"]["reading1"].is_null());
        assert!(m["target_p_curtain::baseboard_height"]["alertAcknowledgedSignature"].is_null());
        assert!(m["target_p_curtain::width_1"]["asBuiltMm"].is_null());
        assert!(m["target_p_curtain::width_1"]["safeMm"].is_null());
        let projs = list_survey_projects(&hydrated, false);
        assert_eq!(projs.len(), 1);
        assert_eq!(projs[0]["status"], json!("in_progress"));

        let lean = lean_mirror_session(&hydrated);
        assert_eq!(
            lean["measureConflicts"]["target_p_curtain::width_2"]["variants"][0]["attachments"],
            json!([])
        );

        // ASB-2026-R2-03: Signed sink coordinates (_sink_..._[xz]), level_*, proo_sink_* obstacle safeMm & floor_tenth_mm
        let r2_raw = json!({
            "id": "room_r203_parity",
            "measures": {
                "proo_sink_1_drain_x": {
                    "reading1": -145.0,
                    "reading2": -145.0,
                    "reading3": -145.0,
                    "minMm": -145.0,
                    "maxMm": -145.0,
                    "asBuiltMm": -145.0,
                    "safeMm": -145.0,
                    "status": "ok"
                },
                "level_1": {
                    "reading1": -12.0,
                    "reading2": -12.0,
                    "reading3": -12.0,
                    "minMm": -12.0,
                    "maxMm": -12.0,
                    "asBuiltMm": -12.0,
                    "safeMm": -12.0,
                    "status": "ok"
                },
                "proo_sink_1_bowl_width": {
                    "reading1": 510.0,
                    "reading2": 514.0,
                    "reading3": 518.0,
                    "minMm": 510.0,
                    "maxMm": 518.0,
                    "asBuiltMm": 514.0,
                    "safeMm": 510.0,
                    "status": "ok"
                },
                "wall_1_length": {
                    "reading1": 1000.26,
                    "reading2": 1000.3,
                    "reading3": 1000.34,
                    "minMm": 1000.26,
                    "maxMm": 1000.34,
                    "asBuiltMm": 1000.3,
                    "safeMm": 1000.26,
                    "status": "ok"
                }
            }
        });
        let r2_hyd = hydrate_session(&r2_raw).unwrap();
        let rm = r2_hyd["measures"].as_object().unwrap();
        assert_eq!(rm["proo_sink_1_drain_x"]["safeMm"], json!(-145.0));
        assert_eq!(rm["level_1"]["safeMm"], json!(-12.0));
        assert_eq!(
            effective_safe_mm(
                rm["proo_sink_1_bowl_width"].as_object().unwrap(),
                "proo_sink_1_bowl_width"
            ),
            Some(518.0)
        );
        assert_eq!(rm["wall_1_length"]["safeMm"], json!(1000.2));

        // AF-14 & AF-25: lean_mirror_session strips frozenSnapshot/documentRevisions;
        // count_filled_measures includes unmeasured + pointFunction; entry_from_session keeps movedFrom
        let v232_raw = json!({
            "id": "room_v232_parity",
            "roomName": "Cozinha",
            "frozenSnapshot": { "measures": { "wall_1_length": { "asBuiltMm": 1000.0 } } },
            "previousFrozenRevision": { "id": "rev_1" },
            "documentRevisions": [{ "id": "rev_1" }],
            "surveyProjects": [{
                "id": "proj_sink",
                "name": "Armário pia",
                "kind": "sink",
                "status": "in_progress",
                "movedFrom": {
                    "sourceSessionId": "room_old",
                    "sourceRoomName": "Lavanderia",
                    "movedAt": "2026-12-08T10:00:00.000Z"
                }
            }],
            "measures": {
                "m_ok": { "asBuiltMm": 900.0, "status": "ok" },
                "m_unmeasured": { "status": "unmeasured", "unmeasuredReason": "Armário fixo" },
                "m_point_fn": { "status": "ok", "pointFunction": "tomada_220v" },
                "m_later": { "status": "later", "measureLater": true }
            }
        });
        assert_eq!(count_filled_measures(v232_raw.get("measures")), 3);
        let lean_v232 = lean_mirror_session(&v232_raw);
        assert_eq!(lean_v232["frozenSnapshot"], Value::Null);
        assert_eq!(lean_v232["previousFrozenRevision"], Value::Null);
        assert_eq!(lean_v232["documentRevisions"], json!([]));
        let entry_v232 = entry_from_session(&v232_raw);
        assert_eq!(entry_v232["measureCount"], json!(3));
        assert_eq!(
            entry_v232["surveyProjects"][0]["movedFrom"]["sourceRoomName"],
            json!("Lavanderia")
        );
    }
}
