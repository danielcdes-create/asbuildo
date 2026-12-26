use asbuildo_server::{
    db::MongoStore,
    mongo_docs::{collection_validator, ALL_COLLECTIONS},
    store::PutSessionOpts,
};
use bson::{doc, Bson, DateTime as BsonDateTime, Document};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use uuid::Uuid;

fn default_mock_indexes(coll_name: &str) -> Vec<Document> {
    match coll_name {
        "mediaChunks" => vec![doc! {
            "v": 2_i32,
            "key": { "sessionId": 1_i32, "assetId": 1_i32, "seq": 1_i32 },
            "name": "media_chunk_unique",
            "unique": true,
        }],
        "measurementPhotoJobs" => vec![
            doc! {
                "v": 2_i32,
                "key": { "sessionId": 1_i32, "requestId": 1_i32 },
                "name": "session_request_unique",
                "unique": true,
            },
            doc! {
                "v": 2_i32,
                "key": { "state": 1_i32, "updatedAt": 1_i32 },
                "name": "job_state_updated",
            },
        ],
        "projects" => vec![
            doc! {
                "v": 2_i32,
                "key": { "updatedAt": -1_i32 },
                "name": "projects_updatedAt",
            },
            doc! {
                "v": 2_i32,
                "key": { "rooms.sessionId": 1_i32 },
                "name": "projects_room_sessionId",
            },
        ],
        "sessions" => vec![
            doc! {
                "v": 2_i32,
                "key": { "projectId": 1_i32, "updatedAt": -1_i32 },
                "name": "sessions_project_updated",
            },
            doc! {
                "v": 2_i32,
                "key": { "updatedAt": -1_i32 },
                "name": "sessions_updatedAt",
            },
        ],
        "media" => vec![
            doc! {
                "v": 2_i32,
                "key": { "sessionId": 1_i32, "kind": 1_i32 },
                "name": "media_session_kind",
            },
            doc! {
                "v": 2_i32,
                "key": { "sessionId": 1_i32, "assetId": 1_i32 },
                "name": "measurement_asset_unique",
                "unique": true,
                "partialFilterExpression": { "assetId": { "$type": "string" } },
            },
        ],
        "snapshots" => vec![
            doc! {
                "v": 2_i32,
                "key": { "sessionId": 1_i32, "savedAt": -1_i32 },
                "name": "snapshots_session_saved",
            },
            doc! {
                "v": 2_i32,
                "key": { "savedAt": -1_i32 },
                "name": "snapshots_savedAt",
            },
            doc! {
                "v": 2_i32,
                "key": { "deletedSnapshot.version": 1_i32, "savedAt": -1_i32 },
                "name": "snapshots_active_saved",
            },
            doc! {
                "v": 2_i32,
                "key": { "deletedSnapshot.expireAt": 1_i32 },
                "name": "snapshots_unseen_ttl",
                "expireAfterSeconds": 0_i32,
            },
        ],
        "sessionMutationGuards" => vec![doc! {
            "v": 2_i32,
            "key": { "updatedAt": 1_i32 },
            "name": "guard_updatedAt_ttl",
            "expireAfterSeconds": 604800_i32,
        }],
        _ => Vec::new(),
    }
}

const TINY_PNG_DATA_URL: &str =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum TopologyKind {
    Standalone,
    ReplicaSet,
}

pub type StoreHook = Box<dyn FnOnce(&mut BTreeMap<String, Vec<Document>>) + Send>;

#[derive(Default)]
pub struct FaultConfig {
    /// Fail once when `(collection, command_name)` is invoked inside a transaction.
    pub fail_once_op: Option<(String, String)>,
    /// Fail once on `commitTransaction` with `UnknownTransactionCommitResult` AFTER applying commit!
    pub lose_first_commit_reply: bool,
    /// Optional hook triggered right after `find` on `sessions` (used in AUD-13 to interleave R+1).
    pub after_sessions_find_tx: Option<StoreHook>,
    /// Custom index list override per collection (used in AUD-22).
    pub custom_indexes: HashMap<String, Vec<Document>>,
    /// Custom collection specs for `listCollections` (used in AUD-22).
    pub collection_validators: HashMap<String, Document>,
}

pub type TxSnapshot = (BTreeMap<String, Vec<Document>>, bool);

pub struct MockMongoState {
    pub topology: TopologyKind,
    pub host_port: String,
    pub committed: BTreeMap<String, Vec<Document>>,
    pub active_tx: HashMap<(String, i64), TxSnapshot>,
    pub committed_tx: HashMap<(String, i64), usize>,
    pub faults: FaultConfig,
}

impl MockMongoState {
    fn new(topology: TopologyKind, host_port: String) -> Self {
        Self {
            topology,
            host_port,
            committed: BTreeMap::new(),
            active_tx: HashMap::new(),
            committed_tx: HashMap::new(),
            faults: FaultConfig::default(),
        }
    }
}

