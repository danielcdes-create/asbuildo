use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;

pub const MODULE_IDS: &[&str] = &[
    "core",
    "pillar",
    "baseboard",
    "door",
    "window",
    "ceiling_drop",
    "floor_levelness",
    "wall_plumb",
    "counter",
    "fridge",
    "stove",
    "sink_tank",
    "mep",
    "niche",
    "cabinet_run",
    "beam",
    "ac_unit",
    "shaft",
    "curtains",
    "slope",
    "finishes",
    "extras",
    "appliance_column",
    "washer",
    "hood",
    "railing",
    "stair",
    "shower_box",
    "table",
    "rug",
];

pub const COUNTABLE_KINDS: &[(&str, u32, u32)] = &[
    ("wall", 6, 4),
    ("width", 3, 1),
    ("custom", 10, 5),
    ("door", 6, 1),
    ("window", 6, 1),
    ("curtain", 6, 1),
    ("niche", 6, 1),
    ("switch", 6, 1),
    ("outlet", 8, 1),
    ("panel", 3, 1),
    ("ac_unit", 3, 1),
    ("pillar", 4, 1),
    ("ceiling_drop", 4, 1),
    ("counter", 4, 1),
    ("baseboard", 4, 1),
    ("wall_plumb", 4, 1),
    ("cabinet_run", 4, 1),
    ("beam", 4, 1),
    ("cornice", 4, 1),
    ("threshold", 4, 1),
    ("shaft", 4, 1),
    ("railing", 4, 1),
    ("table", 4, 1),
    ("rug", 4, 1),
    ("floor_pair", 4, 1),
    ("fridge", 2, 1),
    ("stove", 2, 1),
    ("sink", 2, 1),
    ("appliance_column", 2, 1),
    ("washer", 2, 1),
    ("hood", 2, 1),
    ("stair", 2, 1),
    ("shower_box", 2, 1),
];

pub fn countable_spec(kind: &str) -> Option<(u32, u32)> {
    COUNTABLE_KINDS
        .iter()
        .find(|(k, _, _)| *k == kind)
        .map(|(_, max, def)| (*max, *def))
}

pub fn builtin_profile_modules(profile_id: &str) -> Option<&'static [&'static str]> {
    match profile_id {
        "essential" => Some(&["core", "door", "window"]),
        "generic" => Some(&[
            "core",
            "door",
            "window",
            "baseboard",
            "floor_levelness",
            "wall_plumb",
            "mep",
            "slope",
            "finishes",
            "extras",
            "pillar",
            "beam",
            "niche",
            "stair",
            "table",
            "rug",
        ]),
        "kitchen" => Some(&[
            "core",
            "pillar",
            "baseboard",
            "door",
            "window",
            "ceiling_drop",
            "floor_levelness",
            "wall_plumb",
            "counter",
            "fridge",
            "stove",
            "sink_tank",
            "appliance_column",
            "hood",
            "cabinet_run",
            "shaft",
            "mep",
            "slope",
            "finishes",
            "extras",
        ]),
        "kitchen_service" => Some(&[
            "core",
            "pillar",
            "baseboard",
            "door",
            "window",
            "ceiling_drop",
            "floor_levelness",
            "wall_plumb",
            "counter",
            "fridge",
            "stove",
            "sink_tank",
            "appliance_column",
            "hood",
            "washer",
            "cabinet_run",
            "niche",
            "ac_unit",
            "curtains",
            "shaft",
            "mep",
            "slope",
            "finishes",
            "extras",
        ]),
        "laundry" => Some(&[
            "core",
            "door",
            "window",
            "baseboard",
            "floor_levelness",
            "wall_plumb",
            "sink_tank",
            "counter",
            "washer",
            "cabinet_run",
            "niche",
            "shaft",
            "mep",
            "slope",
            "finishes",
            "extras",
        ]),
        "bathroom" => Some(&[
            "core",
            "door",
            "window",
            "baseboard",
            "floor_levelness",
            "wall_plumb",
            "counter",
            "sink_tank",
            "niche",
            "cabinet_run",
            "ceiling_drop",
            "curtains",
            "shower_box",
            "shaft",
            "mep",
            "slope",
            "finishes",
            "extras",
        ]),
        "living" => Some(&[
            "core",
            "door",
            "window",
            "curtains",
            "baseboard",
            "floor_levelness",
            "wall_plumb",
            "niche",
            "cabinet_run",
            "ac_unit",
            "pillar",
            "beam",
            "ceiling_drop",
            "table",
            "rug",
            "mep",
            "slope",
            "finishes",
            "extras",
        ]),
        "closet_office" => Some(&[
            "core",
            "door",
            "window",
            "curtains",
            "baseboard",
            "floor_levelness",
            "wall_plumb",
            "cabinet_run",
            "niche",
            "beam",
            "ac_unit",
            "mep",
            "slope",
            "finishes",
            "extras",
        ]),
        "balcony" => Some(&[
            "core",
            "door",
            "window",
            "curtains",
            "baseboard",
            "floor_levelness",
            "wall_plumb",
            "counter",
            "sink_tank",
            "cabinet_run",
            "pillar",
            "beam",
            "railing",
            "table",
            "mep",
            "slope",
            "finishes",
            "extras",
        ]),
        "garage_storage" => Some(&[
            "core",
            "door",
            "window",
            "baseboard",
            "floor_levelness",
            "wall_plumb",
            "pillar",
            "beam",
            "counter",
            "cabinet_run",
            "shaft",
            "stair",
            "mep",
            "slope",
            "finishes",
            "extras",
        ]),
        "commercial" => Some(&[
            "core",
            "door",
            "window",
            "baseboard",
            "floor_levelness",
            "wall_plumb",
            "counter",
            "cabinet_run",
            "table",
            "rug",
            "pillar",
            "beam",
            "shaft",
            "ceiling_drop",
            "mep",
            "slope",
            "finishes",
            "extras",
        ]),
        "gypsum" => Some(&[
            "core",
            "door",
            "window",
            "ceiling_drop",
            "beam",
            "curtains",
            "ac_unit",
            "mep",
            "slope",
            "finishes",
            "extras",
        ]),
        "window_treatments" => Some(&[
            "core",
            "door",
            "window",
            "curtains",
            "beam",
            "ceiling_drop",
            "ac_unit",
            "finishes",
            "extras",
        ]),
        _ => None,
    }
}

