// @ts-check
import { t } from '../../domain/i18n.js';
import { uiText } from '../../domain/uiSystemText.js';
import {
  isAndroidNativeApk,
  isTauriNativeRuntime,
  tauriCheckOtaUpdate,
  tauriDownloadAndInstallOtaApk,
  tauriGetRuntimeInfo,
  tauriSaveNativeConfig,
  tauriToggleFullscreen,
} from '../adapters/tauriNativeBridge.js';
export function wireNativeOtaSettings({ $, api, getSession, library, setLabelsUpdater }) {
  const badgeEl = $('native-runtime-badge');
  const urlWrap = $('native-server-url-wrap');
  const urlInput = /** @type {HTMLInputElement|null} */ ($('cfg-native-server-url'));
  const saveUrlBtn = $('btn-native-save-url');
  const fullscreenBtn = $('btn-native-fullscreen');
  const checkBtn = /** @type {HTMLButtonElement|null} */ ($('btn-ota-check'));
  const installBtn = /** @type {HTMLButtonElement|null} */ ($('btn-ota-install'));
  const apkLink = $('link-download-apk');
  const exeLink = $('link-download-exe');
  const statusEl = $('native-ota-status');
  const native = isTauriNativeRuntime();
  const android = isAndroidNativeApk();
  /** @type {Awaited<ReturnType<typeof tauriGetRuntimeInfo>> | null} */
  let runtimeInfo = null;
  const syncNativeOtaLabels = () => {
    const locale = getSession()?.settings?.locale;
    if (fullscreenBtn) {
      fullscreenBtn.textContent = android
        ? uiText('Tela cheia imersiva', 'Immersive fullscreen', locale)
        : t('settings.nativeOta.fullscreen', locale);
    }
    if (installBtn) {
      installBtn.textContent =
        native && !android
          ? uiText(
              'Baixar atualização verificada (.exe)',
              'Download verified update (.exe)',
              locale
            )
          : t('settings.nativeOta.installBtn', locale);
    }
    if (badgeEl && runtimeInfo) {
      const { arch, platform } = runtimeInfo;
      badgeEl.textContent =
        platform === 'android'
          ? uiText(
              `Modo nativo Android APK (${arch}) · BLE nativo Rust ativo`,
              `Native Android APK mode (${arch}) · Rust native BLE active`,
              locale
            )
          : uiText(
              `Modo nativo Windows EXE (${arch}) · BLE nativo WinRT/Rust ativo`,
              `Native Windows EXE mode (${arch}) · WinRT/Rust native BLE active`,
              locale
            );
    } else if (badgeEl) {
      badgeEl.textContent = native
        ? t('settings.nativeOta.runtimeChecking', locale)
        : uiText(
            'Modo navegador — baixe abaixo o APK Android ou o executável nativo Windows (.exe) para operar sem Chrome.',
            'Browser mode — download the Android APK or native Windows (.exe) below to operate without Chrome.',
            locale
          );
    }
  };
  setLabelsUpdater(syncNativeOtaLabels);
  syncNativeOtaLabels();

  const setStatus = (msg) => {
    if (statusEl) statusEl.textContent = String(msg || '');
  };

  if (native) {
    urlWrap?.classList.remove('hidden');
    urlWrap?.removeAttribute('hidden');
    saveUrlBtn?.classList.remove('hidden');
    saveUrlBtn?.removeAttribute('hidden');
    fullscreenBtn?.classList.remove('hidden');
    fullscreenBtn?.removeAttribute('hidden');
    apkLink?.classList.add('hidden');
    apkLink?.setAttribute('hidden', '');
    exeLink?.classList.add('hidden');
    exeLink?.setAttribute('hidden', '');

    installBtn?.classList.add('hidden');
    installBtn?.setAttribute('hidden', '');

    void tauriGetRuntimeInfo()
      .then((info) => {
        if (!info) return;
        runtimeInfo = info;
        syncNativeOtaLabels();
        if (urlInput && info.serverUrl) {
          urlInput.value = info.serverUrl;
          currentNativeOrigin = parseOriginSafe(info.serverUrl);
        }
      })
      .catch(() => {});
  } else if (typeof document !== 'undefined' && document.fullscreenEnabled && fullscreenBtn) {
    fullscreenBtn.classList.remove('hidden');
    fullscreenBtn.removeAttribute('hidden');
  }

  /** @type {{ sha256?: string | null, versionCode?: number | null } | null} */
  let lastOtaCheck = null;
  let saveUrlBusy = false;
  let currentNativeOrigin = '';
  const parseOriginSafe = (raw) => {
    try {
      return raw ? new URL(String(raw)).origin : '';
    } catch {
      return '';
    }
  };
  if (urlInput?.value) {
    currentNativeOrigin = parseOriginSafe(urlInput.value);
  }

  saveUrlBtn?.addEventListener('click', async () => {
    if (saveUrlBusy) return;
    saveUrlBusy = true;
    if (saveUrlBtn instanceof HTMLButtonElement) saveUrlBtn.disabled = true;
    const nextUrl = String(urlInput?.value || '').trim();
    const prevOrigin = currentNativeOrigin || parseOriginSafe(urlInput?.defaultValue || '');
    const nextOrigin = parseOriginSafe(nextUrl);
    try {
      const res = await tauriSaveNativeConfig(nextUrl);
      const savedUrl = res?.serverUrl || nextUrl;
      const savedOrigin = parseOriginSafe(savedUrl) || nextOrigin;
      const originChanged =
        Boolean(res?.tokenCleared) ||
        Boolean(prevOrigin && savedOrigin && prevOrigin !== savedOrigin);
      if (urlInput && res?.serverUrl) urlInput.value = res.serverUrl;
      if (savedOrigin) currentNativeOrigin = savedOrigin;
      if (originChanged) {
        library.saveSyncToken?.('');
        const syncTokenEl = /** @type {HTMLInputElement|null} */ ($('sync-token'));
        if (syncTokenEl) syncTokenEl.value = '';
        setStatus(
          uiText(
            `Servidor nativo alterado para ${savedUrl}. Informe o token de sync deste servidor.`,
            `Native server changed to ${savedUrl}. Enter the sync token for this server.`,
            getSession()?.settings?.locale
          )
        );
      } else {
        setStatus(
          uiText(
            `Servidor nativo salvo: ${savedUrl}`,
            `Native server saved: ${savedUrl}`,
            getSession()?.settings?.locale
          )
        );
      }
      void api.refreshAiStatus();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      saveUrlBusy = false;
      if (saveUrlBtn instanceof HTMLButtonElement) saveUrlBtn.disabled = false;
    }
  });

  fullscreenBtn?.addEventListener('click', async () => {
    try {
      const isFull = await tauriToggleFullscreen();
      setStatus(
        isAndroidNativeApk()
          ? 'Tela cheia imersiva reforçada no Android.'
          : isFull
            ? 'Modo tela cheia ativado (F11 para alternar).'
            : 'Modo janela ativado (F11 para tela cheia).'
      );
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
  });

  let otaBusy = false;
  checkBtn?.addEventListener('click', async () => {
    if (otaBusy) return;
    otaBusy = true;
    if (checkBtn) checkBtn.disabled = true;
    setStatus('Consultando manifesto OTA na VPS…');
    try {
      const res = await tauriCheckOtaUpdate();
      if (!res?.ok || !res.available) {
        lastOtaCheck = null;
        setStatus(res?.error || 'Nenhum pacote OTA publicado no servidor no momento.');
        return;
      }
      lastOtaCheck = {
        sha256: res.sha256 || null,
        versionCode: typeof res.remoteVersionCode === 'number' ? res.remoteVersionCode : null,
      };
      const mb = res.sizeBytes ? (res.sizeBytes / (1024 * 1024)).toFixed(1) : '?';
      const shaShort = String(res.sha256 || '').slice(0, 12);
      if (res.updateAvailable) {
        setStatus(
          `Nova versão OTA disponível: v${res.remoteVersionName} (build ${res.remoteVersionCode}, ${mb} MB, SHA-256 ${shaShort}…).`
        );
        if (isTauriNativeRuntime()) {
          installBtn?.classList.remove('hidden');
          installBtn?.removeAttribute('hidden');
        }
      } else {
        setStatus(
          `Aplicativo atualizado: servidor publica v${res.remoteVersionName} (${mb} MB, SHA-256 ${shaShort}…).`
        );
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      otaBusy = false;
      if (checkBtn) checkBtn.disabled = false;
    }
  });

  installBtn?.addEventListener('click', async () => {
    if (otaBusy) return;
    otaBusy = true;
    if (installBtn) installBtn.disabled = true;
    setStatus('Baixando pacote OTA e validando integridade SHA-256…');
    try {
      const res = await tauriDownloadAndInstallOtaApk(lastOtaCheck || {});
      if (res?.ok) {
        setStatus(
          isAndroidNativeApk()
            ? `APK v${res.staged?.versionName || ''} verificado (SHA-256 OK). Confirme a instalação no Android.`
            : `Instalador v${res.staged?.versionName || ''} verificado (SHA-256 OK): ${res.staged?.fullPath || ''}`
        );
      } else {
        setStatus(res?.error || 'Não foi possível iniciar a instalação do pacote OTA.');
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      otaBusy = false;
      if (installBtn) installBtn.disabled = false;
    }
  });
}