pub struct MockMongoServer {
    pub uri: String,
    pub state: Arc<Mutex<MockMongoState>>,
    shutdown: tokio::sync::watch::Sender<bool>,
}

impl Drop for MockMongoServer {
    fn drop(&mut self) {
        let _ = self.shutdown.send(true);
    }
}

impl MockMongoServer {
    pub async fn start(topology: TopologyKind) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind mock mongo");
        let addr = listener.local_addr().unwrap();
        let host_port = format!("127.0.0.1:{}", addr.port());
        let state = Arc::new(Mutex::new(MockMongoState::new(topology, host_port.clone())));
        let (tx, mut rx) = tokio::sync::watch::channel(false);
        let state_clone = state.clone();

        tokio::spawn(async move {
            loop {
                tokio::select! {
                    changed = rx.changed() => {
                        if changed.is_err() || *rx.borrow() {
                            break;
                        }
                    }
                    accepted = listener.accept() => {
                        if let Ok((stream, _)) = accepted {
                            let st = state_clone.clone();
                            tokio::spawn(async move {
                                let _ = handle_conn(stream, st).await;
                            });
                        }
                    }
                }
            }
        });

        Self {
            uri: format!("mongodb://{host_port}/?directConnection=true"),
            state,
            shutdown: tx,
        }
    }
}

fn extract_tx_key(cmd: &Document) -> Option<(String, i64)> {
    if cmd.get_bool("autocommit").ok() != Some(false) {
        return None;
    }
    let txn = cmd
        .get_i64("txnNumber")
        .or_else(|_| cmd.get_i32("txnNumber").map(i64::from))
        .ok()?;
    let lsid = cmd
        .get_document("lsid")
        .ok()
        .and_then(|d| d.get("id"))
        .map(|b| format!("{b:?}"))?;
    Some((lsid, txn))
}

fn bson_matches_val(doc_val: Option<&Bson>, cond: &Bson) -> bool {
    if let Bson::Document(op_doc) = cond {
        if op_doc.keys().any(|k| k.starts_with('$')) {
            for (op, expected) in op_doc {
                match op.as_str() {
                    "$in" => {
                        let Some(arr) = expected.as_array() else {
                            return false;
                        };
                        let matched = match doc_val {
                            Some(v) => arr.contains(v),
                            None => arr.contains(&Bson::Null),
                        };
                        if !matched {
                            return false;
                        }
                    }
                    "$nin" => {
                        let Some(arr) = expected.as_array() else {
                            return false;
                        };
                        if doc_val.is_some_and(|v| arr.contains(v)) {
                            return false;
                        }
                    }
                    "$exists" => {
                        let want = expected.as_bool().unwrap_or(true);
                        if doc_val.is_some() != want {
                            return false;
                        }
                    }
                    "$ne" if doc_val == Some(expected) => {
                        return false;
                    }
                    "$type"
                        if expected.as_str() == Some("string")
                            && doc_val.is_none_or(|v| v.as_str().is_none()) =>
                    {
                        return false;
                    }
                    _ => {}
                }
            }
            return true;
        }
    }
    doc_val == Some(cond)
}

fn get_nested_values<'a>(doc: &'a Document, path: &str) -> Vec<&'a Bson> {
    if let Some(v) = doc.get(path) {
        return vec![v];
    }
    let parts: Vec<&str> = path.split('.').collect();
    let mut current: Vec<&Bson> = Vec::new();
    if let Some(first) = doc.get(parts[0]) {
        current.push(first);
    } else {
        return Vec::new();
    }
    for &part in &parts[1..] {
        let mut next = Vec::new();
        for item in current {
            match item {
                Bson::Document(d) => {
                    if let Some(v) = d.get(part) {
                        next.push(v);
                    }
                }
                Bson::Array(arr) => {
                    for el in arr {
                        if let Bson::Document(d) = el {
                            if let Some(v) = d.get(part) {
                                next.push(v);
                            }
                        }
                    }
                }
                _ => {}
            }
        }
        current = next;
    }
    current
}

fn doc_matches(doc: &Document, filter: &Document) -> bool {
    for (k, cond) in filter {
        if k == "$nor" {
            // In MockMongoServer, `$nor: [validator]` checks invalid docs; assume 0 invalid docs unless tagged `__invalid: true`
            if doc.get_bool("__invalid").unwrap_or(false) {
                return true;
            }
            return false;
        }
        let vals = get_nested_values(doc, k);
        if vals.is_empty() {
            if !bson_matches_val(None, cond) {
                return false;
            }
        } else if !vals.iter().any(|v| bson_matches_val(Some(v), cond)) {
            return false;
        }
    }
    true
}

