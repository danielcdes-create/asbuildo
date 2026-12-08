package com.asbuildo.app

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.CancellationSignal
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.ParcelUuid
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintManager
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.ArrayDeque
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.json.JSONObject

class AsbuildoAndroidBridge(
    private val activity: MainActivity,
    private val webView: WebView
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var pendingBleConnectId: String? = null
    private var activeBleConnectionId: String? = null
    private val advUuid = UUID.fromString("0000a201-0000-1000-8000-00805f9b34fb")
    private val gattServiceUuid = UUID.fromString("00001910-0000-1000-8000-00805f9b34fb")
    private val notifyCharUuid = UUID.fromString("00002b10-0000-1000-8000-00805f9b34fb")
    private val writeCharUuid = UUID.fromString("00002b11-0000-1000-8000-00805f9b34fb")
    private val cccdUuid = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")

    @Volatile private var activeGatt: BluetoothGatt? = null
    @Volatile private var writeCharacteristic: BluetoothGattCharacteristic? = null
    @Volatile private var activeScanCallback: ScanCallback? = null
    @Volatile private var activeScanTimeoutRunnable: Runnable? = null
    @Volatile private var activeScanSettleRunnable: Runnable? = null
    @Volatile private var activeConnectTimeoutRunnable: Runnable? = null
    @Volatile private var activeWriteTimeoutRunnable: Runnable? = null
    @Volatile private var safeTopPx: Int = 0
    @Volatile private var safeBottomPx: Int = 0
    @Volatile private var safeLeftPx: Int = 0
    @Volatile private var safeRightPx: Int = 0
    @Volatile private var displayDensity: Float = 1f
    private val bleLock = Any()
    private val writeLock = Any()
    private val writeQueue = ArrayDeque<ByteArray>()
    private var writeInFlight = false
    private var printWebViewRef: WebView? = null

    private fun isActivityAlive(): Boolean {
        return !activity.isFinishing && !activity.isDestroyed
    }

    private fun isTrustedOriginUrl(rawUrl: String?): Boolean {
        val raw = rawUrl?.trim() ?: return false
        if (raw.isEmpty()) return false
        val uri = try {
            Uri.parse(raw)
        } catch (_: Throwable) {
            return false
        }
        if (uri.userInfo != null) return false
        val scheme = uri.scheme?.lowercase() ?: return false
        val host = uri.host?.lowercase() ?: return false
        return ((scheme == "https" || scheme == "http") && host == "tauri.localhost") ||
            (scheme == "tauri" && host == "localhost")
    }

    private fun isTrustedWebViewOrigin(): Boolean {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            return isTrustedOriginUrl(webView.url)
        }
        var trusted = false
        val latch = CountDownLatch(1)
        mainHandler.post {
            try {
                trusted = isTrustedOriginUrl(webView.url)
            } finally {
                latch.countDown()
            }
        }
        latch.await(2, TimeUnit.SECONDS)
        return trusted
    }

    fun updateSafeInsets(topPx: Int, bottomPx: Int, leftPx: Int, rightPx: Int, density: Float) {
        safeTopPx = topPx.coerceAtLeast(0)
        safeBottomPx = bottomPx.coerceAtLeast(0)
        safeLeftPx = leftPx.coerceAtLeast(0)
        safeRightPx = rightPx.coerceAtLeast(0)
        displayDensity = density.coerceAtLeast(1f)
        pushSafeInsetsToWebView()
    }

    private fun buildSafeInsetsJson(): String {
        return JSONObject()
            .put("topPx", safeTopPx)
            .put("bottomPx", safeBottomPx)
            .put("leftPx", safeLeftPx)
            .put("rightPx", safeRightPx)
            .put("density", displayDensity.toDouble())
            .toString()
    }

    private fun pushSafeInsetsToWebView() {
        val payloadJson = buildSafeInsetsJson()
        mainHandler.post {
            if (!isActivityAlive()) return@post
            webView.evaluateJavascript(
                """
                (function(ins) {
                  if (!ins || !document || !document.documentElement) return;
                  var dpr = window.devicePixelRatio || ins.density || 1;
                  var st = document.documentElement.style;
                  st.setProperty('--native-safe-top', Math.ceil((ins.topPx || 0) / dpr) + 'px');
                  st.setProperty('--native-safe-bottom', Math.ceil((ins.bottomPx || 0) / dpr) + 'px');
                  st.setProperty('--native-safe-left', Math.ceil((ins.leftPx || 0) / dpr) + 'px');
                  st.setProperty('--native-safe-right', Math.ceil((ins.rightPx || 0) / dpr) + 'px');
                  if (window.__ASBUILDO_ON_ANDROID_EVENT__) {
                    window.__ASBUILDO_ON_ANDROID_EVENT__('safe-insets', ins);
                  }
                })($payloadJson);
                """.trimIndent(),
                null
            )
        }
    }

    @JavascriptInterface
    fun getSafeInsetsJson(): String {
        if (!isTrustedWebViewOrigin()) return "{}"
        return buildSafeInsetsJson()
    }

    @JavascriptInterface
    fun enforceFullscreen() {
        if (!isTrustedWebViewOrigin()) return
        mainHandler.post {
            if (isActivityAlive()) activity.applyImmersiveFullscreen()
        }
    }

    private fun dispatchToJs(kind: String, payloadJson: String) {
        mainHandler.post {
            if (!isActivityAlive()) return@post
            val escapedKind = JSONObject.quote(kind)
            webView.evaluateJavascript(
                "window.__ASBUILDO_ON_ANDROID_EVENT__ && window.__ASBUILDO_ON_ANDROID_EVENT__($escapedKind, $payloadJson);",
                null
            )
        }
    }

    private fun requiredBlePermissions(): Array<String> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.BLUETOOTH_CONNECT
            )
        } else {
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
        }
    }

    private fun hasAllPermissions(perms: Array<String>): Boolean {
        return perms.all {
            ContextCompat.checkSelfPermission(activity, it) == PackageManager.PERMISSION_GRANTED
        }
    }

    @JavascriptInterface
    fun connectD9Ble(callbackId: String, addressHint: String) {
        if (!isTrustedWebViewOrigin()) return
        mainHandler.post {
            if (!isActivityAlive()) return@post
            disconnectBleInternal(notifyDisconnect = false)
            pendingBleConnectId = callbackId
            val perms = requiredBlePermissions()
            if (hasAllPermissions(perms)) {
                startBleScanAndConnect(callbackId, addressHint)
            } else {
                activity.requestBlePermissionsQueued(perms) { _ ->
                    if (!isActivityAlive() || pendingBleConnectId != callbackId) {
                        return@requestBlePermissionsQueued
                    }
                    if (hasAllPermissions(perms)) {
                        startBleScanAndConnect(callbackId, addressHint)
                    } else {
                        finishBleConnect(callbackId, error = "Permissão Bluetooth negada no Android.")
                    }
                }
            }
        }
    }

    private fun finishBleConnect(callbackId: String, error: String? = null, address: String? = null) {
        if (pendingBleConnectId != callbackId) return
        pendingBleConnectId = null
        val result = JSONObject()
            .put("callbackId", callbackId)
            .put("ok", error == null)
            .put("error", error)
            .put("address", address)
        dispatchToJs("ble-connect-result", result.toString())
    }

    @SuppressLint("MissingPermission")
    private fun startBleScanAndConnect(callbackId: String, addressHint: String) {
        synchronized(bleLock) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                val locMgr = activity.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
                val locEnabled = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    locMgr?.isLocationEnabled == true
                } else {
                    true
                }
                if (!locEnabled) {
                    finishBleConnect(callbackId, error = "Ative a Localização do Android (exigida pelo sistema em Android ≤ 11 para scan BLE).")
                    return
                }
            }

            val btManager = activity.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
            val adapter: BluetoothAdapter? = btManager?.adapter
            if (adapter == null || !adapter.isEnabled) {
                finishBleConnect(callbackId, error = "Ligue o Bluetooth do celular antes de conectar a trena D9 Pro.")
                return
            }

            val scanner = adapter.bluetoothLeScanner
            if (scanner == null) {
                finishBleConnect(callbackId, error = "Scanner BLE indisponível neste aparelho Android.")
                return
            }

            val normalizedHint = addressHint.trim().uppercase()
            var bestDevice: BluetoothDevice? = null
            var bestTier = 0
            var bestRssi = -999
            val settleWindowMs = if (normalizedHint.length == 17) 2_500L else 450L

            val stopScanSafely = { cb: ScanCallback ->
                activeScanTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
                activeScanTimeoutRunnable = null
                activeScanSettleRunnable?.let { mainHandler.removeCallbacks(it) }
                activeScanSettleRunnable = null
                activeScanCallback = null
                try {
                    scanner.stopScan(cb)
                } catch (_: Throwable) {
                }
            }

            val scanCb = object : ScanCallback() {
                override fun onScanResult(callbackType: Int, result: ScanResult) {
                    mainHandler.post {
                        if (activeScanCallback !== this || pendingBleConnectId != callbackId) return@post
                        val dev = result.device ?: return@post
                        val devAddr = (dev.address ?: "").uppercase()
                        val uuids = result.scanRecord?.serviceUuids ?: emptyList()
                        val hasAdvUuid = uuids.contains(ParcelUuid(advUuid))
                        val hasGattUuid = uuids.contains(ParcelUuid(gattServiceUuid))
                        val rawName = (result.scanRecord?.deviceName ?: dev.name ?: "").trim().uppercase()
                        val hasD9Name = rawName.contains("D9") || rawName.contains("MILESEEY")
                        val matchesHint = normalizedHint.length == 17 && devAddr == normalizedHint
                        val tier = when {
                            matchesHint -> 3
                            hasAdvUuid || hasD9Name -> 2
                            hasGattUuid -> 1
                            else -> 0
                        }
                        if (tier == 0) return@post
                        if (tier == 3) {
                            stopScanSafely(this)
                            connectDeviceGatt(dev, callbackId)
                            return@post
                        }
                        val rssi = result.rssi
                        if (bestDevice == null || tier > bestTier || (tier == bestTier && rssi > bestRssi)) {
                            bestDevice = dev
                            bestTier = tier
                            bestRssi = rssi
                        }
                        if (activeScanSettleRunnable == null) {
                            val cbRef = this
                            val settleRunnable = Runnable {
                                if (activeScanCallback === cbRef && pendingBleConnectId == callbackId) {
                                    val chosen = bestDevice
                                    if (chosen != null) {
                                        stopScanSafely(cbRef)
                                        connectDeviceGatt(chosen, callbackId)
                                    }
                                }
                            }
                            activeScanSettleRunnable = settleRunnable
                            mainHandler.postDelayed(settleRunnable, settleWindowMs)
                        }
                    }
                }

                override fun onBatchScanResults(results: MutableList<ScanResult>) {
                    for (r in results) {
                        onScanResult(ScanSettings.CALLBACK_TYPE_ALL_MATCHES, r)
                    }
                }

                override fun onScanFailed(errorCode: Int) {
                    mainHandler.post {
                        if (activeScanCallback !== this || pendingBleConnectId != callbackId) return@post
                        stopScanSafely(this)
                        finishBleConnect(callbackId, error = "Falha ao escanear BLE no Android (código $errorCode).")
                    }
                }
            }

            activeScanCallback = scanCb
            val settings = ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build()
            try {
                scanner.startScan(null, settings, scanCb)
            } catch (_: RuntimeException) {
                stopScanSafely(scanCb)
                finishBleConnect(callbackId, error = "Android não conseguiu iniciar o escaneamento Bluetooth.")
                return
            }

            val timeoutRunnable = Runnable {
                if (activeScanCallback === scanCb && pendingBleConnectId == callbackId) {
                    stopScanSafely(scanCb)
                    finishBleConnect(callbackId, error = "Trena Mileseey D9 Pro (0xA201) não encontrada. Ligue a trena com o ícone Bluetooth ativo.")
                }
            }
            activeScanTimeoutRunnable = timeoutRunnable
            mainHandler.postDelayed(timeoutRunnable, 12_000L)
        }
    }

    @SuppressLint("MissingPermission")
    private fun connectDeviceGatt(device: BluetoothDevice, callbackId: String) {
        var handshakeSucceeded = false

        val clearConnectTimer = {
            activeConnectTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
            activeConnectTimeoutRunnable = null
        }

        val failConnectOnce = { gatt: BluetoothGatt?, msg: String ->
            clearConnectTimer()
            cleanupGatt(gatt, notifyDisconnect = false)
            finishBleConnect(callbackId, error = msg)
        }

        val succeedConnectOnce = {
            clearConnectTimer()
            handshakeSucceeded = true
            activeBleConnectionId = callbackId
            finishBleConnect(callbackId, address = device.address)
        }

        val gattCallback = object : BluetoothGattCallback() {
            override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
                if (gatt !== activeGatt) return
                if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                    if (!gatt.discoverServices()) {
                        failConnectOnce(gatt, "Falha ao iniciar descoberta de serviços GATT.")
                    }
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED || status != BluetoothGatt.GATT_SUCCESS) {
                    if (!handshakeSucceeded) {
                        failConnectOnce(gatt, "Conexão GATT encerrada pela trena (status $status).")
                    } else {
                        clearConnectTimer()
                        cleanupGatt(gatt, notifyDisconnect = true)
                    }
                }
            }

            override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
                if (gatt !== activeGatt) return
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    failConnectOnce(gatt, "Falha ao descobrir serviços GATT na trena ($status).")
                    return
                }
                val service = gatt.getService(gattServiceUuid)
                val notifyChar = service?.getCharacteristic(notifyCharUuid)
                val writeChar = service?.getCharacteristic(writeCharUuid)
                if (service == null || notifyChar == null || writeChar == null) {
                    failConnectOnce(gatt, "Serviço Tuya 0x1910 / características 0x2B10-0x2B11 ausentes.")
                    return
                }

                writeCharacteristic = writeChar
                if (!gatt.setCharacteristicNotification(notifyChar, true)) {
                    failConnectOnce(gatt, "Android recusou setCharacteristicNotification em 0x2B10.")
                    return
                }
                val descriptor = notifyChar.getDescriptor(cccdUuid)
                if (descriptor != null) {
                    val started = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        gatt.writeDescriptor(descriptor, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == 0
                    } else {
                        @Suppress("DEPRECATION")
                        descriptor.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                        @Suppress("DEPRECATION")
                        gatt.writeDescriptor(descriptor)
                    }
                    if (!started) {
                        failConnectOnce(gatt, "Falha ao gravar descritor CCCD 0x2902.")
                    }
                } else {
                    succeedConnectOnce()
                }
            }

            override fun onDescriptorWrite(
                gatt: BluetoothGatt,
                descriptor: BluetoothGattDescriptor,
                status: Int
            ) {
                if (gatt !== activeGatt || descriptor.uuid != cccdUuid) return
                if (status == BluetoothGatt.GATT_SUCCESS) {
                    succeedConnectOnce()
                } else {
                    failConnectOnce(gatt, "Falha ao ativar CCCD Notify na trena ($status).")
                }
            }

            override fun onCharacteristicChanged(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                value: ByteArray
            ) {
                if (gatt === activeGatt && handshakeSucceeded && characteristic.uuid == notifyCharUuid && value.isNotEmpty()) {
                    val b64 = Base64.encodeToString(value, Base64.NO_WRAP)
                    val msg = JSONObject().put("base64", b64).toString()
                    dispatchToJs("ble-notify", msg)
                }
            }

            @Deprecated("Deprecated in API 33")
            override fun onCharacteristicChanged(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic
            ) {
                if (gatt === activeGatt && handshakeSucceeded && Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU && characteristic.uuid == notifyCharUuid) {
                    @Suppress("DEPRECATION")
                    val bytes = characteristic.value ?: return
                    if (bytes.isNotEmpty()) {
                        val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                        val msg = JSONObject().put("base64", b64).toString()
                        dispatchToJs("ble-notify", msg)
                    }
                }
            }

            override fun onCharacteristicWrite(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                status: Int
            ) {
                if (gatt === activeGatt && characteristic === writeCharacteristic) {
                    drainNextWrite(status == BluetoothGatt.GATT_SUCCESS)
                }
            }
        }

        val gatt = try {
            device.connectGatt(
                activity, false, gattCallback, BluetoothDevice.TRANSPORT_LE,
                BluetoothDevice.PHY_LE_1M_MASK, mainHandler
            )
        } catch (_: RuntimeException) {
            null
        }
        if (gatt == null) {
            failConnectOnce(null, "Android não conseguiu abrir cliente BluetoothGatt.")
            return
        }
        activeGatt = gatt
        val connTimer = Runnable {
            if (gatt === activeGatt && pendingBleConnectId == callbackId) {
                failConnectOnce(gatt, "Tempo esgotado ao negociar GATT com a trena D9 Pro.")
            }
        }
        activeConnectTimeoutRunnable = connTimer
        mainHandler.postDelayed(connTimer, 15_000L)
    }

    @JavascriptInterface
    fun writeBleBase64(base64Chunk: String): Boolean {
        if (!isTrustedWebViewOrigin()) return false
        val bytes = try {
            Base64.decode(base64Chunk.trim(), Base64.DEFAULT)
        } catch (_: Throwable) {
            return false
        }
        synchronized(writeLock) {
            writeQueue.addLast(bytes)
            if (!writeInFlight) {
                writeInFlight = true
                pumpWriteLocked(retryAttempt = 0)
            }
        }
        return true
    }

    private fun clearWriteWatchdogLocked() {
        activeWriteTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
        activeWriteTimeoutRunnable = null
    }

    private fun drainNextWrite(previousSucceeded: Boolean) {
        var failed = false
        synchronized(writeLock) {
            clearWriteWatchdogLocked()
            if (!previousSucceeded) {
                writeQueue.clear()
                writeInFlight = false
                failed = true
            } else if (writeQueue.isEmpty()) {
                writeInFlight = false
            } else {
                pumpWriteLocked(retryAttempt = 0)
            }
        }
        if (failed) {
            dispatchToJs("ble-write-failed", JSONObject().put("reason", "gatt_write_status").toString())
        }
    }

    @SuppressLint("MissingPermission")
    private fun pumpWriteLocked(retryAttempt: Int) {
        val gatt = activeGatt
        val ch = writeCharacteristic
        val next = writeQueue.peekFirst()
        if (gatt == null || ch == null || next == null) {
            clearWriteWatchdogLocked()
            writeQueue.clear()
            writeInFlight = false
            return
        }
        val writeType = if ((ch.properties and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0) {
            BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
        } else {
            BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
        }
        val dispatched = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                gatt.writeCharacteristic(ch, next, writeType) == 0
            } else {
                @Suppress("DEPRECATION")
                ch.writeType = writeType
                @Suppress("DEPRECATION")
                ch.value = next
                @Suppress("DEPRECATION")
                gatt.writeCharacteristic(ch)
            }
        } catch (_: Throwable) {
            false
        }
        if (dispatched) {
            writeQueue.pollFirst()
            clearWriteWatchdogLocked()
            val watchdog = Runnable {
                var timedOut = false
                synchronized(writeLock) {
                    if (activeGatt === gatt && writeInFlight) {
                        writeQueue.clear()
                        writeInFlight = false
                        timedOut = true
                    }
                }
                if (timedOut) {
                    dispatchToJs("ble-write-failed", JSONObject().put("reason", "watchdog_timeout").toString())
                }
            }
            activeWriteTimeoutRunnable = watchdog
            mainHandler.postDelayed(watchdog, 5_000L)
        } else if (retryAttempt < 20) {
            val delayMs = (25L + retryAttempt * 5L).coerceAtMost(60L)
            mainHandler.postDelayed({
                synchronized(writeLock) {
                    if (activeGatt === gatt && writeInFlight) {
                        pumpWriteLocked(retryAttempt = retryAttempt + 1)
                    }
                }
            }, delayMs)
        } else {
            clearWriteWatchdogLocked()
            writeQueue.clear()
            writeInFlight = false
            dispatchToJs("ble-write-failed", JSONObject().put("reason", "retry_exhausted").toString())
        }
    }

    @SuppressLint("MissingPermission")
    private fun cleanupGatt(gatt: BluetoothGatt?, notifyDisconnect: Boolean) {
        val target = gatt ?: activeGatt
        synchronized(writeLock) {
            if (target !== activeGatt) return
            activeGatt = null
            writeCharacteristic = null
            activeBleConnectionId = null
            clearWriteWatchdogLocked()
            writeQueue.clear()
            writeInFlight = false
        }
        try {
            target?.disconnect()
        } catch (_: Throwable) {
        }
        try {
            target?.close()
        } catch (_: Throwable) {
        }
        if (notifyDisconnect && target != null) {
            dispatchToJs("ble-disconnected", "{}")
        }
    }

    @SuppressLint("MissingPermission")
    private fun disconnectBleInternal(notifyDisconnect: Boolean) {
        pendingBleConnectId?.let { finishBleConnect(it, error = "Conexão Bluetooth cancelada.") }
        activeScanTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
        activeScanTimeoutRunnable = null
        activeScanSettleRunnable?.let { mainHandler.removeCallbacks(it) }
        activeScanSettleRunnable = null
        activeConnectTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
        activeConnectTimeoutRunnable = null
        val scan = activeScanCallback
        activeScanCallback = null
        scan?.let { cb ->
            try {
                val btManager = activity.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
                btManager?.adapter?.bluetoothLeScanner?.stopScan(cb)
            } catch (_: Throwable) {
            }
        }
        cleanupGatt(activeGatt, notifyDisconnect = notifyDisconnect)
    }

    @JavascriptInterface
    fun disconnectBle() {
        if (!isTrustedWebViewOrigin()) return
        mainHandler.post {
            disconnectBleInternal(notifyDisconnect = true)
        }
    }

    @JavascriptInterface
    fun cancelBleConnect(callbackId: String) {
        if (!isTrustedWebViewOrigin()) return
        mainHandler.post {
            if (pendingBleConnectId == callbackId || activeBleConnectionId == callbackId) {
                disconnectBleInternal(notifyDisconnect = false)
            }
        }
    }

    fun onHostDestroy() {
        synchronized(bleLock) {
            disconnectBleInternal(notifyDisconnect = true)
        }
        mainHandler.removeCallbacksAndMessages(null)
        printWebViewRef?.let { old ->
            try {
                old.stopLoading()
                old.destroy()
            } catch (_: Throwable) {
            }
        }
        printWebViewRef = null
    }

    private fun sha256HexLower(file: File): String {
        val md = MessageDigest.getInstance("SHA-256")
        file.inputStream().buffered().use { input ->
            val buf = ByteArray(16 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                md.update(buf, 0, n)
            }
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    private fun extractCertDigestsUpper(pkgInfo: PackageInfo?): Set<String> {
        if (pkgInfo == null) return emptySet()
        val out = mutableSetOf<String>()
        val md = MessageDigest.getInstance("SHA-256")
        val sigs = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pkgInfo.signingInfo?.apkContentsSigners ?: emptyArray()
        } else {
            @Suppress("DEPRECATION")
            pkgInfo.signatures ?: emptyArray()
        }
        for (sig in sigs) {
            if (sig != null) {
                md.reset()
                val digest = md.digest(sig.toByteArray()).joinToString("") { "%02X".format(it) }
                out.add(digest)
            }
        }
        return out
    }

    @JavascriptInterface
    fun installStagedOtaApk(
        fileName: String,
        expectedSha256: String,
        expectedSignerSha256: String,
        expectedVersionCode: Long
    ): String {
        if (!isTrustedWebViewOrigin()) {
            return JSONObject().put("ok", false).put("error", "Origem não autorizada.").toString()
        }
        val cleanName = fileName.trim()
        if (cleanName.isEmpty() || cleanName.contains("/") || cleanName.contains("\\") || cleanName.contains("..")) {
            return JSONObject().put("ok", false).put("error", "Nome de pacote OTA inválido.").toString()
        }
        val otaDir = File(activity.cacheDir, "ota")
        val apkFile = File(otaDir, cleanName)
        if (!apkFile.isFile || apkFile.length() <= 0L || apkFile.parentFile?.canonicalPath != otaDir.canonicalPath) {
            return JSONObject().put("ok", false).put("error", "Pacote APK verificado não encontrado em cache.").toString()
        }

        val cleanSha = expectedSha256.trim().lowercase()
        if (cleanSha.length != 64 || sha256HexLower(apkFile) != cleanSha) {
            return JSONObject().put("ok", false).put("error", "Integridade SHA-256 do APK em cache falhou.").toString()
        }

        val pm = activity.packageManager
        val archiveInfo: PackageInfo = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.getPackageArchiveInfo(
                apkFile.absolutePath,
                PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong())
            )
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            @Suppress("DEPRECATION")
            pm.getPackageArchiveInfo(apkFile.absolutePath, PackageManager.GET_SIGNING_CERTIFICATES)
        } else {
            @Suppress("DEPRECATION")
            pm.getPackageArchiveInfo(apkFile.absolutePath, PackageManager.GET_SIGNATURES)
        }) ?: return JSONObject().put("ok", false).put("error", "Arquivo APK inválido ou não assinado.").toString()

        if (archiveInfo.packageName != activity.packageName) {
            return JSONObject().put("ok", false).put("error", "Identificador de pacote APK divergente bloqueado.").toString()
        }

        val installedInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.getPackageInfo(
                activity.packageName,
                PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES.toLong())
            )
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            @Suppress("DEPRECATION")
            pm.getPackageInfo(activity.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        } else {
            @Suppress("DEPRECATION")
            pm.getPackageInfo(activity.packageName, PackageManager.GET_SIGNATURES)
        }

        val archiveVersionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) archiveInfo.longVersionCode else {
            @Suppress("DEPRECATION")
            archiveInfo.versionCode.toLong()
        }
        val currentVersionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) installedInfo.longVersionCode else {
            @Suppress("DEPRECATION")
            installedInfo.versionCode.toLong()
        }
        if (archiveVersionCode <= currentVersionCode || (expectedVersionCode > 0L && archiveVersionCode != expectedVersionCode)) {
            return JSONObject().put("ok", false).put("error", "Downgrade ou divergência de versionCode bloqueada.").toString()
        }

        val archiveSigners = extractCertDigestsUpper(archiveInfo)
        val installedSigners = extractCertDigestsUpper(installedInfo)
        if (archiveSigners.isEmpty() || (installedSigners.isNotEmpty() && archiveSigners.intersect(installedSigners).isEmpty())) {
            return JSONObject().put("ok", false).put("error", "Assinatura criptográfica do APK não confere com o app instalado.").toString()
        }
        val expectedSigUpper = expectedSignerSha256.trim().uppercase()
        if (expectedSigUpper.isNotEmpty() && !archiveSigners.contains(expectedSigUpper)) {
            return JSONObject().put("ok", false).put("error", "Certificado do APK diverge de signer_sha256 do manifesto.").toString()
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !pm.canRequestPackageInstalls()) {
            mainHandler.post {
                if (!isActivityAlive()) return@post
                val settingsIntent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${activity.packageName}")
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                activity.startActivity(settingsIntent)
            }
            return JSONObject()
                .put("ok", false)
                .put("needsPermission", true)
                .put("error", "Autorize 'Instalar apps desconhecidos' para o Asbuildo e toque novamente em Instalar.")
                .toString()
        }

        return try {
            val uri = FileProvider.getUriForFile(
                activity,
                "${activity.packageName}.fileprovider",
                apkFile
            )
            mainHandler.post {
                if (!isActivityAlive()) return@post
                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                activity.startActivity(installIntent)
            }
            JSONObject().put("ok", true).toString()
        } catch (t: Throwable) {
            JSONObject()
                .put("ok", false)
                .put("error", "Falha ao abrir instalador Android: ${t.message}")
                .toString()
        }
    }

    @JavascriptInterface
    fun printHtmlReport(title: String, html: String): String {
        if (!isTrustedWebViewOrigin()) {
            return JSONObject().put("ok", false).put("error", "Origem não autorizada.").toString()
        }
        val jobTitle = title.trim().ifEmpty { "Asbuildo — Relatório Ilustrado" }
        mainHandler.post {
            if (!isActivityAlive()) return@post
            printWebViewRef?.let { old ->
                try {
                    old.stopLoading()
                    old.destroy()
                } catch (_: Throwable) {
                }
            }
            val printWebView = WebView(activity)
            printWebView.settings.javaScriptEnabled = false
            printWebView.settings.loadsImagesAutomatically = true
            printWebViewRef = printWebView
            var printed = false
            printWebView.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String?) {
                    if (printed || !isActivityAlive()) return
                    printed = true
                    val printManager = activity.getSystemService(Context.PRINT_SERVICE) as? PrintManager
                    if (printManager != null) {
                        val delegate = view.createPrintDocumentAdapter(jobTitle)
                        val wrappedAdapter = object : PrintDocumentAdapter() {
                            override fun onStart() {
                                delegate.onStart()
                            }

                            override fun onLayout(
                                oldAttributes: PrintAttributes?,
                                newAttributes: PrintAttributes?,
                                cancellationSignal: CancellationSignal?,
                                callback: LayoutResultCallback?,
                                extras: android.os.Bundle?
                            ) {
                                delegate.onLayout(
                                    oldAttributes,
                                    newAttributes,
                                    cancellationSignal,
                                    callback,
                                    extras
                                )
                            }

                            override fun onWrite(
                                pages: Array<out PageRange>?,
                                destination: ParcelFileDescriptor?,
                                cancellationSignal: CancellationSignal?,
                                callback: WriteResultCallback?
                            ) {
                                delegate.onWrite(pages, destination, cancellationSignal, callback)
                            }

                            override fun onFinish() {
                                try {
                                    delegate.onFinish()
                                } finally {
                                    mainHandler.post {
                                        if (printWebViewRef === view) {
                                            printWebViewRef = null
                                        }
                                        try {
                                            view.stopLoading()
                                            view.destroy()
                                        } catch (_: Throwable) {
                                        }
                                    }
                                }
                            }
                        }
                        val attrs = PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                            .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                            .build()
                        printManager.print(jobTitle, wrappedAdapter, attrs)
                    }
                }
            }
            val cspMeta = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src 'none'; connect-src 'none'; script-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'\">"
            val hardenedHtml = run {
                val headMatch = Regex("<head(?:\\s[^>]*)?>", RegexOption.IGNORE_CASE).find(html)
                if (headMatch != null) {
                    val insertAt = headMatch.range.last + 1
                    html.substring(0, insertAt) + cspMeta + html.substring(insertAt)
                } else {
                    "<head>$cspMeta</head>$html"
                }
            }
            printWebView.loadDataWithBaseURL("https://asbuildo.local/", hardenedHtml, "text/html", "UTF-8", null)
        }
        return JSONObject().put("ok", true).toString()
    }

    @JavascriptInterface
    fun sweepCameraTempFiles() {
        if (!isTrustedWebViewOrigin()) return
        activity.sweepStaleCameraTempFiles(minAgeMs = 0L)
    }

    @JavascriptInterface
    fun clearPrivateCaches(): String {
        if (!isTrustedWebViewOrigin()) {
            return JSONObject().put("ok", false).put("error", "Origem não autorizada.").toString()
        }
        return try {
            for (sub in listOf("exports", "ota", "reports")) {
                val dir = File(activity.cacheDir, sub)
                if (dir.exists() && !dir.deleteRecursively() && dir.exists()) {
                    return JSONObject()
                        .put("ok", false)
                        .put("error", "Falha ao remover cache privado Android ($sub).")
                        .toString()
                }
            }
            val extPics = activity.getExternalFilesDir(Environment.DIRECTORY_PICTURES)
            if (extPics != null && extPics.exists()) {
                val children = extPics.listFiles()
                if (children != null) {
                    for (child in children) {
                        if (child.exists() && !child.deleteRecursively() && child.exists()) {
                            return JSONObject()
                                .put("ok", false)
                                .put("error", "Falha ao remover fotos temporárias da câmera Android.")
                                .toString()
                        }
                    }
                }
            }
            activity.getSharedPreferences("asbuildo_ui_prefs", Context.MODE_PRIVATE).edit().clear().commit()
            if (activity is MainActivity) {
                activity.runOnUiThread { activity.applySavedNativeTheme() }
            }
            JSONObject().put("ok", true).toString()
        } catch (t: Throwable) {
            JSONObject()
                .put("ok", false)
                .put("error", "Erro ao limpar caches privados Android: ${t.message}")
                .toString()
        }
    }

    @JavascriptInterface
    fun saveToDownloads(fileName: String, mimeType: String, base64Data: String, share: Boolean): String {
        if (!isTrustedWebViewOrigin()) {
            return JSONObject().put("ok", false).put("error", "Origem não autorizada.").toString()
        }
        val safeName = fileName
            .replace(Regex("[^A-Za-z0-9._\\- ]"), "_")
            .trim()
            .trimStart('.')
            .trim()
            .ifEmpty { "asbuildo-export.json" }
        val mime = mimeType.substringBefore(';').trim().lowercase().ifEmpty { "application/octet-stream" }
        return try {
            val bytes = Base64.decode(base64Data.trim(), Base64.DEFAULT)
            if (bytes.isEmpty()) {
                return JSONObject()
                    .put("ok", false)
                    .put("error", "Conteúdo de exportação vazio (0 bytes).")
                    .toString()
            }
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                val requestId = "exp_${UUID.randomUUID()}"
                activity.requestCreateDocumentExport(requestId, safeName, mime, bytes, share) { outcome ->
                    val payload = JSONObject(outcome.toString()).put("requestId", requestId)
                    dispatchToJs("export-result", payload.toString())
                }
                return JSONObject()
                    .put("pending", true)
                    .put("requestId", requestId)
                    .toString()
            }

            var savedUri: Uri? = null
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                put(MediaStore.MediaColumns.MIME_TYPE, mime)
                put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Asbuildo")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val resolver = activity.contentResolver
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            if (uri != null) {
                try {
                    val out = runCatching { resolver.openOutputStream(uri, "wt") }.getOrNull()
                        ?: resolver.openOutputStream(uri)
                        ?: throw IOException("Android não abriu o arquivo de exportação para gravação.")
                    out.use { stream ->
                        stream.write(bytes)
                        stream.flush()
                        runCatching { (stream as? java.io.FileOutputStream)?.fd?.sync() }
                    }
                    val completed = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
                    if (resolver.update(uri, completed, null, null) != 1) {
                        throw IOException("Android não publicou o arquivo em Downloads.")
                    }
                    resolver.openFileDescriptor(uri, "r")?.use { pfd ->
                        if (pfd.statSize >= 0L && pfd.statSize != bytes.size.toLong()) {
                            throw IOException("Tamanho gravado em Downloads diverge do pacote (${pfd.statSize} != ${bytes.size}).")
                        }
                    }
                    savedUri = uri
                } finally {
                    if (savedUri == null) {
                        runCatching { resolver.delete(uri, null, null) }
                    }
                }
            }

            if (savedUri == null) {
                return JSONObject()
                    .put("ok", false)
                    .put("error", "Não foi possível gravar o arquivo em Downloads (MediaStore indisponível).")
                    .toString()
            }

            if (share) {
                val uriToShare = savedUri
                mainHandler.post {
                    if (!isActivityAlive()) return@post
                    runCatching {
                        val shareIntent = Intent(Intent.ACTION_SEND).apply {
                            type = mime
                            putExtra(Intent.EXTRA_STREAM, uriToShare)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        activity.startActivity(Intent.createChooser(shareIntent, safeName))
                    }
                }
            }
            JSONObject()
                .put("ok", true)
                .put("path", "Download/Asbuildo/$safeName")
                .toString()
        } catch (t: Throwable) {
            JSONObject()
                .put("ok", false)
                .put("error", "Falha ao salvar em Downloads: ${t.message}")
                .toString()
        }
    }

    @JavascriptInterface
    fun setKeepScreenOn(enabled: Boolean) {
        if (!isTrustedWebViewOrigin()) return
        mainHandler.post {
            if (!isActivityAlive()) return@post
            if (enabled) {
                activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }

    @JavascriptInterface
    fun getSavedThemeJson(): String {
        if (!isTrustedWebViewOrigin()) return "{}"
        return try {
            val (mode, sunMode) = activity.readSavedThemePreference()
            JSONObject()
                .put("themeMode", mode)
                .put("sunMode", sunMode)
                .toString()
        } catch (_: Throwable) {
            "{}"
        }
    }

    @JavascriptInterface
    fun setThemePreference(mode: String?, sunMode: Boolean) {
        if (!isTrustedWebViewOrigin()) return
        mainHandler.post {
            if (!isActivityAlive()) return@post
            activity.saveAndApplyThemePreference(mode, sunMode)
        }
    }
}