pub const BUILTIN_PROFILE_IDS: &[&str] = &[
    "essential",
    "generic",
    "kitchen",
    "kitchen_service",
    "laundry",
    "bathroom",
    "living",
    "closet_office",
    "balcony",
    "garage_storage",
    "commercial",
    "gypsum",
    "window_treatments",
];

pub fn clamp_qty(value: f64, max: u32) -> u32 {
    if !value.is_finite() {
        return 1;
    }
    let floored = value.floor();
    if floored < 1.0 {
        1
    } else if floored > max as f64 {
        max
    } else {
        floored as u32
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SurveyScope {
    pub profile_id: String,
    pub modules: BTreeMap<String, bool>,
    pub quantities: BTreeMap<String, u32>,
}

pub fn create_survey_scope(profile_id: &str) -> SurveyScope {
    let resolved = if builtin_profile_modules(profile_id).is_some() {
        profile_id
    } else {
        "essential"
    };
    let active = builtin_profile_modules(resolved).unwrap_or(&["core", "door", "window"]);
    let mut modules = BTreeMap::new();
    for mid in MODULE_IDS {
        modules.insert((*mid).to_string(), active.contains(mid));
    }
    modules.insert("core".to_string(), true);

    let mut quantities = BTreeMap::new();
    for (kind, _, def) in COUNTABLE_KINDS {
        quantities.insert((*kind).to_string(), *def);
    }

    SurveyScope {
        profile_id: resolved.to_string(),
        modules,
        quantities,
    }
}

pub fn normalize_survey_scope(raw: Option<&Value>) -> SurveyScope {
    let obj = raw.and_then(Value::as_object);
    let requested = obj
        .and_then(|o| o.get("profileId"))
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or("essential");

    let (profile_id, base_id) = if builtin_profile_modules(requested).is_some() {
        (requested.to_string(), requested)
    } else if requested.starts_with("custom:") && requested.len() > 7 {
        (requested.to_string(), "generic")
    } else {
        ("essential".to_string(), "essential")
    };

    let mut scope = create_survey_scope(base_id);
    scope.profile_id = profile_id;

    if let Some(raw_mods) = obj
        .and_then(|o| o.get("modules"))
        .and_then(Value::as_object)
    {
        if let Some(legacy_ka) = raw_mods.get("kitchen_appliances").and_then(Value::as_bool) {
            if !raw_mods.contains_key("fridge") {
                scope.modules.insert("fridge".to_string(), legacy_ka);
            }
            if !raw_mods.contains_key("stove") {
                scope.modules.insert("stove".to_string(), legacy_ka);
            }
        }
        for mid in MODULE_IDS {
            if let Some(flag) = raw_mods.get(*mid).and_then(Value::as_bool) {
                scope.modules.insert((*mid).to_string(), flag);
            }
        }
    }
    scope.modules.insert("core".to_string(), true);

    if let Some(raw_qtys) = obj
        .and_then(|o| o.get("quantities"))
        .and_then(Value::as_object)
    {
        for (kind, max, _) in COUNTABLE_KINDS {
            if let Some(val) = raw_qtys.get(*kind) {
                let num = val
                    .as_f64()
                    .or_else(|| val.as_str().and_then(|s| s.parse::<f64>().ok()));
                if let Some(n) = num {
                    scope
                        .quantities
                        .insert((*kind).to_string(), clamp_qty(n, *max));
                }
            }
        }
    }

    scope
}

fn truncate_chars(raw: &str, max_chars: usize) -> String {
    raw.trim().chars().take(max_chars).collect()
}

pub const MAX_CUSTOM_PROFILES: usize = 200;
pub const MAX_CUSTOM_PROFILE_ID_LEN: usize = 80;

fn sanitize_custom_profile_id_suffix(raw: &str) -> String {
    raw.chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(*c, ':' | '.' | '_' | '-'))
        .take(MAX_CUSTOM_PROFILE_ID_LEN.saturating_sub(7))
        .collect()
}

pub fn normalize_custom_profile(raw: &Value) -> Option<Value> {
    let obj = raw.as_object()?;
    let raw_id = obj
        .get("id")
        .and_then(Value::as_str)
        .map(str::trim)
        .unwrap_or("");
    let stripped_id = raw_id.strip_prefix("custom:").unwrap_or(raw_id);
    let safe_suffix = sanitize_custom_profile_id_suffix(stripped_id);
    let id = if safe_suffix.is_empty() {
        format!(
            "custom:{}_{}",
            Utc::now().timestamp_millis(),
            &uuid::Uuid::new_v4().simple().to_string()[..6]
        )
    } else {
        format!("custom:{safe_suffix}")
    };

    let raw_label = obj
        .get("label")
        .and_then(Value::as_str)
        .map(|s| truncate_chars(s, 80))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Perfil personalizado".to_string());

    let description = obj
        .get("description")
        .and_then(Value::as_str)
        .map(|s| truncate_chars(s, 400))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("Perfil personalizado: {raw_label}"));

    let mut modules: Vec<String> = vec!["core".to_string()];
    if let Some(arr) = obj.get("modules").and_then(Value::as_array) {
        for item in arr {
            if let Some(m) = item.as_str() {
                if MODULE_IDS.contains(&m) && !modules.iter().any(|x| x == m) {
                    modules.push(m.to_string());
                }
            }
        }
    } else if let Some(map) = obj.get("modules").and_then(Value::as_object) {
        for mid in MODULE_IDS {
            if *mid != "core" && map.get(*mid).and_then(Value::as_bool) == Some(true) {
                modules.push((*mid).to_string());
            }
        }
    }

    let mut quantities = Map::new();
    if let Some(qmap) = obj.get("quantities").and_then(Value::as_object) {
        for (kind, max, _) in COUNTABLE_KINDS {
            if let Some(v) = qmap.get(*kind).and_then(Value::as_f64) {
                quantities.insert((*kind).to_string(), json!(clamp_qty(v, *max)));
            }
        }
    }

    let updated_at = obj
        .get("updatedAt")
        .and_then(Value::as_str)
        .map(|s| truncate_chars(s, 40))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true));

    let mut result = Map::new();
    result.insert("id".to_string(), Value::String(id));
    result.insert("label".to_string(), Value::String(raw_label));
    result.insert("description".to_string(), Value::String(description));
    result.insert(
        "modules".to_string(),
        Value::Array(modules.into_iter().map(Value::String).collect()),
    );
    if !quantities.is_empty() {
        result.insert("quantities".to_string(), Value::Object(quantities));
    }
    result.insert("updatedAt".to_string(), Value::String(updated_at));
    Some(Value::Object(result))
}

