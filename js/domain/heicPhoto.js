// @ts-check
/** On-device decoder, loaded only for HEIC. No photograph is uploaded to convert it. */
export async function decodeHeicFile(file) {
  if (!file || file.size > 16 * 1024 * 1024) throw new Error('Foto acima do limite de 16 MiB.');
  const { heicTo, isHeic } = await import('../../assets/vendor/heic-to.js');
  if (!(await isHeic(file))) throw new Error('Arquivo HEIC inválido.');
  const blob = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.95 });
  const baseName = typeof file.name === 'string' && file.name ? file.name : 'foto.heic';
  return new File([blob], baseName.replace(/\.hei[cf]$/i, '.jpg'), { type: 'image/jpeg' });
}
