/** Project UI catalogue. User-entered content is never translated. */
const en = {
  'Projeto · o que vou levantar': 'Project · what I will survey',
  'Projeto deste local': 'Project at this location',
  'Como organizar os projetos?': 'How should I organize projects?',
  'Sobre o objetivo': 'About the purpose',
  'Sobre vãos e obstáculos': 'About openings and obstacles',
  'Sobre forro e instalação': 'About the ceiling and mounting',
  'Obra é o imóvel; cômodo é o local; projeto é o objetivo. As fotos gerais e as medidas do local são compartilhadas. Cada projeto específico tem suas próprias leituras.':
    'The property contains locations; each project has a purpose. General photos and location measurements are shared. Each focused project has its own readings.',
  'Nome do projeto': 'Project name',
  'pontos de coleta. Não exige medir o perímetro inteiro.':
    'collection points. Measuring the full perimeter is not required.',
  ' · Usa o roteiro e o modo escolhidos abaixo.': ' · Uses the checklist and mode selected below.',
  'Portas / janelas no trecho': 'Doors / windows in this section',
  'Obstáculos no trecho': 'Obstacles in this section',
  'Ex.: painel de TV, ar-condicionado, puxadores, móveis ou instalações. Use 0 quando não houver. Diminuir a quantidade oculta os pontos, preservando as leituras.':
    'For example: TV panel, air conditioner, handles, furniture or services. Use 0 for none. Reducing the count hides points and preserves readings.',
  'Forro e cortineiro': 'Ceiling lining and curtain recess',
  'Instalação prevista': 'Planned installation',
  'A definir': 'To be defined',
  'Dentro do vão': 'Inside the opening',
  'Fora do vão / parede': 'Outside the opening / wall',
  'No teto / cortineiro': 'On ceiling / curtain recess',
  'Meça piso → teto existente e, quando houver, piso → face inferior do forro. Identifique a superfície de fixação, reforço confirmado ou desconhecido, lado do comando/motor, energia e acesso. Gesso sozinho não confirma suporte. Dimensões futuras ficam nas notas como PREVISTO.':
    'Measure floor → existing ceiling and, where present, floor → underside of ceiling lining. Record the mounting surface, confirmed or unknown reinforcement, control/motor side, power and access. Plaster alone does not confirm support. Mark future dimensions as PLANNED in the notes.',
  'Limites, referências e decisões do projeto': 'Project boundaries, references and decisions',
  'Ex.: trecho entre pilar e porta; origem no piso acabado / limite esquerdo. Identifique obstáculos, manutenção e dimensões PREVISTAS.':
    'Example: section between column and door; origin at finished floor / left boundary. Identify obstacles, maintenance access and PLANNED dimensions.',
  ' Conferi e registrei fixação, interferências, comando/energia e manutenção.':
    ' I checked and recorded mounting, obstructions, controls/power and maintenance.',
  'Medidas compartilhadas do local (': 'Shared location measurements (',
  'Não medido / pendente': 'Not measured / pending',
  'Para corrigir estas medidas, selecione “Levantamento completo”. Os outros projetos verão a alteração e pedirão nova conferência. As medidas deste projeto ficam em “2 · Medir”.':
    'To correct these measurements, select “Full survey”. Other projects will see the change and request another review. This project’s measurements are in “2 · Measure”.',
  'Conferi as medidas compartilhadas do local': 'I checked the shared location measurements',
  '+ Novo projeto neste local': '+ New project at this location',
  'Nome do novo projeto': 'New project name',
  'Ex.: Guarda-roupa da suíte': 'Example: bedroom wardrobe',
  Objetivo: 'Purpose',
  'Objetivo do levantamento': 'Survey purpose',
  'Escolha o que vai medir neste local. Um objetivo específico abre o projeto já neste passo, sem exigir o perímetro inteiro. Depois você pode acrescentar outros.':
    'Choose what you will measure here. A focused purpose opens that project now and does not require the full perimeter. You can add others later.',
  'O objetivo não muda depois de criado. Para outro alvo, use “+ Novo projeto neste local”.':
    'The purpose does not change after creation. For another target, use “+ New project at this location”.',
  'Criar projeto': 'Create project',
  'Arquivar este projeto': 'Archive this project',
  ' (arquivado)': ' (archived)',
  'Projetos deste local': 'Projects at this location',
  Abrir: 'Open',
  Arquivar: 'Archive',
  Restaurar: 'Restore',
  Ativo: 'Active',
  'O levantamento completo permanece neste local.': 'The full survey stays at this location.',
  'Nome do levantamento geral (obrigatório)': 'General survey name (required)',
  'Nome desta coleta (obrigatório)': 'Name of this survey (required)',
  'Nome do cômodo (obrigatório)': 'Room name (required)',
  'Não foi possível salvar. Exporte um backup antes de sair.':
    'Could not save. Export a backup before leaving.',
  'Levantamento completo': 'Full survey',
  'Nicho para guarda-roupa': 'Wardrobe niche',
  'Parede ou trecho': 'Wall or section',
  'Armário sob a pia': 'Under-sink cabinet',
  'Cortina de tecido': 'Fabric curtain',
  Persiana: 'Window blind',
  'Ainda não conferido': 'Not checked yet',
  'Sem forro': 'No ceiling lining',
  'Forro sem cortineiro': 'Ceiling lining without recess',
  'Cortineiro embutido existente': 'Existing curtain recess',
  'Forro / cortineiro futuro': 'Future ceiling lining / curtain recess',
  'Conferir existência de forro e cortineiro.': 'Check for ceiling lining and curtain recess.',
  'Definir instalação: no vão, fora do vão ou no teto.':
    'Define mounting: inside the opening, outside it or on the ceiling.',
  'Conferir suporte de fixação, interferências e acesso para manutenção nas notas do projeto.':
    'Record mounting support, obstructions and maintenance access in the project notes.',
  'Forro/cortineiro futuro: dimensões de projeto nas notas; conferir novamente após execução.':
    'Future lining/recess: keep design dimensions in the notes; check again after construction.',
  'Há medidas compartilhadas do local a conferir neste projeto.':
    'Shared location measurements need review for this project.',
  'Projeto não pertence a este local ou está arquivado.':
    'Project does not belong to this location or is archived.',
  'Projeto não pertence a este local.': 'Project does not belong to this location.',
  'Dê um nome ao projeto, como “Guarda-roupa da suíte”.':
    'Name the project, for example “Bedroom wardrobe”.',
  'Escolha um objetivo válido.': 'Select a valid purpose.',
};
export function surveyProjectText(text, locale) {
  return locale === 'en-US' ? (en[text] ?? text) : text;
}
