// @ts-check
/** Indicador de interface: estimativa do ciclo, nunca evidência física de emissão. */
export function laserEmissionText(state, verifiedCycle = false) {
  if (!state.connectionEpoch) return 'Emissão: sem conexão.';
  if (state.observedLaserState === 'on') return 'Emissão ligada.';
  if (state.observedLaserState === 'off') return 'Emissão desligada.';
  if (state.requiresReconnect || !verifiedCycle) return 'Emissão: estado desconhecido.';
  if (state.acquisitionPhase === 'preparing') return 'Emissão ligada — preparando a medição.';
  if (state.acquisitionPhase === 'awaiting_measurement')
    return 'Emissão ligada — medindo; aguardando a leitura.';
  return 'Emissão desligada — fora do ciclo remoto.';
}