fn apply_projection(doc: &Document, proj: Option<&Document>) -> Document {
    let Some(p) = proj else {
        return doc.clone();
    };
    if p.is_empty() {
        return doc.clone();
    }
    let has_inclusion = p
        .iter()
        .any(|(k, v)| k != "_id" && (v.as_i32() == Some(1) || v.as_bool() == Some(true)));
    if has_inclusion {
        let mut out = Document::new();
        if p.get("_id").and_then(Bson::as_i32) != Some(0) {
            if let Some(id) = doc.get("_id") {
                out.insert("_id", id.clone());
            }
        }
        for (k, v) in p {
            if v.as_i32() == Some(1) || v.as_bool() == Some(true) {
                if let Some(val) = doc.get(k) {
                    out.insert(k.clone(), val.clone());
                }
            }
        }
        out
    } else {
        let mut out = doc.clone();
        for (k, v) in p {
            if v.as_i32() == Some(0) || v.as_bool() == Some(false) {
                out.remove(k);
            }
        }
        out
    }
}

fn process_command(cmd: &Document, state: &mut MockMongoState) -> Document {
    let first_key = cmd.keys().next().map(String::as_str).unwrap_or("");
    let db_name = cmd.get_str("$db").unwrap_or("admin");

    if matches!(first_key, "hello" | "ismaster" | "isMaster") {
        let mut reply = doc! {
            "ismaster": true,
            "isWritablePrimary": true,
            "maxBsonObjectSize": 16_777_216_i32,
            "maxMessageSizeBytes": 48_000_000_i32,
            "maxWriteBatchSize": 100_000_i32,
            "localTime": BsonDateTime::now(),
            "logicalSessionTimeoutMinutes": 30_i32,
            "connectionId": 1_i32,
            "minWireVersion": 0_i32,
            "maxWireVersion": 21_i32,
            "ok": 1.0,
        };
        if state.topology == TopologyKind::ReplicaSet {
            reply.insert("setName", "rs0");
            reply.insert("hosts", vec![state.host_port.clone()]);
            reply.insert("primary", state.host_port.clone());
            reply.insert("me", state.host_port.clone());
        }
        return reply;
    }

    if matches!(first_key, "ping" | "endSessions") {
        return doc! { "ok": 1.0 };
    }

    if let Some(tx_key) = extract_tx_key(cmd) {
        if state.topology == TopologyKind::Standalone {
            return doc! {
                "ok": 0.0,
                "errmsg": "Transaction numbers are only allowed on a replica set member or mongos",
                "code": 20_i32,
                "codeName": "IllegalOperation",
            };
        }
        if first_key == "commitTransaction" {
            if let Some((working, dirty)) = state.active_tx.remove(&tx_key) {
                if dirty {
                    state.committed = working;
                }
                *state.committed_tx.entry(tx_key.clone()).or_insert(0) += 1;
                if state.faults.lose_first_commit_reply {
                    state.faults.lose_first_commit_reply = false;
                    return doc! {
                        "ok": 0.0,
                        "errmsg": "simulated network drop after primary commit",
                        "code": 50_i32,
                        "errorLabels": ["UnknownTransactionCommitResult"],
                    };
                }
                return doc! { "ok": 1.0 };
            }
            if let Some(cnt) = state.committed_tx.get_mut(&tx_key) {
                *cnt += 1;
                return doc! { "ok": 1.0 };
            }
            return doc! {
                "ok": 0.0,
                "errmsg": "NoSuchTransaction",
                "code": 251_i32,
                "errorLabels": ["TransientTransactionError"],
            };
        }
        if first_key == "abortTransaction" {
            state.active_tx.remove(&tx_key);
            return doc! { "ok": 1.0 };
        }
        if cmd.get_bool("startTransaction").unwrap_or(false)
            && !state.active_tx.contains_key(&tx_key)
        {
            state
                .active_tx
                .insert(tx_key.clone(), (state.committed.clone(), false));
        }
        if !state.active_tx.contains_key(&tx_key) {
            return doc! {
                "ok": 0.0,
                "errmsg": "NoSuchTransaction",
                "code": 251_i32,
                "errorLabels": ["TransientTransactionError"],
            };
        }
    }

    let coll_name = cmd.get_str(first_key).unwrap_or("").to_string();
    if let Some((ref f_coll, ref f_op)) = state.faults.fail_once_op {
        if f_coll == &coll_name && f_op == first_key {
            state.faults.fail_once_op = None;
            return doc! {
                "ok": 0.0,
                "errmsg": format!("injected fault on {coll_name}.{first_key}"),
                "code": 91_i32,
            };
        }
    }

    if first_key == "listCollections" {
        let mut batch = Vec::new();
        for &name in ALL_COLLECTIONS {
            let vdoc = state
                .faults
                .collection_validators
                .get(name)
                .cloned()
                .unwrap_or_else(|| collection_validator(name));
            batch.push(Bson::Document(doc! {
                "name": name,
                "type": "collection",
                "options": {
                    "validator": vdoc,
                    "validationLevel": "moderate",
                    "validationAction": "error",
                },
                "info": { "readOnly": false },
            }));
        }
        return doc! {
            "cursor": {
                "id": 0_i64,
                "ns": format!("{db_name}.$cmd.listCollections"),
                "firstBatch": batch,
            },
            "ok": 1.0,
        };
    }

    if first_key == "listIndexes" {
        let idxs = state
            .faults
            .custom_indexes
            .get(&coll_name)
            .cloned()
            .unwrap_or_else(|| default_mock_indexes(&coll_name));
        let batch: Vec<Bson> = idxs.into_iter().map(Bson::Document).collect();
        return doc! {
            "cursor": {
                "id": 0_i64,
                "ns": format!("{db_name}.{coll_name}"),
                "firstBatch": batch,
            },
            "ok": 1.0,
        };
    }

    let tx_key = extract_tx_key(cmd);
    let mut after_sessions_hook = if first_key == "find" && coll_name == "sessions" {
        state.faults.after_sessions_find_tx.take()
    } else {
        None
    };

    let is_mutation = matches!(first_key, "insert" | "update" | "delete");
    let reply = {
        let store_map: &mut BTreeMap<String, Vec<Document>> = if let Some(ref tk) = tx_key {
            let entry = state.active_tx.get_mut(tk).unwrap();
            if is_mutation {
                entry.1 = true;
            }
            &mut entry.0
        } else {
            &mut state.committed
        };

        match first_key {
            "find" => {
                let empty_doc = doc! {};
                let filter = cmd.get_document("filter").unwrap_or(&empty_doc);
                let proj = cmd.get_document("projection").ok();
                let limit = cmd
                    .get_i64("limit")
                    .or_else(|_| cmd.get_i32("limit").map(i64::from))
                    .ok();
                let rows = store_map.get(&coll_name).cloned().unwrap_or_default();
                let mut matched: Vec<Bson> = rows
                    .iter()
                    .filter(|d| doc_matches(d, filter))
                    .map(|d| Bson::Document(apply_projection(d, proj)))
                    .collect();
                if let Some(lim) = limit.filter(|&n| n > 0) {
                    matched.truncate(lim as usize);
                }
                doc! {
                    "cursor": {
                        "id": 0_i64,
                        "ns": format!("{db_name}.{coll_name}"),
                        "firstBatch": matched,
                    },
                    "ok": 1.0,
                }
            }
            "aggregate" => {
                let mut filter = doc! {};
                if let Ok(pipeline) = cmd.get_array("pipeline") {
                    for stage in pipeline {
                        if let Some(m) = stage
                            .as_document()
                            .and_then(|d| d.get_document("$match").ok())
                        {
                            filter = m.clone();
                        }
                    }
                }
                let rows = store_map.get(&coll_name).cloned().unwrap_or_default();
                let n = rows.iter().filter(|d| doc_matches(d, &filter)).count() as i64;
                let batch = if n > 0 {
                    vec![Bson::Document(doc! { "_id": 1_i32, "n": n })]
                } else {
                    vec![]
                };
                doc! {
                    "cursor": {
                        "id": 0_i64,
                        "ns": format!("{db_name}.{coll_name}"),
                        "firstBatch": batch,
                    },
                    "ok": 1.0,
                }
            }
            "insert" => {
                let docs = cmd.get_array("documents").cloned().unwrap_or_default();
                let coll = store_map.entry(coll_name).or_default();
                let mut inserted = 0_i32;
                for b in docs {
                    if let Bson::Document(mut d) = b {
                        if !d.contains_key("_id") {
                            d.insert("_id", Uuid::new_v4().to_string());
                        }
                        let id = d.get("_id").cloned();
                        if coll.iter().any(|ex| ex.get("_id") == id.as_ref()) {
                            return doc! {
                                "n": inserted,
                                "writeErrors": [{
                                    "index": 0_i32,
                                    "code": 11000_i32,
                                    "errmsg": "E11000 duplicate key error",
                                }],
                                "ok": 1.0,
                            };
                        }
                        coll.push(d);
                        inserted += 1;
                    }
                }
                doc! { "n": inserted, "ok": 1.0 }
            }
            "update" => {
                let updates = cmd.get_array("updates").cloned().unwrap_or_default();
                let coll = store_map.entry(coll_name).or_default();
                let mut matched_total = 0_i32;
                let mut modified_total = 0_i32;
                let mut upserted = Vec::new();
                for (idx, u_bson) in updates.into_iter().enumerate() {
                    let Some(u_doc) = u_bson.as_document() else {
                        continue;
                    };
                    let empty_q = doc! {};
                    let q = u_doc.get_document("q").unwrap_or(&empty_q);
                    let Some(u_spec) = u_doc.get_document("u").ok() else {
                        continue;
                    };
                    let upsert = u_doc.get_bool("upsert").unwrap_or(false);
                    let multi = u_doc.get_bool("multi").unwrap_or(false);
                    let is_operator = u_spec.keys().any(|k| k.starts_with('$'));

                    let mut found_any = false;
                    for existing in coll.iter_mut() {
                        if doc_matches(existing, q) {
                            found_any = true;
                            matched_total += 1;
                            modified_total += 1;
                            if is_operator {
                                if let Ok(set_doc) = u_spec.get_document("$set") {
                                    for (sk, sv) in set_doc {
                                        existing.insert(sk.clone(), sv.clone());
                                    }
                                }
                            } else {
                                let keep_id = existing.get("_id").cloned();
                                *existing = u_spec.clone();
                                if !existing.contains_key("_id") {
                                    if let Some(id_val) = keep_id {
                                        existing.insert("_id", id_val);
                                    }
                                }
                            }
                            if !multi {
                                break;
                            }
                        }
                    }
                    if !found_any && upsert {
                        let mut new_doc = if is_operator {
                            let mut d = Document::new();
                            if let Some(qid) = q.get("_id") {
                                d.insert("_id", qid.clone());
                            }
                            if let Ok(set_doc) = u_spec.get_document("$set") {
                                for (sk, sv) in set_doc {
                                    d.insert(sk.clone(), sv.clone());
                                }
                            }
                            d
                        } else {
                            u_spec.clone()
                        };
                        if !new_doc.contains_key("_id") {
                            let gen = q
                                .get("_id")
                                .cloned()
                                .unwrap_or_else(|| Bson::String(Uuid::new_v4().to_string()));
                            new_doc.insert("_id", gen);
                        }
                        let up_id = new_doc.get("_id").cloned().unwrap_or(Bson::Null);
                        coll.push(new_doc);
                        upserted.push(Bson::Document(doc! { "index": idx as i32, "_id": up_id }));
                    }
                }
                let mut res = doc! {
                    "n": matched_total + upserted.len() as i32,
                    "nModified": modified_total,
                    "ok": 1.0,
                };
                if !upserted.is_empty() {
                    res.insert("upserted", upserted);
                }
                res
            }
            "delete" => {
                let deletes = cmd.get_array("deletes").cloned().unwrap_or_default();
                let coll = store_map.entry(coll_name).or_default();
                let mut deleted_total = 0_i32;
                for d_bson in deletes {
                    let Some(d_doc) = d_bson.as_document() else {
                        continue;
                    };
                    let empty_q = doc! {};
                    let q = d_doc.get_document("q").unwrap_or(&empty_q);
                    let limit = d_doc.get_i32("limit").unwrap_or(0);
                    if limit == 1 {
                        if let Some(pos) = coll.iter().position(|d| doc_matches(d, q)) {
                            coll.remove(pos);
                            deleted_total += 1;
                        }
                    } else {
                        let before = coll.len();
                        coll.retain(|d| !doc_matches(d, q));
                        deleted_total += (before - coll.len()) as i32;
                    }
                }
                doc! { "n": deleted_total, "ok": 1.0 }
            }
            _ => doc! { "ok": 1.0 },
        }
    };

    if let Some(hook) = after_sessions_hook.take() {
        hook(&mut state.committed);
    }
    reply
}

