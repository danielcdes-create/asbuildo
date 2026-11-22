use asbuildo_core::tuya_ble::{
    build_pairing_payload, build_time1_payload, fragment_gatt, measure_reading_from_datapoints,
    pack_datapoint, parse_datapoints, parse_device_info, summarize_laser_datapoints,
    verified_d9_profile, D9CommandProfile, GattReassembler, TuyaBleCode, TuyaBleFrame,
    TuyaBleSession, TuyaCredentials, TuyaDatapoint, TuyaDpType, TuyaDpValue, LASER_UNIT_MM_ENUM,
    TUYA_BLE_GATT_MTU,
};
#[cfg(not(target_os = "windows"))]
use base64::{engine::general_purpose::STANDARD as B64_STD, Engine as _};
use chrono::{Local, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::sync::{
    atomic::{AtomicU32, Ordering},
    Arc,
};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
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
    pub firmware: Option<String>,
    pub protocol: Option<String>,
    pub hardware: Option<String>,
    pub connection_epoch: Option<String>,
    pub requires_reconnect: bool,
    pub acquisition_phase: String,
    pub capabilities: Value,
}

enum RawTransport {
    #[cfg(target_os = "windows")]
    WinRt(Arc<WinRtBleConnection>),
    #[cfg(not(target_os = "windows"))]
    AndroidWebViewBridge(AppHandle),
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
        }
    }

    pub async fn get_state(&self) -> BleDeviceStatePayload {
        let guard = self.inner.lock().await;
        Self::snapshot_state(guard.as_ref())
    }

    fn snapshot_state(conn: Option<&ActiveConnection>) -> BleDeviceStatePayload {
        let Some(c) = conn else {
            return BleDeviceStatePayload {
                connected: false,
                requested_laser_state: None,
                observed_laser_state: "unknown".to_string(),
                unit_raw: None,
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

    fn emit_state(app: &AppHandle, state: &BleDeviceStatePayload) {
        let _ = app.emit("asbuildo://ble-state", state);
    }

    pub async fn connect_windows_or_prepare_android(
        &self,
        app: AppHandle,
        creds: TuyaCredentials,
        android_bridge_ready: bool,
    ) -> Result<BleDeviceStatePayload, String> {
        let creds = creds.normalize().ok_or_else(|| {
            "Credenciais Tuya BLE incompletas (uuid, localKey, deviceId).".to_string()
        })?;

        // No Windows, se já estiver conectado e íntegro, retorna estado atual.
        // Quando `android_bridge_ready` é verdadeiro, uma nova conexão GATT Android acabou de ser aberta e exige handshake completo.
        if !android_bridge_ready {
            let guard = self.inner.lock().await;
            if let Some(existing) = guard.as_ref() {
                if existing.handshake_complete && !existing.requires_reconnect {
                    return Ok(Self::snapshot_state(Some(existing)));
                }
            }
        }
        self.disconnect(&app).await;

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
            let winrt = WinRtBleConnection::connect_d9(
                &creds.address,
                move |bytes| {
                    let _ = chunk_tx.send(bytes);
                },
                move || {
                    let eng = engine_disc.clone();
                    let ah = app_disc.clone();
                    tauri::async_runtime::spawn(async move {
                        eng.handle_transport_disconnected(&ah).await;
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
            self.disconnect(&app).await;
            return Err(err);
        }

        let state = self.get_state().await;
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

        // O D9 Pro às vezes empurra RECEIVE_DP direto; timeout de status é tolerado como em laserAdapter.js
        let _ = self
            .send_request(TuyaBleCode::DeviceStatus as u16, Vec::new(), 5_000)
            .await;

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
            let transport_clone = match &conn.transport {
                #[cfg(target_os = "windows")]
                RawTransport::WinRt(c) => RawTransport::WinRt(c.clone()),
                #[cfg(not(target_os = "windows"))]
                RawTransport::AndroidWebViewBridge(a) => {
                    RawTransport::AndroidWebViewBridge(a.clone())
                }
            };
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
            let transport_clone = match &conn.transport {
                #[cfg(target_os = "windows")]
                RawTransport::WinRt(c) => RawTransport::WinRt(c.clone()),
                #[cfg(not(target_os = "windows"))]
                RawTransport::AndroidWebViewBridge(a) => {
                    RawTransport::AndroidWebViewBridge(a.clone())
                }
            };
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
                auto_dp_ack = Some((frame.seq, frame.code));
                let dp_slice =
                    if frame.code == TuyaBleCode::ReceiveTimeDp as u16 && frame.data.len() >= 13 {
                        &frame.data[13..]
                    } else {
                        frame.data.as_slice()
                    };
                let points = parse_datapoints(dp_slice).unwrap_or_default();
                let summary = summarize_laser_datapoints(&points);
                if let Some(u) = summary.unit_raw {
                    conn.unit_raw = Some(u);
                }
                let key = format!("{}:{}", frame.seq, frame.code);
                let is_duplicate = conn.seen_frames.contains_key(&key);
                conn.seen_frames.insert(key, frame.data.clone());
                if conn.seen_frames.len() > 4096 {
                    conn.requires_reconnect = true;
                }

                if !is_duplicate && conn.handshake_complete {
                    if conn.active_op.is_some() {
                        Self::observe_remote_acquisition_locked(conn, &points, &frame);
                    } else if !conn.requires_reconnect && !conn.remote_frames.contains(&frame.seq) {
                        if let Ok(mm) = measure_reading_from_datapoints(&points, conn.unit_raw) {
                            emit_reading = Some(json!({
                                "ok": true,
                                "mm": mm,
                                "eventId": format!("{}:{}:{}", conn.epoch, frame.seq, frame.code),
                                "connectionEpoch": conn.epoch,
                                "frameSeq": frame.seq,
                                "trigger": "unknown",
                                "classification": "measurement",
                                "receivedAt": Utc::now().to_rfc3339(),
                                "unitEvidence": {
                                    "dpId": 9,
                                    "rawValue": mm,
                                    "dp8Raw": conn.unit_raw,
                                    "canonicalUnit": "mm",
                                },
                            }));
                        }
                    }
                }
                state_to_emit = Some(Self::snapshot_state(Some(conn)));
            }

            // Settle pending request waiters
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
            let now_ms = Utc::now().timestamp_millis();
            let offset_west_min = Local::now().offset().utc_minus_local() / 60;
            let _ = self
                .send_frame_raw(
                    req_seq,
                    req_code,
                    build_time1_payload(now_ms, offset_west_min),
                )
                .await;
        }

        if let Some((dp_seq, dp_code)) = auto_dp_ack {
            let _ = self.send_frame_raw(dp_seq, dp_code, Vec::new()).await;
        }

        if let Some(st) = state_to_emit {
            Self::emit_state(app, &st);
        }
        if let Some(reading) = emit_reading {
            let _ = app.emit("asbuildo://ble-reading", reading);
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
            "receivedAt": Utc::now().to_rfc3339(),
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
            Self::emit_state(app, &st);
            (profile, rx)
        };

        // Passo 1: DP10(true)
        let dp_true = pack_datapoint(10, TuyaDpType::Bool, &TuyaDpValue::Bool(true))?;
        let ack1 = self
            .send_request(TuyaBleCode::Dps as u16, dp_true, profile.ack_timeout_ms)
            .await;
        if let Err(e) = ack1 {
            self.fail_and_emit(app, &e).await;
            return Err(e);
        }
        let ack1_frame = ack1.unwrap();
        if ack1_frame.data.len() > 1 || (ack1_frame.data.len() == 1 && ack1_frame.data[0] != 0) {
            let msg = "Comando remoto recusado; reconecte a trena.";
            self.fail_and_emit(app, msg).await;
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
            Self::emit_state(app, &st);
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
                    self.fail_and_emit(app, msg).await;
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
                self.fail_and_emit(app, &e).await;
                return Err(e);
            }
        }

        match tokio::time::timeout(Duration::from_millis(profile.measurement_timeout_ms), rx).await
        {
            Ok(Ok(Ok(val))) => {
                let st = self.get_state().await;
                Self::emit_state(app, &st);
                Ok(val)
            }
            Ok(Ok(Err(err))) => {
                let st = self.get_state().await;
                Self::emit_state(app, &st);
                Err(err)
            }
            _ => {
                let msg = "Nenhuma medida chegou no ciclo remoto. Reconecte a trena.";
                self.fail_and_emit(app, msg).await;
                Err(msg.to_string())
            }
        }
    }

    async fn fail_and_emit(&self, app: &AppHandle, message: &str) {
        let mut guard = self.inner.lock().await;
        if let Some(conn) = guard.as_mut() {
            Self::fail_active_op_locked(conn, message);
            let st = Self::snapshot_state(Some(conn));
            Self::emit_state(app, &st);
        }
    }

    pub async fn cancel_acquisition(&self, app: &AppHandle) -> Value {
        let mut guard = self.inner.lock().await;
        if let Some(conn) = guard.as_mut() {
            conn.requires_reconnect = true;
            Self::fail_active_op_locked(conn, "Aquisição cancelada; reconecte a trena.");
            let st = Self::snapshot_state(Some(conn));
            Self::emit_state(app, &st);
        }
        json!({
            "cancelled": true,
            "physicalStopConfirmed": false,
        })
    }

    pub async fn disconnect(&self, app: &AppHandle) {
        let prev = {
            let mut guard = self.inner.lock().await;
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
            Self::emit_state(app, &st);
            let _ = app.emit("asbuildo://ble-disconnected", json!({}));
        }
    }

    pub async fn handle_transport_disconnected(&self, app: &AppHandle) {
        self.disconnect(app).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn fifo_channel_and_write_lock_preserve_multi_fragment_frame_order() {
        let mut session = TuyaBleSession::new("abcdef1234567890").unwrap();
        let _ = session.absorb_device_info(&[0x33_u8; 46]).unwrap();
        let big_payload = vec![0x42_u8; 85];
        let iv = [0x11_u8; 16];
        let frame = TuyaBleFrame {
            seq: 1,
            response_to: 0,
            code: TuyaBleCode::ReceiveDp as u16,
            data: big_payload.clone(),
        };
        let encoded = session.encrypt_frame(&frame, &iv).unwrap();
        let fragments = fragment_gatt(&encoded, 3, TUYA_BLE_GATT_MTU);
        assert!(fragments.len() >= 5, "expected at least 5 20-byte chunks");

        // 1. FIFO mpsc preserves strict chunk sequence across async receiver
        let (tx, mut rx) = mpsc::unbounded_channel::<Vec<u8>>();
        for frag in &fragments {
            tx.send(frag.clone()).unwrap();
        }
        drop(tx);

        let mut reassembler = GattReassembler::new();
        let mut completed = Vec::new();
        while let Some(chunk) = rx.recv().await {
            if let Some(packet) = reassembler.feed(&chunk) {
                completed.push(packet);
            }
        }
        assert_eq!(completed.len(), 1);
        let (_, decoded) = session.decrypt_message(&completed[0]).unwrap();
        assert_eq!(decoded.code, TuyaBleCode::ReceiveDp as u16);
        assert_eq!(decoded.data, big_payload);

        // 2. write_lock prevents concurrent multi-fragment frames from interleaving
        let write_lock = Arc::new(Mutex::new(()));
        let wire_log: Arc<Mutex<Vec<(u8, usize)>>> = Arc::new(Mutex::new(Vec::new()));

        let wl1 = write_lock.clone();
        let log1 = wire_log.clone();
        let t1 = tokio::spawn(async move {
            let _g = wl1.lock().await;
            for idx in 0..5 {
                tokio::task::yield_now().await;
                log1.lock().await.push((1, idx));
            }
        });

        let wl2 = write_lock.clone();
        let log2 = wire_log.clone();
        let t2 = tokio::spawn(async move {
            let _g = wl2.lock().await;
            for idx in 0..5 {
                tokio::task::yield_now().await;
                log2.lock().await.push((2, idx));
            }
        });

        t1.await.unwrap();
        t2.await.unwrap();

        let recorded = wire_log.lock().await.clone();
        assert_eq!(recorded.len(), 10);
        let first_frame_id = recorded[0].0;
        for (i, (frame_id, frag_idx)) in recorded.iter().take(5).enumerate() {
            assert_eq!(*frame_id, first_frame_id);
            assert_eq!(*frag_idx, i);
        }
        let second_frame_id = recorded[5].0;
        assert_ne!(first_frame_id, second_frame_id);
        for (i, (frame_id, frag_idx)) in recorded.iter().skip(5).enumerate() {
            assert_eq!(*frame_id, second_frame_id);
            assert_eq!(*frag_idx, i);
        }
    }
}
