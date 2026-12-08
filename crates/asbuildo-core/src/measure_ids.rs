use crate::{is_forbidden_key, media::is_stored_image_payload, MAX_STEP_ATTACHMENTS};
use chrono::DateTime;
use serde_json::{Map, Value};
use std::collections::{HashMap, HashSet};

pub const MEASURE_ID_ALIASES: &[(&str, &str)] = &[
    ("width_near_fridge", "width_1"),
    ("width_near_stove", "width_2"),
    ("width_near_sink", "width_3"),
    ("width_zone_1", "width_1"),
    ("width_zone_2", "width_2"),
    ("width_zone_3", "width_3"),
    ("wall_A_length", "wall_1_length"),
    ("wall_B_length", "wall_2_length"),
    ("wall_C_length", "wall_3_length"),
    ("door_width", "door_1_width"),
    ("door_height", "door_1_height"),
    ("door_to_corner", "door_1_to_corner"),
    ("window_width", "window_1_width"),
    ("window_sill_height", "window_1_sill_height"),
    ("window_opening_height", "window_1_opening_height"),
    ("pillar_width", "pillar_1_width"),
    ("pillar_depth", "pillar_1_depth"),
    ("pillar_to_wall_left", "pillar_1_to_wall_a"),
    ("pillar_to_wall_right", "pillar_1_to_wall_b"),
    ("clearance_to_room", "pillar_1_clearance"),
    ("fridge_width", "fridge_1_width"),
    ("fridge_depth", "fridge_1_depth"),
    ("fridge_height", "fridge_1_height"),
    ("stove_width", "stove_1_width"),
    ("counter_length", "counter_1_length"),
    ("counter_depth", "counter_1_depth"),
    ("countertop_height", "counter_1_height"),
    ("sink_outer", "sink_1_outer"),
    ("tank_height", "sink_1_height"),
    ("outlet_height_main", "outlet_1_height"),
    ("switch_height", "switch_1_height"),
    ("ceiling_wall_mid_A", "ceiling_wall_mid_1"),
    ("ceiling_wall_mid_B", "ceiling_wall_mid_2"),
    ("baseboard_height", "baseboard_1_height"),
    ("baseboard_thickness", "baseboard_1_thickness"),
];

pub fn resolve_canonical_measure_id(id: &str) -> &str {
    if id.is_empty() {
        return id;
    }
    for (alias, canonical) in MEASURE_ID_ALIASES {
        if *alias == id {
            return canonical;
        }
    }
    id
}

fn entry_completeness(entry: &Map<String, Value>) -> u8 {
    let status = entry.get("status").and_then(Value::as_str).unwrap_or("");
    let na = entry
        .get("notApplicable")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let needs_recollect = entry
        .get("needsRecollect")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let has_as_built = entry
        .get("asBuiltMm")
        .and_then(Value::as_f64)
        .is_some_and(f64::is_finite);

    let has_point_function = entry
        .get("pointFunction")
        .and_then(Value::as_str)
        .is_some_and(|s| !s.trim().is_empty());

    if status == "unmeasured"
        || ((has_as_built || (status == "ok" && has_point_function))
            && !needs_recollect
            && !na
            && status != "absent")
    {
        return 4;
    }
    if na || status == "absent" {
        return 3;
    }
    let has_partial = needs_recollect
        || status == "recollect"
        || entry.get("reading1").and_then(Value::as_f64).is_some()
        || entry.get("minMm").and_then(Value::as_f64).is_some();
    if has_partial {
        return 2;
    }
    1
}

fn parse_ts_ms(entry: &Map<String, Value>) -> i64 {
    entry
        .get("updatedAt")
        .and_then(Value::as_str)
        .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|dt| dt.timestamp_millis())
        .unwrap_or(0)
}

type MeasureCandidate = (String, Map<String, Value>);