fn parse_op_msg(payload: &[u8]) -> Result<Document, String> {
    if payload.len() < 5 {
        return Err("short op_msg".into());
    }
    let flags = u32::from_le_bytes(payload[0..4].try_into().unwrap());
    let end = if (flags & 1) != 0 {
        payload.len().saturating_sub(4)
    } else {
        payload.len()
    };
    let mut pos = 4;
    let mut body_doc = Document::new();
    let mut extra_arrays: Vec<(String, Vec<Bson>)> = Vec::new();

    while pos < end {
        let kind = payload[pos];
        pos += 1;
        if kind == 0 {
            if pos + 4 > end {
                break;
            }
            let dlen = i32::from_le_bytes(payload[pos..pos + 4].try_into().unwrap()) as usize;
            let mut slice = &payload[pos..pos + dlen];
            body_doc = Document::from_reader(&mut slice).map_err(|e| e.to_string())?;
            pos += dlen;
        } else if kind == 1 {
            if pos + 4 > end {
                break;
            }
            let sec_len = i32::from_le_bytes(payload[pos..pos + 4].try_into().unwrap()) as usize;
            let sec_end = pos + sec_len;
            let mut c_end = pos + 4;
            while c_end < sec_end && payload[c_end] != 0 {
                c_end += 1;
            }
            let ident = String::from_utf8_lossy(&payload[pos + 4..c_end]).to_string();
            let mut d_pos = c_end + 1;
            let mut docs = Vec::new();
            while d_pos + 4 <= sec_end {
                let dlen =
                    i32::from_le_bytes(payload[d_pos..d_pos + 4].try_into().unwrap()) as usize;
                let mut slice = &payload[d_pos..d_pos + dlen];
                if let Ok(d) = Document::from_reader(&mut slice) {
                    docs.push(Bson::Document(d));
                }
                d_pos += dlen;
            }
            extra_arrays.push((ident, docs));
            pos = sec_end;
        } else {
            break;
        }
    }
    for (k, v) in extra_arrays {
        body_doc.insert(k, Bson::Array(v));
    }
    Ok(body_doc)
}

