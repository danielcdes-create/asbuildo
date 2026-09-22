/** Messages shared by the measurement-photo editor (pt-BR / en-US). */
const EN = {
  'Concluir edição': 'Finish editing',
  'Posição confirmada': 'Position confirmed',
  'Posição confirmada e salva. Toque em Concluir edição para voltar à coleta.':
    'Position confirmed and saved. Select Finish editing to return to collection.',
  'Posição confirmada e salva. Escolha outra medida e toque em Adicionar cota, ou Concluir edição quando terminar.':
    'Position confirmed and saved. Choose another measurement and select Add dimension, or Finish editing when you are done.',
  'Posição confirmada. Pode adicionar outra cota nesta foto ou toque em Concluir edição quando terminar.':
    'Position confirmed. You can add another dimension on this photo, or select Finish editing when you are done.',
  'Mover pontas': 'Move endpoints',
  'Mover cota': 'Move dimension',
  'Afastar linha': 'Offset dimension line',
  'Marcar 2 pontos': 'Mark 2 points',
  'Ajustar imagem': 'Fit image',
  'Posicionar nesta imagem': 'Place on this image',
  'Coletar/validar medida': 'Collect/validate measurement',
  'Nenhuma medida validada': 'No validated measurements',
  'Nenhuma cota selecionada.': 'No dimension selected.',
  'Mover ponto': 'Move point',
  'Arrastar texto da cota': 'Drag dimension label',
  'Fundo indisponível.': 'Background unavailable.',
  'Posicione esta cota na imagem atual.': 'Place this dimension on the current image.',
  'Escolha dois pontos distintos.': 'Choose two different points.',
  'Cota adicionada. Arraste A e B ou use Marcar 2 pontos.':
    'Dimension added. Drag A and B or use Mark 2 points.',
  'Ainda não há medidas validadas para cotar. Conclua as 3 leituras e confirme cada ponto (ou N/A); depois volte a esta foto.':
    'There are no validated measurements to dimension yet. Complete the 3 readings and confirm each point (or N/A), then return to this photo.',
  'Ainda não há medidas validadas para cotar. Conclua as leituras e confirme a medida; depois volte a esta foto.':
    'There are no validated measurements to dimension yet. Complete the readings and confirm the measurement, then return to this photo.',
  'Toque para guardar': 'Tap to save',
  'Arquivo pronto. Se o download não começou, toque em «Toque para guardar».':
    'File ready. If the download did not start, tap “Tap to save”.',
  'Excluir esta foto do cômodo? As cotas desta foto também saem. Não dá para desfazer.':
    'Delete this room photo? Dimensions on this photo are also removed. This cannot be undone.',
  'Excluir esta versão do croqui? O original permanece.':
    'Delete this sketch version? The original is kept.',
  'Este fundo já é o usado na miniatura.': 'This background is already used on the thumbnail.',
  'Fundo da miniatura atualizado.': 'Thumbnail background updated.',
  'Toque na segunda ponta da cota.': 'Tap the second endpoint.',
  'Toque na primeira ponta da cota.': 'Tap the first endpoint.',
  'Escolha uma medida e toque em Adicionar cota. O valor vem da coleta, não dos pixels.':
    'Choose a measurement and select Add dimension. The value comes from your readings, not image pixels.',
  'Esta cota ainda não foi posicionada neste fundo. Toque em Posicionar nesta imagem.':
    'This dimension has not been placed on this background yet. Select Place on this image.',
  'Arraste A e B até os limites medidos e confirme. Use as ferramentas para mover a linha ou o texto. A imagem não tem escala.':
    'Drag A and B to the measured boundaries and confirm. Use the tools to move the line or label. The image is not to scale.',
  'Baixar JPEG cotado': 'Download dimensioned JPEG',
  'Elemento relacionado': 'Related element',
  'Mesma parede': 'Same wall',
  'Todas as medidas deste cômodo': 'All measurements in this room',
  'Foto cotada': 'Dimensioned photo',
  'Cotas da foto': 'Photo dimensions',
  'Medida para adicionar': 'Measurement to add',
  'Tipo de valor': 'Value type',
  Seguro: 'Safe',
  Fechar: 'Close',
  'Adicionar cota': 'Add dimension',
  Desfazer: 'Undo',
  Refazer: 'Redo',
  'Confirmar posição': 'Confirm placement',
  'Excluir cota': 'Delete dimension',
  Duplicar: 'Duplicate',
  'Trocar vínculo': 'Change binding',
  'Corrigir medida': 'Correct measurement',
  'Baixar imagem cotada': 'Download dimensioned image',
  'Exportar somente cotas válidas': 'Export valid dimensions only',
  'Backup editável completo': 'Complete editable backup',
  'Gerar croqui com Imagine': 'Generate sketch with Imagine',
  'Original ou croqui': 'Original or sketch',
  'Excluir foto do cômodo': 'Delete room photo',
  'Usar este fundo': 'Use this background',
  'Vínculo, fundo e arquivos': 'Binding, background and files',
  Original: 'Original',
  'Croqui · conferir': 'Sketch · review',
  'Alteração salva.': 'Change saved.',
  'Foto removida.': 'Photo removed.',
  'Abra novamente o cômodo de origem.': 'Reopen the original room.',
  'Posicione as pontas dentro da imagem.': 'Place both endpoints inside the image.',
  'Gerando croqui… Continue a coleta se desejar.':
    'Generating sketch… You may continue collecting measurements.',
  'Confira o croqui com o original e reposicione as cotas antes de usar.':
    'Compare the sketch with the original and reposition dimensions before use.',
  'Aguarde a gravação antes de fechar.': 'Wait for saving before closing.',
  'Imagem ainda não disponível neste aparelho.': 'Image not yet available on this device.',
  'Medida indisponível': 'Measurement unavailable',
  'Posicione as pontas nos limites medidos e confirme. A imagem não tem escala.':
    'Place the endpoints on the measured boundaries and confirm. The image is not to scale.',
  'Revisar conflito': 'Review conflict',
  Confirmada: 'Confirmed',
  Posicionar: 'Place dimension',
  'Mover texto': 'Move label',
  'Foto com cotas editáveis': 'Photo with editable dimensions',
  'Conflito: usar variante ': 'Conflict: use variant ',
  'Medida em conflito: ': 'Conflicting measurement: ',
  ' · revisão ': ' · revision ',
  'Escolha uma revisão completa no conflito de medida.':
    'Select a complete revision for the conflicting measurement.',
  'Valide ou recolete esta medida.': 'Validate or recollect this measurement.',
  'Recuperar fotos pendentes': 'Recover pending photos',
  'Excluir versão do croqui': 'Delete sketch version',
};
export function measurementPhotoText(text, locale) {
  if (locale !== 'en-US' || typeof text !== 'string') return text;
  if (EN[text]) return EN[text];
  let translated = text;
  for (const [pt, en] of Object.entries(EN))
    if (pt.endsWith(' ')) translated = translated.replace(pt, en);
  return translated;
}