pub fn migrate_measure_ids(measures: &Map<String, Value>) -> Map<String, Value> {
    let mut grouped: HashMap<String, Vec<MeasureCandidate>> = HashMap::new();
    for (raw_key, val) in measures {
        if is_forbidden_key(raw_key) {
            continue;
        }
        let Some(obj) = val.as_object() else {
            continue;
        };
        let canonical = resolve_canonical_measure_id(raw_key).to_string();
        grouped
            .entry(canonical)
            .or_default()
            .push((raw_key.clone(), obj.clone()));
    }

    let mut out = Map::new();
    let mut keys: Vec<String> = grouped.keys().cloned().collect();
    keys.sort();

    for canonical in keys {
        let mut candidates = grouped.remove(&canonical).unwrap_or_default();
        candidates.sort_by(|(id_a, a), (id_b, b)| {
            let comp = entry_completeness(b).cmp(&entry_completeness(a));
            if comp != std::cmp::Ordering::Equal {
                return comp;
            }
            let ts = parse_ts_ms(b).cmp(&parse_ts_ms(a));
            if ts != std::cmp::Ordering::Equal {
                return ts;
            }
            let canon_pref = (id_b == &canonical).cmp(&(id_a == &canonical));
            if canon_pref != std::cmp::Ordering::Equal {
                return canon_pref;
            }
            id_a.cmp(id_b)
        });

        let Some((_, mut winner)) = candidates.first().cloned() else {
            continue;
        };
        winner.insert("id".to_string(), Value::String(canonical.clone()));

        if candidates.len() > 1 {
            let mut notes = Vec::new();
            let mut seen_notes = HashSet::new();
            let mut attachments = Vec::new();
            let mut seen_att = HashSet::new();

            for (_, cand) in &candidates {
                if let Some(n) = cand
                    .get("notes")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    if seen_notes.insert(n.to_string()) {
                        notes.push(n.to_string());
                    }
                }
                if let Some(arr) = cand.get("attachments").and_then(Value::as_array) {
                    for att in arr {
                        let Some(att_obj) = att.as_object() else {
                            continue;
                        };
                        let mpid = att_obj
                            .get("measurementPhotoId")
                            .and_then(Value::as_str)
                            .unwrap_or("");
                        let durl = att_obj.get("dataUrl").and_then(Value::as_str).unwrap_or("");
                        let key = if !mpid.is_empty() {
                            format!("ref:{mpid}")
                        } else if is_stored_image_payload(durl) || durl.is_empty() {
                            if !durl.is_empty() {
                                durl.to_string()
                            } else if let Some(aid) = att_obj
                                .get("id")
                                .and_then(Value::as_str)
                                .filter(|s| !s.is_empty())
                            {
                                format!("stub:{aid}")
                            } else {
                                continue;
                            }
                        } else {
                            continue;
                        };
                        if attachments.len() < MAX_STEP_ATTACHMENTS && seen_att.insert(key) {
                            attachments.push(Value::Object(att_obj.clone()));
                        }
                    }
                }
            }
            if !notes.is_empty() {
                winner.insert("notes".to_string(), Value::String(notes.join("\n---\n")));
            }
            if !attachments.is_empty() {
                winner.insert("attachments".to_string(), Value::Array(attachments));
            }
            let winner_has_design = winner
                .get("designMm")
                .and_then(Value::as_f64)
                .is_some_and(f64::is_finite);
            if !winner_has_design {
                if let Some(design_val) = candidates.iter().find_map(|(_, cand)| {
                    cand.get("designMm")
                        .filter(|v| v.as_f64().is_some_and(f64::is_finite))
                        .cloned()
                }) {
                    winner.insert("designMm".to_string(), design_val);
                }
            }
        }

        out.insert(canonical, Value::Object(winner));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn resolves_aliases_and_merges_collisions() {
        assert_eq!(
            resolve_canonical_measure_id("wall_A_length"),
            "wall_1_length"
        );
        assert_eq!(
            resolve_canonical_measure_id("baseboard_note"),
            "baseboard_note"
        );

        let raw = json!({
            "wall_A_length": { "id": "wall_A_length", "asBuiltMm": 3000, "status": "ok", "notes": "antiga" },
            "wall_1_length": { "id": "wall_1_length", "reading1": 3005, "notes": "nova", "designMm": 3010.0 }
        });
        let migrated = migrate_measure_ids(raw.as_object().unwrap());
        assert_eq!(migrated.len(), 1);
        assert_eq!(migrated["wall_1_length"]["asBuiltMm"], 3000);
        assert_eq!(migrated["wall_1_length"]["notes"], "antiga\n---\nnova");
        assert_eq!(migrated["wall_1_length"]["designMm"], 3010.0);
    }
}
