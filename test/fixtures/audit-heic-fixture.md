# Fixture HEIC da auditoria

`orientation-6.heic` foi criada artificialmente com Pillow + pillow-heif: imagem RGB 320×200, quadrado vermelho no alto à esquerda e azul embaixo à direita, entrada EXIF Orientation=6. O encoder normalizou o EXIF para Orientation=1 e registrou a orientação original nos metadados. Os pixels/dimensões de referência do arquivo final foram verificados antes de usar a fixture.

Este arquivo testa conversão HEIC local, CSP e preservação de pixels; não substitui um teste com HEIC real de iPhone cuja orientação 6 ainda precise ser aplicada. Nenhuma fotografia pessoal foi usada.
