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
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.ParcelUuid
import android.print.PrintAttributes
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
import java.util.ArrayDeque
import java.util.UUID
import org.json.JSONObject

class AsbuildoAndroidBridge(
    private val activity: MainActivity,
    private val webView: WebView
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val advUuid = UUID.fromString("0000a201-0000-1000-8000-00805f9b34fb")
    private val gattServiceUuid = UUID.fromString("00001910-0000-1000-8000-00805f9b34fb")
    private val notifyCharUuid = UUID.fromString("00002b10-0000-1000-8000-00805f9b34fb")
    private val writeCharUuid = UUID.fromString("00002b11-0000-1000-8000-00805f9b34fb")
    private val cccdUuid = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")

    @Volatile private var activeGatt: BluetoothGatt? = null
    @Volatile private var writeCharacteristic: BluetoothGattCharacteristic? = null
    @Volatile private var activeScanCallback: ScanCallback? = null
    @Volatile private var safeTopPx: Int = 0
    @Volatile private var safeBottomPx: Int = 0
    @Volatile private var safeLeftPx: Int = 0
    @Volatile private var safeRightPx: Int = 0
    @Volatile private var displayDensity: Float = 1f
    private val writeLock = Any()
    private val writeQueue = ArrayDeque<ByteArray>()
    private var writeInFlight = false
    private var printWebViewRef: WebView? = null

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
        return buildSafeInsetsJson()
    }

    @JavascriptInterface
    fun enforceFullscreen() {
        mainHandler.post {
            activity.applyImmersiveFullscreen()
        }
    }

    private fun dispatchToJs(kind: String, payloadJson: String) {
        mainHandler.post {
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
        val perms = requiredBlePermissions()
        if (!hasAllPermissions(perms)) {
            mainHandler.post {
                activity.requestPermissions(perms) { _ ->
                    if (hasAllPermissions(perms)) {
                        startBleScanAndConnect(callbackId, addressHint)
                    } else {
                        val err = JSONObject()
                            .put("callbackId", callbackId)
                            .put("ok", false)
                            .put("error", "Permissão Bluetooth (Dispositivos próximos) negada no Android.")
                            .toString()
                        dispatchToJs("ble-connect-result", err)
                    }
                }
            }
            return
        }
        startBleScanAndConnect(callbackId, addressHint)
    }

    @SuppressLint("MissingPermission")
    private fun startBleScanAndConnect(callbackId: String, addressHint: String) {
        disconnectBle()
        val btManager = activity.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        val adapter: BluetoothAdapter? = btManager?.adapter
        if (adapter == null || !adapter.isEnabled) {
            val err = JSONObject()
                .put("callbackId", callbackId)
                .put("ok", false)
                .put("error", "Ligue o Bluetooth do celular antes de conectar a trena D9 Pro.")
                .toString()
            dispatchToJs("ble-connect-result", err)
            return
        }

        val scanner = adapter.bluetoothLeScanner
        if (scanner == null) {
            val err = JSONObject()
                .put("callbackId", callbackId)
                .put("ok", false)
                .put("error", "Scanner BLE indisponível neste aparelho Android.")
                .toString()
            dispatchToJs("ble-connect-result", err)
            return
        }

        val normalizedHint = addressHint.trim().uppercase()
        var settled = false
        val settleLock = Any()

        val stopScanSafely = { cb: ScanCallback ->
            try {
                scanner.stopScan(cb)
            } catch (_: Throwable) {
            }
            if (activeScanCallback === cb) {
                activeScanCallback = null
            }
        }

        val scanCb = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val dev = result.device ?: return
                val devAddr = (dev.address ?: "").uppercase()
                val uuids = result.scanRecord?.serviceUuids ?: emptyList()
                val matchesUuid = uuids.contains(ParcelUuid(advUuid)) || uuids.contains(ParcelUuid(gattServiceUuid))
                val matchesHint = normalizedHint.length == 17 && devAddr == normalizedHint
                if (!matchesUuid && !matchesHint) return

                synchronized(settleLock) {
                    if (settled) return
                    settled = true
                }
                stopScanSafely(this)
                connectDeviceGatt(dev, callbackId)
            }

            override fun onScanFailed(errorCode: Int) {
                synchronized(settleLock) {
                    if (settled) return
                    settled = true
                }
                stopScanSafely(this)
                val err = JSONObject()
                    .put("callbackId", callbackId)
                    .put("ok", false)
                    .put("error", "Falha ao escanear BLE no Android (código $errorCode).")
                    .toString()
                dispatchToJs("ble-connect-result", err)
            }
        }

        activeScanCallback = scanCb
        val settings = ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build()
        scanner.startScan(null, settings, scanCb)

        mainHandler.postDelayed({
            var timedOut = false
            synchronized(settleLock) {
                if (!settled) {
                    settled = true
                    timedOut = true
                }
            }
            if (timedOut) {
                stopScanSafely(scanCb)
                val err = JSONObject()
                    .put("callbackId", callbackId)
                    .put("ok", false)
                    .put("error", "Trena Mileseey D9 Pro (0xA201) não encontrada. Ligue a trena com o ícone Bluetooth ativo.")
                    .toString()
                dispatchToJs("ble-connect-result", err)
            }
        }, 12_000L)
    }

    @SuppressLint("MissingPermission")
    private fun connectDeviceGatt(device: BluetoothDevice, callbackId: String) {
        var handshakeReported = false
        val gattCallback = object : BluetoothGattCallback() {
            override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
                if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                    gatt.discoverServices()
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    cleanupGatt(gatt)
                    if (!handshakeReported) {
                        handshakeReported = true
                        val err = JSONObject()
                            .put("callbackId", callbackId)
                            .put("ok", false)
                            .put("error", "Conexão GATT encerrada pela trena (status $status).")
                            .toString()
                        dispatchToJs("ble-connect-result", err)
                    } else {
                        dispatchToJs("ble-disconnected", "{}")
                    }
                }
            }

            override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    cleanupGatt(gatt)
                    if (!handshakeReported) {
                        handshakeReported = true
                        val err = JSONObject()
                            .put("callbackId", callbackId)
                            .put("ok", false)
                            .put("error", "Falha ao descobrir serviços GATT na trena ($status).")
                            .toString()
                        dispatchToJs("ble-connect-result", err)
                    }
                    return
                }
                val service = gatt.getService(gattServiceUuid)
                val notifyChar = service?.getCharacteristic(notifyCharUuid)
                val writeChar = service?.getCharacteristic(writeCharUuid)
                if (service == null || notifyChar == null || writeChar == null) {
                    cleanupGatt(gatt)
                    if (!handshakeReported) {
                        handshakeReported = true
                        val err = JSONObject()
                            .put("callbackId", callbackId)
                            .put("ok", false)
                            .put("error", "Serviço Tuya 0x1910 / características 0x2B10-0x2B11 ausentes.")
                            .toString()
                        dispatchToJs("ble-connect-result", err)
                    }
                    return
                }

                activeGatt = gatt
                writeCharacteristic = writeChar
                gatt.setCharacteristicNotification(notifyChar, true)
                val descriptor = notifyChar.getDescriptor(cccdUuid)
                if (descriptor != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        gatt.writeDescriptor(descriptor, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)
                    } else {
                        @Suppress("DEPRECATION")
                        descriptor.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                        @Suppress("DEPRECATION")
                        gatt.writeDescriptor(descriptor)
                    }
                } else if (!handshakeReported) {
                    handshakeReported = true
                    val ok = JSONObject()
                        .put("callbackId", callbackId)
                        .put("ok", true)
                        .put("address", device.address ?: "")
                        .toString()
                    dispatchToJs("ble-connect-result", ok)
                }
            }

            override fun onDescriptorWrite(
                gatt: BluetoothGatt,
                descriptor: BluetoothGattDescriptor,
                status: Int
            ) {
                if (handshakeReported) return
                handshakeReported = true
                if (status == BluetoothGatt.GATT_SUCCESS) {
                    val ok = JSONObject()
                        .put("callbackId", callbackId)
                        .put("ok", true)
                        .put("address", device.address ?: "")
                        .toString()
                    dispatchToJs("ble-connect-result", ok)
                } else {
                    cleanupGatt(gatt)
                    val err = JSONObject()
                        .put("callbackId", callbackId)
                        .put("ok", false)
                        .put("error", "Falha ao ativar CCCD Notify na trena ($status).")
                        .toString()
                    dispatchToJs("ble-connect-result", err)
                }
            }

            // Android 13+ (API 33+) callback
            override fun onCharacteristicChanged(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                value: ByteArray
            ) {
                if (characteristic.uuid == notifyCharUuid && value.isNotEmpty()) {
                    val b64 = Base64.encodeToString(value, Base64.NO_WRAP)
                    val msg = JSONObject().put("base64", b64).toString()
                    dispatchToJs("ble-notify", msg)
                }
            }

            // Android 8..12 callback
            @Deprecated("Deprecated in API 33")
            override fun onCharacteristicChanged(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic
            ) {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU && characteristic.uuid == notifyCharUuid) {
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
                drainNextWrite()
            }
        }

        mainHandler.post {
            device.connectGatt(activity, false, gattCallback, BluetoothDevice.TRANSPORT_LE)
        }
    }

    @JavascriptInterface
    fun writeBleBase64(base64Chunk: String): Boolean {
        val bytes = try {
            Base64.decode(base64Chunk.trim(), Base64.DEFAULT)
        } catch (_: Throwable) {
            return false
        }
        synchronized(writeLock) {
            writeQueue.addLast(bytes)
            if (!writeInFlight) {
                writeInFlight = true
                pumpWriteLocked()
            }
        }
        return true
    }

    private fun drainNextWrite() {
        synchronized(writeLock) {
            if (writeQueue.isEmpty()) {
                writeInFlight = false
                return
            }
            pumpWriteLocked()
        }
    }

    @SuppressLint("MissingPermission")
    private fun pumpWriteLocked() {
        val gatt = activeGatt
        val ch = writeCharacteristic
        val next = writeQueue.pollFirst()
        if (gatt == null || ch == null || next == null) {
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
        if (!dispatched) {
            writeInFlight = false
        }
    }

    @SuppressLint("MissingPermission")
    private fun cleanupGatt(gatt: BluetoothGatt?) {
        synchronized(writeLock) {
            writeQueue.clear()
            writeInFlight = false
        }
        writeCharacteristic = null
        if (activeGatt === gatt) {
            activeGatt = null
        }
        try {
            gatt?.disconnect()
        } catch (_: Throwable) {
        }
        try {
            gatt?.close()
        } catch (_: Throwable) {
        }
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    fun disconnectBle() {
        activeScanCallback?.let { cb ->
            try {
                val btManager = activity.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
                btManager?.adapter?.bluetoothLeScanner?.stopScan(cb)
            } catch (_: Throwable) {
            }
            activeScanCallback = null
        }
        cleanupGatt(activeGatt)
    }

    @JavascriptInterface
    fun installStagedOtaApk(fileName: String): String {
        val cleanName = fileName.trim()
        if (cleanName.isEmpty() || cleanName.contains("/") || cleanName.contains("\\") || cleanName.contains("..")) {
            return JSONObject().put("ok", false).put("error", "Nome de pacote OTA inválido.").toString()
        }
        val apkFile = File(File(activity.cacheDir, "ota"), cleanName)
        if (!apkFile.isFile || apkFile.length() <= 0L) {
            return JSONObject().put("ok", false).put("error", "Pacote APK verificado não encontrado em cache.").toString()
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()) {
            val settingsIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${activity.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(settingsIntent)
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
            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            activity.startActivity(installIntent)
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
        val jobTitle = title.trim().ifEmpty { "Asbuildo — Relatório Ilustrado" }
        mainHandler.post {
            val printWebView = WebView(activity)
            printWebView.settings.javaScriptEnabled = false
            printWebView.settings.loadsImagesAutomatically = true
            printWebViewRef = printWebView
            printWebView.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String?) {
                    val printManager = activity.getSystemService(Context.PRINT_SERVICE) as? PrintManager
                    if (printManager != null) {
                        val adapter = view.createPrintDocumentAdapter(jobTitle)
                        val attrs = PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                            .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                            .build()
                        printManager.print(jobTitle, adapter, attrs)
                    }
                }
            }
            printWebView.loadDataWithBaseURL("https://asbuildo.local/", html, "text/html", "UTF-8", null)
        }
        return JSONObject().put("ok", true).toString()
    }

    @JavascriptInterface
    fun saveToDownloads(fileName: String, mimeType: String, base64Data: String, share: Boolean): String {
        val safeName = fileName.replace(Regex("[^A-Za-z0-9._\\- ]"), "_").trim().ifEmpty { "asbuildo-export.json" }
        val mime = mimeType.trim().ifEmpty { "application/octet-stream" }
        return try {
            val bytes = Base64.decode(base64Data.trim(), Base64.DEFAULT)
            var savedUri: Uri? = null
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mime)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Asbuildo")
                }
                val resolver = activity.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                if (uri != null) {
                    resolver.openOutputStream(uri)?.use { it.write(bytes) }
                    savedUri = uri
                }
            } else {
                val outDir = File(activity.cacheDir, "exports")
                outDir.mkdirs()
                val outFile = File(outDir, safeName)
                outFile.writeBytes(bytes)
                savedUri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", outFile)
            }

            if (share && savedUri != null) {
                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                    type = mime
                    putExtra(Intent.EXTRA_STREAM, savedUri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                activity.startActivity(Intent.createChooser(shareIntent, safeName))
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
        mainHandler.post {
            if (enabled) {
                activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }
}