async fn handle_conn(
    mut stream: TcpStream,
    state: Arc<Mutex<MockMongoState>>,
) -> std::io::Result<()> {
    loop {
        let mut hdr = [0u8; 16];
        if stream.read_exact(&mut hdr).await.is_err() {
            return Ok(());
        }
        let msg_len = i32::from_le_bytes(hdr[0..4].try_into().unwrap()) as usize;
        let req_id = i32::from_le_bytes(hdr[4..8].try_into().unwrap());
        let op_code = i32::from_le_bytes(hdr[12..16].try_into().unwrap());
        let mut payload = vec![0u8; msg_len.saturating_sub(16)];
        stream.read_exact(&mut payload).await?;

        if op_code == 2004 {
            // OP_QUERY -> OP_REPLY
            let mut c_end = 4;
            while c_end < payload.len() && payload[c_end] != 0 {
                c_end += 1;
            }
            let q_start = c_end + 1 + 8;
            let mut slice = &payload[q_start..];
            let cmd = Document::from_reader(&mut slice).unwrap_or_else(|_| doc! { "hello": 1 });
            let reply_doc = {
                let mut guard = state.lock().unwrap();
                process_command(&cmd, &mut guard)
            };
            let mut doc_bytes = Vec::new();
            reply_doc.to_writer(&mut doc_bytes).unwrap();
            let total_len = (16 + 20 + doc_bytes.len()) as i32;
            let mut out = Vec::with_capacity(total_len as usize);
            out.extend_from_slice(&total_len.to_le_bytes());
            out.extend_from_slice(&req_id.wrapping_add(1).to_le_bytes());
            out.extend_from_slice(&req_id.to_le_bytes());
            out.extend_from_slice(&1_i32.to_le_bytes()); // OP_REPLY
            out.extend_from_slice(&0_i32.to_le_bytes()); // responseFlags
            out.extend_from_slice(&0_i64.to_le_bytes()); // cursorID
            out.extend_from_slice(&0_i32.to_le_bytes()); // startingFrom
            out.extend_from_slice(&1_i32.to_le_bytes()); // numberReturned
            out.extend_from_slice(&doc_bytes);
            stream.write_all(&out).await?;
        } else if op_code == 2013 {
            let Ok(cmd) = parse_op_msg(&payload) else {
                continue;
            };
            let reply_doc = {
                let mut guard = state.lock().unwrap();
                process_command(&cmd, &mut guard)
            };
            let mut doc_bytes = Vec::new();
            reply_doc.to_writer(&mut doc_bytes).unwrap();
            let total_len = (16 + 4 + 1 + doc_bytes.len()) as i32;
            let mut out = Vec::with_capacity(total_len as usize);
            out.extend_from_slice(&total_len.to_le_bytes());
            out.extend_from_slice(&req_id.wrapping_add(1).to_le_bytes());
            out.extend_from_slice(&req_id.to_le_bytes());
            out.extend_from_slice(&2013_i32.to_le_bytes()); // OP_MSG
            out.extend_from_slice(&0_u32.to_le_bytes()); // flagBits
            out.push(0u8); // section kind 0
            out.extend_from_slice(&doc_bytes);
            stream.write_all(&out).await?;
        }
    }
}

