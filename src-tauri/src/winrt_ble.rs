//! Transporte BLE GATT nativo no Windows 10/11 via WinRT (`windows` crate).
//! Elimina 100% a dependência do diálogo Web Bluetooth do Google Chrome.

use asbuildo_core::tuya_ble::{
    TUYA_BLE_ADV_UUID, TUYA_BLE_GATT_UUID, TUYA_BLE_NOTIFY_UUID, TUYA_BLE_WRITE_UUID,
};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::oneshot;
use windows::{
    core::GUID,
    Devices::Bluetooth::{
        Advertisement::{
            BluetoothLEAdvertisementReceivedEventArgs, BluetoothLEAdvertisementWatcher,
            BluetoothLEScanningMode,
        },
        BluetoothCacheMode, BluetoothConnectionStatus, BluetoothLEDevice,
        GenericAttributeProfile::{
            GattCharacteristic, GattClientCharacteristicConfigurationDescriptorValue,
            GattCommunicationStatus, GattDeviceService, GattValueChangedEventArgs, GattWriteOption,
        },
    },
    Foundation::{EventRegistrationToken, TypedEventHandler},
    Storage::Streams::{DataReader, DataWriter},
};

const fn ble_uuid16_guid(short: u16) -> GUID {
    GUID::from_values(
        short as u32,
        0x0000,
        0x1000,
        [0x80, 0x00, 0x00, 0x80, 0x5F, 0x9B, 0x34, 0xFB],
    )
}

fn parse_mac_u64(raw: &str) -> Option<u64> {
    let hex: String = raw.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    if hex.len() != 12 {
        return None;
    }
    u64::from_str_radix(&hex, 16).ok()
}

pub struct WinRtBleConnection {
    device: BluetoothLEDevice,
    _service: GattDeviceService,
    notify_char: GattCharacteristic,
    write_char: GattCharacteristic,
    notify_token: EventRegistrationToken,
    status_token: EventRegistrationToken,
}

impl WinRtBleConnection {
    pub async fn connect_d9<FNotify, FDisc>(
        address_hint: &str,
        on_notify: FNotify,
        on_disconnect: FDisc,
    ) -> Result<Self, String>
    where
        FNotify: Fn(Vec<u8>) + Send + Sync + 'static,
        FDisc: Fn() + Send + Sync + 'static,
    {
        let adv_guid = ble_uuid16_guid(TUYA_BLE_ADV_UUID);
        let gatt_guid = ble_uuid16_guid(TUYA_BLE_GATT_UUID);
        let hint_addr = parse_mac_u64(address_hint);

        let bt_address = scan_for_d9_address(adv_guid, gatt_guid, hint_addr).await?;

        tokio::task::spawn_blocking(move || -> Result<Self, String> {
            let device = BluetoothLEDevice::FromBluetoothAddressAsync(bt_address)
                .map_err(|e| format!("WinRT FromBluetoothAddressAsync falhou: {e}"))?
                .get()
                .map_err(|e| format!("Não foi possível abrir a trena BLE no Windows: {e}"))?;

            let services_res = device
                .GetGattServicesForUuidWithCacheModeAsync(gatt_guid, BluetoothCacheMode::Uncached)
                .map_err(|e| format!("Falha ao consultar serviço GATT 0x1910: {e}"))?
                .get()
                .map_err(|e| format!("Trena não respondeu à descoberta GATT: {e}"))?;

            if services_res.Status().map_err(|e| e.to_string())? != GattCommunicationStatus::Success
            {
                return Err(
                    "Serviço Tuya BLE (0x1910) inacessível. Verifique se a trena D9 Pro está ligada."
                        .to_string(),
                );
            }

            let services = services_res.Services().map_err(|e| e.to_string())?;
            if services.Size().unwrap_or(0) == 0 {
                return Err("Serviço Tuya BLE (0x1910) não encontrado na trena.".to_string());
            }
            let service = services.GetAt(0).map_err(|e| e.to_string())?;

            let notify_res = service
                .GetCharacteristicsForUuidWithCacheModeAsync(
                    ble_uuid16_guid(TUYA_BLE_NOTIFY_UUID),
                    BluetoothCacheMode::Uncached,
                )
                .map_err(|e| e.to_string())?
                .get()
                .map_err(|e| e.to_string())?;
            let notify_chars = notify_res.Characteristics().map_err(|e| e.to_string())?;
            if notify_chars.Size().unwrap_or(0) == 0 {
                return Err("Característica NOTIFY (0x2B10) ausente na trena.".to_string());
            }
            let notify_char = notify_chars.GetAt(0).map_err(|e| e.to_string())?;

            let write_res = service
                .GetCharacteristicsForUuidWithCacheModeAsync(
                    ble_uuid16_guid(TUYA_BLE_WRITE_UUID),
                    BluetoothCacheMode::Uncached,
                )
                .map_err(|e| e.to_string())?
                .get()
                .map_err(|e| e.to_string())?;
            let write_chars = write_res.Characteristics().map_err(|e| e.to_string())?;
            if write_chars.Size().unwrap_or(0) == 0 {
                return Err("Característica WRITE (0x2B11) ausente na trena.".to_string());
            }
            let write_char = write_chars.GetAt(0).map_err(|e| e.to_string())?;

            let notify_cb = Arc::new(on_notify);
            let notify_token = notify_char
                .ValueChanged(&TypedEventHandler::<
                    GattCharacteristic,
                    GattValueChangedEventArgs,
                >::new(move |_, args| {
                    if let Some(args) = args {
                        if let Ok(buf) = args.CharacteristicValue() {
                            if let Ok(len) = buf.Length() {
                                if len > 0 {
                                    if let Ok(reader) = DataReader::FromBuffer(&buf) {
                                        let mut bytes = vec![0u8; len as usize];
                                        if reader.ReadBytes(&mut bytes).is_ok() {
                                            notify_cb(bytes);
                                        }
                                    }
                                }
                            }
                        }
                    }
                    Ok(())
                }))
                .map_err(|e| format!("Falha ao registrar listener GATT Notify: {e}"))?;

            let cccd_status = notify_char
                .WriteClientCharacteristicConfigurationDescriptorAsync(
                    GattClientCharacteristicConfigurationDescriptorValue::Notify,
                )
                .map_err(|e| format!("Falha ao ativar notificações BLE: {e}"))?
                .get()
                .map_err(|e| format!("Trena recusou ativação de notificações BLE: {e}"))?;

            if cccd_status != GattCommunicationStatus::Success {
                let _ = notify_char.RemoveValueChanged(notify_token);
                return Err("Falha ao habilitar CCCD Notify (0x2B10) na trena D9 Pro.".to_string());
            }

            let disc_cb = Arc::new(on_disconnect);
            let status_token = device
                .ConnectionStatusChanged(&TypedEventHandler::<BluetoothLEDevice, _>::new(
                    move |dev, _| {
                        if let Some(dev) = dev {
                            if dev.ConnectionStatus().ok()
                                == Some(BluetoothConnectionStatus::Disconnected)
                            {
                                disc_cb();
                            }
                        }
                        Ok(())
                    },
                ))
                .map_err(|e| format!("Falha ao monitorar status da conexão BLE: {e}"))?;

            Ok(Self {
                device,
                _service: service,
                notify_char,
                write_char,
                notify_token,
                status_token,
            })
        })
        .await
        .map_err(|e| format!("Erro na thread WinRT BLE: {e}"))?
    }

