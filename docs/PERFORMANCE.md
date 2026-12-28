# Arquitetura de Performance do Mapa (`rios-br`)

Este documento registra a arquitetura de renderização adotada no frontend (`web/app.js` e `web/styles.css`, commit `c6dfdd3`), os benchmarks comparativos realizados e as invariantes técnicas que devem ser preservadas em futuras evoluções.

## 1. Decisão Arquitetural

**Estratégia adotada:** **Motor Híbrido em Canvas 2D com blit GPU durante interação** (sem dependências externas e 100% compatível com deploy estático no Railway).

### Por que esta estratégia foi escolhida
Foram avaliadas e testadas em benchmarks reais (Chrome Desktop 1280×800 e Mobile 390×844 com **4× CPU throttle**) nos piores cenários do projeto (`AM` ~137 mil vértices / 1.243 massas d'água; `MG` 4.770 cursos d'água; `MS`; `BR`):

- **Motor Híbrido Canvas 2D (Escolhido):** reduziu o tempo de JS no arrasto em **119× a 2.597×**, levou o desktop a **~60 FPS** e o mobile 4× CPU a **42–50 FPS** no arrasto/zoom, acelerou o carregamento em **2× a 5,6×** e manteve **0 KB** de novas dependências.
- **MapLibre GL JS 5.2 (Rejeitado para o modelo atual por UF):** nos testes com dados reais do `AM` via GeoJSON no cliente, piorou o carregamento em **8,9×** (`1,5 s → 13,7 s` devido ao `geojson-vt`/triangulação), aumentou o bundle gzip em **5,6×** (`44 KB → 250 KB+`), elevou o heap mobile em **+40% a +114%** (+ VRAM), exigiu servidor externo de glyphs PBF e teve alto custo para partículas animadas (`GeoJSONSource.setData()` a 0,3 FPS; Custom WebGL Layer exige `triggerRepaint()` redesenhando toda a cena a 60 Hz).
  - *Quando reconsiderar MapLibre GL JS:* apenas se o projeto migrar para um mapa contínuo do Brasil inteiro com pipeline offline de **PMTiles/MVT (`tippecanoe`)** e HTTP Range Requests.
- **Deck.gl (Rejeitado):** bundle de 600–800 KB gzip quando combinado com mapa base, travamento na compilação de shaders e alto risco de estouro de memória no iOS Safari sem payloads binários pré-compilados.

---

## 2. Benchmarks Reais (Baseline vs Implementação Final)

Medições em Google Chrome headless (Desktop `1280×800` 1× CPU e Mobile `390×844` 4× CPU throttle):

| Cenário | Carregamento (`loadMs`) | Arrasto (`Drag FPS`) | JS no Arrasto (`avg`) | Zoom (`FPS` / JS `avg`) | Idle (`FPS`) | Erros |
|---|---:|---:|---:|---:|---:|---:|
| **AM Desktop** (137k vértices) | 4.665 → **2.075 ms** | 1,6 → **59,1 FPS** | 514,1 → **0,26 ms** | 2,8 → **60,8 FPS** (0,10 ms) | 8,3 → **52,1 FPS** | 0 |
| **AM Mobile (4× CPU)** | 6.861 → **2.236 ms** | 0,4 → **42,6 FPS** | 1.428,5 → **0,55 ms** | 0,6 → **41,5 FPS** (0,52 ms) | 0,5 → **24,1 FPS** | 0 |
| **MG Mobile (4× CPU, 4.770 rios)** | 3.194 → **2.104 ms** | 0,7 → **48,4 FPS** | 1.203,3 → **0,56 ms** | 0,7 → **43,3 FPS** (0,57 ms) | 2,2 → **29,5 FPS** | 0 |
| **MS Desktop** | 2.772 → **494 ms** | 3,2 → **60,4 FPS** | 285,7 → **0,18 ms** | 8,1 → **60,3 FPS** (0,10 ms) | 11,5 → **59,9 FPS** | 0 |
| **MS Mobile (4× CPU)** | 3.011 → **1.389 ms** | 1,9 → **45,5 FPS** | 435,7 → **0,46 ms** | 3,1 → **43,9 FPS** (0,30 ms) | 9,2 → **43,9 FPS** | 0 |
| **BR Mobile (4× CPU)** | 1.828 → **1.750 ms** | 2,7 → **49,8 FPS** | 291,1 → **0,47 ms** | 3,3 → **41,8 FPS** (0,33 ms) | 12,1 → **57,0 FPS** | 0 |

