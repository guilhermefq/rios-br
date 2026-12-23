/**
 * Interactive Hydrographic Map of Mato Grosso do Sul
 * Renders official SGB/CPRM 2024 + IMASUL SIRGAS 2000 GIS layers on HTML5 Canvas
 * with animated upstream->downstream flow particles, directional arrows, filters,
 * search, inspector, themes, and South America locator inset.
 */
(() => {
  "use strict";

  // Default geographic bounds (Mato Grosso do Sul); updated dynamically per territory
  const DEFAULT_MS_BOUNDS = { minLon: -58.25, maxLon: -50.85, minLat: -24.15, maxLat: -17.1 };

  const UF_NAMES = {
    BR: "Brasil",
    AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia",
    CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás",
    MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais",
    PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí",
    RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul",
    RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo",
    SE: "Sergipe", TO: "Tocantins",
  };

  // Distinct, high-contrast color accents for all 12 Brazilian Hydrographic Regions
  const REGION_COLOR_HEX = {
    "paraguai": { dark: "#f43f8e", light: "#c81e6b", particleDark: "#ffe4f1", labelDark: "#fda4cf", labelLight: "#9d174d" },
    "paraná": { dark: "#38bdf8", light: "#1d4ed8", particleDark: "#e0f7ff", labelDark: "#93dcff", labelLight: "#1e40af" },
    "amazônica": { dark: "#34d399", light: "#047857", particleDark: "#d1fae5", labelDark: "#6ee7b7", labelLight: "#065f46" },
    "tocantins-araguaia": { dark: "#fbbf24", light: "#b45309", particleDark: "#fef3c7", labelDark: "#fde68a", labelLight: "#92400e" },
    "são francisco": { dark: "#fb923c", light: "#c2410c", particleDark: "#ffedd5", labelDark: "#fdba74", labelLight: "#9a3412" },
    "uruguai": { dark: "#a78bfa", light: "#6d28d9", particleDark: "#ede9fe", labelDark: "#c4b5fd", labelLight: "#5b21b6" },
    "parnaíba": { dark: "#f472b6", light: "#be185d", particleDark: "#fce7f3", labelDark: "#f9a8d4", labelLight: "#9d174d" },
    "atlântico nordeste ocidental": { dark: "#2dd4bf", light: "#0f766e", particleDark: "#ccfbf1", labelDark: "#5eead4", labelLight: "#115e59" },
    "atlântico nordeste oriental": { dark: "#facc15", light: "#a16207", particleDark: "#fef9c3", labelDark: "#fde047", labelLight: "#854d0e" },
    "atlântico leste": { dark: "#f87171", light: "#b91c1c", particleDark: "#fee2e2", labelDark: "#fca5a5", labelLight: "#991b1b" },
    "atlântico sudeste": { dark: "#60a5fa", light: "#2563eb", particleDark: "#dbeafe", labelDark: "#93c5fd", labelLight: "#1e40af" },
    "atlântico sul": { dark: "#c084fc", light: "#7e22ce", particleDark: "#f3e8ff", labelDark: "#d8b4fe", labelLight: "#6b21a8" },
  };

  function hexToRgba(hex, alpha) {
    const h = hex.replace("#", "");
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function getRegionStyle(regName, theme) {
    const T = THEMES[theme];
    const key = (regName || "").toLowerCase().trim();
    if (key === "paraguai") {
      return {
        main: T.paraguaiMain, afl: T.paraguaiAfl, cor: T.paraguaiCor,
        glow: T.paraguaiGlow, particle: T.paraguaiParticle,
        fill: T.baciaParaguaiFill, label: T.riverLabelParaguai,
      };
    }
    if (key === "paraná" || key === "parana") {
      return {
        main: T.paranaMain, afl: T.paranaAfl, cor: T.paranaCor,
        glow: T.paranaGlow, particle: T.paranaParticle,
        fill: T.baciaParanaFill, label: T.riverLabelParana,
      };
    }
    const entry = REGION_COLOR_HEX[key];
    if (entry) {
      const base = theme === "dark" ? entry.dark : entry.light;
      return {
        main: base,
        afl: hexToRgba(base, theme === "dark" ? 0.8 : 0.72),
        cor: hexToRgba(base, theme === "dark" ? 0.42 : 0.36),
        glow: hexToRgba(base, theme === "dark" ? 0.42 : 0.22),
        particle: theme === "dark" ? entry.particleDark : "#ffffff",
        fill: hexToRgba(base, theme === "dark" ? 0.065 : 0.045),
        label: theme === "dark" ? entry.labelDark : entry.labelLight,
      };
    }
    return {
      main: T.paranaMain, afl: T.paranaAfl, cor: T.paranaCor,
      glow: T.paranaGlow, particle: T.paranaParticle,
      fill: T.baciaParanaFill, label: T.riverLabelParana,
    };
  }

  const THEMES = {
    dark: {
      bg: "#07111c",
      grid: "rgba(148, 197, 255, 0.05)",
      msFill: "#0c1b2a",
      msBorder: "rgba(186, 224, 255, 0.42)",
      baciaParaguaiFill: "rgba(244, 63, 142, 0.055)",
      baciaParanaFill: "rgba(56, 189, 248, 0.055)",
      baciaBorder: "rgba(148, 197, 255, 0.22)",
      baciaLabel: "rgba(195, 222, 248, 0.46)",
      pantanalFill: "rgba(74, 222, 128, 0.22)",
      pantanalStroke: "rgba(74, 222, 128, 0.34)",
      massaFill: "rgba(56, 189, 248, 0.45)",
      massaStroke: "rgba(125, 211, 252, 0.65)",
      paraguaiMain: "#f43f8e",
      paraguaiAfl: "rgba(244, 114, 182, 0.78)",
      paraguaiCor: "rgba(244, 114, 182, 0.38)",
      paraguaiGlow: "rgba(244, 63, 142, 0.45)",
      paraguaiParticle: "#ffe4f1",
      paranaMain: "#38bdf8",
      paranaAfl: "rgba(96, 165, 250, 0.80)",
      paranaCor: "rgba(125, 211, 252, 0.38)",
      paranaGlow: "rgba(56, 189, 248, 0.48)",
      paranaParticle: "#e0f7ff",
      highlight: "#fde047",
      cityCapital: "#fbbf24",
      cityPolo: "#fbbf24",
      cityMuni: "#cbd5e1",
      cityStroke: "#07111c",
      labelText: "#f1f5f9",
      labelHalo: "rgba(7, 17, 28, 0.88)",
      riverLabelParaguai: "#fda4cf",
      riverLabelParana: "#93dcff",
    },
    light: {
      bg: "#eef3f7",
      grid: "rgba(15, 23, 42, 0.055)",
      msFill: "#ffffff",
      msBorder: "rgba(51, 65, 85, 0.55)",
      baciaParaguaiFill: "rgba(200, 30, 107, 0.035)",
      baciaParanaFill: "rgba(29, 78, 216, 0.035)",
      baciaBorder: "rgba(71, 85, 105, 0.28)",
      baciaLabel: "rgba(51, 65, 85, 0.5)",
      pantanalFill: "rgba(132, 204, 22, 0.32)",
      pantanalStroke: "rgba(101, 163, 13, 0.42)",
      massaFill: "rgba(29, 78, 216, 0.38)",
      massaStroke: "rgba(29, 78, 216, 0.65)",
      paraguaiMain: "#c81e6b",
      paraguaiAfl: "rgba(190, 24, 93, 0.72)",
      paraguaiCor: "rgba(190, 24, 93, 0.35)",
      paraguaiGlow: "rgba(200, 30, 107, 0.22)",
      paraguaiParticle: "#ffffff",
      paranaMain: "#1d4ed8",
      paranaAfl: "rgba(37, 99, 235, 0.72)",
      paranaCor: "rgba(37, 99, 235, 0.35)",
      paranaGlow: "rgba(29, 78, 216, 0.22)",
      paranaParticle: "#ffffff",
      highlight: "#f59e0b",
      cityCapital: "#d97706",
      cityPolo: "#b45309",
      cityMuni: "#475569",
      cityStroke: "#ffffff",
      labelText: "#0f172a",
      labelHalo: "rgba(255, 255, 255, 0.92)",
      riverLabelParaguai: "#9d174d",
      riverLabelParana: "#1e40af",
    },
  };

  const AQUIFER_COLORS = {
    "Sistema Aquífero Guarani (Botucatu/Pirambóia)": "rgba(56, 189, 248, 0.28)",
    "Sistema Aquífero Bauru-Caiuá": "rgba(251, 191, 36, 0.26)",
    "Sistema Aquífero Serra Geral (Basaltos)": "rgba(168, 85, 247, 0.26)",
    "Sistema Aquífero Pantanal / Aluvionar": "rgba(52, 211, 153, 0.28)",
    "Domínio Fraturado / Embasamento": "rgba(148, 163, 184, 0.24)",
  };

  // Application state
  const state = {
    scope: "MS",
    scopeName: "Mato Grosso do Sul",
    bounds: { ...DEFAULT_MS_BOUNDS },
    cosLat: Math.cos((-20.6 * Math.PI) / 180),
    homeCenter: { lon: -54.55, lat: -20.6 },
    availableRegioes: ["Paraguai", "Paraná"],
    theme: "dark",
    data: {
      boundary: null,
      estados: [],
      bacias: [],
      cidades: [],
      pantanal: null,
      massas: [],
      hidrogeo: [],
      principais: [],
      afluentes: [],
      corregos: [],
      allWatercourses: [],
    },
    filters: {
      regiao: "all", // 'all' | 'Paraguai' | 'Paraná'
      baciaNo: "all",
      principais: true,
      afluentes: true,
      corregos: true,
      regime: "all", // 'all' | 'P' | 'I'
      flowParticles: true,
      flowArrows: true,
      riverLabels: true,
      flowSpeed: 1.0,
      cidades: true,
      pantanal: true,
      massas: true,
      baciasBorders: true,
      hidrogeo: false,
      satelite: false,
      sateliteOpacity: 0.88,
    },
    camera: {
      lon: -54.55,
      lat: -20.6,
      zoom: 1.0, // multiplier over fit-scale
      targetLon: -54.55,
      targetLat: -20.6,
      targetZoom: 1.0,
      animating: false,
    },
    baseScale: 100, // px per degree lat at zoom=1
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: Math.min(window.devicePixelRatio || 1, 1.5),
    hovered: null, // { type: 'water'|'city', item }
    selected: null,
    isDragging: false,
    dragStart: null,
    flowPhase: 0,
    lastFrame: performance.now(),
    rafId: null,
    renderPending: false,
    staticDirty: true,
    sidebarCollapsed: false,
    lastHitTestTime: 0,
  };

  // DOM elements
  const canvas = document.getElementById("map-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  // Offscreen static map cache (redrawn only on pan/zoom/filter/theme/tile-load)
  const staticCanvas = document.createElement("canvas");
  const sctx = staticCanvas.getContext("2d", { alpha: false });
  const tooltip = document.getElementById("tooltip");
  const coordsEl = document.getElementById("coords-display");
  const locatorCanvas = document.getElementById("locator-canvas");
  const locatorCtx = locatorCanvas.getContext("2d");
  const audio = new window.HydroAudioEngine();

  function invalidateStatic() {
    state.staticDirty = true;
    requestRender();
  }

  // -------------------------------------------------------------------------
  // Satellite Tile Layer (Esri World Imagery XYZ Web Mercator)
  // -------------------------------------------------------------------------
  const tileCache = new Map();
  const MAX_TILE_CACHE = 260;

  function lonToTileX(lon, z) {
    return ((lon + 180) / 360) * Math.pow(2, z);
  }
  function latToTileY(lat, z) {
    const rad = (lat * Math.PI) / 180;
    return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, z);
  }
  function tileXToLon(x, z) {
    return (x / Math.pow(2, z)) * 360 - 180;
  }
  function tileYToLat(y, z) {
    const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, z);
    return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  }

  function getSatelliteTile(z, x, y) {
    const key = `${z}/${x}/${y}`;
    if (tileCache.has(key)) {
      return tileCache.get(key);
    }
    const entry = { img: new Image(), loaded: false, error: false };
    entry.img.crossOrigin = "anonymous";
    entry.img.onload = () => {
      entry.loaded = true;
      if (state.filters.satelite) invalidateStatic();
    };
    entry.img.onerror = () => {
      entry.error = true;
    };
    entry.img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
    tileCache.set(key, entry);
    if (tileCache.size > MAX_TILE_CACHE) {
      const oldestKey = tileCache.keys().next().value;
      tileCache.delete(oldestKey);
    }
    return entry;
  }

  function drawSatelliteLayer(targetCtx, vMinLon, vMaxLon, vMinLat, vMaxLat) {
    const pxPerDegLon = state.baseScale * state.camera.zoom * state.cosLat;
    const rawZ = Math.log2((pxPerDegLon * 360) / 256);
    const z = Math.max(4, Math.min(13, Math.round(rawZ)));
    const maxIdx = Math.pow(2, z) - 1;

    const xMin = Math.max(0, Math.floor(lonToTileX(vMinLon, z)));
    const xMax = Math.min(maxIdx, Math.floor(lonToTileX(vMaxLon, z)));
    const yMin = Math.max(0, Math.floor(latToTileY(vMaxLat, z)));
    const yMax = Math.min(maxIdx, Math.floor(latToTileY(vMinLat, z)));

    targetCtx.save();
    targetCtx.globalAlpha = state.filters.sateliteOpacity;
    for (let tx = xMin; tx <= xMax; tx++) {
      const lonW = tileXToLon(tx, z);
      const lonE = tileXToLon(tx + 1, z);
      for (let ty = yMin; ty <= yMax; ty++) {
        const latN = tileYToLat(ty, z);
        const latS = tileYToLat(ty + 1, z);
        const [sx0, sy0] = lonLatToScreen(lonW, latN);
        const [sx1, sy1] = lonLatToScreen(lonE, latS);
        const tile = getSatelliteTile(z, tx, ty);
        if (tile.loaded) {
          targetCtx.drawImage(tile.img, sx0, sy0, sx1 - sx0 + 0.6, sy1 - sy0 + 0.6);
        } else if (z > 5) {
          // Fallback to parent tile while loading for smooth zooming
          const pz = z - 1;
          const ptx = Math.floor(tx / 2);
          const pty = Math.floor(ty / 2);
          const pKey = `${pz}/${ptx}/${pty}`;
          const parent = tileCache.get(pKey);
          if (parent && parent.loaded) {
            const subX = (tx % 2) * 128;
            const subY = (ty % 2) * 128;
            targetCtx.drawImage(parent.img, subX, subY, 128, 128, sx0, sy0, sx1 - sx0 + 0.6, sy1 - sy0 + 0.6);
          }
        }
      }
    }
    targetCtx.restore();
  }

  // -------------------------------------------------------------------------
  // Projection helpers (Equirectangular scaled by cos(midLat))
  // -------------------------------------------------------------------------
  function computeBaseScale() {
    const padX = window.innerWidth > 900 ? 360 : 40;
    const padY = 120;
    const availW = Math.max(240, state.width - padX);
    const availH = Math.max(240, state.height - padY);
    const spanLon = Math.max(0.2, (state.bounds.maxLon - state.bounds.minLon) * state.cosLat);
    const spanLat = Math.max(0.2, state.bounds.maxLat - state.bounds.minLat);
    state.baseScale = Math.min(availW / spanLon, availH / spanLat) * 0.94;
  }

  function getProjection() {
    const s = state.baseScale * state.camera.zoom;
    const cx = state.width * 0.5 + (state.width > 900 && !state.sidebarCollapsed ? 45 : 0);
    const cy = state.height * 0.52;
    return { s, sLon: s * state.cosLat, cx, cy, camLon: state.camera.lon, camLat: state.camera.lat };
  }

  function lonLatToScreen(lon, lat) {
    const s = state.baseScale * state.camera.zoom;
    const cx = state.width * 0.5 + (state.width > 900 && !state.sidebarCollapsed ? 45 : 0);
    const cy = state.height * 0.52;
    return [cx + (lon - state.camera.lon) * state.cosLat * s, cy - (lat - state.camera.lat) * s];
  }

  function screenToLonLat(x, y) {
    const s = state.baseScale * state.camera.zoom;
    const cx = state.width * 0.5 + (state.width > 900 && !state.sidebarCollapsed ? 45 : 0);
    const cy = state.height * 0.52;
    return [state.camera.lon + (x - cx) / (state.cosLat * s), state.camera.lat - (y - cy) / s];
  }

  function flyTo(lon, lat, zoom) {
    state.camera.targetLon = lon;
    state.camera.targetLat = lat;
    state.camera.targetZoom = Math.max(0.7, Math.min(18, zoom));
    state.camera.animating = true;
    scheduleLoop();
  }

  function resetView() {
    flyTo(state.homeCenter.lon, state.homeCenter.lat, 1.0);
  }

  function resize() {
    state.width = window.innerWidth;
    state.height = window.innerHeight;
    state.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const pw = Math.floor(state.width * state.dpr);
    const ph = Math.floor(state.height * state.dpr);
    canvas.width = pw;
    canvas.height = ph;
    canvas.style.width = state.width + "px";
    canvas.style.height = state.height + "px";
    staticCanvas.width = pw;
    staticCanvas.height = ph;
    computeBaseScale();
    updateScaleBar();
    invalidateStatic();
  }

  // -------------------------------------------------------------------------
  // Data preprocessing in browser (bboxes & cumulative distances for flow)
  // -------------------------------------------------------------------------
  function prepareWatercourses(list) {
    for (const f of list) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      let longestLine = f.l[0];
      let maxPts = 0;
      const lineMeta = [];
      for (const line of f.l) {
        if (line.length > maxPts) {
          maxPts = line.length;
          longestLine = line;
        }
        const cum = [0];
        let total = 0;
        for (let i = 0; i < line.length; i++) {
          const [x, y] = line[i];
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (i > 0) {
            const dx = (x - line[i - 1][0]) * state.cosLat;
            const dy = y - line[i - 1][1];
            total += Math.hypot(dx, dy);
            cum.push(total);
          }
        }
        lineMeta.push({ cum, total });
      }
      f._bbox = [minX, minY, maxX, maxY];
      f._meta = lineMeta;
      f._labelPt = longestLine[Math.floor(longestLine.length * 0.5)];
    }
  }

  function matchesFilter(f) {
    const flt = state.filters;
    if (flt.regiao !== "all" && f.rg !== flt.regiao) return false;
    if (flt.baciaNo !== "all" && String(f.bn) !== String(flt.baciaNo)) return false;
    if (flt.regime !== "all" && f.r !== flt.regime) return false;
    if (f.t === "principal" && !flt.principais) return false;
    if ((f.t === "afluente" || f.t === "ribeirao") && !flt.afluentes) return false;
    if (f.t === "corrego" && !flt.corregos) return false;
    return true;
  }

  function cityMatchesFilter(c) {
    const flt = state.filters;
    if (!flt.cidades) return false;
    if (flt.regiao !== "all" && c.regiao !== flt.regiao) return false;
    if (flt.baciaNo !== "all" && String(c.bacia_no) !== String(flt.baciaNo)) return false;
    return true;
  }

  function updateStats() {
    let visCursos = 0;
    for (const f of state.data.allWatercourses) {
      if (matchesFilter(f)) visCursos++;
    }
    let visCidades = 0;
    for (const c of state.data.cidades) {
      if (cityMatchesFilter(c)) visCidades++;
    }
    document.getElementById("stat-cursos").textContent = visCursos.toLocaleString("pt-BR");
    document.getElementById("stat-cidades").textContent = visCidades.toLocaleString("pt-BR");
  }

  // -------------------------------------------------------------------------
  // Rendering (Offscreen Static Cache + Batched 60 FPS Dynamic Overlay)
  // -------------------------------------------------------------------------
  function drawRings(targetCtx, rings, proj, fillStyle, strokeStyle, lineWidth, dash) {
    const { s, sLon, cx, cy, camLon, camLat } = proj;
    targetCtx.beginPath();
    for (let ri = 0; ri < rings.length; ri++) {
      const ring = rings[ri];
      for (let i = 0; i < ring.length; i++) {
        const x = cx + (ring[i][0] - camLon) * sLon;
        const y = cy - (ring[i][1] - camLat) * s;
        if (i === 0) targetCtx.moveTo(x, y);
        else targetCtx.lineTo(x, y);
      }
      targetCtx.closePath();
    }
    if (fillStyle) {
      targetCtx.fillStyle = fillStyle;
      targetCtx.fill();
    }
    if (strokeStyle) {
      targetCtx.strokeStyle = strokeStyle;
      targetCtx.lineWidth = lineWidth || 1;
      if (dash) targetCtx.setLineDash(dash);
      targetCtx.stroke();
      if (dash) targetCtx.setLineDash([]);
    }
  }

  function traceLinesBatched(targetCtx, list, proj, minStepPx) {
    const { s, sLon, cx, cy, camLon, camLat } = proj;
    const minStep2 = minStepPx * minStepPx;
    targetCtx.beginPath();
    for (let fi = 0; fi < list.length; fi++) {
      const lines = list[fi].l;
      for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        const len = line.length;
        let lastX = cx + (line[0][0] - camLon) * sLon;
        let lastY = cy - (line[0][1] - camLat) * s;
        targetCtx.moveTo(lastX, lastY);
        for (let i = 1; i < len; i++) {
          const x = cx + (line[i][0] - camLon) * sLon;
          const y = cy - (line[i][1] - camLat) * s;
          if (i === len - 1 || (x - lastX) * (x - lastX) + (y - lastY) * (y - lastY) >= minStep2) {
            targetCtx.lineTo(x, y);
            lastX = x;
            lastY = y;
          }
        }
      }
    }
  }

  function getPointAlongLine(line, cum, dist) {
    let lo = 0, hi = cum.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= dist) lo = mid;
      else hi = mid;
    }
    const segLen = cum[hi] - cum[lo];
    const t = segLen > 1e-9 ? (dist - cum[lo]) / segLen : 0;
    const x = line[lo][0] + (line[hi][0] - line[lo][0]) * t;
    const y = line[lo][1] + (line[hi][1] - line[lo][1]) * t;
    const dx = (line[hi][0] - line[lo][0]) * state.cosLat;
    const dy = -(line[hi][1] - line[lo][1]);
    return [x, y, Math.atan2(dy, dx)];
  }

  function addChevronToPath(targetCtx, x, y, angle, size) {
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    const bx = -size * 0.7;
    const by = size * 0.58;
    const tipX = size * 0.75;
    targetCtx.moveTo(x + bx * c + by * sn, y + bx * sn - by * c);
    targetCtx.lineTo(x + tipX * c, y + tipX * sn);
    targetCtx.lineTo(x + bx * c - by * sn, y + bx * sn + by * c);
  }

  function renderStatic() {
    const T = THEMES[state.theme];
    const zoom = state.camera.zoom;
    const proj = getProjection();
    const { s, sLon, cx, cy, camLon, camLat } = proj;

    sctx.save();
    sctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

    // Background
    sctx.fillStyle = T.bg;
    sctx.fillRect(0, 0, state.width, state.height);

    // Viewport geographic bounds for fast culling & satellite tiles
    const [vMinLon, vMaxLat] = screenToLonLat(-40, -40);
    const [vMaxLon, vMinLat] = screenToLonLat(state.width + 40, state.height + 40);

    // 0. Optional Satellite Imagery Layer (Esri World Imagery)
    if (state.filters.satelite) {
      drawSatelliteLayer(sctx, vMinLon, vMaxLon, vMinLat, vMaxLat);
      sctx.fillStyle = state.theme === "dark" ? "rgba(5, 14, 24, 0.28)" : "rgba(255, 255, 255, 0.12)";
      sctx.fillRect(0, 0, state.width, state.height);
    }

    // Subtle lat/lon graticule adapted to active territory
    const spanDeg = Math.max(state.bounds.maxLon - state.bounds.minLon, state.bounds.maxLat - state.bounds.minLat);
    const gridStep = spanDeg > 18 ? 5 : 2;
    const gMinLon = Math.floor((state.bounds.minLon - 2) / gridStep) * gridStep;
    const gMaxLon = Math.ceil((state.bounds.maxLon + 2) / gridStep) * gridStep;
    const gMinLat = Math.floor((state.bounds.minLat - 2) / gridStep) * gridStep;
    const gMaxLat = Math.ceil((state.bounds.maxLat + 2) / gridStep) * gridStep;
    sctx.strokeStyle = state.filters.satelite ? "rgba(255, 255, 255, 0.12)" : T.grid;
    sctx.lineWidth = 1;
    sctx.beginPath();
    for (let lon = gMinLon; lon <= gMaxLon; lon += gridStep) {
      const x = cx + (lon - camLon) * sLon;
      sctx.moveTo(x, cy - (gMaxLat - camLat) * s);
      sctx.lineTo(x, cy - (gMinLat - camLat) * s);
    }
    for (let lat = gMinLat; lat <= gMaxLat; lat += gridStep) {
      const y = cy - (lat - camLat) * s;
      sctx.moveTo(cx + (gMinLon - camLon) * sLon, y);
      sctx.lineTo(cx + (gMaxLon - camLon) * sLon, y);
    }
    sctx.stroke();

    // 1. State Silhouette OR All 27 Brazilian States (in BR mode)
    const terrFill = state.filters.satelite ? null : T.msFill;
    const terrBorder = state.filters.satelite ? "rgba(255, 255, 255, 0.82)" : T.msBorder;
    if (state.data.estados && state.data.estados.length) {
      for (const est of state.data.estados) {
        drawRings(sctx, est.rings, proj, terrFill, terrBorder, state.filters.satelite ? 1.5 : 1.1);
      }
    } else if (state.data.boundary) {
      drawRings(sctx, state.data.boundary.rings, proj, terrFill, terrBorder, state.filters.satelite ? 2.2 : 1.8);
    }

    // 2. Hydrogeology / Aquifers
    if (state.filters.hidrogeo && state.data.hidrogeo.length) {
      for (const h of state.data.hidrogeo) {
        const col = AQUIFER_COLORS[h.nome] || "rgba(148,163,184,0.22)";
        drawRings(sctx, h.rings, proj, col, null, 0);
      }
    }

    // 3. Sub-basins / Hydrographic Regions
    for (const b of state.data.bacias) {
      const isRegMatch = state.filters.regiao === "all" || b.regiao === state.filters.regiao;
      const isBaciaMatch = state.filters.baciaNo === "all" || String(b.no) === String(state.filters.baciaNo);
      const active = isRegMatch && isBaciaMatch;
      const rStyle = getRegionStyle(b.regiao, state.theme);
      const fill = active ? rStyle.fill : null;
      const stroke = state.filters.baciasBorders
        ? (active && state.filters.baciaNo !== "all" ? rStyle.main : T.baciaBorder)
        : null;
      const lw = active && state.filters.baciaNo !== "all" ? 2.2 : 1;
      drawRings(sctx, b.rings, proj, fill, stroke, lw, active && state.filters.baciaNo !== "all" ? null : [4, 4]);
    }

    // 4. Pantanal / Flooded Areas
    if (state.filters.pantanal && state.data.pantanal) {
      drawRings(sctx, state.data.pantanal.rings, proj, T.pantanalFill, T.pantanalStroke, 0.7);
    }

    // 5. Water bodies (Massas d'Água)
    if (state.filters.massas && state.data.massas.length) {
      for (const m of state.data.massas) {
        drawRings(sctx, m.rings, proj, T.massaFill, T.massaStroke, 0.8);
      }
    }

    // 6. Batched Watercourses (4 strokes per minor tier, 6 strokes for main rivers)
    const collectVisible = (list) => {
      const vis = [];
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        if (!matchesFilter(f)) continue;
        const b = f._bbox;
        if (b[2] < vMinLon || b[0] > vMaxLon || b[3] < vMinLat || b[1] > vMaxLat) continue;
        vis.push(f);
      }
      return vis;
    };

    const drawBatchedMinor = (list, styleKey, lw, minStepPx) => {
      const vis = collectVisible(list);
      if (!vis.length) return vis;
      const buckets = new Map();
      for (let i = 0; i < vis.length; i++) {
        const f = vis[i];
        const rg = f.rg || "Paraná";
        const isInterm = f.r === "I";
        const key = `${rg}|${isInterm ? "I" : "P"}`;
        if (!buckets.has(key)) buckets.set(key, { rg, isInterm, arr: [] });
        buckets.get(key).arr.push(f);
      }
      sctx.lineWidth = lw;
      sctx.lineCap = "round";
      sctx.lineJoin = "round";
      for (const { rg, isInterm, arr } of buckets.values()) {
        const rStyle = getRegionStyle(rg, state.theme);
        traceLinesBatched(sctx, arr, proj, minStepPx);
        sctx.strokeStyle = rStyle[styleKey];
        if (isInterm) sctx.setLineDash([4, 3]);
        sctx.stroke();
        if (isInterm) sctx.setLineDash([]);
      }
      return vis;
    };

    const visCorregos = state.filters.corregos
      ? drawBatchedMinor(state.data.corregos, "cor", 0.8 * Math.min(1.4, 0.75 + zoom * 0.12), zoom < 2 ? 2.5 : 1.2)
      : [];
    const visAfluentes = state.filters.afluentes
      ? drawBatchedMinor(state.data.afluentes, "afl", 1.25 * Math.min(1.5, 0.8 + zoom * 0.14), zoom < 2 ? 2.0 : 1.0)
      : [];

    const visPrincipais = state.filters.principais ? collectVisible(state.data.principais) : [];
    if (visPrincipais.length) {
      const groups = new Map();
      for (const f of visPrincipais) {
        const rg = f.rg || "Paraná";
        const huge = f.km >= 600 || f.n === "Rio Paraná" || f.n === "Rio Paraguai" || f.n === "Rio Amazonas" || f.n === "Rio São Francisco";
        const key = `${rg}|${huge ? "H" : "N"}`;
        if (!groups.has(key)) groups.set(key, { rg, huge, arr: [] });
        groups.get(key).arr.push(f);
      }
      const zoomMul = Math.min(1.6, 0.85 + zoom * 0.16);
      sctx.lineCap = "round";
      sctx.lineJoin = "round";
      for (const { rg, huge, arr } of groups.values()) {
        const rStyle = getRegionStyle(rg, state.theme);
        const lw = (huge ? 3.4 : 2.3) * zoomMul;
        traceLinesBatched(sctx, arr, proj, 1.0);
        sctx.strokeStyle = rStyle.glow;
        sctx.lineWidth = lw + 4.5;
        sctx.stroke();
        sctx.strokeStyle = rStyle.main;
        sctx.lineWidth = lw;
        sctx.stroke();
      }
    }

    // Batched Directional Flow Arrows (chevrons)
    if (state.filters.flowArrows) {
      const drawArrowsFor = (visList, tierKind) => {
        if (!visList.length) return;
        const baseSpacing = state.scope === "BR" ? 1.8 : (tierKind === "principal" ? 0.55 : 0.35);
        const arrowSpacingDeg = baseSpacing / Math.max(1, zoom * 0.75);
        const size = tierKind === "principal" ? 5.2 : 3.8;
        const byReg = new Map();
        for (let fi = 0; fi < visList.length; fi++) {
          const f = visList[fi];
          const rg = f.rg || "Paraná";
          if (!byReg.has(rg)) byReg.set(rg, []);
          byReg.get(rg).push(f);
        }
        for (const [reg, list] of byReg.entries()) {
          sctx.beginPath();
          let any = false;
          for (let fi = 0; fi < list.length; fi++) {
            const f = list[fi];
            for (let li = 0; li < f.l.length; li++) {
              const line = f.l[li];
              const { cum, total } = f._meta[li];
              if (total < 0.08) continue;
              const count = Math.max(1, Math.floor(total / arrowSpacingDeg));
              for (let k = 1; k <= count; k++) {
                const dist = (k / (count + 1)) * total;
                const [lon, lat, ang] = getPointAlongLine(line, cum, dist);
                const sx = cx + (lon - camLon) * sLon;
                const sy = cy - (lat - camLat) * s;
                if (sx < -20 || sx > state.width + 20 || sy < -20 || sy > state.height + 20) continue;
                addChevronToPath(sctx, sx, sy, ang, size);
                any = true;
              }
            }
          }
          if (any) {
            sctx.strokeStyle = getRegionStyle(reg, state.theme).particle;
            sctx.lineWidth = Math.max(1.3, size * 0.28);
            sctx.lineCap = "round";
            sctx.lineJoin = "round";
            sctx.stroke();
          }
        }
      };
      drawArrowsFor(visPrincipais, "principal");
      if (zoom >= 2.2) drawArrowsFor(visAfluentes, "afluente");
      if (zoom >= 4.5) drawArrowsFor(visCorregos, "corrego");
    }

    // 7. Sub-basin labels & State codes (in BR mode)
    if (state.data.estados && state.data.estados.length) {
      sctx.font = `700 ${Math.round(9 + zoom * 1.1)}px Inter, sans-serif`;
      sctx.textAlign = "center";
      sctx.textBaseline = "middle";
      sctx.fillStyle = T.baciaLabel;
      for (const est of state.data.estados) {
        if (!est.bounds) continue;
        const mlon = (est.bounds.minLon + est.bounds.maxLon) * 0.5;
        const mlat = (est.bounds.minLat + est.bounds.maxLat) * 0.5;
        const sx = cx + (mlon - camLon) * sLon;
        const sy = cy - (mlat - camLat) * s;
        sctx.fillText(est.sigla, sx, sy);
      }
    } else if (state.filters.baciasBorders && zoom < 3.2) {
      sctx.font = `600 ${Math.round(10 + zoom * 1.2)}px Inter, sans-serif`;
      sctx.textAlign = "center";
      sctx.textBaseline = "middle";
      sctx.fillStyle = T.baciaLabel;
      for (const b of state.data.bacias) {
        if (state.filters.regiao !== "all" && b.regiao !== state.filters.regiao) continue;
        if (state.filters.baciaNo !== "all" && String(b.no) !== String(state.filters.baciaNo)) continue;
        const sx = cx + (b.center[0] - camLon) * sLon;
        const sy = cy - (b.center[1] - camLat) * s;
        sctx.fillText(`${b.nome.toUpperCase()} (${b.no})`, sx, sy);
      }
    }

    // 8. River Labels
    if (state.filters.riverLabels) {
      sctx.textAlign = "center";
      sctx.textBaseline = "middle";
      const drawnBoxes = [];
      const tryLabel = (text, lon, lat, color, font) => {
        const sx = cx + (lon - camLon) * sLon;
        const sy = cy - (lat - camLat) * s;
        if (sx < 30 || sx > state.width - 30 || sy < 70 || sy > state.height - 30) return;
        sctx.font = font;
        const w = sctx.measureText(text).width + 10;
        const h = 14;
        for (let i = 0; i < drawnBoxes.length; i++) {
          const b = drawnBoxes[i];
          if (Math.abs(sx - b[0]) < (w + b[2]) * 0.5 && Math.abs(sy - b[1]) < (h + b[3]) * 0.5) return;
        }
        drawnBoxes.push([sx, sy, w, h]);
        sctx.lineWidth = 3.2;
        sctx.strokeStyle = T.labelHalo;
        sctx.strokeText(text, sx, sy);
        sctx.fillStyle = color;
        sctx.fillText(text, sx, sy);
      };

      for (const f of visPrincipais) {
        if (f.km < 85 && zoom < 1.8) continue;
        const col = getRegionStyle(f.rg, state.theme).label;
        tryLabel(f.n, f._labelPt[0], f._labelPt[1], col, "italic 600 11px Inter, sans-serif");
      }
      if (zoom >= 2.6) {
        for (const f of visAfluentes) {
          if (f.km < 30) continue;
          const col = getRegionStyle(f.rg, state.theme).label;
          tryLabel(f.n, f._labelPt[0], f._labelPt[1], col, "italic 500 10px Inter, sans-serif");
        }
      }
    }

    // 9. Urban Centers (Capital, Polos Regionais, Municípios)
    if (state.filters.cidades) {
      sctx.textAlign = "left";
      sctx.textBaseline = "middle";
      const cityLabelBoxes = [];
      for (const c of state.data.cidades) {
        if (!cityMatchesFilter(c)) continue;
        const sx = cx + (c.lon - camLon) * sLon;
        const sy = cy - (c.lat - camLat) * s;
        if (sx < -20 || sx > state.width + 20 || sy < -20 || sy > state.height + 20) continue;

        const r = c.tier === "capital" ? 6.5 : (c.tier === "polo" ? 4.3 : 2.8);
        const fill = c.tier === "capital" ? T.cityCapital : (c.tier === "polo" ? T.cityPolo : T.cityMuni);

        if (c.tier === "capital") {
          sctx.beginPath();
          sctx.arc(sx, sy, r + 4.5, 0, Math.PI * 2);
          sctx.strokeStyle = fill;
          sctx.lineWidth = 1.6;
          sctx.stroke();
        }

        sctx.beginPath();
        sctx.arc(sx, sy, r, 0, Math.PI * 2);
        sctx.fillStyle = fill;
        sctx.fill();
        sctx.lineWidth = 1.6;
        sctx.strokeStyle = T.cityStroke;
        sctx.stroke();

        const showName = c.tier === "capital" || (c.tier === "polo" && zoom >= 0.95) || (c.tier === "municipio" && zoom >= 2.3);
        if (showName) {
          sctx.font = c.tier === "capital" ? "700 12px Inter, sans-serif" : (c.tier === "polo" ? "600 10.5px Inter, sans-serif" : "500 9.5px Inter, sans-serif");
          const lx = sx + r + 5;
          const lw = sctx.measureText(c.nome).width + 6;
          const lh = 13;
          let collides = false;
          if (c.tier !== "capital") {
            for (let i = 0; i < cityLabelBoxes.length; i++) {
              const b = cityLabelBoxes[i];
              if (lx < b[0] + b[2] && lx + lw > b[0] && Math.abs(sy - b[1]) < (lh + b[3]) * 0.5) {
                collides = true;
                break;
              }
            }
          }
          if (!collides) {
            cityLabelBoxes.push([lx, sy, lw, lh]);
            sctx.lineWidth = 3.2;
            sctx.strokeStyle = T.labelHalo;
            sctx.strokeText(c.nome, lx, sy);
            sctx.fillStyle = T.labelText;
            sctx.fillText(c.nome, lx, sy);
          }
        }
      }
    }

    // Store visible lists for fast dynamic particle pass
    state._visPrincipais = visPrincipais;
    state._visAfluentes = visAfluentes;
    state.staticDirty = false;
    sctx.restore();
  }

  function render() {
    const T = THEMES[state.theme];

    // Smooth camera animation
    if (state.camera.animating) {
      const k = 0.14;
      state.camera.lon += (state.camera.targetLon - state.camera.lon) * k;
      state.camera.lat += (state.camera.targetLat - state.camera.lat) * k;
      state.camera.zoom += (state.camera.targetZoom - state.camera.zoom) * k;
      if (
        Math.abs(state.camera.targetLon - state.camera.lon) < 0.0004 &&
        Math.abs(state.camera.targetLat - state.camera.lat) < 0.0004 &&
        Math.abs(state.camera.targetZoom - state.camera.zoom) < 0.004
      ) {
        state.camera.lon = state.camera.targetLon;
        state.camera.lat = state.camera.targetLat;
        state.camera.zoom = state.camera.targetZoom;
        state.camera.animating = false;
      }
      state.staticDirty = true;
      updateScaleBar();
    }

    if (state.staticDirty) {
      renderStatic();
    }

    // 1. Instant GPU blit of cached static map (device pixels)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(staticCanvas, 0, 0);

    // 2. Lightweight dynamic overlay (hover/selection + batched flow particles)
    const hasParticles = state.filters.flowParticles;
    const hasHighlight = !!(state.selected || state.hovered);
    if (!hasParticles && !hasHighlight) return;

    const zoom = state.camera.zoom;
    const proj = getProjection();
    const { s, sLon, cx, cy, camLon, camLat } = proj;

    ctx.save();
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

    // Dynamic highlight for hovered / selected watercourse or city
    const drawHighlightItem = (hit) => {
      if (!hit) return;
      if (hit.type === "water") {
        const f = hit.item;
        const lw = f.t === "principal" ? 4.4 : (f.t === "afluente" || f.t === "ribeirao" ? 3.2 : 2.4);
        traceLinesBatched(ctx, [f], proj, 0.8);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "rgba(253, 224, 71, 0.38)";
        ctx.lineWidth = lw + 5;
        ctx.stroke();
        ctx.strokeStyle = T.highlight;
        ctx.lineWidth = lw;
        ctx.stroke();
      } else if (hit.type === "city") {
        const c = hit.item;
        const sx = cx + (c.lon - camLon) * sLon;
        const sy = cy - (c.lat - camLat) * s;
        const r = c.tier === "capital" ? 6.5 : (c.tier === "polo" ? 4.3 : 2.8);
        ctx.beginPath();
        ctx.arc(sx, sy, r + 5, 0, Math.PI * 2);
        ctx.strokeStyle = T.highlight;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fillStyle = T.highlight;
        ctx.fill();
        ctx.font = "700 11.5px Inter, sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = T.labelHalo;
        ctx.strokeText(c.nome, sx + r + 5, sy);
        ctx.fillStyle = T.labelText;
        ctx.fillText(c.nome, sx + r + 5, sy);
      }
    };

    if (state.selected) drawHighlightItem(state.selected);
    if (state.hovered && (!state.selected || state.hovered.item !== state.selected.item)) {
      drawHighlightItem(state.hovered);
    }

    // Batched animated flow particles grouped by region
    if (hasParticles) {
      const drawParticlesBatch = (visList, tierKind) => {
        if (!visList || !visList.length) return;
        const baseSp = state.scope === "BR" ? 1.4 : (tierKind === "principal" ? 0.42 : 0.32);
        const spacingDeg = baseSp / Math.max(1, zoom * 0.7);
        const offset = (state.flowPhase * (state.scope === "BR" ? 1.1 : 0.38)) % spacingDeg;
        const rad = tierKind === "principal" ? 2.1 : 1.4;
        const diam = rad * 2;
        const byReg = new Map();
        for (let fi = 0; fi < visList.length; fi++) {
          const f = visList[fi];
          const rg = f.rg || "Paraná";
          if (!byReg.has(rg)) byReg.set(rg, []);
          byReg.get(rg).push(f);
        }
        for (const [reg, list] of byReg.entries()) {
          ctx.fillStyle = getRegionStyle(reg, state.theme).particle;
          ctx.beginPath();
          for (let fi = 0; fi < list.length; fi++) {
            const f = list[fi];
            for (let li = 0; li < f.l.length; li++) {
              const line = f.l[li];
              const { cum, total } = f._meta[li];
              if (total < 0.08) continue;
              for (let dist = offset; dist < total; dist += spacingDeg) {
                const [lon, lat] = getPointAlongLine(line, cum, dist);
                const sx = cx + (lon - camLon) * sLon;
                const sy = cy - (lat - camLat) * s;
                if (sx < -6 || sx > state.width + 6 || sy < -6 || sy > state.height + 6) continue;
                ctx.rect(sx - rad, sy - rad, diam, diam);
              }
            }
          }
          ctx.fill();
        }
      };

      drawParticlesBatch(state._visPrincipais, "principal");
      if (zoom >= 1.8) drawParticlesBatch(state._visAfluentes, "afluente");
    }

    ctx.restore();
  }

  function needsContinuousLoop() {
    return state.filters.flowParticles || state.camera.animating;
  }

  function requestRender() {
    if (state.rafId !== null) return;
    if (state.renderPending) return;
    state.renderPending = true;
    requestAnimationFrame((now) => {
      state.renderPending = false;
      state.lastFrame = now;
      render();
    });
  }

  function scheduleLoop() {
    if (state.rafId !== null) return;
    if (!needsContinuousLoop()) {
      requestRender();
      return;
    }
    state.lastFrame = performance.now();
    state.rafId = requestAnimationFrame(animate);
  }

  function animate(now) {
    state.rafId = null;
    const dt = Math.min(0.05, (now - state.lastFrame) / 1000);
    state.lastFrame = now;
    if (state.filters.flowParticles) {
      state.flowPhase += dt * state.filters.flowSpeed;
    }
    render();
    if (needsContinuousLoop()) {
      state.rafId = requestAnimationFrame(animate);
    }
  }

  // -------------------------------------------------------------------------
  // South America / MS Locator Inset (inspired by reference image)
  // -------------------------------------------------------------------------
  function drawLocatorInset() {
    const T = THEMES[state.theme];
    const w = locatorCanvas.width;
    const h = locatorCanvas.height;
    locatorCtx.clearRect(0, 0, w, h);

    // Simplified South America silhouette (lon/lat)
    const sa = [
      [-76, 9], [-68, 11], [-60, 8], [-50, 1], [-35, -6], [-38, -14],
      [-41, -22], [-48, -26], [-53, -34], [-63, -41], [-67, -54],
      [-74, -52], [-72, -38], [-71, -18], [-81, -5], [-78, 2], [-76, 9],
    ];
    const br = [
      [-60, 5], [-50, 1], [-35, -6], [-38, -14], [-41, -22], [-48, -26],
      [-53, -33], [-58, -30], [-54, -25], [-58, -20], [-60, -14],
      [-65, -10], [-73, -7], [-67, 1], [-60, 5],
    ];

    const proj = (lon, lat) => [
      w * 0.45 + (lon + 58) * 1.45,
      h * 0.46 - (lat + 18) * 1.45,
    ];

    const drawPoly = (pts, fill) => {
      locatorCtx.beginPath();
      pts.forEach(([lo, la], i) => {
        const [x, y] = proj(lo, la);
        if (i === 0) locatorCtx.moveTo(x, y);
        else locatorCtx.lineTo(x, y);
      });
      locatorCtx.closePath();
      locatorCtx.fillStyle = fill;
      locatorCtx.fill();
    };

    drawPoly(sa, state.theme === "dark" ? "rgba(148,163,184,0.22)" : "rgba(71,85,105,0.22)");
    drawPoly(br, state.theme === "dark" ? "rgba(203,213,225,0.34)" : "rgba(148,163,184,0.42)");

    // Paraguai & Paraná courses
    const paraguaiRiver = [[-57.5, -14], [-57.6, -19], [-57.9, -22], [-58.4, -27]];
    const paranaRiver = [[-48, -19], [-51.5, -20.5], [-54.2, -24.5], [-58.4, -27], [-59, -34]];
    const drawLine = (pts, col) => {
      locatorCtx.beginPath();
      pts.forEach(([lo, la], i) => {
        const [x, y] = proj(lo, la);
        if (i === 0) locatorCtx.moveTo(x, y);
        else locatorCtx.lineTo(x, y);
      });
      locatorCtx.strokeStyle = col;
      locatorCtx.lineWidth = 1.6;
      locatorCtx.stroke();
    };
    drawLine(paraguaiRiver, T.paraguaiMain);
    drawLine(paranaRiver, T.paranaMain);

    // Highlight active territory (state marker or whole Brazil)
    if (state.scope === "BR") {
      drawPoly(br, hexToRgba(T.highlight, 0.42));
      locatorCtx.font = "700 9px Inter, sans-serif";
      locatorCtx.fillStyle = T.labelText;
      const [bx, by] = proj(-52, -13);
      locatorCtx.fillText("BRASIL", bx - 14, by + 3);
    } else {
      const [mx, my] = proj(state.homeCenter.lon, state.homeCenter.lat);
      locatorCtx.beginPath();
      locatorCtx.arc(mx, my, 5.5, 0, Math.PI * 2);
      locatorCtx.fillStyle = T.highlight;
      locatorCtx.fill();
      locatorCtx.strokeStyle = T.bg;
      locatorCtx.lineWidth = 1.2;
      locatorCtx.stroke();

      locatorCtx.font = "700 9px Inter, sans-serif";
      locatorCtx.fillStyle = T.labelText;
      locatorCtx.fillText(state.scope, mx + 8, my + 3);
    }
  }

  // -------------------------------------------------------------------------
  // Hit testing (cities + watercourses)
  // -------------------------------------------------------------------------
  function pointToSegDist2(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return (px - x1) ** 2 + (py - y1) ** 2;
    let t = ((px - x1) * dx + (py - y1) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    return (px - cx) ** 2 + (py - cy) ** 2;
  }

  function hitTest(sx, sy) {
    const proj = getProjection();
    const { s, sLon, cx, cy, camLon, camLat } = proj;

    // 1. Check cities first (inline projection)
    if (state.filters.cidades) {
      let bestCity = null;
      let bestD2 = 121;
      for (let i = 0; i < state.data.cidades.length; i++) {
        const c = state.data.cidades[i];
        if (!cityMatchesFilter(c)) continue;
        const dx = sx - (cx + (c.lon - camLon) * sLon);
        const dy = sy - (cy - (c.lat - camLat) * s);
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestCity = c;
        }
      }
      if (bestCity) return { type: "city", item: bestCity };
    }

    // 2. Check watercourses directly in scaled geographic space (zero per-vertex allocations)
    const lon = camLon + (sx - cx) / sLon;
    const lat = camLat - (sy - cy) / s;
    const pxLon = lon * state.cosLat;
    const padDeg = 10 / s;

    const checkList = (list, threshPx) => {
      const threshDeg = threshPx / s;
      let best = null;
      let bestD2 = threshDeg * threshDeg;
      for (let fi = 0; fi < list.length; fi++) {
        const f = list[fi];
        if (!matchesFilter(f)) continue;
        const b = f._bbox;
        if (lon < b[0] - padDeg || lon > b[2] + padDeg || lat < b[1] - padDeg || lat > b[3] + padDeg) continue;
        const lines = f.l;
        for (let li = 0; li < lines.length; li++) {
          const line = lines[li];
          let x1 = line[0][0] * state.cosLat;
          let y1 = line[0][1];
          for (let i = 1; i < line.length; i++) {
            const x2 = line[i][0] * state.cosLat;
            const y2 = line[i][1];
            const d2 = pointToSegDist2(pxLon, lat, x1, y1, x2, y2);
            if (d2 < bestD2) {
              bestD2 = d2;
              best = f;
            }
            x1 = x2;
            y1 = y2;
          }
        }
      }
      return best;
    };

    if (state.filters.principais) {
      const hit = checkList(state.data.principais, 9);
      if (hit) return { type: "water", item: hit };
    }
    if (state.filters.afluentes) {
      const hit = checkList(state.data.afluentes, 7);
      if (hit) return { type: "water", item: hit };
    }
    if (state.filters.corregos) {
      const hit = checkList(state.data.corregos, 6);
      if (hit) return { type: "water", item: hit };
    }
    return null;
  }

  function tierLabel(t) {
    if (t === "principal") return "Rio Principal";
    if (t === "afluente") return "Rio Afluente";
    if (t === "ribeirao") return "Ribeirão";
    return "Córrego / Corixo";
  }

  function showTooltip(hit, x, y) {
    if (!hit) {
      tooltip.classList.add("hidden");
      canvas.style.cursor = state.isDragging ? "grabbing" : "grab";
      return;
    }
    canvas.style.cursor = "pointer";
    if (hit.type === "city") {
      const c = hit.item;
      const tierTxt = c.tier === "capital" ? "Capital Estadual" : (c.tier === "polo" ? "Polo Regional" : "Centro Urbano");
      tooltip.innerHTML = `
        <div class="tooltip-title">${c.nome}</div>
        <div class="tooltip-sub">${tierTxt} • Sub-bacia ${c.bacia}<br/>Região Hidrográfica do ${c.regiao}</div>
      `;
    } else {
      const f = hit.item;
      tooltip.innerHTML = `
        <div class="tooltip-title">${f.n}</div>
        <div class="tooltip-sub">
          ${tierLabel(f.t)} • ${f.r === "P" ? "Permanente" : "Intermitente"}<br/>
          Sub-bacia: <strong>${f.b}</strong> (Bacia do ${f.rg})<br/>
          Fluxo: <strong>${f.dir}</strong> • ~${f.km} km
        </div>
      `;
    }
    const tx = Math.min(state.width - 270, x + 16);
    const ty = Math.min(state.height - 100, y + 14);
    tooltip.style.left = tx + "px";
    tooltip.style.top = ty + "px";
    tooltip.classList.remove("hidden");
  }

  function openInspector(hit) {
    state.selected = hit;
    const insp = document.getElementById("inspector");
    const badge = document.getElementById("insp-badge");
    const title = document.getElementById("insp-title");
    const body = document.getElementById("insp-body");
    const btnBacia = document.getElementById("btn-insp-bacia");

    if (!hit) {
      insp.classList.add("hidden");
      requestRender();
      return;
    }

    if (hit.type === "city") {
      const c = hit.item;
      badge.className = "badge city";
      badge.textContent = c.tier === "capital" ? "Capital Estadual" : (c.tier === "polo" ? "Polo Regional" : "Sede Municipal");
      title.textContent = c.nome;
      body.innerHTML = `
        <span class="insp-k">Sub-bacia:</span><span class="insp-v">${c.bacia} (UPG ${c.bacia_no})</span>
        <span class="insp-k">Região:</span><span class="insp-v">Bacia do ${c.regiao}</span>
        <span class="insp-k">Coordenadas:</span><span class="insp-v">${Math.abs(c.lat).toFixed(4)}°S, ${Math.abs(c.lon).toFixed(4)}°W</span>
      `;
      btnBacia.dataset.baciaNo = c.bacia_no;
    } else {
      const f = hit.item;
      badge.className = "badge" + (f.rg === "Paraguai" ? " paraguai" : "");
      badge.textContent = tierLabel(f.t);
      title.textContent = f.n;
      const fozDest = f.rg === "Paraguai" ? "Sistema Rio Paraguai / Pantanal" : "Sistema Rio Paraná";
      body.innerHTML = `
        <span class="insp-k">Região:</span><span class="insp-v">Bacia do ${f.rg}</span>
        <span class="insp-k">Sub-bacia:</span><span class="insp-v">${f.b} (UPG ${f.bn})</span>
        <span class="insp-k">Direção:</span><span class="insp-v">${f.dir}</span>
        <span class="insp-k">Destino:</span><span class="insp-v">${fozDest}</span>
        <span class="insp-k">Extensão:</span><span class="insp-v">~${f.km.toLocaleString("pt-BR")} km</span>
        <span class="insp-k">Regime:</span><span class="insp-v">${f.r === "P" ? "Permanente" : "Intermitente"}</span>
      `;
      btnBacia.dataset.baciaNo = f.bn;
    }
    insp.classList.remove("hidden");
    requestRender();
  }

  function focusSelected() {
    if (!state.selected) return;
    if (state.selected.type === "city") {
      const c = state.selected.item;
      flyTo(c.lon, c.lat, Math.max(3.5, state.camera.zoom));
    } else {
      const [x0, y0, x1, y1] = state.selected.item._bbox;
      const cx = (x0 + x1) * 0.5;
      const cy = (y0 + y1) * 0.5;
      const span = Math.max((x1 - x0) * state.cosLat, y1 - y0, 0.35);
      const targetZoom = Math.min(8, Math.max(1.6, 4.5 / span));
      flyTo(cx, cy, targetZoom);
    }
  }

  function updateScaleBar() {
    const pxPerKm = (state.baseScale * state.camera.zoom) / 110.57;
    const candidates = [5, 10, 20, 50, 100, 200, 300, 500, 1000];
    let bestKm = 200;
    for (const km of candidates) {
      if (km * pxPerKm >= 55 && km * pxPerKm <= 135) {
        bestKm = km;
        break;
      }
    }
    document.getElementById("scale-bar").style.width = Math.round(bestKm * pxPerKm) + "px";
    document.getElementById("scale-label").textContent = `${bestKm} km`;
  }

  // -------------------------------------------------------------------------
  // UI Event Wiring
  // -------------------------------------------------------------------------
  function setupEvents() {
    window.addEventListener("resize", resize);

    // Pan & Zoom on canvas
    canvas.addEventListener("mousedown", (e) => {
      state.isDragging = true;
      state.camera.animating = false;
      state.dragStart = { x: e.clientX, y: e.clientY, lon: state.camera.lon, lat: state.camera.lat, moved: false };
    });

    window.addEventListener("mousemove", (e) => {
      const sx = e.clientX;
      const sy = e.clientY;

      if (state.isDragging && state.dragStart) {
        const dx = sx - state.dragStart.x;
        const dy = sy - state.dragStart.y;
        if (Math.hypot(dx, dy) > 4) state.dragStart.moved = true;
        const s = state.baseScale * state.camera.zoom;
        state.camera.lon = state.dragStart.lon - dx / (state.cosLat * s);
        state.camera.lat = state.dragStart.lat + dy / s;
        tooltip.classList.add("hidden");
        invalidateStatic();
        return;
      }

      const now = performance.now();
      if (now - state.lastHitTestTime < 35) return;
      state.lastHitTestTime = now;

      const [lon, lat] = screenToLonLat(sx, sy);
      const ns = lat >= 0 ? "°N" : "°S";
      const ew = lon >= 0 ? "°E" : "°W";
      coordsEl.textContent = `${Math.abs(lat).toFixed(2)}${ns}, ${Math.abs(lon).toFixed(2)}${ew} • SIRGAS 2000`;

      if (e.target === canvas) {
        const hit = hitTest(sx, sy);
        const changed = (hit && hit.item) !== (state.hovered && state.hovered.item);
        state.hovered = hit;
        showTooltip(hit, sx, sy);
        if (changed) requestRender();
      } else if (state.hovered) {
        state.hovered = null;
        tooltip.classList.add("hidden");
        requestRender();
      }
    });

    window.addEventListener("mouseup", (e) => {
      if (state.isDragging && state.dragStart && !state.dragStart.moved && e.target === canvas) {
        const rect = canvas.getBoundingClientRect();
        const hit = hitTest(e.clientX - rect.left, e.clientY - rect.top);
        openInspector(hit);
      }
      state.isDragging = false;
      state.dragStart = null;
    });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      state.camera.animating = false;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const [lonBefore, latBefore] = screenToLonLat(sx, sy);
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      state.camera.zoom = Math.max(0.7, Math.min(18, state.camera.zoom * factor));
      const [lonAfter, latAfter] = screenToLonLat(sx, sy);
      state.camera.lon += lonBefore - lonAfter;
      state.camera.lat += latBefore - latAfter;
      updateScaleBar();
      invalidateStatic();
    }, { passive: false });

    // Zoom buttons
    document.getElementById("btn-zoom-in").addEventListener("click", () => {
      flyTo(state.camera.lon, state.camera.lat, state.camera.zoom * 1.45);
    });
    document.getElementById("btn-zoom-out").addEventListener("click", () => {
      flyTo(state.camera.lon, state.camera.lat, state.camera.zoom / 1.45);
    });
    document.getElementById("btn-reset-view").addEventListener("click", resetView);

    // Sidebar toggle
    document.getElementById("btn-toggle-sidebar").addEventListener("click", () => {
      state.sidebarCollapsed = document.getElementById("sidebar").classList.toggle("collapsed");
      invalidateStatic();
    });

    // Legend toggle
    document.getElementById("btn-toggle-legend").addEventListener("click", () => {
      const body = document.getElementById("legend-body");
      const chev = document.getElementById("legend-chevron");
      const isCol = body.classList.toggle("collapsed");
      chev.style.transform = isCol ? "rotate(180deg)" : "rotate(0deg)";
    });

    // Theme toggle
    document.getElementById("btn-theme").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", state.theme);
      document.getElementById("icon-sun").classList.toggle("hidden", state.theme === "light");
      document.getElementById("icon-moon").classList.toggle("hidden", state.theme === "dark");
      document.getElementById("theme-label").textContent = state.theme === "dark" ? "Escuro" : "Claro";
      drawLocatorInset();
      invalidateStatic();
    });

    // Music player
    const btnMusic = document.getElementById("btn-music-toggle");
    const iconPlay = document.getElementById("icon-play");
    const iconPause = document.getElementById("icon-pause");
    const eqBars = document.getElementById("eq-bars");

    btnMusic.addEventListener("click", () => {
      const playing = audio.toggle();
      iconPlay.classList.toggle("hidden", playing);
      iconPause.classList.toggle("hidden", !playing);
      eqBars.classList.toggle("playing", playing);
    });
    document.getElementById("music-track").addEventListener("change", (e) => {
      audio.setTrack(e.target.value);
    });
    document.getElementById("music-volume").addEventListener("input", (e) => {
      audio.setVolume(Number(e.target.value) / 100);
    });

    // Territory (Brasil / UF) selector
    const scopeSel = document.getElementById("scope-select");
    if (scopeSel) {
      scopeSel.addEventListener("change", (e) => {
        loadScope(e.target.value);
      });
    }
    const btnFallbackMs = document.getElementById("btn-fallback-ms");
    if (btnFallbackMs) btnFallbackMs.addEventListener("click", () => loadScope("MS"));
    const btnFallbackBr = document.getElementById("btn-fallback-br");
    if (btnFallbackBr) btnFallbackBr.addEventListener("click", () => loadScope("BR"));

    // Região Hidrográfica filter (delegated for dynamic buttons + select)
    const regGroup = document.getElementById("filter-regiao");
    const regSelect = document.getElementById("filter-regiao-select");
    const applyRegiaoFilter = (regValue) => {
      state.filters.regiao = regValue;
      state.filters.baciaNo = "all";
      document.getElementById("filter-bacia").value = "all";
      document.getElementById("btn-clear-bacia").classList.add("hidden");
      regGroup.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.regiao === regValue));
      if (regSelect) regSelect.value = regValue;
      updateStats();
      invalidateStatic();
    };
    regGroup.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-regiao]");
      if (btn) applyRegiaoFilter(btn.dataset.regiao);
    });
    if (regSelect) {
      regSelect.addEventListener("change", (e) => applyRegiaoFilter(e.target.value));
    }

    // Sub-bacia filter
    const selBacia = document.getElementById("filter-bacia");
    const btnClearBacia = document.getElementById("btn-clear-bacia");
    const selectBaciaByNo = (no) => {
      state.filters.baciaNo = no;
      selBacia.value = String(no);
      btnClearBacia.classList.toggle("hidden", no === "all");
      if (no !== "all") {
        const b = state.data.bacias.find((x) => String(x.no) === String(no));
        if (b) {
          if (state.filters.regiao !== "all" && state.filters.regiao !== b.regiao) {
            state.filters.regiao = "all";
            document.querySelectorAll("#filter-regiao button").forEach((btn) =>
              btn.classList.toggle("active", btn.dataset.regiao === "all")
            );
          }
          flyTo(b.center[0], b.center[1], 2.2);
        }
      }
      updateStats();
      invalidateStatic();
    };
    selBacia.addEventListener("change", (e) => selectBaciaByNo(e.target.value));
    btnClearBacia.addEventListener("click", () => selectBaciaByNo("all"));

    // Regime filter
    document.querySelectorAll("#filter-regime button").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#filter-regime button").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.filters.regime = btn.dataset.regime;
        updateStats();
        invalidateStatic();
      });
    });

    // Checkboxes
    const bindChk = (id, key, onChange, isDynamicOnly) => {
      document.getElementById(id).addEventListener("change", (e) => {
        state.filters[key] = e.target.checked;
        if (onChange) onChange(e.target.checked);
        updateStats();
        if (!isDynamicOnly) state.staticDirty = true;
        scheduleLoop();
      });
    };
    bindChk("chk-principais", "principais");
    bindChk("chk-afluentes", "afluentes");
    bindChk("chk-corregos", "corregos");
    bindChk("chk-flow-particles", "flowParticles", null, true);
    bindChk("chk-flow-arrows", "flowArrows");
    bindChk("chk-river-labels", "riverLabels");
    bindChk("chk-cidades", "cidades");
    bindChk("chk-pantanal", "pantanal");
    bindChk("chk-massas", "massas");
    bindChk("chk-bacias-borders", "baciasBorders");
    bindChk("chk-hidrogeo", "hidrogeo", (checked) => {
      document.getElementById("legend-aquifers").classList.toggle("hidden", !checked);
    });

    // Satellite layer toggle (synced between topbar button and sidebar checkbox)
    const chkSat = document.getElementById("chk-satelite");
    const btnSat = document.getElementById("btn-satelite");
    const satOpWrap = document.getElementById("satelite-opacity-wrap");
    const setSatellite = (enabled) => {
      state.filters.satelite = enabled;
      chkSat.checked = enabled;
      btnSat.classList.toggle("active", enabled);
      btnSat.setAttribute("aria-pressed", String(enabled));
      satOpWrap.classList.toggle("hidden", !enabled);
      invalidateStatic();
    };
    chkSat.addEventListener("change", (e) => setSatellite(e.target.checked));
    btnSat.addEventListener("click", () => setSatellite(!state.filters.satelite));
    document.getElementById("satelite-opacity").addEventListener("input", (e) => {
      state.filters.sateliteOpacity = Number(e.target.value) / 100;
      invalidateStatic();
    });

    document.getElementById("flow-speed").addEventListener("input", (e) => {
      state.filters.flowSpeed = Number(e.target.value) / 100;
    });

    // Inspector actions
    document.getElementById("btn-close-inspector").addEventListener("click", () => openInspector(null));
    document.getElementById("btn-insp-focus").addEventListener("click", focusSelected);
    document.getElementById("btn-insp-bacia").addEventListener("click", (e) => {
      const bn = e.currentTarget.dataset.baciaNo;
      if (bn) selectBaciaByNo(bn);
    });

    // Reset all filters
    document.getElementById("btn-reset-filters").addEventListener("click", () => {
      state.filters.regiao = "all";
      state.filters.baciaNo = "all";
      state.filters.regime = "all";
      state.filters.principais = true;
      state.filters.afluentes = true;
      state.filters.corregos = true;
      state.filters.cidades = true;
      state.filters.pantanal = true;
      state.filters.massas = true;
      state.filters.baciasBorders = true;
      state.filters.hidrogeo = false;
      document.querySelectorAll("#filter-regiao button").forEach((b) => b.classList.toggle("active", b.dataset.regiao === "all"));
      const regSel = document.getElementById("filter-regiao-select");
      if (regSel) regSel.value = "all";
      document.querySelectorAll("#filter-regime button").forEach((b) => b.classList.toggle("active", b.dataset.regime === "all"));
      selBacia.value = "all";
      btnClearBacia.classList.add("hidden");
      ["chk-principais", "chk-afluentes", "chk-corregos", "chk-cidades", "chk-pantanal", "chk-massas", "chk-bacias-borders"].forEach(
        (id) => (document.getElementById(id).checked = true)
      );
      document.getElementById("chk-hidrogeo").checked = false;
      document.getElementById("legend-aquifers").classList.add("hidden");
      setSatellite(false);
      openInspector(null);
      updateStats();
      resetView();
    });

    // Ensure a searched item is not hidden by any active filter
    const ensureItemVisible = (match) => {
      let changed = false;
      const itemRegiao = match.type === "city" ? match.item.regiao : match.item.rg;
      const itemBaciaNo = match.type === "city" ? match.item.bacia_no : match.item.bn;

      if (state.filters.regiao !== "all" && state.filters.regiao !== itemRegiao) {
        state.filters.regiao = "all";
        document.querySelectorAll("#filter-regiao button").forEach((b) =>
          b.classList.toggle("active", b.dataset.regiao === "all")
        );
        changed = true;
      }

      if (state.filters.baciaNo !== "all" && String(state.filters.baciaNo) !== String(itemBaciaNo)) {
        state.filters.baciaNo = "all";
        selBacia.value = "all";
        btnClearBacia.classList.add("hidden");
        changed = true;
      }

      if (match.type === "city") {
        if (!state.filters.cidades) {
          state.filters.cidades = true;
          document.getElementById("chk-cidades").checked = true;
          changed = true;
        }
      } else if (match.type === "water") {
        const f = match.item;
        if (state.filters.regime !== "all" && state.filters.regime !== f.r) {
          state.filters.regime = "all";
          document.querySelectorAll("#filter-regime button").forEach((b) =>
            b.classList.toggle("active", b.dataset.regime === "all")
          );
          changed = true;
        }
        if (f.t === "principal" && !state.filters.principais) {
          state.filters.principais = true;
          document.getElementById("chk-principais").checked = true;
          changed = true;
        } else if ((f.t === "afluente" || f.t === "ribeirao") && !state.filters.afluentes) {
          state.filters.afluentes = true;
          document.getElementById("chk-afluentes").checked = true;
          changed = true;
        } else if (f.t === "corrego" && !state.filters.corregos) {
          state.filters.corregos = true;
          document.getElementById("chk-corregos").checked = true;
          changed = true;
        }
      }

      if (changed) {
        updateStats();
        invalidateStatic();
      }
    };

    // Search autocomplete
    const searchInput = document.getElementById("search-input");
    const searchResults = document.getElementById("search-results");

    searchInput.addEventListener("input", () => {
      const q = searchInput.value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (q.length < 2) {
        searchResults.classList.add("hidden");
        return;
      }
      const matches = [];
      for (const b of state.data.bacias) {
        const n = b.nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (n.includes(q)) matches.push({ type: "bacia", item: b, label: `Sub-bacia ${b.nome}`, meta: `UPG ${b.no} • Bacia do ${b.regiao}` });
      }
      for (const c of state.data.cidades) {
        const n = c.nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (n.includes(q)) matches.push({ type: "city", item: c, label: c.nome, meta: `Cidade • ${c.bacia}` });
      }
      for (const f of state.data.allWatercourses) {
        const n = f.n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (n.includes(q)) matches.push({ type: "water", item: f, label: f.n, meta: `${tierLabel(f.t)} • ${f.b}` });
        if (matches.length >= 25) break;
      }
      if (!matches.length) {
        searchResults.innerHTML = `<div class="search-item"><span>Nenhum resultado encontrado</span></div>`;
      } else {
        searchResults.innerHTML = matches.slice(0, 18).map((m, idx) => `
          <div class="search-item" data-idx="${idx}">
            <span>${m.label}</span>
            <span class="search-item-meta">${m.meta}</span>
          </div>
        `).join("");
        searchResults.querySelectorAll(".search-item").forEach((el) => {
          el.addEventListener("click", () => {
            const m = matches[Number(el.dataset.idx)];
            searchResults.classList.add("hidden");
            searchInput.value = m.label;
            if (m.type === "bacia") {
              openInspector(null);
              selectBaciaByNo(m.item.no);
            } else {
              ensureItemVisible(m);
              openInspector(m);
              focusSelected();
            }
          });
        });
      }
      searchResults.classList.remove("hidden");
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-wrap")) searchResults.classList.add("hidden");
    });
  }

  // -------------------------------------------------------------------------
  // Dynamic Territory Loader (MS legacy, BR overview, or any UF)
  // -------------------------------------------------------------------------
  function computeRingsBounds(rings) {
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const r of rings || []) {
      for (const p of r) {
        if (p[0] < minLon) minLon = p[0];
        if (p[0] > maxLon) maxLon = p[0];
        if (p[1] < minLat) minLat = p[1];
        if (p[1] > maxLat) maxLat = p[1];
      }
    }
    return isFinite(minLon) ? { minLon, maxLon, minLat, maxLat } : { ...DEFAULT_MS_BOUNDS };
  }

  function updateTerritoryUI(scope, scopeName, data) {
    const titleEl = document.getElementById("app-title");
    if (titleEl) {
      titleEl.textContent = scope === "BR" ? "Hidrografia do Brasil" : `Hidrografia — ${scopeName}`;
    }
    document.title = `Mapa Hidrográfico Interativo — ${scopeName}`;
    const scopeSel = document.getElementById("scope-select");
    if (scopeSel && scopeSel.value !== scope) scopeSel.value = scope;

    // Collect distinct hydrographic regions present in bacias or watercourses
    const regSet = new Set();
    for (const b of data.bacias) if (b.regiao) regSet.add(b.regiao);
    for (const f of data.principais) if (f.rg && f.rg !== "Brasil") regSet.add(f.rg);
    const regioes = Array.from(regSet);
    state.availableRegioes = regioes;

    // Update Região Hidrográfica control (segmented buttons for <=3, dropdown for >3)
    const regGroup = document.getElementById("filter-regiao");
    const regSelect = document.getElementById("filter-regiao-select");
    if (regioes.length <= 3) {
      regGroup.classList.remove("hidden");
      if (regSelect) regSelect.classList.add("hidden");
      regGroup.innerHTML = `<button data-regiao="all" class="active">Todas</button>` +
        regioes.map((rg) => {
          const cls = rg === "Paraguai" ? "seg-paraguai" : (rg === "Paraná" ? "seg-parana" : "");
          return `<button data-regiao="${rg}" class="${cls}">${rg}</button>`;
        }).join("");
    } else {
      regGroup.classList.add("hidden");
      if (regSelect) {
        regSelect.classList.remove("hidden");
        regSelect.innerHTML = `<option value="all">Todas as ${regioes.length} Regiões Hidrográficas</option>` +
          regioes.map((rg) => `<option value="${rg}">${rg}</option>`).join("");
      }
    }

    // Update Sub-bacias dropdown
    const selBacia = document.getElementById("filter-bacia");
    const baciaLbl = document.getElementById("lbl-bacias-section");
    if (baciaLbl) {
      baciaLbl.textContent = scope === "MS" ? "Sub-bacias (UPGs)" : (scope === "BR" ? "Regiões Hidrográficas" : "Bacias / Regiões");
    }
    selBacia.innerHTML = `<option value="all">Todas (${data.bacias.length})</option>`;
    if (regioes.length > 1 && data.bacias.length > regioes.length) {
      for (const rg of regioes) {
        const grp = document.createElement("optgroup");
        grp.label = `Região Hidrográfica — ${rg}`;
        for (const b of data.bacias.filter((x) => x.regiao === rg)) {
          const opt = document.createElement("option");
          opt.value = b.no;
          opt.textContent = `${b.no}. ${b.nome} (${(b.area_km2 || 0).toLocaleString("pt-BR")} km²)`;
          grp.appendChild(opt);
        }
        if (grp.children.length) selBacia.appendChild(grp);
      }
    } else {
      for (const b of data.bacias) {
        const opt = document.createElement("option");
        opt.value = b.no;
        opt.textContent = `${b.no}. ${b.nome} (${(b.area_km2 || 0).toLocaleString("pt-BR")} km²)`;
        selBacia.appendChild(opt);
      }
    }

    // Dynamic legend for regions
    const legReg = document.getElementById("legend-regioes");
    if (legReg) {
      const items = (regioes.length ? regioes : ["Paraná"]).slice(0, 8).map((rg) => {
        const col = getRegionStyle(rg, state.theme).main;
        return `<div class="legend-item"><span class="leg-line" style="background:${col}"></span><span>${rg}</span></div>`;
      }).join("");
      legReg.innerHTML = `<div class="legend-group-title">Regiões Hidrográficas</div>${items}`;
    }

    // Layer counts & visibility of optional layers
    document.getElementById("cnt-principais").textContent = `(${data.principais.length})`;
    document.getElementById("cnt-afluentes").textContent = `(${data.afluentes.length})`;
    document.getElementById("cnt-corregos").textContent = `(${data.corregos.length.toLocaleString("pt-BR")})`;

    const lblCid = document.getElementById("lbl-cidades");
    if (lblCid) lblCid.textContent = data.cidades.length ? `Centros Urbanos (${data.cidades.length})` : "Centros Urbanos";
    const lblBac = document.getElementById("lbl-bacias-borders");
    if (lblBac) lblBac.textContent = data.bacias.length ? `Divisas das Bacias (${data.bacias.length})` : "Divisas das Bacias";
    const lblPan = document.getElementById("lbl-pantanal");
    if (lblPan) lblPan.textContent = scope === "MS" ? "Pantanal / Áreas Alagadas" : "Áreas Alagadas / Várzeas";

    const rowHidro = document.getElementById("row-hidrogeo");
    if (rowHidro) rowHidro.classList.toggle("hidden", !data.hidrogeo.length);
    const rowPan = document.getElementById("row-pantanal");
    if (rowPan) rowPan.classList.toggle("hidden", !(data.pantanal && data.pantanal.rings && data.pantanal.rings.length));
    const rowMassas = document.getElementById("row-massas");
    if (rowMassas) rowMassas.classList.toggle("hidden", !data.massas.length);

    const locCap = document.getElementById("locator-caption");
    if (locCap) {
      locCap.textContent = scope === "MS"
        ? "Divisor: Paraguai (1) • Paraná (2)"
        : (scope === "BR" ? "Brasil • 12 Regiões Hidrográficas" : `${scopeName} (${scope}) • SIRGAS 2000`);
    }

    const credits = document.getElementById("credits-text");
    if (credits) {
      credits.innerHTML = scope === "MS"
        ? "Fontes oficiais: <strong>SGB/CPRM (2024)</strong> Mapa Hidrogeológico de MS, <strong>IMASUL/SEMAC</strong> Base Hidrográfica SIRGAS 2000 &amp; <strong>Esri World Imagery</strong>."
        : "Fontes oficiais: <strong>ANA / SNIRH</strong> (BHO 6 &amp; Regiões Hidrográficas), <strong>IBGE</strong> (Malhas 2025 &amp; BC250) &amp; <strong>Esri World Imagery</strong>.";
    }
  }

  async function loadScope(rawScope) {
    const scope = (rawScope || "MS").toUpperCase();
    const scopeName = UF_NAMES[scope] || scope;
    const overlay = document.getElementById("loading-overlay");
    const spinner = document.getElementById("loading-spinner");
    const loadText = document.getElementById("loading-text");
    const loadActions = document.getElementById("loading-actions");

    overlay.classList.remove("hidden");
    if (spinner) spinner.classList.remove("hidden");
    if (loadActions) loadActions.classList.add("hidden");
    loadText.textContent = `Carregando base hidrográfica de ${scopeName}...`;

    const fetchJson = async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return r.json();
    };
    const fetchOptional = async (url, fallback) => {
      try {
        const r = await fetch(url);
        return r.ok ? await r.json() : fallback;
      } catch {
        return fallback;
      }
    };

    try {
      let boundary = null, estados = [], bacias = [], cidades = [], pantanal = null;
      let massas = [], hidrogeo = [], principais = [], afluentes = [], corregos = [];
      let bounds = null, cosLat = null;

      if (scope === "MS") {
        [boundary, bacias, cidades, pantanal, massas, hidrogeo, principais, afluentes, corregos] = await Promise.all([
          fetchJson("data/ms_boundary.json"),
          fetchJson("data/bacias.json"),
          fetchJson("data/cidades.json"),
          fetchJson("data/pantanal.json"),
          fetchJson("data/massas_agua.json"),
          fetchJson("data/hidrogeologia.json"),
          fetchJson("data/rios_principais.json"),
          fetchJson("data/afluentes.json"),
          fetchJson("data/corregos.json"),
        ]);
        bounds = { ...DEFAULT_MS_BOUNDS };
        cosLat = Math.cos((-20.6 * Math.PI) / 180);
      } else if (scope === "BR") {
        const base = "data/br";
        const manifest = await fetchOptional(`${base}/manifest.json`, null);
        [estados, bacias, cidades, principais] = await Promise.all([
          fetchJson(`${base}/estados.json`),
          fetchOptional(`${base}/bacias.json`, []),
          fetchOptional(`${base}/cidades.json`, []),
          fetchOptional(`${base}/rios_principais.json`, []),
        ]);
        bounds = (manifest && manifest.bounds) || { minLon: -74.0, maxLon: -34.5, minLat: -34.0, maxLat: 5.5 };
        cosLat = (manifest && manifest.cos_lat) || Math.cos((-14.2 * Math.PI) / 180);
      } else {
        const base = `data/uf/${scope.toLowerCase()}`;
        const manifest = await fetchOptional(`${base}/manifest.json`, null);
        boundary = await fetchJson(`${base}/boundary.json`);
        [bacias, cidades, pantanal, massas, hidrogeo, principais, afluentes, corregos] = await Promise.all([
          fetchOptional(`${base}/bacias.json`, []),
          fetchOptional(`${base}/cidades.json`, []),
          fetchOptional(`${base}/alagadas.json`, null),
          fetchOptional(`${base}/massas_agua.json`, []),
          fetchOptional(`${base}/hidrogeologia.json`, []),
          fetchOptional(`${base}/rios_principais.json`, []),
          fetchOptional(`${base}/afluentes.json`, []),
          fetchOptional(`${base}/corregos.json`, []),
        ]);
        bounds = (manifest && manifest.bounds) || boundary.bounds || computeRingsBounds(boundary.rings);
        const midLat = (bounds.minLat + bounds.maxLat) * 0.5;
        cosLat = (manifest && manifest.cos_lat) || boundary.cos_lat || Math.cos((midLat * Math.PI) / 180);
      }

      state.scope = scope;
      state.scopeName = scopeName;
      state.bounds = bounds;
      state.cosLat = cosLat;
      state.homeCenter = {
        lon: (bounds.minLon + bounds.maxLon) * 0.5,
        lat: (bounds.minLat + bounds.maxLat) * 0.5,
      };

      prepareWatercourses(principais);
      prepareWatercourses(afluentes);
      prepareWatercourses(corregos);

      state.data = {
        boundary,
        estados,
        bacias,
        cidades,
        pantanal,
        massas,
        hidrogeo,
        principais,
        afluentes,
        corregos,
        allWatercourses: [...principais, ...afluentes, ...corregos],
      };

      // Reset territory-specific filters & selection
      state.filters.regiao = "all";
      state.filters.baciaNo = "all";
      state.selected = null;
      state.hovered = null;
      openInspector(null);
      document.getElementById("btn-clear-bacia").classList.add("hidden");

      // Sync URL query param (?uf=XX)
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("uf", scope);
        window.history.replaceState({}, "", url.toString());
      } catch (_) {}

      updateTerritoryUI(scope, scopeName, state.data);
      computeBaseScale();
      state.camera.lon = state.homeCenter.lon;
      state.camera.lat = state.homeCenter.lat;
      state.camera.zoom = 1.0;
      state.camera.animating = false;

      updateStats();
      updateScaleBar();
      drawLocatorInset();
      invalidateStatic();
      overlay.classList.add("hidden");
      scheduleLoop();
    } catch (err) {
      if (spinner) spinner.classList.add("hidden");
      if (loadActions) loadActions.classList.remove("hidden");
      const cmd = scope === "BR"
        ? "python3 scripts/process_brasil.py --brasil"
        : `python3 scripts/process_brasil.py --uf ${scope}`;
      loadText.innerHTML =
        `Dados de <strong>${scopeName} (${scope})</strong> ainda não foram gerados em <code>web/data/</code>.<br/><br/>` +
        `Execute no terminal:<br/><code>${cmd}</code>`;
      console.error(err);
    }
  }

  function init() {
    resize();
    setupEvents();
    const params = new URLSearchParams(window.location.search);
    const initialScope = (params.get("uf") || "MS").toUpperCase();
    loadScope(initialScope);
  }

  init();
})();