    pub async fn write_chunk(&self, chunk: &[u8]) -> Result<(), String> {
        let write_char = self.write_char.clone();
        let data = chunk.to_vec();
        tokio::task::spawn_blocking(move || -> Result<(), String> {
            let writer = DataWriter::new().map_err(|e| e.to_string())?;
            writer.WriteBytes(&data).map_err(|e| e.to_string())?;
            let buffer = writer.DetachBuffer().map_err(|e| e.to_string())?;

            let status = write_char
                .WriteValueWithOptionAsync(&buffer, GattWriteOption::WriteWithoutResponse)
                .map_err(|e| format!("Falha ao enviar pacote GATT BLE: {e}"))?
                .get()
                .map_err(|e| format!("Erro de transporte GATT Write: {e}"))?;

            if status != GattCommunicationStatus::Success {
                let fallback = write_char
                    .WriteValueWithOptionAsync(&buffer, GattWriteOption::WriteWithResponse)
                    .map_err(|e| format!("Falha no fallback GATT Write: {e}"))?
                    .get()
                    .map_err(|e| format!("Erro no fallback GATT Write: {e}"))?;
                if fallback != GattCommunicationStatus::Success {
                    return Err("Trena D9 Pro não aceitou escrita GATT em 0x2B11.".to_string());
                }
            }
            Ok(())
        })
        .await
        .map_err(|e| format!("Erro na thread GATT Write: {e}"))?
    }

    pub fn close(&self) {
        let _ = self.notify_char.RemoveValueChanged(self.notify_token);
        let _ = self.device.RemoveConnectionStatusChanged(self.status_token);
        let _ = self._service.Close();
        let _ = self.device.Close();
    }
}

impl Drop for WinRtBleConnection {
    fn drop(&mut self) {
        self.close();
    }
}

#[derive(Clone, Copy, Debug)]
struct ScanCandidate {
    addr: u64,
    tier: u8,
    rssi: i16,
}