---

## 3. Pilares da Implementação (`web/app.js` e `web/styles.css`)

1. **Interação GPU-Composited sem `renderStatic()` durante gestos:**
   - Durante drag (mouse/touch), pinch-to-zoom, `wheel` e `flyTo()`, o `render()` faz apenas blit afim `ctx.drawImage(staticCanvas, dx, dy, dw, dh)` sobre o buffer estático com overscan adaptativo (**8% em mobile / 12% em desktop**).
   - O re-render vetorial nítido roda apenas no settle (**40 ms** após `mouseup`/`touchend`, **210 ms** após `wheel`/pinch) ou se o arrasto ultrapassar a margem de overscan.
   - DPR adaptativo: `<= 1.25` em mobile e `<= 1.5` em desktop, com alinhamento exato em device pixels (`Math.floor(padX * state.dpr)`).

2. **Geometrias Compactas (`Float32Array`) e Pré-processamento Seletivo:**
   - Linhas e polígonos são convertidos para `Float32Array` no `loadScope()`, liberando os arrays JS originais (`f.l = null`, `obj.rings = null`).
   - `prepareWatercourses(list, needsCum)` calcula distâncias cumulativas (`cum`) e `_lineBboxes` **apenas** para `principais` e `afluentes`; `corregos` passa `needsCum = false`.

3. **Otimização Estrutural do `renderStatic()`:**
   - `massas_agua`: viewport culling + sub-pixel culling (`< 1.8px` em `zoom < 1.5`) + **chunked batching de 64 polígonos** por `fill()`, pulando `sctx.stroke()` quando `zoom < 1.8`.
   - `bacias`: `sctx.clip()` ativado somente quando `_baciasNeedClip` é verdadeiro, com polígono de clip simplificado (`minStepPx = 3.0`).
   - `corregos` e `afluentes`: `lineCap = "butt"`, `lineJoin = "miter"` (`miterLimit = 2`) + LOD dinâmico por zoom.
   - `cidades`: marcadores agrupados em 3 passes por tier + cache de `measureText()` (`_textWidthCache`) e estilos por região (`_regionStyleCache`).

4. **Partículas de Fluxo Adaptativas:**
   - Pausadas durante `state.isInteracting || state.camera.animating`.
   - **1 único passe** de `traceSubLine` capturando a ponta downstream para desenhar gotículas em um único `fill()`.
   - Budget adaptativo por frame (**180 pulsos em mobile / 480 em desktop**) com rios pré-ordenados por `_rank` e cadência adaptativa de **~30 FPS** em mobile ou quando o último frame exceder `18 ms`.

5. **Compositing CSS:**
   - Removido `backdrop-filter: blur()` de `.surface`, `.mobile-scrim` e `.loading-overlay` (substituído por `rgba(..., 0.97)` nas superfícies e `0.84` no loader) para evitar blur de tela cheia sobre o canvas animado.
   - `contain: strict` aplicado **exclusivamente** em `#map-canvas`.

---

## 4. Invariantes e Armadilhas (Não Regredir)

- **Nunca aplicar `contain: paint` (ou `contain: layout style paint`) em `.surface`:** popovers filhos (`#territory-popover`, `#search-results`, `#region-popover`, `#bacia-popover`) ficam dentro de elementos `.surface` e seriam cortados pelo clipping.
- **Nunca reintroduzir `backdrop-filter: blur()`** em painéis flutuantes sobre `#map-canvas`.
- **Nunca chamar `renderStatic()` diretamente em `mousemove`, `touchmove` ou `wheel`:** usar sempre o fluxo de interação + settle debounced.
- **Nunca chamar `prepareWatercourses(corregos, true)`** nem desenhar `massas_agua` com `beginPath()/fill()/stroke()` individual por polígono.
- **Satélite e tooltip:** em `tile.img.onload`, apenas marcar `state.staticDirty = true` e só chamar `requestRender()` se `!state.isInteracting && !state.camera.animating`; ocultar `#tooltip` também em `wheel` e `touchstart`.
- **Deploy Railway:** manter o app estático em `web/` sem build step obrigatório e sem dependências de CDN críticas para renderização básica.
