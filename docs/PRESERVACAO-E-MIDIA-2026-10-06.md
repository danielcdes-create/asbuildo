# Preservação e mídia real — 06/10/2026

O ensaio preservou o conteúdo original e confirmou a leitura de uma cópia isolada. Os dois croquis abaixo permanecem **dados-pendentes**: os arquivos correspondentes não foram encontrados nas origens inspecionadas. Esta declaração delimita a busca realizada; não declara irrecuperabilidade em aparelhos ou backups ainda não acessíveis.

## Fontes e prova de preservação

Antes de modificar os writers, foram copiados 569 arquivos do checkout e do fallback local, com tamanho e SHA-256 por arquivo. A cópia inclui os 27 arquivos de `.asbuildo-data`; a verificação posterior confirmou os mesmos hashes na origem. Credenciais e `.env` não integram o backup.

Uma leitura sem mutação do Atlas conservou as nove coleções em BSON Extended JSON, preservando os tipos. O inventário contém uma sessão, 13 snapshots, um asset real, 24 tombstones de sessão e 25 guardas de mutação. A prova de restauração decodifica esse backup **em memória isolada** usando os mesmos leitores Mongo do produto: IDs e snapshots foram preservados, e a foto panorâmica abriu com 119.640 bytes e SHA-256 `a853aa3224cfb80489cdd59ab626b1ff7cb567a948d3bb0ac1305acc790aca58`.

Evidências: [inventário Atlas](../artifacts/recovery-implementation-2026-10-06/source-inventory.json), [inventário da mídia local](../artifacts/recovery-implementation-2026-10-06/local-media-inventory.json), [verificação de preservação e leitura](../artifacts/recovery-implementation-2026-10-06/preservation-verification.json) e [procedimento executável](../artifacts/recovery-implementation-2026-10-06/verify-preservation.mjs). Os backups contêm dados do projeto e devem receber a mesma proteção das origens.

## Ausências registradas

| Registro | Identidade exata | Resultado e próxima ação |
|---|---|---|
| OP06, croqui vivo | Sessão `sess_1790244835872_zamgk63`; `clar_90812508-1c31-4bba-ad5f-45788fd9abd3`; `croqui-imagine-1.jpg`; criado em `2026-09-24T10:18:28.145Z` | A referência e a panorâmica fonte `wide_1790244978080_t94k9` existem. Os bytes do croqui não constam no Atlas/fallback/arquivos inspecionados. Manter referência e disponibilidade ausente; procurar no browser/aparelho ou export anterior. |
| NT-MEDIA, histórico | Sessão `sess_1789684565338_jfga7qq`; `clar_fed614e2-07e4-47c9-a81c-78b301c5b916` | O registro histórico continua pendente. Sua ausência na sessão Atlas atual não o encerra. Procurar export/backup ou aparelho da sessão antiga. |

Foram inspecionados checkout, fallback, snapshots e backups acessíveis, artefatos anteriores e os arquivos de imagem/export acessíveis em Documents/Downloads. O checkout antigo em Documents não trouxe um datastore com esses bytes. Telefones e perfis de browser de campo não foram acessados; a origem externa dos croquis continua aguardando informação.

No fechamento, o inventário do conector de navegador expôs somente o navegador interno e os MCP Apps, ambos sem abas abertas. Nenhum perfil original do Chrome/Edge ou aparelho foi exposto. Essa indisponibilidade de acesso não prova ausência de bytes nessas origens. [Registro da disponibilidade](../artifacts/recovery-implementation-2026-10-06/original-browser-availability.json).

Há um raster Imagine local de 33.820 bytes, derivado de uma foto de medição em 21/09, com SHA-256 `3be7e32793c3e5165257b62b60ab897682b353086ecc0151d7e86c089f8ede76`. Sua identidade/procedência não corresponde a nenhum dos dois croquis faltantes. Ele foi preservado, sem reassociação por semelhança ou suposição.

## Aceite para recuperação real

Ao obter o arquivo original, conservar a origem e verificar a associação sessão/asset, formato, bytes e hash. Restaurar primeiro em cópia isolada, reabrir a imagem e comparar metadados. A baixa do finding só ocorre para a identidade efetivamente recuperada. Reprocessamento de uma imagem fonte produz uma **nova derivação**, com identidade e procedência próprias; não substitui silenciosamente o original histórico.

Os controles sintéticos e o ensaio de backup demonstram os leitores e o protocolo de recuperação. Não fornecem os bytes ausentes nem homologam câmera, BLE, voz física, leitores de tela ou CAD em campo. Esses aceites seguem na [fila canônica](PLANO-PENDENCIAS.md) e no [plano de recuperação](PLANO-RECUPERACAO-2026-10-06.md).