fn sample_envelope(id: &str, room_name: &str, expected_rev: i64, with_wide_photo: bool) -> Value {
    let wide = if with_wide_photo {
        json!([{
            "id": "wide_1",
            "dataUrl": TINY_PNG_DATA_URL,
            "fileName": "ampla.png",
            "addedAt": "2026-11-29T12:00:00.000Z"
        }])
    } else {
        json!([])
    };
    json!({
        "format": "asbuildo-session-v1",
        "sessionSchemaVersion": 10,
        "expectedServerRevision": expected_rev,
        "session": {
            "id": id,
            "sessionSchemaVersion": 10,
            "roomName": room_name,
            "stage": "guided_measure",
            "widePhotos": wide,
            "measures": {
                "wall_1_length": { "asBuiltMm": 3100.0, "minMm": 3100.0, "status": "ok" }
            }
        }
    })
}

#[tokio::test]
async fn aud06_standalone_rejects_mutations_and_replica_set_rolls_back_and_reconciles_deletions() {
    // 1. Standalone topology (either injected URI or in-process standalone wire server) MUST reject mutations
    let standalone_mock = if std::env::var("ASBUILDO_TEST_MONGO_STANDALONE_URI").is_err() {
        Some(MockMongoServer::start(TopologyKind::Standalone).await)
    } else {
        None
    };
    let standalone_uri = std::env::var("ASBUILDO_TEST_MONGO_STANDALONE_URI")
        .unwrap_or_else(|_| standalone_mock.as_ref().unwrap().uri.clone());
    let db_name = format!(
        "asbuildo_it_sa_{}",
        &Uuid::new_v4().simple().to_string()[..8]
    );
    let sa_store = MongoStore::connect(&standalone_uri, None, &db_name)
        .await
        .expect("connect standalone");

    let put_err = sa_store
        .put_session(
            &sample_envelope("sess_sa_reject", "Standalone", 0, false),
            PutSessionOpts::default(),
        )
        .await
        .expect_err("standalone must reject put_session");
    assert_eq!(
        put_err.status_code(),
        axum::http::StatusCode::SERVICE_UNAVAILABLE
    );

    let del_err = sa_store
        .delete_session("sess_sa_reject")
        .await
        .expect_err("standalone must reject delete_session");
    assert_eq!(
        del_err.status_code(),
        axum::http::StatusCode::SERVICE_UNAVAILABLE
    );

    if let Some(ref mock) = standalone_mock {
        let guard = mock.state.lock().unwrap();
        assert!(
            guard.committed.is_empty(),
            "zero partial writes on standalone"
        );
    }

    // 2. Replica Set topology: rollback on interrupted delete_session + reconcile partial deletions
    let rs_mock = MockMongoServer::start(TopologyKind::ReplicaSet).await;
    let rs_db_name = format!(
        "asbuildo_it_rs_{}",
        &Uuid::new_v4().simple().to_string()[..8]
    );
    let rs_store = MongoStore::connect(&rs_mock.uri, None, &rs_db_name)
        .await
        .expect("connect replica set");

    let created = rs_store
        .put_session(
            &sample_envelope("sess_rs_atomic_01", "Suíte Master", 0, true),
            PutSessionOpts {
                library_meta: Some(json!({
                    "title": "Suíte Master",
                    "projectId": "proj_rs_01",
                    "projectName": "Obra RS"
                })),
                ..Default::default()
            },
        )
        .await
        .expect("put_session on RS");
    assert_eq!(created["ok"], true);

    // Inject failure right after tombstone write (when deleting from `sessions`) -> transaction MUST roll back!
    {
        let mut guard = rs_mock.state.lock().unwrap();
        guard.faults.fail_once_op = Some(("sessions".to_string(), "delete".to_string()));
    }
    let interrupted = rs_store.delete_session("sess_rs_atomic_01").await;
    assert!(interrupted.is_err(), "interrupted delete must return error");
    assert!(
        !rs_store
            .is_session_deleted("sess_rs_atomic_01")
            .await
            .unwrap(),
        "replica set abort rolled back tombstone"
    );
    let intact = rs_store
        .get_session("sess_rs_atomic_01", true)
        .await
        .expect("session remains readable after rollback");
    assert_eq!(intact["session"]["roomName"], "Suíte Master");

    // Simulate a legacy partial deletion (tombstone present + body/media/project remnants)
    rs_store
        .tombstones()
        .insert_one(doc! {
            "_id": "sess_rs_atomic_01",
            "deletedAt": BsonDateTime::now(),
            "deletionRevision": 2_i64,
            "operationId": "legacy_partial_op",
        })
        .await
        .unwrap();

    // read_library hides tombstoned session immediately
    let lib_before = rs_store.read_library().await.unwrap();
    assert!(lib_before["entries"].as_array().unwrap().is_empty());

    // Repeating delete_session (or reconcile_partial_deletions) cleans up all remnants atomically
    let reconciled_count = rs_store.reconcile_partial_deletions().await.unwrap();
    assert_eq!(reconciled_count, 1);
    {
        let guard = rs_mock.state.lock().unwrap();
        assert!(guard.committed.get("sessions").unwrap().is_empty());
        assert!(guard.committed.get("media").unwrap().is_empty());
    }

    // If an external Replica Set URI is explicitly injected, exercise put + delete against temporary DB too
    if let Ok(ext_rs_uri) = std::env::var("ASBUILDO_TEST_MONGO_RS_URI") {
        let ext_db = format!(
            "asbuildo_it_ext_{}",
            &Uuid::new_v4().simple().to_string()[..8]
        );
        let ext_store = MongoStore::connect(&ext_rs_uri, None, &ext_db)
            .await
            .expect("connect external RS");
        ext_store
            .ensure_mongo_schema()
            .await
            .expect("ensure schema");
        ext_store
            .put_session(
                &sample_envelope("sess_ext_rs_01", "Sala Externa", 0, false),
                PutSessionOpts::default(),
            )
            .await
            .expect("external RS put");
        ext_store
            .delete_session("sess_ext_rs_01")
            .await
            .expect("external RS delete");
        assert!(ext_store
            .is_session_deleted("sess_ext_rs_01")
            .await
            .unwrap());
        let _ = ext_store.db.drop().await;
    }
}

