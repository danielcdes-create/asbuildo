use asbuildo_core::{
    session::now_rfc3339_millis_z,
    tuya_ble::{
        build_pairing_payload, build_time1_payload, build_time2_payload, fragment_gatt,
        measure_reading_from_datapoints, pack_datapoint, parse_datapoints, parse_device_info,
        summarize_laser_datapoints, verified_d9_profile, D9CommandProfile, GattReassembler,
        TuyaBleCode, TuyaBleFrame, TuyaBleSession, TuyaCredentials, TuyaDatapoint, TuyaDpType,
        TuyaDpValue, LASER_UNIT_MM_ENUM, TUYA_BLE_GATT_MTU,
    },
};
#[cfg(not(target_os = "windows"))]
use base64::{engine::general_purpose::STANDARD as B64_STD, Engine as _};
use chrono::{Datelike, Local, Timelike, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::{
    atomic::{AtomicU32, AtomicU64, Ordering},
    Arc,
};
use std::time::Duration;
use tauri::AppHandle;
#[cfg(any(not(test), not(target_os = "windows")))]
use tauri::Emitter;
use tokio::sync::{mpsc, oneshot, Mutex};
use uuid::Uuid;

#[cfg(target_os = "windows")]
use crate::winrt_ble::WinRtBleConnection;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BleDeviceStatePayload {
    pub connected: bool,
    pub requested_laser_state: Option<String>,
    pub observed_laser_state: String,
    pub unit_raw: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_unit_error: Option<String>,
    pub firmware: Option<String>,
    pub protocol: Option<String>,
    pub hardware: Option<String>,
    pub connection_epoch: Option<String>,
    pub requires_reconnect: bool,
    pub acquisition_phase: String,
    pub capabilities: Value,
}

#[derive(Clone)]
pub(crate) enum BleEventSink {
    Tauri(AppHandle),
    #[cfg(test)]
    Collector(Arc<std::sync::Mutex<Vec<(String, Value)>>>),
}

impl BleEventSink {
    fn emit_json(&self, event: &str, payload: Value) {
        match self {
            Self::Tauri(app) => {
                #[cfg(not(test))]
                {
                    let _ = app.emit(event, payload);
                }
                #[cfg(test)]
                {
                    let _ = (app, event, payload);
                }
            }
            #[cfg(test)]
            Self::Collector(events) => {
                events.lock().unwrap().push((event.to_string(), payload));
            }
        }
    }
}

#[derive(Clone)]
enum RawTransport {
    #[cfg(target_os = "windows")]
    WinRt(Arc<WinRtBleConnection>),
    #[cfg(not(target_os = "windows"))]
    AndroidWebViewBridge(AppHandle),
    #[cfg(test)]
    InMemory {
        tx: mpsc::UnboundedSender<Vec<u8>>,
        closed: Arc<std::sync::atomic::AtomicBool>,
    },
}

impl RawTransport {
    async fn write_fragment(&self, fragment: &[u8]) -> Result<(), String> {
        match self {
            #[cfg(target_os = "windows")]
            Self::WinRt(conn) => conn.write_chunk(fragment).await,
            #[cfg(not(target_os = "windows"))]
            Self::AndroidWebViewBridge(app) => {
                let b64 = B64_STD.encode(fragment);
                app.emit("asbuildo://android-ble-write", json!({ "base64": b64 }))
                    .map_err(|e| format!("Falha ao enviar pacote GATT ao rádio Android: {e}"))
            }
            #[cfg(test)]
            Self::InMemory { tx, closed } => {
                if closed.load(Ordering::SeqCst) {
                    return Err("Transporte mock fechado.".to_string());
                }
                tokio::task::yield_now().await;
                tx.send(fragment.to_vec())
                    .map_err(|_| "Canal mock fechado.".to_string())
            }
        }
    }

    fn close(&self) {
        match self {
            #[cfg(target_os = "windows")]
            Self::WinRt(conn) => conn.close(),
            #[cfg(not(target_os = "windows"))]
            Self::AndroidWebViewBridge(app) => {
                let _ = app.emit("asbuildo://android-ble-close", json!({}));
            }
            #[cfg(test)]
            Self::InMemory { closed, .. } => {
                closed.store(true, Ordering::SeqCst);
            }
        }
    }
}

struct PendingWaiter {
    response_to: u32,
    expected_code: Option<u16>,
    sender: oneshot::Sender<Result<TuyaBleFrame, String>>,
}

struct RemoteAcquisitionOp {
    operation_id: String,
    profile: &'static D9CommandProfile,
    phase: String,
    acknowledged: bool,
    signature: u8,
    last_seq: u32,
    sender: Option<oneshot::Sender<Result<Value, String>>>,
}

struct ActiveConnection {
    epoch: String,
    transport: RawTransport,
    session: TuyaBleSession,
    reassembler: GattReassembler,
    protocol_version: u8,
    seq: AtomicU32,
    latest_frame_seq: u32,
    handshake_complete: bool,
    unit_raw: Option<i64>,
    last_unit_error: Option<String>,
    firmware: Option<String>,
    protocol: Option<String>,
    hardware: Option<String>,
    requires_reconnect: bool,
    seen_frames: HashMap<String, Vec<u8>>,
    remote_frames: HashSet<u32>,
    used_operation_ids: HashSet<String>,
    waiters: Vec<PendingWaiter>,
    active_op: Option<RemoteAcquisitionOp>,
}

#[derive(Clone)]
pub struct NativeBleEngine {
    inner: Arc<Mutex<Option<ActiveConnection>>>,
    write_lock: Arc<Mutex<()>>,
    connect_lock: Arc<Mutex<()>>,
    connect_generation: Arc<AtomicU64>,
}

impl Default for NativeBleEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl NativeBleEngine {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(None)),
            write_lock: Arc::new(Mutex::new(())),
            connect_lock: Arc::new(Mutex::new(())),
            connect_generation: Arc::new(AtomicU64::new(0)),
        }
    }

    pub async fn get_state(&self) -> BleDeviceStatePayload {
        let guard = self.inner.lock().await;
        Self::snapshot_state(guard.as_ref())
    }

    pub fn connect_generation(&self) -> u64 {
        self.connect_generation.load(Ordering::SeqCst)
    }

    fn snapshot_state(conn: Option<&ActiveConnection>) -> BleDeviceStatePayload {
        let Some(c) = conn else {
            return BleDeviceStatePayload {
                connected: false,
                requested_laser_state: None,
                observed_laser_state: "unknown".to_string(),
                unit_raw: None,
                last_unit_error: None,
                firmware: None,
                protocol: None,
                hardware: None,
                connection_epoch: None,
                requires_reconnect: false,
                acquisition_phase: "idle".to_string(),
                capabilities: json!({
                    "receiveDistance": "verified",
                    "setLaserEmission": "unverified",
                    "triggerSingleMeasure": "unverified",
                    "remoteReference": "unverified",
                    "protocolProfileId": "d9-tuya-v1",
                    "evidenceId": null,
                    "firmware": null,
                    "protocol": null,
                    "hardware": null,
                }),
            };
        };

        let profile = verified_d9_profile(
            c.firmware.as_deref(),
            c.protocol.as_deref(),
            c.hardware.as_deref(),
        );
        let caps = json!({
            "receiveDistance": "verified",
            "setLaserEmission": "unverified",
            "triggerSingleMeasure": if profile.is_some() { "verified" } else { "unverified" },
            "remoteReference": "unverified",
            "protocolProfileId": profile.map(|p| p.id).unwrap_or("d9-tuya-v1"),
            "evidenceId": profile.map(|p| p.evidence_id),
            "firmware": c.firmware,
            "protocol": c.protocol,
            "hardware": c.hardware,
        });

        BleDeviceStatePayload {
            connected: c.handshake_complete,
            requested_laser_state: None,
            observed_laser_state: "unknown".to_string(),
            unit_raw: c.unit_raw,
            last_unit_error: c.last_unit_error.clone(),
            firmware: c.firmware.clone(),
            protocol: c.protocol.clone(),
            hardware: c.hardware.clone(),
            connection_epoch: Some(c.epoch.clone()),
            requires_reconnect: c.requires_reconnect,
            acquisition_phase: c
                .active_op
                .as_ref()
                .map(|op| op.phase.clone())
                .unwrap_or_else(|| "idle".to_string()),
            capabilities: caps,
        }
    }

    fn emit_state_sink(sink: &BleEventSink, state: &BleDeviceStatePayload) {
        if let Ok(val) = serde_json::to_value(state) {
            sink.emit_json("asbuildo://ble-state", val);
        }
    }

    fn emit_state(app: &AppHandle, state: &BleDeviceStatePayload) {
        Self::emit_state_sink(&BleEventSink::Tauri(app.clone()), state);
    }

    pub async fn connect_windows_or_prepare_android(
        &self,
        app: AppHandle,
        creds: TuyaCredentials,
        android_bridge_ready: bool,
        generation: u64,
    ) -> Result<BleDeviceStatePayload, String> {
        let _connect_guard = self.connect_lock.lock().await;
        const CANCELLED: &str = "Conexão BLE cancelada.";
        if self.connect_generation() != generation {
            return Err(CANCELLED.to_string());
        }
        let creds = creds.normalize().ok_or_else(|| {
            "Credenciais Tuya BLE incompletas (uuid, localKey, deviceId).".to_string()
        })?;

        // No Windows, se já estiver conectado e íntegro, retorna estado atual.
        // Quando `android_bridge_ready` é verdadeiro, uma nova conexão GATT Android acabou de ser aberta e exige handshake completo.
        if !android_bridge_ready {
            let guard = self.inner.lock().await;
            if self.connect_generation() != generation {
                return Err(CANCELLED.to_string());
            }
            if let Some(existing) = guard.as_ref() {
                if existing.handshake_complete && !existing.requires_reconnect {
                    return Ok(Self::snapshot_state(Some(existing)));
                }
            }
        }
        let sink = BleEventSink::Tauri(app.clone());
        self.disconnect_inner(&sink, None, false).await;
        if self.connect_generation() != generation {
            return Err(CANCELLED.to_string());
        }

        let session = TuyaBleSession::new(&creds.local_key)
            .map_err(|e| format!("Credencial local_key inválida: {e}"))?;
        let epoch = Uuid::new_v4().to_string();

        #[cfg(target_os = "windows")]
        let transport = {
            let _ = android_bridge_ready;
            let engine_notify = self.clone();
            let app_notify = app.clone();
            let (chunk_tx, mut chunk_rx) = mpsc::unbounded_channel::<Vec<u8>>();
            tauri::async_runtime::spawn(async move {
                while let Some(bytes) = chunk_rx.recv().await {
                    let _ = engine_notify.feed_incoming_bytes(&app_notify, &bytes).await;
                }
            });
            let engine_disc = self.clone();
            let app_disc = app.clone();
            let disc_epoch = epoch.clone();
            let winrt = WinRtBleConnection::connect_d9(
                &creds.address,
                move |bytes| {
                    let _ = chunk_tx.send(bytes);
                },
                move || {
                    let eng = engine_disc.clone();
                    let ah = app_disc.clone();
                    let ep = disc_epoch.clone();
                    tauri::async_runtime::spawn(async move {
                        eng.handle_transport_disconnected_for_epoch(&ah, Some(&ep))
                            .await;
                    });
                },
            )
            .await?;
            RawTransport::WinRt(Arc::new(winrt))
        };

        #[cfg(not(target_os = "windows"))]
        let transport = {
            if !android_bridge_ready {
                return Err("Rádio BLE Android ainda não conectado ao serviço 0x1910.".to_string());
            }
            RawTransport::AndroidWebViewBridge(app.clone())
        };

        {
            let mut guard = self.inner.lock().await;
            if self.connect_generation() != generation {
                transport.close();
                return Err(CANCELLED.to_string());
            }
            *guard = Some(ActiveConnection {
                epoch,
                transport,
                session,
                reassembler: GattReassembler::new(),
                protocol_version: 2,
                seq: AtomicU32::new(1),
                latest_frame_seq: 0,
                handshake_complete: false,
                unit_raw: None,
                last_unit_error: None,
                firmware: None,
                protocol: None,
                hardware: None,
                requires_reconnect: false,
                seen_frames: HashMap::new(),
                remote_frames: HashSet::new(),
                used_operation_ids: HashSet::new(),
                waiters: Vec::new(),
                active_op: None,
            });
        }

        // Executa handshake Tuya BLE completo em Rust: DEVICE_INFO -> PAIR -> DEVICE_STATUS
        if let Err(err) = self.perform_handshake(&creds).await {
            self.disconnect_inner(&sink, None, false).await;
            return Err(err);
        }

        let guard = self.inner.lock().await;
        if self.connect_generation() != generation {
            return Err(CANCELLED.to_string());
        }
        let state = Self::snapshot_state(guard.as_ref());
        Self::emit_state(&app, &state);
        Ok(state)
    }

    async fn perform_handshake(&self, creds: &TuyaCredentials) -> Result<(), String> {
        let info_frame = self
            .send_request(TuyaBleCode::DeviceInfo as u16, Vec::new(), 15_000)
            .await?;

        {
            let mut guard = self.inner.lock().await;
            let conn = guard
                .as_mut()
                .ok_or("Conexão BLE encerrada durante DEVICE_INFO.")?;
            if !conn.session.has_session_key() {
                return Err("DEVICE_INFO não entregou session_key válida.".to_string());
            }
            if let Some(info) = parse_device_info(&info_frame.data) {
                conn.firmware = Some(info.fw);
                conn.protocol = Some(info.proto.clone());
                conn.hardware = Some(info.hw);
                if let Some(major) = info
                    .proto
                    .split('.')
                    .next()
                    .and_then(|s| s.parse::<u8>().ok())
                {
                    if major == 2 || major == 3 {
                        conn.protocol_version = major;
                    }
                }
            }
        }

        let pair_payload = build_pairing_payload(creds)
            .map_err(|e| format!("Falha ao montar payload PAIR: {e}"))?;
        let pair_frame = self
            .send_request(TuyaBleCode::Pair as u16, pair_payload.to_vec(), 15_000)
            .await?;
        let pair_code = pair_frame.data.first().copied().unwrap_or(255);
        if pair_code != 0 && pair_code != 2 {
            return Err(format!(
                "Pareamento Tuya BLE recusado pela trena (código {pair_code})."
            ));
        }

        {
            let mut guard = self.inner.lock().await;
            let conn = guard
                .as_mut()
                .ok_or("Conexão BLE encerrada após confirmação de PAIR.")?;
            conn.session
                .mark_paired()
                .map_err(|e| format!("Falha ao travar sessão criptográfica Tuya BLE: {e}"))?;
        }

        // AF-15: O D9 Pro pode atrasar DEVICE_STATUS logo após PAIR; tenta uma 2ª vez antes de prosseguir
        if self
            .send_request(TuyaBleCode::DeviceStatus as u16, Vec::new(), 4_000)
            .await
            .is_err()
        {
            let _ = self
                .send_request(TuyaBleCode::DeviceStatus as u16, Vec::new(), 2_500)
                .await;
        }

        let mut guard = self.inner.lock().await;
        if let Some(conn) = guard.as_mut() {
            conn.handshake_complete = true;
        }
        Ok(())
    }

    async fn send_frame_raw(
        &self,
        response_to: u32,
        code: u16,
        data: Vec<u8>,
    ) -> Result<(u32, u32), String> {
        let (fragments, transport, seq_num, latest_seq) = {
            let guard = self.inner.lock().await;
            let conn = guard.as_ref().ok_or("Trena BLE não conectada.")?;
            let seq_num = conn.seq.fetch_add(1, Ordering::SeqCst);
            let iv = *Uuid::new_v4().as_bytes();
            let frame = TuyaBleFrame {
                seq: seq_num,
                response_to,
                code,
                data,
            };
            let wire = conn
                .session
                .encrypt_frame(&frame, &iv)
                .map_err(|e| format!("Falha ao cifrar frame Tuya BLE: {e}"))?;
            let fragments = fragment_gatt(&wire, conn.protocol_version, TUYA_BLE_GATT_MTU);
            let transport_clone = conn.transport.clone();
            (fragments, transport_clone, seq_num, conn.latest_frame_seq)
        };

        let _write_guard = self.write_lock.lock().await;
        for frag in &fragments {
            transport.write_fragment(frag).await?;
        }
        Ok((seq_num, latest_seq))
    }

    async fn send_request(
        &self,
        code: u16,
        data: Vec<u8>,
        timeout_ms: u64,
    ) -> Result<TuyaBleFrame, String> {
        let (tx, rx) = oneshot::channel::<Result<TuyaBleFrame, String>>();
        let (seq_num, fragments, transport_clone) = {
            let mut guard = self.inner.lock().await;
            let conn = guard.as_mut().ok_or("Trena BLE não conectada.")?;
            let seq_num = conn.seq.fetch_add(1, Ordering::SeqCst);
            conn.waiters.push(PendingWaiter {
                response_to: seq_num,
                expected_code: Some(code),
                sender: tx,
            });
            let iv = *Uuid::new_v4().as_bytes();
            let frame = TuyaBleFrame {
                seq: seq_num,
                response_to: 0,
                code,
                data,
            };
            let wire = conn
                .session
                .encrypt_frame(&frame, &iv)
                .map_err(|e| format!("Falha ao cifrar requisição Tuya BLE: {e}"))?;
            let fragments = fragment_gatt(&wire, conn.protocol_version, TUYA_BLE_GATT_MTU);
            let transport_clone = conn.transport.clone();
            (seq_num, fragments, transport_clone)
        };

        {
            let _write_guard = self.write_lock.lock().await;
            for frag in &fragments {
                if let Err(err) = transport_clone.write_fragment(frag).await {
                    let mut g2 = self.inner.lock().await;
                    if let Some(c2) = g2.as_mut() {
                        c2.waiters.retain(|w| w.response_to != seq_num);
                    }
                    return Err(err);
                }
            }
        }

        match tokio::time::timeout(Duration::from_millis(timeout_ms), rx).await {
            Ok(Ok(Ok(frame))) => Ok(frame),
            Ok(Ok(Err(disc_err))) => Err(disc_err),
            _ => {
                let mut guard = self.inner.lock().await;
                if let Some(conn) = guard.as_mut() {
                    conn.waiters.retain(|w| w.response_to != seq_num);
                }
                Err("Tempo esgotado aguardando resposta Tuya BLE da trena.".to_string())
            }
        }
    }

    pub async fn feed_incoming_bytes(&self, app: &AppHandle, chunk: &[u8]) -> Result<(), String> {
        self.feed_incoming_bytes_with_sink(&BleEventSink::Tauri(app.clone()), chunk)
            .await
    }

    pub(crate) async fn feed_incoming_bytes_with_sink(
        &self,
        sink: &BleEventSink,
        chunk: &[u8],
    ) -> Result<(), String> {
        let mut auto_time_ack: Option<(u32, u16)> = None;
        let mut auto_dp_ack: Option<(u32, u16)> = None;
        let mut emit_reading: Option<Value> = None;
        let mut state_to_emit: Option<BleDeviceStatePayload> = None;

        {
            let mut guard = self.inner.lock().await;
            let Some(conn) = guard.as_mut() else {
                return Ok(());
            };
            let Some(complete_wire) = conn.reassembler.feed(chunk) else {
                return Ok(());
            };
            let Some((_, frame)) = conn.session.decrypt_message(&complete_wire) else {
                return Err("Frame BLE inválido ou chave de sessão divergente.".to_string());
            };

            conn.latest_frame_seq = conn.latest_frame_seq.max(frame.seq);

            if (frame.code == TuyaBleCode::Time1Req as u16
                || frame.code == TuyaBleCode::Time2Req as u16)
                && frame.response_to == 0
            {
                auto_time_ack = Some((frame.seq, frame.code));
            }

            if (frame.code == TuyaBleCode::ReceiveDp as u16
                || frame.code == TuyaBleCode::ReceiveTimeDp as u16)
                && frame.response_to == 0
            {
                if frame.code == TuyaBleCode::ReceiveTimeDp as u16 && frame.data.len() < 13 {
                    return Err("Frame ReceiveTimeDp truncado (< 13 bytes).".to_string());
                }
                auto_dp_ack = Some((frame.seq, frame.code));
                let dp_slice = if frame.code == TuyaBleCode::ReceiveTimeDp as u16 {
                    &frame.data[13..]
                } else {
                    frame.data.as_slice()
                };
                let points = parse_datapoints(dp_slice).unwrap_or_default();
                let summary = summarize_laser_datapoints(&points);
                if let Some(u) = summary.unit_raw {
                    conn.unit_raw = Some(u);
                    if u == LASER_UNIT_MM_ENUM {
                        conn.last_unit_error = None;
                    }
                }
                let key = format!("{}:{}", frame.seq, frame.code);
                let is_duplicate = conn.seen_frames.contains_key(&key);
                if conn.seen_frames.len() >= 4096 {
                    conn.requires_reconnect = true;
                } else {
                    conn.seen_frames.insert(key, frame.data.clone());
                    if conn.seen_frames.len() >= 4096 {
                        conn.requires_reconnect = true;
                    }
                }

                if !is_duplicate && conn.handshake_complete {
                    if conn.active_op.is_some() {
                        Self::observe_remote_acquisition_locked(conn, &points, &frame);
                    } else if !conn.requires_reconnect && !conn.remote_frames.contains(&frame.seq) {
                        match measure_reading_from_datapoints(&points, conn.unit_raw) {
                            Ok(mm) => {
                                conn.last_unit_error = None;
                                emit_reading = Some(json!({
                                    "ok": true,
                                    "mm": mm,
                                    "eventId": format!("{}:{}:{}", conn.epoch, frame.seq, frame.code),
                                    "connectionEpoch": conn.epoch,
                                    "frameSeq": frame.seq,
                                    "trigger": "unknown",
                                    "classification": "measurement",
                                    "receivedAt": now_rfc3339_millis_z(),
                                    "unitEvidence": {
                                        "dpId": 9,
                                        "rawValue": mm,
                                        "dp8Raw": conn.unit_raw,
                                        "canonicalUnit": "mm",
                                    },
                                }));
                            }
                            Err(err) if summary.distance_mm.is_some_and(|d| d > 0) => {
                                conn.last_unit_error = Some(err.to_string());
                            }
                            Err(_) => {}
                        }
                    }
                }
                state_to_emit = Some(Self::snapshot_state(Some(conn)));
            }

            // Settle pending request waiters (and atomically mark awaiting_measurement op acknowledged on Dps ACK before any back-to-back ReceiveDp notification!)
            if frame.code == TuyaBleCode::Dps as u16
                && frame.response_to != 0
                && (frame.data.is_empty() || (frame.data.len() == 1 && frame.data[0] == 0))
            {
                if let Some(op) = conn.active_op.as_mut() {
                    if op.phase == "awaiting_measurement" {
                        op.acknowledged = true;
                    }
                }
            }
            let mut idx = 0;
            while idx < conn.waiters.len() {
                let matches = conn.waiters[idx].response_to == frame.response_to
                    && conn.waiters[idx]
                        .expected_code
                        .is_none_or(|c| c == frame.code);
                if matches {
                    let waiter = conn.waiters.remove(idx);
                    let _ = waiter.sender.send(Ok(frame.clone()));
                } else {
                    idx += 1;
                }
            }
        }

        if let Some((req_seq, req_code)) = auto_time_ack {
            let now_local = Local::now();
            let offset_west_min = now_local.offset().utc_minus_local() / 60;
            let time_payload = if req_code == TuyaBleCode::Time2Req as u16 {
                build_time2_payload(
                    now_local.year(),
                    now_local.month() as u8,
                    now_local.day() as u8,
                    now_local.hour() as u8,
                    now_local.minute() as u8,
                    now_local.second() as u8,
                    now_local.weekday().number_from_monday() as u8,
                    offset_west_min,
                )
            } else {
                build_time1_payload(Utc::now().timestamp_millis(), offset_west_min)
            };
            let _ = self.send_frame_raw(req_seq, req_code, time_payload).await;
        }

        if let Some((dp_seq, dp_code)) = auto_dp_ack {
            let _ = self.send_frame_raw(dp_seq, dp_code, Vec::new()).await;
        }

        if let Some(st) = state_to_emit {
            Self::emit_state_sink(sink, &st);
        }
        if let Some(reading) = emit_reading {
            sink.emit_json("asbuildo://ble-reading", reading);
        }

        Ok(())
    }

    fn fail_active_op_locked(conn: &mut ActiveConnection, message: &str) {
        if let Some(mut op) = conn.active_op.take() {
            conn.requires_reconnect = true;
            if let Some(tx) = op.sender.take() {
                let _ = tx.send(Err(message.to_string()));
            }
        }
    }

    fn observe_remote_acquisition_locked(
        conn: &mut ActiveConnection,
        points: &[TuyaDatapoint],
        frame: &TuyaBleFrame,
    ) {
        conn.remote_frames.insert(frame.seq);
        let summary = summarize_laser_datapoints(points);
        let has_distance = summary.distance_mm.is_some_and(|d| d > 0);
        let dp10_state = summary.laser_on;

        let Some(op) = conn.active_op.as_mut() else {
            return;
        };

        if op.phase != "awaiting_measurement" || !op.acknowledged {
            if has_distance {
                Self::fail_active_op_locked(
                    conn,
                    "Leitura fora do ciclo remoto. Reconecte a trena.",
                );
            }
            return;
        }
        if frame.seq <= op.last_seq {
            if has_distance {
                Self::fail_active_op_locked(
                    conn,
                    "Sequência de leitura ambígua. Reconecte a trena.",
                );
            }
            return;
        }
        op.last_seq = frame.seq;

        if dp10_state == Some(false) && op.signature == 0 {
            op.signature = 1;
        } else if dp10_state == Some(true) && op.signature == 1 {
            op.signature = 2;
        } else if dp10_state.is_some() {
            Self::fail_active_op_locked(
                conn,
                "Resposta fora da receita verificada. Reconecte a trena.",
            );
            return;
        }

        if !has_distance {
            return;
        }

        let reading_mm = measure_reading_from_datapoints(points, conn.unit_raw);
        if op.signature != 2 || reading_mm.is_err() || conn.unit_raw != Some(LASER_UNIT_MM_ENUM) {
            Self::fail_active_op_locked(
                conn,
                "Leitura sem assinatura ou unidade válida. Reconecte a trena.",
            );
            return;
        }

        let mm = reading_mm.unwrap();
        let mut finished = conn.active_op.take().unwrap();
        let state_caps = Self::snapshot_state(Some(conn)).capabilities;
        let payload = json!({
            "ok": true,
            "mm": mm,
            "eventId": format!("{}:{}:{}", conn.epoch, frame.seq, frame.code),
            "connectionEpoch": conn.epoch,
            "frameSeq": frame.seq,
            "trigger": "app",
            "classification": "measurement",
            "receivedAt": now_rfc3339_millis_z(),
            "unitEvidence": {
                "dpId": 9,
                "rawValue": mm,
                "dp8Raw": conn.unit_raw,
                "canonicalUnit": "mm",
            },
            "operationId": finished.operation_id,
            "correlation": "verified-cycle",
            "protocolProfileId": finished.profile.id,
            "capabilityEvidenceId": finished.profile.evidence_id,
            "capabilityEvidence": state_caps,
            "firmware": finished.profile.firmware,
            "instrumentModel": "Mileseey D9 Pro",
        });

        if let Some(tx) = finished.sender.take() {
            let _ = tx.send(Ok(payload));
        }
    }

    pub async fn trigger_single_measure(
        &self,
        app: &AppHandle,
        operation_id: String,
    ) -> Result<Value, String> {
        self.trigger_single_measure_with_sink(&BleEventSink::Tauri(app.clone()), operation_id)
            .await
    }

    pub(crate) async fn trigger_single_measure_with_sink(
        &self,
        sink: &BleEventSink,
        operation_id: String,
    ) -> Result<Value, String> {
        if operation_id.is_empty()
            || operation_id.len() > 160
            || !operation_id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | ':' | '-'))
        {
            return Err("Identificador da operação inválido.".to_string());
        }

        let (profile, rx) = {
            let mut guard = self.inner.lock().await;
            let conn = guard.as_mut().ok_or("Trena não conectada.")?;
            let profile = verified_d9_profile(
                conn.firmware.as_deref(),
                conn.protocol.as_deref(),
                conn.hardware.as_deref(),
            )
            .ok_or("Disparo remoto exige firmware com receita comprovada (4.2 / 3.3 / 1.0).")?;
            if conn.unit_raw != Some(LASER_UNIT_MM_ENUM) {
                return Err("Aguarde a unidade em milímetros confirmada pela trena.".to_string());
            }
            if conn.requires_reconnect {
                return Err("Reconecte a trena após a aquisição interrompida.".to_string());
            }
            if conn.active_op.is_some() {
                return Err("Uma aquisição já está em andamento.".to_string());
            }
            if !conn.used_operation_ids.insert(operation_id.clone()) {
                return Err("Esta operação já foi executada. Crie uma nova aquisição.".to_string());
            }
            let (tx, rx) = oneshot::channel::<Result<Value, String>>();
            conn.active_op = Some(RemoteAcquisitionOp {
                operation_id: operation_id.clone(),
                profile,
                phase: "preparing".to_string(),
                acknowledged: false,
                signature: 0,
                last_seq: conn.latest_frame_seq,
                sender: Some(tx),
            });
            let st = Self::snapshot_state(Some(conn));
            Self::emit_state_sink(sink, &st);
            (profile, rx)
        };

        // Passo 1: DP10(true)
        let dp_true = pack_datapoint(10, TuyaDpType::Bool, &TuyaDpValue::Bool(true))?;
        let ack1 = self
            .send_request(TuyaBleCode::Dps as u16, dp_true, profile.ack_timeout_ms)
            .await;
        if let Err(e) = ack1 {
            self.fail_and_emit_sink(sink, &e).await;
            return Err(e);
        }
        let ack1_frame = ack1.unwrap();
        if ack1_frame.data.len() > 1 || (ack1_frame.data.len() == 1 && ack1_frame.data[0] != 0) {
            let msg = "Comando remoto recusado; reconecte a trena.";
            self.fail_and_emit_sink(sink, msg).await;
            return Err(msg.to_string());
        }

        // Passo 2: aguarda preparation_ms (8000 ms)
        tokio::time::sleep(Duration::from_millis(profile.preparation_ms)).await;

        {
            let mut guard = self.inner.lock().await;
            let Some(conn) = guard.as_mut() else {
                return Err("Aquisição interrompida.".to_string());
            };
            let Some(op) = conn.active_op.as_mut() else {
                return Err("Aquisição interrompida.".to_string());
            };
            if op.operation_id != operation_id {
                return Err("Aquisição interrompida.".to_string());
            }
            op.phase = "awaiting_measurement".to_string();
            op.last_seq = conn.latest_frame_seq;
            let st = Self::snapshot_state(Some(conn));
            Self::emit_state_sink(sink, &st);
        }

        // Passo 3: DP10(false) + ACK + janela measurement_timeout_ms (3000 ms)
        let dp_false = pack_datapoint(10, TuyaDpType::Bool, &TuyaDpValue::Bool(false))?;
        let ack2 = self
            .send_request(TuyaBleCode::Dps as u16, dp_false, profile.ack_timeout_ms)
            .await;
        match ack2 {
            Ok(frame) => {
                if frame.data.len() > 1 || (frame.data.len() == 1 && frame.data[0] != 0) {
                    let msg = "Comando remoto recusado; reconecte a trena.";
                    self.fail_and_emit_sink(sink, msg).await;
                    return Err(msg.to_string());
                }
                let mut guard = self.inner.lock().await;
                if let Some(conn) = guard.as_mut() {
                    if let Some(op) = conn.active_op.as_mut() {
                        if op.operation_id == operation_id {
                            op.acknowledged = true;
                        }
                    }
                }
            }
            Err(e) => {
                self.fail_and_emit_sink(sink, &e).await;
                return Err(e);
            }
        }

        match tokio::time::timeout(Duration::from_millis(profile.measurement_timeout_ms), rx).await
        {
            Ok(Ok(Ok(val))) => {
                let st = self.get_state().await;
                Self::emit_state_sink(sink, &st);
                Ok(val)
            }
            Ok(Ok(Err(err))) => {
                let st = self.get_state().await;
                Self::emit_state_sink(sink, &st);
                Err(err)
            }
            _ => {
                let msg = "Nenhuma medida chegou no ciclo remoto. Reconecte a trena.";
                self.fail_and_emit_sink(sink, msg).await;
                Err(msg.to_string())
            }
        }
    }

    async fn fail_and_emit_sink(&self, sink: &BleEventSink, message: &str) {
        let mut guard = self.inner.lock().await;
        if let Some(conn) = guard.as_mut() {
            Self::fail_active_op_locked(conn, message);
            let st = Self::snapshot_state(Some(conn));
            Self::emit_state_sink(sink, &st);
        }
    }

    pub async fn cancel_acquisition(&self, app: &AppHandle) -> Value {
        self.cancel_acquisition_with_sink(&BleEventSink::Tauri(app.clone()))
            .await
    }

    pub(crate) async fn cancel_acquisition_with_sink(&self, sink: &BleEventSink) -> Value {
        let mut guard = self.inner.lock().await;
        if let Some(conn) = guard.as_mut() {
            conn.requires_reconnect = true;
            Self::fail_active_op_locked(conn, "Aquisição cancelada; reconecte a trena.");
            let st = Self::snapshot_state(Some(conn));
            Self::emit_state_sink(sink, &st);
        }
        json!({
            "cancelled": true,
            "physicalStopConfirmed": false,
        })
    }

    pub async fn disconnect(&self, app: &AppHandle) {
        self.disconnect_inner(&BleEventSink::Tauri(app.clone()), None, true)
            .await;
    }

    pub(crate) async fn disconnect_with_sink(
        &self,
        sink: &BleEventSink,
        expected_epoch: Option<&str>,
    ) {
        self.disconnect_inner(sink, expected_epoch, false).await;
    }

    async fn disconnect_inner(
        &self,
        sink: &BleEventSink,
        expected_epoch: Option<&str>,
        invalidate_pending: bool,
    ) {
        let prev = {
            let mut guard = self.inner.lock().await;
            if invalidate_pending {
                self.connect_generation.fetch_add(1, Ordering::SeqCst);
            }
            if let Some(exp) = expected_epoch.filter(|s| !s.trim().is_empty()) {
                if guard.as_ref().is_some_and(|c| c.epoch != exp) {
                    return;
                }
            }
            guard.take()
        };
        if let Some(mut conn) = prev {
            for waiter in conn.waiters.drain(..) {
                let _ = waiter
                    .sender
                    .send(Err("Trena BLE desconectada.".to_string()));
            }
            Self::fail_active_op_locked(&mut conn, "Trena desconectada durante a aquisição.");
            conn.transport.close();
            let st = Self::snapshot_state(None);
            Self::emit_state_sink(sink, &st);
            sink.emit_json("asbuildo://ble-disconnected", json!({}));
        }
    }

    pub async fn handle_transport_disconnected_for_epoch(
        &self,
        app: &AppHandle,
        expected_epoch: Option<&str>,
    ) {
        self.disconnect_with_sink(&BleEventSink::Tauri(app.clone()), expected_epoch)
            .await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicBool;

    fn build_d9_device_info_payload(srand: [u8; 6]) -> Vec<u8> {
        let mut data = vec![0_u8; 46];
        // Verified D9 Pro recipe: firmware 4.2, protocol 3.3, hardware 1.0
        data[0] = 4;
        data[1] = 2;
        data[2] = 3;
        data[3] = 3;
        data[4] = 0;
        data[5] = 1;
        data[6..12].copy_from_slice(&srand);
        data[12] = 1;
        data[13] = 0;
        data[14..46].fill(0xA5);
        data
    }

    fn assert_strict_millis_z(ts: &str) {
        assert_eq!(
            ts.len(),
            24,
            "receivedAt must be strict 24-char .sssZ: {ts}"
        );
        assert!(
            ts.ends_with('Z'),
            "receivedAt must end with Z (not +00:00): {ts}"
        );
        assert_eq!(ts.as_bytes()[19], b'.');
        assert!(ts[20..23].chars().all(|c| c.is_ascii_digit()));
    }

    #[tokio::test]
    async fn native_ble_engine_handshake_passive_reading_remote_measure_and_disconnect() {
        tokio::time::pause();

        let creds = TuyaCredentials {
            uuid: "uuid_d9_test_01".to_string(),
            local_key: "abcdef1234567890".to_string(),
            device_id: "dev_d9_test_01".to_string(),
            address: "DC:23:4D:11:22:33".to_string(),
            category: "ce".to_string(),
            product_id: "prod_d9".to_string(),
            configured: true,
        };
        let srand = [0x11, 0x22, 0x33, 0x44, 0x55, 0x66];

        let engine = NativeBleEngine::new();
        let events: Arc<std::sync::Mutex<Vec<(String, Value)>>> =
            Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink = BleEventSink::Collector(events.clone());

        let (host_to_dev_tx, mut host_to_dev_rx) = mpsc::unbounded_channel::<Vec<u8>>();
        let closed = Arc::new(AtomicBool::new(false));
        {
            let mut guard = engine.inner.lock().await;
            *guard = Some(ActiveConnection {
                epoch: "epoch_test_01".to_string(),
                transport: RawTransport::InMemory {
                    tx: host_to_dev_tx,
                    closed: closed.clone(),
                },
                session: TuyaBleSession::new(&creds.local_key).unwrap(),
                reassembler: GattReassembler::new(),
                protocol_version: 2,
                seq: AtomicU32::new(1),
                latest_frame_seq: 0,
                handshake_complete: false,
                unit_raw: None,
                last_unit_error: None,
                firmware: None,
                protocol: None,
                hardware: None,
                requires_reconnect: false,
                seen_frames: HashMap::new(),
                remote_frames: HashSet::new(),
                used_operation_ids: HashSet::new(),
                waiters: Vec::new(),
                active_op: None,
            });
        }

        // Simulated D9 Pro peripheral processing real encrypted GATT chunks from NativeBleEngine
        let eng_for_dev = engine.clone();
        let sink_for_dev = sink.clone();
        let creds_for_dev = creds.clone();
        let dp_acks = Arc::new(AtomicU32::new(0));
        let time_acks = Arc::new(AtomicU32::new(0));
        let dp_acks_dev = dp_acks.clone();
        let time_acks_dev = time_acks.clone();

        let dev_task = tokio::spawn(async move {
            let mut dev_session = TuyaBleSession::new(&creds_for_dev.local_key).unwrap();
            let mut dev_reasm = GattReassembler::new();
            let mut dev_seq: u32 = 300;
            let iv = [0x77_u8; 16];

            while let Some(chunk) = host_to_dev_rx.recv().await {
                // Verify every fragment fits <= 20-byte GATT MTU and never interleaves mid-packet
                assert!(chunk.len() <= TUYA_BLE_GATT_MTU);
                let Some(wire) = dev_reasm.feed(&chunk) else {
                    continue;
                };
                let (_, req_frame) = dev_session
                    .decrypt_message(&wire)
                    .expect("device must decrypt engine frame cleanly (no write interleaving)");

                if req_frame.response_to != 0 {
                    if req_frame.code == TuyaBleCode::ReceiveDp as u16 {
                        dp_acks_dev.fetch_add(1, Ordering::SeqCst);
                    } else if req_frame.code == TuyaBleCode::Time1Req as u16 {
                        time_acks_dev.fetch_add(1, Ordering::SeqCst);
                    }
                    continue;
                }

                match req_frame.code {
                    x if x == TuyaBleCode::DeviceInfo as u16 => {
                        let info_bytes = build_d9_device_info_payload(srand);
                        let _ = dev_session.absorb_device_info(&info_bytes).unwrap();
                        dev_seq += 1;
                        let reply = TuyaBleFrame {
                            seq: dev_seq,
                            response_to: req_frame.seq,
                            code: TuyaBleCode::DeviceInfo as u16,
                            data: info_bytes,
                        };
                        let enc = dev_session.encrypt_frame(&reply, &iv).unwrap();
                        for frag in fragment_gatt(&enc, 2, TUYA_BLE_GATT_MTU) {
                            eng_for_dev
                                .feed_incoming_bytes_with_sink(&sink_for_dev, &frag)
                                .await
                                .unwrap();
                        }
                    }
                    x if x == TuyaBleCode::Pair as u16 => {
                        let expected_pair = build_pairing_payload(&creds_for_dev).unwrap();
                        assert_eq!(req_frame.data.as_slice(), expected_pair.as_slice());
                        dev_seq += 1;
                        let reply = TuyaBleFrame {
                            seq: dev_seq,
                            response_to: req_frame.seq,
                            code: TuyaBleCode::Pair as u16,
                            data: vec![0x00],
                        };
                        let enc = dev_session.encrypt_frame(&reply, &iv).unwrap();
                        for frag in fragment_gatt(&enc, 3, TUYA_BLE_GATT_MTU) {
                            eng_for_dev
                                .feed_incoming_bytes_with_sink(&sink_for_dev, &frag)
                                .await
                                .unwrap();
                        }
                    }
                    x if x == TuyaBleCode::DeviceStatus as u16 => {
                        dev_seq += 1;
                        let reply = TuyaBleFrame {
                            seq: dev_seq,
                            response_to: req_frame.seq,
                            code: TuyaBleCode::DeviceStatus as u16,
                            data: vec![0x00],
                        };
                        let enc = dev_session.encrypt_frame(&reply, &iv).unwrap();
                        for frag in fragment_gatt(&enc, 3, TUYA_BLE_GATT_MTU) {
                            eng_for_dev
                                .feed_incoming_bytes_with_sink(&sink_for_dev, &frag)
                                .await
                                .unwrap();
                        }
                    }
                    x if x == TuyaBleCode::Dps as u16 => {
                        let dps = parse_datapoints(&req_frame.data).unwrap();
                        let is_dp10_false = dps
                            .iter()
                            .any(|d| d.id == 10 && matches!(d.value, TuyaDpValue::Bool(false)));
                        dev_seq += 1;
                        let ack = TuyaBleFrame {
                            seq: dev_seq,
                            response_to: req_frame.seq,
                            code: TuyaBleCode::Dps as u16,
                            data: vec![0x00],
                        };
                        let enc_ack = dev_session.encrypt_frame(&ack, &iv).unwrap();
                        for frag in fragment_gatt(&enc_ack, 3, TUYA_BLE_GATT_MTU) {
                            eng_for_dev
                                .feed_incoming_bytes_with_sink(&sink_for_dev, &frag)
                                .await
                                .unwrap();
                        }
                        if is_dp10_false {
                            // Verified D9 cycle after DP10(false) ACK: DP10(false) -> DP10(true) -> DP9(3185)
                            for payload in [
                                pack_datapoint(10, TuyaDpType::Bool, &TuyaDpValue::Bool(false))
                                    .unwrap(),
                                pack_datapoint(10, TuyaDpType::Bool, &TuyaDpValue::Bool(true))
                                    .unwrap(),
                                pack_datapoint(9, TuyaDpType::Value, &TuyaDpValue::Int(3185))
                                    .unwrap(),
                            ] {
                                dev_seq += 1;
                                let push = TuyaBleFrame {
                                    seq: dev_seq,
                                    response_to: 0,
                                    code: TuyaBleCode::ReceiveDp as u16,
                                    data: payload,
                                };
                                let enc_push = dev_session.encrypt_frame(&push, &iv).unwrap();
                                for frag in fragment_gatt(&enc_push, 3, TUYA_BLE_GATT_MTU) {
                                    eng_for_dev
                                        .feed_incoming_bytes_with_sink(&sink_for_dev, &frag)
                                        .await
                                        .unwrap();
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
        });

        // 1) Execute full Tuya BLE handshake (DEVICE_INFO -> PAIR -> DEVICE_STATUS)
        engine.perform_handshake(&creds).await.unwrap();
        let st_after_hs = engine.get_state().await;
        assert!(st_after_hs.connected);
        assert_eq!(st_after_hs.firmware.as_deref(), Some("4.2"));
        assert_eq!(st_after_hs.protocol.as_deref(), Some("3.3"));
        assert_eq!(st_after_hs.hardware.as_deref(), Some("1.0"));
        assert_eq!(st_after_hs.capabilities["triggerSingleMeasure"], "verified");

        // 2) Non-mm unit (Enum 0) is rejected; DP8=0x76 (118 mm) + DP9=2450 mm emits passive reading + Time1Req ACK
        let mut peer_sess = TuyaBleSession::new(&creds.local_key).unwrap();
        let _ = peer_sess
            .absorb_device_info(&build_d9_device_info_payload(srand))
            .unwrap();

        // ASB-2026-11 & ASB-2026-26: Post-pair 0x04 downgrade and truncated ReceiveTimeDp (< 13B) must be rejected
        let forged_dp = pack_datapoint(9, TuyaDpType::Value, &TuyaDpValue::Int(9999)).unwrap();
        let login_key = asbuildo_core::tuya_ble::derive_login_key(&creds.local_key).unwrap();
        let downgrade_wire = asbuildo_core::tuya_ble::encrypt_wire(
            &asbuildo_core::tuya_ble::pack_frame(&TuyaBleFrame {
                seq: 197,
                response_to: 0,
                code: TuyaBleCode::ReceiveDp as u16,
                data: forged_dp.clone(),
            })
            .unwrap(),
            &login_key,
            &[0x19_u8; 16],
            asbuildo_core::tuya_ble::SECURITY_LOGIN,
        )
        .unwrap();
        let mut downgrade_rejected = false;
        for frag in fragment_gatt(&downgrade_wire, 3, TUYA_BLE_GATT_MTU) {
            if engine
                .feed_incoming_bytes_with_sink(&sink, &frag)
                .await
                .is_err()
            {
                downgrade_rejected = true;
            }
        }
        assert!(
            downgrade_rejected,
            "ASB-2026-11: post-handshake 0x04 frame must be rejected by NativeBleEngine"
        );

        let trunc_time_dp_wire = peer_sess
            .encrypt_frame(
                &TuyaBleFrame {
                    seq: 198,
                    response_to: 0,
                    code: TuyaBleCode::ReceiveTimeDp as u16,
                    data: forged_dp, // 7 bytes (< 13-byte timestamp prefix)
                },
                &[0x1A_u8; 16],
            )
            .unwrap();
        let mut trunc_rejected = false;
        for frag in fragment_gatt(&trunc_time_dp_wire, 3, TUYA_BLE_GATT_MTU) {
            if engine
                .feed_incoming_bytes_with_sink(&sink, &frag)
                .await
                .is_err()
            {
                trunc_rejected = true;
            }
        }
        assert!(
            trunc_rejected,
            "ASB-2026-26: ReceiveTimeDp < 13 bytes must be rejected without parsing payload as datapoints"
        );
        let mut non_mm_dp = pack_datapoint(8, TuyaDpType::Enum, &TuyaDpValue::Enum(0)).unwrap();
        non_mm_dp.extend_from_slice(
            &pack_datapoint(9, TuyaDpType::Value, &TuyaDpValue::Int(2450)).unwrap(),
        );
        let non_mm_wire = peer_sess
            .encrypt_frame(
                &TuyaBleFrame {
                    seq: 199,
                    response_to: 0,
                    code: TuyaBleCode::ReceiveDp as u16,
                    data: non_mm_dp,
                },
                &[0x22_u8; 16],
            )
            .unwrap();
        for frag in fragment_gatt(&non_mm_wire, 3, TUYA_BLE_GATT_MTU) {
            engine
                .feed_incoming_bytes_with_sink(&sink, &frag)
                .await
                .unwrap();
        }
        assert!(
            !events
                .lock()
                .unwrap()
                .iter()
                .any(|(ev, _)| ev == "asbuildo://ble-reading"),
            "non-mm unit DP8=0 must never emit a reading"
        );
        assert!(
            engine.get_state().await.last_unit_error.is_some(),
            "AF-15: non-mm reading must surface lastUnitError on BleDeviceStatePayload"
        );

        let mut passive_dp = pack_datapoint(
            8,
            TuyaDpType::Enum,
            &TuyaDpValue::Enum(LASER_UNIT_MM_ENUM as u8),
        )
        .unwrap();
        passive_dp.extend_from_slice(
            &pack_datapoint(9, TuyaDpType::Value, &TuyaDpValue::Int(2450)).unwrap(),
        );
        let passive_wire = peer_sess
            .encrypt_frame(
                &TuyaBleFrame {
                    seq: 200,
                    response_to: 0,
                    code: TuyaBleCode::ReceiveDp as u16,
                    data: passive_dp,
                },
                &[0x33_u8; 16],
            )
            .unwrap();
        for frag in fragment_gatt(&passive_wire, 3, TUYA_BLE_GATT_MTU) {
            engine
                .feed_incoming_bytes_with_sink(&sink, &frag)
                .await
                .unwrap();
        }
        let time_wire = peer_sess
            .encrypt_frame(
                &TuyaBleFrame {
                    seq: 201,
                    response_to: 0,
                    code: TuyaBleCode::Time1Req as u16,
                    data: Vec::new(),
                },
                &[0x44_u8; 16],
            )
            .unwrap();
        for frag in fragment_gatt(&time_wire, 3, TUYA_BLE_GATT_MTU) {
            engine
                .feed_incoming_bytes_with_sink(&sink, &frag)
                .await
                .unwrap();
        }
        tokio::task::yield_now().await;

        let passive_event = {
            let guard = events.lock().unwrap();
            guard
                .iter()
                .find(|(ev, _)| ev == "asbuildo://ble-reading")
                .map(|(_, v)| v.clone())
                .expect("passive ble-reading must be emitted")
        };
        assert_eq!(passive_event["mm"], 2450);
        assert_eq!(passive_event["trigger"], "unknown");
        // BUG-01 regression: receivedAt must be strict .sssZ
        assert_strict_millis_z(passive_event["receivedAt"].as_str().unwrap());
        assert!(dp_acks.load(Ordering::SeqCst) >= 1);
        assert_eq!(time_acks.load(Ordering::SeqCst), 1);

        // 3) Full remote trigger_single_measure cycle (DP10 true -> 8s -> DP10 false -> verified reading)
        let remote_res = engine
            .trigger_single_measure_with_sink(&sink, "op_remote_001".to_string())
            .await
            .unwrap();
        assert_eq!(remote_res["mm"], 3185);
        assert_eq!(remote_res["trigger"], "app");
        assert_eq!(remote_res["correlation"], "verified-cycle");
        assert_eq!(remote_res["operationId"], "op_remote_001");
        assert_strict_millis_z(remote_res["receivedAt"].as_str().unwrap());

        // Duplicate operation_id in same epoch is rejected
        let dup_err = engine
            .trigger_single_measure_with_sink(&sink, "op_remote_001".to_string())
            .await
            .unwrap_err();
        assert!(dup_err.contains("já foi executada"));

        // 4) Disconnect wakes pending request waiter and marks transport closed
        let eng_wait = engine.clone();
        let pending_req = tokio::spawn(async move {
            eng_wait
                .send_request(TuyaBleCode::DeviceStatus as u16, vec![0x99], 30_000)
                .await
        });
        // Add a dummy waiter directly and disconnect
        let (w_tx, w_rx) = oneshot::channel();
        engine
            .inner
            .lock()
            .await
            .as_mut()
            .unwrap()
            .waiters
            .push(PendingWaiter {
                response_to: 9999,
                expected_code: None,
                sender: w_tx,
            });
        let _ = pending_req.await;
        // ASB-2026-R2-18: Stale epoch disconnect must be ignored cleanly
        engine
            .disconnect_with_sink(&sink, Some("stale_epoch_00"))
            .await;
        assert!(engine.get_state().await.connected);

        engine
            .disconnect_with_sink(&sink, Some("epoch_test_01"))
            .await;
        assert!(w_rx.await.unwrap().is_err());
        assert!(closed.load(Ordering::SeqCst));
        assert!(!engine.get_state().await.connected);

        dev_task.abort();
    }
}