fn classify_d9_scan_tier(
    exact_hint: bool,
    has_adv_uuid: bool,
    has_gatt_uuid: bool,
    local_name: &str,
) -> u8 {
    if exact_hint {
        return 3;
    }
    let upper = local_name.trim().to_ascii_uppercase();
    let matches_d9_name = upper.contains("D9") || upper.contains("MILESEEY");
    if has_adv_uuid || matches_d9_name {
        return 2;
    }
    if has_gatt_uuid {
        return 1;
    }
    0
}

async fn scan_for_d9_address(
    adv_guid: GUID,
    gatt_guid: GUID,
    hint_addr: Option<u64>,
) -> Result<u64, String> {
    let watcher = BluetoothLEAdvertisementWatcher::new()
        .map_err(|e| format!("Bluetooth do Windows indisponível: {e}"))?;
    let _ = watcher.SetScanningMode(BluetoothLEScanningMode::Active);

    let (exact_tx, mut exact_rx) = oneshot::channel::<u64>();
    let (first_tx, first_rx) = oneshot::channel::<()>();
    let exact_slot = Arc::new(Mutex::new(Some(exact_tx)));
    let first_slot = Arc::new(Mutex::new(Some(first_tx)));
    let best_candidate = Arc::new(Mutex::new(None::<ScanCandidate>));

    let exact_cb = exact_slot.clone();
    let first_cb = first_slot.clone();
    let best_cb = best_candidate.clone();

    let token = watcher
        .Received(&TypedEventHandler::<
            BluetoothLEAdvertisementWatcher,
            BluetoothLEAdvertisementReceivedEventArgs,
        >::new(move |_, args| {
            let Some(args) = args else {
                return Ok(());
            };
            let Ok(addr) = args.BluetoothAddress() else {
                return Ok(());
            };
            if addr == 0 {
                return Ok(());
            }
            let rssi = args.RawSignalStrengthInDBm().unwrap_or(-127);
            let exact_hint = hint_addr.is_some_and(|h| h == addr);
            let mut has_adv_uuid = false;
            let mut has_gatt_uuid = false;
            let mut local_name = String::new();
            if !exact_hint {
                if let Ok(adv) = args.Advertisement() {
                    if let Ok(name) = adv.LocalName() {
                        local_name = name.to_string_lossy();
                    }
                    if let Ok(uuids) = adv.ServiceUuids() {
                        let count = uuids.Size().unwrap_or(0);
                        for i in 0..count {
                            if let Ok(u) = uuids.GetAt(i) {
                                if u == adv_guid {
                                    has_adv_uuid = true;
                                } else if u == gatt_guid {
                                    has_gatt_uuid = true;
                                }
                            }
                        }
                    }
                }
            }
            let tier = classify_d9_scan_tier(exact_hint, has_adv_uuid, has_gatt_uuid, &local_name);
            if tier == 0 {
                return Ok(());
            }
            if tier == 3 {
                if let Ok(mut guard) = exact_cb.lock() {
                    if let Some(sender) = guard.take() {
                        let _ = sender.send(addr);
                    }
                }
                return Ok(());
            }
            if let Ok(mut best_guard) = best_cb.lock() {
                let replace = match *best_guard {
                    None => true,
                    Some(prev) => (tier, rssi) > (prev.tier, prev.rssi),
                };
                if replace {
                    *best_guard = Some(ScanCandidate { addr, tier, rssi });
                }
            }
            if let Ok(mut first_guard) = first_cb.lock() {
                if let Some(sender) = first_guard.take() {
                    let _ = sender.send(());
                }
            }
            Ok(())
        }))
        .map_err(|e| format!("Falha ao registrar scanner BLE WinRT: {e}"))?;

    watcher
        .Start()
        .map_err(|e| format!("Ative o Bluetooth no Windows antes de conectar a trena: {e}"))?;

    // Se houver MAC pinado (hint_addr), aguarda até 2.5s pelo endereço exato antes de aceitar outro candidato
    // (evitando captura prematura por lâmpadas/tomadas Tuya 0x1910 vizinhas).
    let settle_window = if hint_addr.is_some() {
        Duration::from_millis(2500)
    } else {
        Duration::from_millis(450)
    };

    let selected = tokio::time::timeout(Duration::from_secs(12), async {
        tokio::select! {
            Ok(exact_addr) = &mut exact_rx => Some(exact_addr),
            Ok(()) = first_rx => {
                tokio::select! {
                    Ok(exact_addr) = &mut exact_rx => Some(exact_addr),
                    _ = tokio::time::sleep(settle_window) => {
                        best_candidate.lock().ok().and_then(|g| g.map(|c| c.addr))
                    }
                }
            }
        }
    })
    .await;

    let _ = watcher.Stop();
    let _ = watcher.RemoveReceived(token);

    match selected {
        Ok(Some(addr)) => Ok(addr),
        _ => Err(
            "Trena Mileseey D9 Pro (0xA201) não encontrada no ar. Ligue a trena com o ícone Bluetooth piscando e tente novamente."
                .to_string(),
        ),
    }
}