#[tokio::test]
async fn aud13_aud14_aud22_snapshot_read_commit_retry_and_index_drift_enforcement() {
    let rs_mock = MockMongoServer::start(TopologyKind::ReplicaSet).await;
    let rs_db_name = format!(
        "asbuildo_it_w3_{}",
        &Uuid::new_v4().simple().to_string()[..8]
    );
    let store = MongoStore::connect(&rs_mock.uri, None, &rs_db_name)
        .await
        .expect("connect mock RS");

    // 1. Seed revision 1 with a wide photo
    let put1 = store
        .put_session(
            &sample_envelope("sess_w3_snap", "Cozinha Snapshot", 0, true),
            PutSessionOpts::default(),
        )
        .await
        .expect("seed rev 1");
    assert_eq!(put1["serverRevision"], 1);

    // --- AUD-13: Interleave concurrent R+1 photo removal right after `sessions` find inside get_session ---
    {
        let mut guard = rs_mock.state.lock().unwrap();
        guard.faults.after_sessions_find_tx = Some(Box::new(|committed| {
            // Concurrent writer commits R+1 removing all media rows in `committed`
            if let Some(m) = committed.get_mut("media") {
                m.clear();
            }
            if let Some(s) = committed.get_mut("sessions") {
                if let Some(first) = s.first_mut() {
                    first.insert("serverRevision", 2_i64);
                }
            }
        }));
    }
    let snap_env = store
        .get_session("sess_w3_snap", true)
        .await
        .expect("snapshot get_session must succeed");
    assert_eq!(
        snap_env["serverRevision"], 1,
        "snapshot read must observe revision 1 consistently"
    );
    assert_eq!(
        snap_env["session"]["widePhotos"][0]["dataUrl"], TINY_PNG_DATA_URL,
        "AUD-13: snapshot read must preserve revision 1 photo despite interleaved R+1 media removal"
    );

    // --- AUD-14: Lost first commit reply (`UnknownTransactionCommitResult`) retries commit on SAME tx ---
    {
        let mut guard = rs_mock.state.lock().unwrap();
        guard.committed_tx.clear();
        guard.faults.lose_first_commit_reply = true;
    }
    let put_lost_ack = store
        .put_session(
            &sample_envelope("sess_w3_snap", "Cozinha Pos Retry", 2, false),
            PutSessionOpts::default(),
        )
        .await
        .expect("AUD-14: lost commit reply must retry commitTransaction without 409 conflict");
    assert_eq!(put_lost_ack["ok"], true);
    assert_eq!(put_lost_ack["serverRevision"], 3);
    {
        let guard = rs_mock.state.lock().unwrap();
        assert_eq!(
            guard.committed_tx.len(),
            1,
            "exactly one logical transaction must be committed"
        );
        let commit_calls = *guard.committed_tx.values().next().unwrap();
        assert!(
            commit_calls >= 2,
            "commitTransaction must be retried on the same (lsid, txnNumber)"
        );
    }

    // --- AUD-22: Audit detects `index_options_drift` (non-unique index) vs `missing_index`, and blocks mutations ---
    let clean_audit = store.audit_mongo().await.expect("clean audit");
    assert_eq!(
        clean_audit["ok"], true,
        "expected clean audit, got: {clean_audit}"
    );

    {
        let mut guard = rs_mock.state.lock().unwrap();
        guard.faults.custom_indexes.insert(
            "media".to_string(),
            vec![
                doc! {
                    "v": 2_i32,
                    "key": { "sessionId": 1_i32, "kind": 1_i32 },
                    "name": "media_session_kind",
                },
                doc! {
                    "v": 2_i32,
                    "key": { "sessionId": 1_i32, "assetId": 1_i32 },
                    "name": "measurement_asset_unique",
                    "unique": false,
                    "partialFilterExpression": { "assetId": { "$type": "string" } },
                },
            ],
        );
        guard.faults.custom_indexes.insert(
            "snapshots".to_string(),
            vec![
                doc! {
                    "v": 2_i32,
                    "key": { "savedAt": -1_i32, "sessionId": 1_i32 },
                    "name": "snapshots_session_saved",
                },
                doc! {
                    "v": 2_i32,
                    "key": { "savedAt": -1_i32 },
                    "name": "snapshots_savedAt",
                },
            ],
        );
    }

    let drifted_audit = store.audit_mongo().await.expect("drifted audit");
    assert_eq!(drifted_audit["ok"], false);
    let findings = drifted_audit["findings"].as_array().unwrap();
    assert!(
        findings.iter().any(|f| {
            f["kind"] == "index_options_drift"
                && f["collection"] == "media"
                && f["name"] == "measurement_asset_unique"
        }),
        "expected index_options_drift on media.measurement_asset_unique, got: {findings:?}"
    );
    assert!(
        findings.iter().any(|f| {
            f["kind"] == "missing_index"
                && f["collection"] == "snapshots"
                && f["name"] == "snapshots_session_saved"
        }),
        "expected missing_index on snapshots.snapshots_session_saved, got: {findings:?}"
    );

    store.invalidate_index_verification();
    let blocked_put = store
        .put_session(
            &sample_envelope("sess_w3_blocked", "Bloqueada", 0, false),
            PutSessionOpts::default(),
        )
        .await
        .expect_err("mutation must be blocked when mandatory unique index lacks uniqueness");
    assert_eq!(
        blocked_put.status_code(),
        axum::http::StatusCode::SERVICE_UNAVAILABLE
    );
}
