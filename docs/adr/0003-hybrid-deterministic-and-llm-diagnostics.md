# ADR 0003: Copiloto Híbrido de IA (Determinismo Metrológico + Síntese/Croqui xAI)

- **Status:** Aceito
- **Data:** 2026-12-04

## Contexto

Modelos de visão e linguagem aceleram a triagem visual de ambientes, a geração de croquis limpos sobre fotos de obra e a redação executiva para marceneiros/clientes, mas sofrem de alucinação dimensional e representam superfície de vazamento de PII (EXIF/GPS) e *prompt injection* se acoplados diretamente aos cálculos.

## Decisão

1. **Proibição metrológica absoluta:** nenhum modelo de IA calcula, infere, altera ou aprova medidas em milímetros (`r1/r2/r3`), envelopes conservadores ou o portão de fabricação (`aptForFabrication`).
2. **Isolamento de credenciais e privacidade:** `XAI_API_KEY` reside exclusivamente no servidor; o envio exige consentimento explícito (`privacy.js`), respeita `syncExcluded` e remove metadados EXIF/tEXt das fotos antes do upload para `grok-imagine-image-2.0`.
3. **Saída estruturada e defesa contra *prompt injection*:** chamadas a `grok-4.7` usam `json_schema` estrito (`strict: true`), separam instruções de sistema com cláusula explícita tratando campos de texto da sessão como dados não confiáveis, tratam blocos `refusal` e truncam comprimentos/contagens no pós-processamento.
4. **Fila durável de jobs:** a geração de croquis opera via fila assíncrona persistida (`active-jobs.json` + escrita atômica `.result`) com reconciliação automática pós-restart e retomada segura no cliente sem loops de re-upload.

## Consequências

- **Positivas:** Zero risco de cota fabricada por alucinação, proteção de privacidade geográfica (EXIF) e operação fluida mesmo sob quedas de conexão móvel.
- **Trade-offs:** A síntese executiva e os croquis dependem de conectividade com o servidor, sendo estritamente opcionais no fluxo de entrega.
