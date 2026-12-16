# Luzion catalogue image audit

## Revisão de nitidez e acabamentos

A segunda revisão comparou individualmente 1 440 ficheiros e validou 636 novos retoques. Entre as correções estão a faixa frontal pintada do SX‑SQ4, os limites junto aos vidros e os contornos das caixas de carga, dobradiças e vedantes. As variantes mantêm o enquadramento de 720 × 540 e foram exportadas em JPEG sRGB com crominância 4:4:4. O [registo por ficheiro](revisao-individual.csv) identifica as alterações aplicadas e os contornos ainda em aberto.

As 30 referências foram localizadas na folha do fabricante `翔远配色表（中文）.xlsx`. A partir dessas mesmas fotografias, 29 amostras foram reexportadas com mais resolução, até 1 440 px no lado maior. A ref. 2 mantém os 228 × 198 px disponíveis no original. As dimensões de cada amostra constam do [registo de resolução](resolucao-amostras.csv). O configurador mostra primeiro a vista do veículo escolhido e permite consultar separadamente a fotografia do fabricante.

## Primeira revisão

The review covered 1,440 numbered images across six Xiangyuan models, 64 additional catalogue and equipment images, 30 supplier photographs and their 30 thumbnails. The public configurator uses 1,080 of the numbered images.

| Catalogue image set | Images reviewed | Images corrected |
| --- | ---: | ---: |
| Same-colour body and roof | 360 | 166 |
| White roof | 360 | 323 |
| Black roof | 360 | 351 |
| Legacy numbered variants | 360 | 170 |
| **Total numbered images** | **1,440** | **1,010** |

The edits use separate masks for the painted roof and pillars, painted bumper sections and cargo panels. Nearby paint on the same vehicle guides the colour correction. The original framing and 720 × 540 canvas are retained, and the corrected JPEGs embed an sRGB profile. The existing filenames and configurator paths are preserved.

## Open visual checks

The [per-image register](image-audit.csv) identifies the model, colour ID, viewing angle through the filename, panel decisions and outcome. Of the 1,010 corrected files, 44 have a separate panel still flagged. Another 38 files were retained for review, and 392 numbered images cleared inspection without an edit. A `review-panel` flag marks an uncertain paint boundary. A `dark-trim` flag marks an unresolved edge next to dark trim or a seal.

The [manufacturer colour register](manufacturer-colour-references.csv) identifies the supplied photograph for each colour ID and records its SHA-256 hash. All 30 reference photographs match the embedded files in both supplier workbooks. The workbooks list the colours as suggested and supply photos without measured paint values or confirmed finishes. Exact cross-model colour and finish matching therefore remains unverified for IDs 1–30.

## Verification

All 1,080 active configurator image mappings resolved locally. Browser checks exercised the supplier swatch, three roof finishes, alternate views, image zoom and enquiry form prefilling on each model at 1,440 px and 360 px. The site and CMS syntax checks, 38 automated tests and static production build also passed locally.