fn parse_iso_ms(val: &Value) -> i64 {
    val.get("updatedAt")
        .and_then(Value::as_str)
        .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|dt| dt.timestamp_millis())
        .unwrap_or(0)
}

pub fn union_custom_profiles(base_list: &[Value], other_list: &[Value]) -> Vec<Value> {
    let mut by_id: BTreeMap<String, Value> = BTreeMap::new();
    for item in base_list.iter().chain(other_list.iter()) {
        let Some(norm) = normalize_custom_profile(item) else {
            continue;
        };
        let Some(id) = norm.get("id").and_then(Value::as_str).map(str::to_string) else {
            continue;
        };
        let replace = match by_id.get(&id) {
            None => true,
            Some(prev) => parse_iso_ms(&norm) >= parse_iso_ms(prev),
        };
        if replace {
            by_id.insert(id, norm);
        }
    }
    if by_id.len() > MAX_CUSTOM_PROFILES {
        let mut entries: Vec<(String, Value)> = by_id.into_iter().collect();
        entries.sort_by(|a, b| {
            parse_iso_ms(&b.1)
                .cmp(&parse_iso_ms(&a.1))
                .then_with(|| a.0.cmp(&b.0))
        });
        entries.truncate(MAX_CUSTOM_PROFILES);
        entries.sort_by(|a, b| a.0.cmp(&b.0));
        return entries.into_iter().map(|(_, v)| v).collect();
    }
    by_id.into_values().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn custom_profile_union_keeps_newest_and_prefixes_id() {
        let a = vec![json!({
            "id": "marcenaria-1",
            "label": "Antigo",
            "modules": ["door"],
            "updatedAt": "2026-10-01T10:00:00Z"
        })];
        let b = vec![json!({
            "id": "custom:marcenaria-1",
            "label": "Novo",
            "modules": ["door", "counter"],
            "updatedAt": "2026-11-01T10:00:00Z"
        })];
        let merged = union_custom_profiles(&a, &b);
        assert_eq!(merged.len(), 1);
        assert_eq!(merged[0]["id"], "custom:marcenaria-1");
        assert_eq!(merged[0]["label"], "Novo");
        assert_eq!(merged[0]["modules"], json!(["core", "door", "counter"]));
    }
}
