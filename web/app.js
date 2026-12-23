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

  const TERRITORY_GROUPS = [
    { label: "Centro-Oeste", ufs: ["DF", "GO", "MT", "MS"] },
    { label: "Norte", ufs: ["AC", "AP", "AM", "PA", "RO", "RR", "TO"] },
    { label: "Nordeste", ufs: ["AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE"] },
    { label: "Sudeste", ufs: ["ES", "MG", "RJ", "SP"] },
    { label: "Sul", ufs: ["PR", "RS", "SC"] },
  ];

  const STATE_CAPITALS = {
    AC: "Rio Branco", AL: "Maceió", AP: "Macapá", AM: "Manaus", BA: "Salvador",
    CE: "Fortaleza", DF: "Brasília", ES: "Vitória", GO: "Goiânia", MA: "São Luís",
    MT: "Cuiabá", MS: "Campo Grande", MG: "Belo Horizonte", PA: "Belém", PB: "João Pessoa",
    PR: "Curitiba", PE: "Recife", PI: "Teresina", RJ: "Rio de Janeiro", RN: "Natal",
    RS: "Porto Alegre", RO: "Porto Velho", RR: "Boa Vista", SC: "Florianópolis",
    SP: "São Paulo", SE: "Aracaju", TO: "Palmas",
  };

  // Up to 5 main regional urban centers (polos) per state
  const STATE_POLOS = {
    AC: ["Cruzeiro do Sul", "Sena Madureira", "Tarauacá", "Brasiléia", "Feijó"],
    AL: ["Arapiraca", "Palmeira dos Índios", "Penedo", "União dos Palmares", "Delmiro Gouveia"],
    AP: ["Santana", "Laranjal do Jari", "Oiapoque", "Mazagão", "Porto Grande"],
    AM: ["Parintins", "Itacoatiara", "Tefé", "Manacapuru", "Tabatinga"],
    BA: ["Feira de Santana", "Vitória da Conquista", "Ilhéus", "Juazeiro", "Barreiras"],
    CE: ["Juazeiro do Norte", "Sobral", "Crato", "Iguatu", "Quixadá"],
    DF: [],
    ES: ["Vila Velha", "Cachoeiro de Itapemirim", "Linhares", "Colatina", "São Mateus"],
    GO: ["Anápolis", "Rio Verde", "Catalão", "Itumbiara", "Jataí"],
    MA: ["Imperatriz", "Caxias", "Balsas", "Bacabal", "Pinheiro"],
    MT: ["Rondonópolis", "Sinop", "Cáceres", "Tangará da Serra", "Barra do Garças"],
    MS: ["Dourados", "Três Lagoas", "Corumbá", "Ponta Porã", "Coxim"],
    MG: ["Uberlândia", "Juiz de Fora", "Montes Claros", "Uberaba", "Governador Valadares"],
    PA: ["Santarém", "Marabá", "Altamira", "Castanhal", "Parauapebas"],
    PB: ["Campina Grande", "Patos", "Cajazeiras", "Sousa", "Guarabira"],
    PR: ["Londrina", "Maringá", "Cascavel", "Foz do Iguaçu", "Ponta Grossa"],
    PE: ["Caruaru", "Petrolina", "Olinda", "Garanhuns", "Serra Talhada"],
    PI: ["Parnaíba", "Picos", "Floriano", "Piripiri", "Bom Jesus"],
    RJ: ["Niterói", "Campos dos Goytacazes", "Petrópolis", "Volta Redonda", "Cabo Frio"],
    RN: ["Mossoró", "Caicó", "Açu", "Pau dos Ferros", "Macau"],
    RS: ["Caxias do Sul", "Pelotas", "Santa Maria", "Passo Fundo", "Uruguaiana"],
    RO: ["Ji-Paraná", "Ariquemes", "Vilhena", "Cacoal", "Guajará-Mirim"],
    RR: ["Rorainópolis", "Caracaraí", "Pacaraima", "Alto Alegre", "Mucajaí"],
    SC: ["Joinville", "Blumenau", "Chapecó", "Criciúma", "Itajaí"],
    SP: ["Campinas", "Santos", "Ribeirão Preto", "São José dos Campos", "Sorocaba"],
    SE: ["Itabaiana", "Lagarto", "Estância", "Propriá", "Tobias Barreto"],
    TO: ["Araguaína", "Gurupi", "Porto Nacional", "Paraíso do Tocantins", "Tocantinópolis"],
  };

  // Distinct, high-contrast color accents for all 12 Brazilian Hydrographic Regions
  const REGION_COLOR_HEX = {
    "paraguai": { dark: "#e85d75", light: "#b8294b", particleDark: "#ffe4ea", labelDark: "#f598a8", labelLight: "#961e3c" },
    "paraná": { dark: "#38bdf8", light: "#155e95", particleDark: "#e0f7ff", labelDark: "#8fd8fa", labelLight: "#124c78" },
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
      bg: "#0a1318",
      grid: "rgba(164, 198, 214, 0.055)",
      msFill: "#12222b",
      msBorder: "rgba(176, 214, 232, 0.42)",
      baciaParaguaiFill: "rgba(232, 93, 117, 0.055)",
      baciaParanaFill: "rgba(56, 189, 248, 0.055)",
      baciaBorder: "rgba(164, 198, 214, 0.22)",
      baciaLabel: "rgba(190, 216, 228, 0.46)",
      pantanalFill: "rgba(74, 222, 128, 0.20)",
      pantanalStroke: "rgba(74, 222, 128, 0.34)",
      massaFill: "rgba(56, 189, 248, 0.42)",
      massaStroke: "rgba(125, 211, 252, 0.65)",
      paraguaiMain: "#e85d75",
      paraguaiAfl: "rgba(232, 116, 138, 0.78)",
      paraguaiCor: "rgba(232, 116, 138, 0.38)",
      paraguaiGlow: "rgba(232, 93, 117, 0.40)",
      paraguaiParticle: "#ffe4ea",
      paranaMain: "#38bdf8",
      paranaAfl: "rgba(96, 175, 248, 0.80)",
      paranaCor: "rgba(125, 211, 252, 0.38)",
      paranaGlow: "rgba(56, 189, 248, 0.44)",
      paranaParticle: "#e0f7ff",
      highlight: "#f5b942",
      cityCapital: "#f5b942",
      cityPolo: "#f5b942",
      cityMuni: "#c2d4de",
      cityStroke: "#0a1318",
      labelText: "#ebf2f5",
      labelHalo: "rgba(10, 19, 24, 0.90)",
      riverLabelParaguai: "#f598a8",
      riverLabelParana: "#8fd8fa",
    },
    light: {
      bg: "#e9eef0",
      grid: "rgba(19, 34, 43, 0.055)",
      msFill: "#ffffff",
      msBorder: "rgba(57, 79, 92, 0.52)",
      baciaParaguaiFill: "rgba(184, 41, 75, 0.035)",
      baciaParanaFill: "rgba(21, 94, 149, 0.035)",
      baciaBorder: "rgba(71, 93, 107, 0.28)",
      baciaLabel: "rgba(57, 79, 92, 0.52)",
      pantanalFill: "rgba(101, 163, 13, 0.26)",
      pantanalStroke: "rgba(77, 124, 15, 0.42)",
      massaFill: "rgba(21, 94, 149, 0.36)",
      massaStroke: "rgba(21, 94, 149, 0.62)",
      paraguaiMain: "#b8294b",
      paraguaiAfl: "rgba(184, 41, 75, 0.72)",
      paraguaiCor: "rgba(184, 41, 75, 0.35)",
      paraguaiGlow: "rgba(184, 41, 75, 0.20)",
      paraguaiParticle: "#ffffff",
      paranaMain: "#155e95",
      paranaAfl: "rgba(21, 94, 149, 0.72)",
      paranaCor: "rgba(21, 94, 149, 0.35)",
      paranaGlow: "rgba(21, 94, 149, 0.20)",
      paranaParticle: "#ffffff",
      highlight: "#d97706",
      cityCapital: "#c97a10",
      cityPolo: "#b45309",
      cityMuni: "#4b6270",
      cityStroke: "#ffffff",
      labelText: "#13222b",
      labelHalo: "rgba(255, 255, 255, 0.92)",
      riverLabelParaguai: "#961e3c",
      riverLabelParana: "#124c78",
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
      flowArrows: false,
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
  function isMobileViewport() {
    return window.innerWidth <= 640;
  }

  function updateMobileScrim() {
    const scrim = document.getElementById("mobile-scrim");
    if (!scrim) return;
    if (!isMobileViewport()) {
      scrim.classList.add("hidden");
      return;
    }
    const sidebarOpen = !state.sidebarCollapsed;
    const legendOpen = !document.getElementById("legend-body").classList.contains("hidden");
    const territoryOpen = !document.getElementById("territory-popover").classList.contains("hidden");
    const audioOpen = !document.getElementById("audio-popover").classList.contains("hidden");
    scrim.classList.toggle("hidden", !(sidebarOpen || legendOpen || territoryOpen || audioOpen));
  }

  function computeBaseScale() {
    const padX = state.width > 960 ? 360 : (state.width <= 640 ? 28 : 48);
    const padY = state.width <= 640 ? 150 : 120;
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
    updateMobileScrim();
    if (!isMobileViewport()) {
      const nb = document.querySelector(".nav-bar");
      if (nb) nb.classList.remove("search-open");
    }
    invalidateStatic();
  }

  // -------------------------------------------------------------------------
  // Data preprocessing in browser (bboxes & cumulative distances for flow)
  // -------------------------------------------------------------------------
  const ICONIC_RIVERS = new Set([
    "Rio Amazonas", "Rio Solimões", "Rio Negro", "Rio Madeira", "Rio Purus",
    "Rio Juruá", "Rio Tapajós", "Rio Xingu", "Rio Tocantins", "Rio Araguaia",
    "Rio São Francisco", "Rio Parnaíba", "Rio Paraná", "Rio Paraguai", "Rio Uruguai",
    "Rio Grande", "Rio Tietê", "Rio Paranapanema", "Rio Iguaçu", "Rio Doce",
    "Rio Paraíba do Sul", "Rio Jaguaribe", "Rio Jequitinhonha", "Rio Cuiabá",
    "Rio Taquari", "Rio Miranda", "Rio Pardo", "Rio Ivinhema", "Rio Guaporé",
    "Rio Branco", "Rio Japurá", "Rio Teles Pires", "Rio São Manuel ou Teles Pires",
    "Rio das Mortes", "Rio Ivaí", "Rio Itapecuru", "Rio Iriri",
  ]);

  function prepareWatercourses(list) {
    for (const f of list) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      let longestLine = f.l[0];
      let maxPts = 0;
      let maxLineDeg = 0;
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
        if (total > maxLineDeg) maxLineDeg = total;
        lineMeta.push({ cum, total });
      }
      f._bbox = [minX, minY, maxX, maxY];
      f._meta = lineMeta;
      f._maxLineDeg = maxLineDeg;
      f._isIconic = ICONIC_RIVERS.has(f.n) && (state.scope !== "BR" || (f.km || 0) >= 350);
      f._rank = (f._isIconic ? 10000 : 0) + maxLineDeg * 500 + (f.km || 0);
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
    const summaryEl = document.getElementById("sidebar-summary");
    if (summaryEl) {
      const cursosTxt = `${visCursos.toLocaleString("pt-BR")} ${visCursos === 1 ? "curso" : "cursos"}`;
      const cidTxt = `${visCidades.toLocaleString("pt-BR")} ${visCidades === 1 ? "cidade" : "cidades"}`;
      summaryEl.textContent = `${cursosTxt}, ${cidTxt}`;
    }
    const flt = state.filters;
    const hasActiveFilter =
      flt.regiao !== "all" ||
      flt.baciaNo !== "all" ||
      flt.regime !== "all" ||
      !flt.principais ||
      !flt.afluentes ||
      !flt.corregos;
    const dot = document.getElementById("active-filter-count");
    if (dot) dot.classList.toggle("hidden", !hasActiveFilter);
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

  function traceSubLine(targetCtx, line, cum, d0, d1, proj) {
    if (d1 <= d0) return;
    const { s, sLon, cx, cy, camLon, camLat } = proj;
    const lastIdx = cum.length - 1;

    // Binary search for segment containing d0
    let lo = 0, hi = lastIdx;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= d0) lo = mid;
      else hi = mid;
    }
    let segLen = cum[hi] - cum[lo];
    let t = segLen > 1e-9 ? (d0 - cum[lo]) / segLen : 0;
    let lon = line[lo][0] + (line[hi][0] - line[lo][0]) * t;
    let lat = line[lo][1] + (line[hi][1] - line[lo][1]) * t;
    targetCtx.moveTo(cx + (lon - camLon) * sLon, cy - (lat - camLat) * s);

    // Follow every actual river vertex up to d1
    let idx = hi;
    while (idx < lastIdx && cum[idx] < d1) {
      targetCtx.lineTo(cx + (line[idx][0] - camLon) * sLon, cy - (line[idx][1] - camLat) * s);
      idx++;
    }

    // Interpolate exact end point at d1
    const prev = idx - 1;
    segLen = cum[idx] - cum[prev];
    t = segLen > 1e-9 ? Math.min(1, (d1 - cum[prev]) / segLen) : 1;
    lon = line[prev][0] + (line[idx][0] - line[prev][0]) * t;
    lat = line[prev][1] + (line[idx][1] - line[prev][1]) * t;
    targetCtx.lineTo(cx + (lon - camLon) * sLon, cy - (lat - camLat) * s);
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

    // 3. Sub-basins / Hydrographic Regions (clipped to state boundary in UF mode)
    const clipToBoundary = !!(state.data.boundary && (!state.data.estados || !state.data.estados.length));
    if (clipToBoundary) {
      sctx.save();
      sctx.beginPath();
      const bRings = state.data.boundary.rings;
      for (let ri = 0; ri < bRings.length; ri++) {
        const ring = bRings[ri];
        for (let i = 0; i < ring.length; i++) {
          const x = cx + (ring[i][0] - camLon) * sLon;
          const y = cy - (ring[i][1] - camLat) * s;
          if (i === 0) sctx.moveTo(x, y);
          else sctx.lineTo(x, y);
        }
        sctx.closePath();
      }
      sctx.clip();
    }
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
    if (clipToBoundary) {
      sctx.restore();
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
    const isBR = state.scope === "BR";
    const visMajorPrincipais = [];

    if (visPrincipais.length) {
      const zoomMul = Math.min(1.6, (isBR ? 0.62 : 0.85) + zoom * 0.16);
      const clamp01 = (v) => Math.max(0, Math.min(1, v));
      // Smoothly reveal secondary & minor trunks as user zooms in
      const brDetailT = clamp01((zoom - 1.15) / 1.45);
      const brFineT = clamp01((zoom - 1.45) / 1.4);

      const minorGroups = new Map();
      const secGroups = new Map();
      const majorGroups = new Map();

      for (const f of visPrincipais) {
        const rg = f.rg || "Paraná";
        if (isBR) {
          const isMajor = f._isIconic || f._maxLineDeg >= 3.2;
          const isSecondary = !isMajor && (f._maxLineDeg >= 1.75 || f.km >= 950);
          if (isMajor) {
            visMajorPrincipais.push(f);
            const huge = f._isIconic && (f._maxLineDeg >= 3.0 || f.km >= 1400);
            const key = `${rg}|${huge ? "H" : "N"}`;
            if (!majorGroups.has(key)) majorGroups.set(key, { rg, huge, arr: [] });
            majorGroups.get(key).arr.push(f);
          } else if (isSecondary) {
            if (!secGroups.has(rg)) secGroups.set(rg, { rg, arr: [] });
            secGroups.get(rg).arr.push(f);
          } else {
            if (!minorGroups.has(rg)) minorGroups.set(rg, { rg, arr: [] });
            minorGroups.get(rg).arr.push(f);
          }
        } else {
          const isMajor = zoom >= 1.35 || visPrincipais.length <= 28 || f._isIconic || f._maxLineDeg >= 1.1 || f.km >= 160;
          if (isMajor) visMajorPrincipais.push(f);
          const huge = f.km >= 600 || f._isIconic;
          const key = `${rg}|${huge ? "H" : "N"}`;
          if (!majorGroups.has(key)) majorGroups.set(key, { rg, huge, arr: [] });
          majorGroups.get(key).arr.push(f);
        }
      }

      sctx.lineCap = "round";
      sctx.lineJoin = "round";

      // 1) Fine background network in BR mode (quiet hydrographic texture when zoomed out)
      if (minorGroups.size) {
        sctx.save();
        sctx.globalAlpha = 0.14 + brFineT * 0.72;
        const lw = (0.55 + brFineT * 0.9) * zoomMul;
        for (const { rg, arr } of minorGroups.values()) {
          const rStyle = getRegionStyle(rg, state.theme);
          traceLinesBatched(sctx, arr, proj, zoom < 1.8 ? 2.6 : 1.2);
          sctx.strokeStyle = rStyle.main;
          sctx.lineWidth = lw;
          sctx.stroke();
        }
        sctx.restore();
      }

      // 2) Secondary rivers in BR mode (subtle context at zoom 1, full weight when zoomed in)
      if (secGroups.size) {
        sctx.save();
        sctx.globalAlpha = 0.34 + brDetailT * 0.6;
        const lw = (0.95 + brDetailT * 0.85) * zoomMul;
        for (const { rg, arr } of secGroups.values()) {
          const rStyle = getRegionStyle(rg, state.theme);
          traceLinesBatched(sctx, arr, proj, zoom < 1.6 ? 2.0 : 1.0);
          if (brDetailT > 0.55) {
            sctx.strokeStyle = rStyle.glow;
            sctx.lineWidth = lw + 2.2;
            sctx.stroke();
          }
          sctx.strokeStyle = rStyle.main;
          sctx.lineWidth = lw;
          sctx.stroke();
        }
        sctx.restore();
      }

      // 3) Major trunk rivers (always crisp and legible, restrained glow at far zoom)
      const glowExtra = isBR ? (zoom < 1.5 ? 2.2 : 3.2) : 4.0;
      const glowAlpha = isBR && zoom < 1.5 ? 0.52 : 0.85;
      for (const { rg, huge, arr } of majorGroups.values()) {
        const rStyle = getRegionStyle(rg, state.theme);
        const lw = (huge ? (isBR ? 2.4 : 3.2) : (isBR ? 1.65 : 2.1)) * zoomMul;
        traceLinesBatched(sctx, arr, proj, 1.0);
        sctx.save();
        sctx.globalAlpha = glowAlpha;
        sctx.strokeStyle = rStyle.glow;
        sctx.lineWidth = lw + glowExtra;
        sctx.stroke();
        sctx.restore();
        sctx.strokeStyle = rStyle.main;
        sctx.lineWidth = lw;
        sctx.stroke();
      }
    }

    // Batched Directional Flow Arrows (chevrons) — generalized at far zoom
    if (state.filters.flowArrows) {
      const drawArrowsFor = (visList, tierKind) => {
        if (!visList.length) return;
        const baseSpacing = isBR ? 3.4 : (tierKind === "principal" ? 0.68 : 0.38);
        const arrowSpacingDeg = baseSpacing / Math.max(1, zoom * 0.75);
        const minSegDeg = isBR ? (zoom < 1.4 ? 1.1 : (zoom < 2.2 ? 0.45 : 0.16)) : (zoom < 1.3 ? 0.22 : 0.08);
        const size = isBR && zoom < 1.6 ? 3.6 : (tierKind === "principal" ? 4.8 : 3.6);
        const byReg = new Map();
        for (let fi = 0; fi < visList.length; fi++) {
          const f = visList[fi];
          const rg = f.rg || "Paraná";
          if (!byReg.has(rg)) byReg.set(rg, []);
          byReg.get(rg).push(f);
        }
        sctx.save();
        sctx.globalAlpha = isBR && zoom < 1.6 ? 0.72 : 0.9;
        for (const [reg, list] of byReg.entries()) {
          sctx.beginPath();
          let any = false;
          for (let fi = 0; fi < list.length; fi++) {
            const f = list[fi];
            for (let li = 0; li < f.l.length; li++) {
              const line = f.l[li];
              const { cum, total } = f._meta[li];
              if (total < minSegDeg) continue;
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
            sctx.lineWidth = Math.max(1.15, size * 0.27);
            sctx.lineCap = "round";
            sctx.lineJoin = "round";
            sctx.stroke();
          }
        }
        sctx.restore();
      };
      const arrowPrincipais = (isBR && zoom < 1.9) || (!isBR && zoom < 1.35) ? visMajorPrincipais : visPrincipais;
      drawArrowsFor(arrowPrincipais, "principal");
      if (zoom >= 2.2) drawArrowsFor(visAfluentes, "afluente");
      if (zoom >= 4.5) drawArrowsFor(visCorregos, "corrego");
    }

    // 7. Sub-basin labels & State codes (in BR mode)
    if (state.data.estados && state.data.estados.length) {
      sctx.font = `700 ${Math.round(9.5 + zoom * 1.1)}px "IBM Plex Sans", sans-serif`;
      sctx.textAlign = "center";
      sctx.textBaseline = "middle";
      for (const est of state.data.estados) {
        if (!est._labelCenter) {
          // Use largest ring so states with oceanic islands (e.g. ES, PE) center on the mainland
          let mainRing = est.rings && est.rings[0];
          let maxLen = 0;
          for (const r of est.rings || []) {
            if (r.length > maxLen) {
              maxLen = r.length;
              mainRing = r;
            }
          }
          if (mainRing && mainRing.length) {
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            for (const p of mainRing) {
              if (p[0] < minX) minX = p[0];
              if (p[0] > maxX) maxX = p[0];
              if (p[1] < minY) minY = p[1];
              if (p[1] > maxY) maxY = p[1];
            }
            est._labelCenter = [(minX + maxX) * 0.5, (minY + maxY) * 0.5];
          } else if (est.bounds) {
            est._labelCenter = [
              (est.bounds.minLon + est.bounds.maxLon) * 0.5,
              (est.bounds.minLat + est.bounds.maxLat) * 0.5,
            ];
          }
        }
        if (!est._labelCenter) continue;
        const sx = cx + (est._labelCenter[0] - camLon) * sLon;
        const sy = cy - (est._labelCenter[1] - camLat) * s;
        if (sx < -20 || sx > state.width + 20 || sy < -20 || sy > state.height + 20) continue;
        sctx.lineWidth = 2.8;
        sctx.strokeStyle = T.labelHalo;
        sctx.strokeText(est.sigla, sx, sy);
        sctx.fillStyle = state.theme === "dark" ? "rgba(214, 232, 242, 0.74)" : "rgba(38, 56, 68, 0.72)";
        sctx.fillText(est.sigla, sx, sy);
      }
    } else if (state.filters.baciasBorders && zoom < 3.2) {
      sctx.font = `600 ${Math.round(10 + zoom * 1.2)}px "IBM Plex Sans", sans-serif`;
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

    // 8. River Labels (prioritized by prominence with clean breathing room)
    if (state.filters.riverLabels) {
      sctx.textAlign = "center";
      sctx.textBaseline = "middle";
      const drawnBoxes = [];
      const padX = isBR && zoom < 1.6 ? 26 : 12;
      const padY = isBR && zoom < 1.6 ? 20 : 14;
      const tryLabel = (text, lon, lat, color, font) => {
        const sx = cx + (lon - camLon) * sLon;
        const sy = cy - (lat - camLat) * s;
        if (sx < 30 || sx > state.width - 30 || sy < 70 || sy > state.height - 30) return;
        sctx.font = font;
        const w = sctx.measureText(text).width + padX;
        const h = padY;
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

      const labelPool = (isBR && zoom < 1.6 ? visMajorPrincipais : visPrincipais)
        .slice()
        .sort((a, b) => (b._rank || 0) - (a._rank || 0));
      const minKmForLabel = isBR ? (zoom < 1.6 ? 0 : (zoom < 2.4 ? 320 : 120)) : (zoom < 1.8 ? 85 : 0);
      for (const f of labelPool) {
        if (!f._isIconic && f.km < minKmForLabel) continue;
        const col = getRegionStyle(f.rg, state.theme).label;
        tryLabel(f.n, f._labelPt[0], f._labelPt[1], col, 'italic 500 11px "IBM Plex Sans", sans-serif');
      }
      if (zoom >= 2.6) {
        for (const f of visAfluentes) {
          if (f.km < 30) continue;
          const col = getRegionStyle(f.rg, state.theme).label;
          tryLabel(f.n, f._labelPt[0], f._labelPt[1], col, 'italic 500 10px "IBM Plex Sans", sans-serif');
        }
      }
    }

    // 9. Urban Centers (Capital, Polos Regionais, Municípios)
    if (state.filters.cidades) {
      const compactCapitals = isBR && zoom < 1.9;
      const visibleCities = [];
      const capitalDotBoxes = [];

      // Pass 1: draw markers first so labels render cleanly on top and avoid covering dots
      for (const c of state.data.cidades) {
        if (!cityMatchesFilter(c)) continue;
        const sx = cx + (c.lon - camLon) * sLon;
        const sy = cy - (c.lat - camLat) * s;
        if (sx < -20 || sx > state.width + 20 || sy < -20 || sy > state.height + 20) continue;

        const r = c.tier === "capital" ? (compactCapitals ? 3.8 : 6.0) : (c.tier === "polo" ? 4.2 : 2.8);
        const fill = c.tier === "capital" ? T.cityCapital : (c.tier === "polo" ? T.cityPolo : T.cityMuni);

        if (c.tier === "capital" && !compactCapitals) {
          sctx.beginPath();
          sctx.arc(sx, sy, r + 4.0, 0, Math.PI * 2);
          sctx.strokeStyle = fill;
          sctx.lineWidth = 1.5;
          sctx.stroke();
        }

        sctx.beginPath();
        sctx.arc(sx, sy, r, 0, Math.PI * 2);
        sctx.fillStyle = fill;
        sctx.fill();
        sctx.lineWidth = 1.5;
        sctx.strokeStyle = T.cityStroke;
        sctx.stroke();

        visibleCities.push({ c, sx, sy, r });
        if (c.tier === "capital") {
          const pad = r + 3;
          capitalDotBoxes.push([sx - pad, sy, pad * 2, pad * 2]);
        }
      }

      // Pass 2: draw labels (capitals prioritized, never dropped)
      sctx.textAlign = "left";
      sctx.textBaseline = "middle";
      const cityLabelBoxes = [];

      const overlapArea = (ax, ay, aw, ah, bx, by, bw, bh) => {
        const ox = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
        if (ox <= 0) return 0;
        const oy = Math.min(ay + ah * 0.5, by + bh * 0.5) - Math.max(ay - ah * 0.5, by - bh * 0.5);
        return oy > 0 ? ox * oy : 0;
      };

      const orderedCities = visibleCities.slice().sort((a, b) => {
        const pa = a.c.tier === "capital" ? 0 : (a.c.tier === "polo" ? 1 : 2);
        const pb = b.c.tier === "capital" ? 0 : (b.c.tier === "polo" ? 1 : 2);
        if (pa !== pb) return pa - pb;
        return a.sy - b.sy;
      });

      for (const item of orderedCities) {
        const { c, sx, sy, r } = item;
        const showName = c.tier === "capital" || (c.tier === "polo" && zoom >= 0.95) || (c.tier === "municipio" && zoom >= 2.3);
        if (!showName) continue;

        sctx.font = c.tier === "capital"
          ? (compactCapitals ? '600 10.5px "IBM Plex Sans", sans-serif' : '700 12px "IBM Plex Sans", sans-serif')
          : (c.tier === "polo" ? '600 10.5px "IBM Plex Sans", sans-serif' : '500 9.5px "IBM Plex Sans", sans-serif');
        const textW = sctx.measureText(c.nome).width;
        const lw = textW + 6;
        const lh = compactCapitals ? 12.5 : 13;

        let lx = sx + r + 5;
        let ly = sy;
        let collides = false;

        if (c.tier === "capital") {
          // Never drop a capital label: evaluate candidate offsets against labels, other dots, and viewport bounds
          const candidates = [
            [sx + r + 5, sy],
            [sx + r + 5, sy - 9],
            [sx + r + 5, sy + 9],
            [sx - r - 5 - textW, sy],
            [sx - r - 5 - textW, sy - 9],
            [sx - r - 5 - textW, sy + 9],
            [sx - textW * 0.5, sy - r - 8],
            [sx - textW * 0.5, sy + r + 9],
            [sx + r + 7, sy - 15],
            [sx + r + 7, sy + 15],
            [sx - r - 7 - textW, sy - 15],
            [sx - r - 7 - textW, sy + 15],
          ];
          let bestScore = Infinity;
          for (let ci = 0; ci < candidates.length; ci++) {
            const [cxTry, cyTry] = candidates[ci];
            let score = ci * 0.5;
            if (cxTry < 4 || cxTry + textW > state.width - 4 || cyTry < 10 || cyTry > state.height - 10) {
              score += 5000;
            }
            for (let i = 0; i < cityLabelBoxes.length; i++) {
              const b = cityLabelBoxes[i];
              score += overlapArea(cxTry, cyTry, lw, lh, b[0], b[1], b[2], b[3]) * 10;
            }
            for (let i = 0; i < capitalDotBoxes.length; i++) {
              const d = capitalDotBoxes[i];
              score += overlapArea(cxTry, cyTry, lw, lh, d[0], d[1], d[2], d[3]) * 4;
            }
            if (score < bestScore) {
              bestScore = score;
              lx = cxTry;
              ly = cyTry;
              if (score === ci * 0.5) break;
            }
          }
        } else {
          for (let i = 0; i < cityLabelBoxes.length; i++) {
            const b = cityLabelBoxes[i];
            if (overlapArea(lx, ly, lw, lh, b[0], b[1], b[2], b[3]) > 0) {
              collides = true;
              break;
            }
          }
        }

        if (!collides) {
          cityLabelBoxes.push([lx, ly, lw, lh]);
          sctx.lineWidth = 3.2;
          sctx.strokeStyle = T.labelHalo;
          sctx.strokeText(c.nome, lx, ly);
          sctx.fillStyle = T.labelText;
          sctx.fillText(c.nome, lx, ly);
        }
      }
    }

    // Store visible lists for fast dynamic particle pass
    state._visPrincipais = visPrincipais;
    state._visMajorPrincipais = visMajorPrincipais;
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
      } else if (hit.type === "state") {
        const est = hit.item;
        drawRings(
          ctx,
          est.rings,
          proj,
          hexToRgba(T.highlight, state.theme === "dark" ? 0.14 : 0.12),
          T.highlight,
          2.0
        );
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
        ctx.font = '700 11.5px "IBM Plex Sans", sans-serif';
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

    // Batched animated fluid current pulses strictly following river polylines (never leaves the riverbed)
    if (hasParticles) {
      const isBR = state.scope === "BR";
      const drawParticlesBatch = (visList, tierKind) => {
        if (!visList || !visList.length) return;
        const baseSp = isBR ? 2.5 : (tierKind === "principal" ? 0.56 : 0.36);
        const spacingDeg = baseSp / Math.max(1, zoom * 0.7);
        const minSegDeg = isBR ? (zoom < 1.4 ? 1.0 : (zoom < 2.2 ? 0.45 : 0.14)) : (zoom < 1.3 ? 0.22 : 0.08);
        // Calm, fluid downstream drift speed
        const baseSpeed = isBR ? 0.22 : (tierKind === "principal" ? 0.085 : 0.068);
        const offset = (state.flowPhase * baseSpeed) % spacingDeg;

        const isFarBR = isBR && zoom < 1.6;
        // Convert desired screen-pixel pulse length into geographic degrees along the actual polyline
        const tailPx = isFarBR ? 8.5 : (tierKind === "principal" ? 13.0 : 8.0);
        const headPx = isFarBR ? 3.2 : (tierKind === "principal" ? 4.5 : 2.8);
        const tailDeg = tailPx / s;
        const headDeg = headPx / s;

        // Visible, luminous pulse strictly inside the river channel
        const pulseWidth = isFarBR ? 1.85 : (tierKind === "principal" ? 2.4 : 1.65);
        const dotRadius = isFarBR ? 1.65 : (tierKind === "principal" ? 2.15 : 1.45);
        const baseAlpha = isFarBR ? 0.9 : 1.0;

        const byReg = new Map();
        for (let fi = 0; fi < visList.length; fi++) {
          const f = visList[fi];
          const rg = f.rg || "Paraná";
          if (!byReg.has(rg)) byReg.set(rg, []);
          byReg.get(rg).push(f);
        }

        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const [reg, list] of byReg.entries()) {
          const rStyle = getRegionStyle(reg, state.theme);
          const col = rStyle.particle;
          const headPts = [];

          // 1) Soft upstream fluid tail along the exact riverbed
          ctx.strokeStyle = col;
          ctx.lineWidth = pulseWidth * 0.95;
          ctx.globalAlpha = baseAlpha * 0.52;
          ctx.beginPath();
          let any = false;
          for (let fi = 0; fi < list.length; fi++) {
            const f = list[fi];
            for (let li = 0; li < f.l.length; li++) {
              const line = f.l[li];
              const { cum, total } = f._meta[li];
              if (total < minSegDeg) continue;
              for (let dist = offset; dist < total; dist += spacingDeg) {
                const d0 = Math.max(0, dist - tailDeg);
                if (dist - d0 < 1e-6) continue;
                traceSubLine(ctx, line, cum, d0, dist, proj);
                const [lon, lat] = getPointAlongLine(line, cum, dist);
                const sx = cx + (lon - camLon) * sLon;
                const sy = cy - (lat - camLat) * s;
                if (sx >= -10 && sx <= state.width + 10 && sy >= -10 && sy <= state.height + 10) {
                  headPts.push(sx, sy);
                }
                any = true;
              }
            }
          }
          if (!any) continue;
          ctx.stroke();

          // 2) Bright downstream leading crest along the riverbed
          ctx.strokeStyle = state.theme === "dark" ? "#ffffff" : col;
          ctx.lineWidth = pulseWidth;
          ctx.globalAlpha = baseAlpha * 0.96;
          ctx.beginPath();
          for (let fi = 0; fi < list.length; fi++) {
            const f = list[fi];
            for (let li = 0; li < f.l.length; li++) {
              const line = f.l[li];
              const { cum, total } = f._meta[li];
              if (total < minSegDeg) continue;
              for (let dist = offset; dist < total; dist += spacingDeg) {
                const d0 = Math.max(0, dist - headDeg);
                if (dist - d0 < 1e-6) continue;
                traceSubLine(ctx, line, cum, d0, dist, proj);
              }
            }
          }
          ctx.stroke();

          // 3) Crisp luminous droplet head at exact downstream tip
          if (headPts.length) {
            ctx.fillStyle = state.theme === "dark" ? "#ffffff" : rStyle.main;
            ctx.globalAlpha = baseAlpha;
            ctx.beginPath();
            for (let i = 0; i < headPts.length; i += 2) {
              const hx = headPts[i], hy = headPts[i + 1];
              ctx.moveTo(hx + dotRadius, hy);
              ctx.arc(hx, hy, dotRadius, 0, Math.PI * 2);
            }
            ctx.fill();
          }
        }
        ctx.restore();
      };

      const particlePrincipais = (isBR && zoom < 1.9) || (!isBR && zoom < 1.35)
        ? state._visMajorPrincipais
        : state._visPrincipais;
      drawParticlesBatch(particlePrincipais, "principal");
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

  function hitTest(sx, sy, isTouch = false) {
    const proj = getProjection();
    const { s, sLon, cx, cy, camLon, camLat } = proj;

    // 1. Check cities first (inline projection)
    if (state.filters.cidades) {
      let bestCity = null;
      const cityRadius = isTouch ? 24 : 11;
      let bestD2 = cityRadius * cityRadius;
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
    const padDeg = (isTouch ? 24 : 10) / s;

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
      const hit = checkList(state.data.principais, isTouch ? 22 : 9);
      if (hit) return { type: "water", item: hit };
    }
    if (state.filters.afluentes) {
      const hit = checkList(state.data.afluentes, isTouch ? 18 : 7);
      if (hit) return { type: "water", item: hit };
    }
    if (state.filters.corregos) {
      const hit = checkList(state.data.corregos, isTouch ? 14 : 6);
      if (hit) return { type: "water", item: hit };
    }

    // 3. In Brazil view, allow hovering/clicking individual states
    if (state.scope === "BR" && state.data.estados && state.data.estados.length) {
      const pointInRing = (px, py, ring) => {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const xi = ring[i][0], yi = ring[i][1];
          const xj = ring[j][0], yj = ring[j][1];
          const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi);
          if (intersect) inside = !inside;
        }
        return inside;
      };
      for (let i = 0; i < state.data.estados.length; i++) {
        const est = state.data.estados[i];
        const b = est.bounds;
        if (b && (lon < b.minLon || lon > b.maxLon || lat < b.minLat || lat > b.maxLat)) continue;
        for (let ri = 0; ri < est.rings.length; ri++) {
          if (pointInRing(lon, lat, est.rings[ri])) {
            return { type: "state", item: est };
          }
        }
      }
    }
    return null;
  }

  function tierLabel(t) {
    if (t === "principal") return "Rio principal";
    if (t === "afluente") return "Rio afluente";
    if (t === "ribeirao") return "Ribeirão";
    return "Córrego / corixo";
  }

  function showTooltip(hit, x, y) {
    if (!hit) {
      tooltip.classList.add("hidden");
      canvas.style.cursor = state.isDragging ? "grabbing" : "grab";
      return;
    }
    canvas.style.cursor = "pointer";
    if (hit.type === "state") {
      const est = hit.item;
      const nome = UF_NAMES[est.sigla] || est.nome || est.sigla;
      tooltip.innerHTML = `
        <div class="tooltip-title">${nome} (${est.sigla})</div>
        <div class="tooltip-sub">Clique para inspecionar ou clique duplo para abrir</div>
      `;
    } else if (hit.type === "city") {
      const c = hit.item;
      const tierTxt = c.tier === "capital" ? "Capital estadual" : (c.tier === "polo" ? "Polo regional" : "Centro urbano");
      tooltip.innerHTML = `
        <div class="tooltip-title">${c.nome}</div>
        <div class="tooltip-sub">${tierTxt}, sub-bacia ${c.bacia}<br/>Região hidrográfica do ${c.regiao}</div>
      `;
    } else {
      const f = hit.item;
      tooltip.innerHTML = `
        <div class="tooltip-title">${f.n}</div>
        <div class="tooltip-sub">
          ${tierLabel(f.t)}, ${f.r === "P" ? "permanente" : "intermitente"}<br/>
          Sub-bacia ${f.b} (${f.rg})<br/>
          Fluxo ${f.dir}, ~${f.km} km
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
    const btnFocus = document.getElementById("btn-insp-focus");
    const btnBacia = document.getElementById("btn-insp-bacia");
    const btnExplore = document.getElementById("btn-insp-explore");

    if (!hit) {
      insp.classList.add("hidden");
      requestRender();
      return;
    }

    if (isMobileViewport()) {
      if (!state.sidebarCollapsed) {
        state.sidebarCollapsed = true;
        document.getElementById("sidebar").classList.add("collapsed");
        document.getElementById("btn-toggle-sidebar").setAttribute("aria-expanded", "false");
      }
      const legBody = document.getElementById("legend-body");
      if (!legBody.classList.contains("hidden")) {
        legBody.classList.add("hidden");
        document.getElementById("btn-toggle-legend").setAttribute("aria-expanded", "false");
      }
      closeAllPopovers();
      updateMobileScrim();
    }

    btnFocus.classList.remove("hidden");
    btnBacia.classList.remove("hidden");
    btnExplore.classList.add("hidden");

    if (hit.type === "state") {
      const est = hit.item;
      const nome = UF_NAMES[est.sigla] || est.nome || est.sigla;
      badge.className = "badge";
      badge.textContent = `Estado (${est.sigla})`;
      title.textContent = nome;
      body.innerHTML = `
        <dt>Sigla</dt><dd>${est.sigla}</dd>
        <dt>Base</dt><dd>ANA / IBGE SIRGAS 2000</dd>
      `;
      btnBacia.classList.add("hidden");
      btnExplore.classList.remove("hidden");
      btnExplore.dataset.uf = est.sigla;
    } else if (hit.type === "city") {
      const c = hit.item;
      badge.className = "badge city";
      badge.textContent = c.tier === "capital" ? "Capital estadual" : (c.tier === "polo" ? "Polo regional" : "Sede municipal");
      title.textContent = c.nome;
      body.innerHTML = `
        <dt>Sub-bacia</dt><dd>${c.bacia}${c.bacia_no ? ` (${c.bacia_no})` : ""}</dd>
        <dt>Região</dt><dd>${c.regiao}</dd>
        <dt>Coordenadas</dt><dd class="tabular">${Math.abs(c.lat).toFixed(4)}°S, ${Math.abs(c.lon).toFixed(4)}°W</dd>
      `;
      btnBacia.dataset.baciaNo = c.bacia_no || "";
      btnBacia.classList.toggle("hidden", !c.bacia_no);
    } else {
      const f = hit.item;
      badge.className = "badge" + (f.rg === "Paraguai" ? " paraguai" : "");
      badge.textContent = tierLabel(f.t);
      title.textContent = f.n;
      body.innerHTML = `
        <dt>Região</dt><dd>${f.rg}</dd>
        <dt>Sub-bacia</dt><dd>${f.b}${f.bn ? ` (${f.bn})` : ""}</dd>
        <dt>Direção</dt><dd>${f.dir}</dd>
        <dt>Extensão</dt><dd class="tabular">~${f.km.toLocaleString("pt-BR")} km</dd>
        <dt>Regime</dt><dd>${f.r === "P" ? "Permanente" : "Intermitente"}</dd>
      `;
      btnBacia.dataset.baciaNo = f.bn || "";
      btnBacia.classList.toggle("hidden", !f.bn);
    }
    insp.classList.remove("hidden");
    requestRender();
  }

  function focusSelected() {
    if (!state.selected) return;
    if (state.selected.type === "state") {
      const b = state.selected.item.bounds;
      if (b) {
        const cx = (b.minLon + b.maxLon) * 0.5;
        const cy = (b.minLat + b.maxLat) * 0.5;
        const span = Math.max((b.maxLon - b.minLon) * state.cosLat, b.maxLat - b.minLat, 1.5);
        flyTo(cx, cy, Math.min(8, Math.max(1.8, 12 / span)));
      }
    } else if (state.selected.type === "city") {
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
  // Custom Selector Renderers & Helpers
  // -------------------------------------------------------------------------
  function normalizeStr(str) {
    return (str || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function closeAllPopovers(exceptId) {
    const map = [
      ["territory-popover", "btn-territory"],
      ["audio-popover", "btn-audio-popover"],
      ["region-popover", "btn-region-select"],
      ["bacia-popover", "btn-bacia-select"],
    ];
    for (const [popId, btnId] of map) {
      if (popId === exceptId) continue;
      const pop = document.getElementById(popId);
      const btn = document.getElementById(btnId);
      if (pop) pop.classList.add("hidden");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
    updateMobileScrim();
  }

  function renderTerritoryList(query = "") {
    const listEl = document.getElementById("territory-list");
    if (!listEl) return;
    const q = normalizeStr(query.trim());
    const html = [];

    const matchBR = !q || "br".includes(q) || "brasil".includes(q) || "nacional".includes(q);
    if (matchBR) {
      html.push(`
        <button type="button" class="pop-item ${state.scope === "BR" ? "selected" : ""}" data-scope="BR" role="option" aria-selected="${state.scope === "BR"}">
          <span class="pop-item-main">
            <span class="uf-badge">BR</span>
            <span class="pop-item-name">Brasil</span>
          </span>
          <span class="pop-item-meta">Visão nacional</span>
        </button>
      `);
    }

    let anyUF = false;
    for (const grp of TERRITORY_GROUPS) {
      const items = grp.ufs.filter((uf) => {
        if (!q) return true;
        return uf.toLowerCase().includes(q) || normalizeStr(UF_NAMES[uf]).includes(q) || normalizeStr(grp.label).includes(q);
      });
      if (!items.length) continue;
      anyUF = true;
      html.push(`<div class="pop-group-label">${grp.label}</div>`);
      html.push(`<div class="${q ? "" : "pop-uf-grid"}">`);
      for (const uf of items) {
        const isSel = state.scope === uf;
        html.push(`
          <button type="button" class="pop-item ${isSel ? "selected" : ""}" data-scope="${uf}" role="option" aria-selected="${isSel}">
            <span class="pop-item-main">
              <span class="uf-badge">${uf}</span>
              <span class="pop-item-name">${UF_NAMES[uf]}</span>
            </span>
          </button>
        `);
      }
      html.push(`</div>`);
    }

    if (!matchBR && !anyUF) {
      listEl.innerHTML = `<div class="pop-empty">Nenhum território encontrado</div>`;
    } else {
      listEl.innerHTML = html.join("");
    }
  }

  function renderRegionPopover() {
    const pop = document.getElementById("region-popover");
    if (!pop) return;
    const regioes = state.availableRegioes || [];
    const items = [
      `<button type="button" class="pop-item ${state.filters.regiao === "all" ? "selected" : ""}" data-regiao="all" role="option">
        <span class="pop-item-main"><span class="pop-item-name">Todas as regiões (${regioes.length})</span></span>
      </button>`,
      ...regioes.map((rg) => {
        const col = getRegionStyle(rg, state.theme).main;
        const isSel = state.filters.regiao === rg;
        return `
          <button type="button" class="pop-item ${isSel ? "selected" : ""}" data-regiao="${rg}" role="option" aria-selected="${isSel}">
            <span class="pop-item-main">
              <span class="color-dot" style="background:${col}"></span>
              <span class="pop-item-name">${rg}</span>
            </span>
          </button>
        `;
      }),
    ];
    pop.innerHTML = `<div class="popover-list">${items.join("")}</div>`;
  }

  function updateRegionButtonUI() {
    const btnLbl = document.getElementById("region-btn-label");
    const btnDot = document.getElementById("region-btn-dot");
    const btnClear = document.getElementById("btn-clear-regiao");
    const rg = state.filters.regiao;
    if (btnClear) btnClear.classList.toggle("hidden", rg === "all");
    if (!btnLbl || !btnDot) return;
    if (rg === "all") {
      btnLbl.textContent = `Todas as regiões (${state.availableRegioes.length})`;
      btnDot.classList.add("hidden");
    } else {
      btnLbl.textContent = rg;
      btnDot.style.background = getRegionStyle(rg, state.theme).main;
      btnDot.classList.remove("hidden");
    }
  }

  function renderBaciaList(query = "") {
    const listEl = document.getElementById("bacia-list");
    if (!listEl) return;
    const q = normalizeStr(query.trim());
    const bacias = state.data.bacias || [];
    const filtered = bacias.filter((b) => {
      if (state.filters.regiao !== "all" && b.regiao !== state.filters.regiao) return false;
      if (!q) return true;
      return normalizeStr(b.nome).includes(q) || String(b.no).includes(q) || normalizeStr(b.regiao).includes(q);
    });

    const html = [];
    if (!q) {
      const isAll = state.filters.baciaNo === "all";
      html.push(`
        <button type="button" class="pop-item ${isAll ? "selected" : ""}" data-bacia="all" role="option" aria-selected="${isAll}">
          <span class="pop-item-main"><span class="pop-item-name">Todas (${filtered.length})</span></span>
        </button>
      `);
    }

    for (const b of filtered) {
      const isSel = String(state.filters.baciaNo) === String(b.no);
      const col = getRegionStyle(b.regiao, state.theme).main;
      const areaTxt = b.area_km2 ? `${Math.round(b.area_km2).toLocaleString("pt-BR")} km²` : "";
      html.push(`
        <button type="button" class="pop-item ${isSel ? "selected" : ""}" data-bacia="${b.no}" role="option" aria-selected="${isSel}">
          <span class="pop-item-main">
            <span class="color-dot" style="background:${col}"></span>
            <span class="pop-item-name">${b.nome}</span>
          </span>
          ${areaTxt ? `<span class="pop-item-meta tabular">${areaTxt}</span>` : ""}
        </button>
      `);
    }

    if (!filtered.length) {
      listEl.innerHTML = `<div class="pop-empty">Nenhuma sub-bacia encontrada</div>`;
    } else {
      listEl.innerHTML = html.join("");
    }
  }

  function updateBaciaButtonUI() {
    const btnLbl = document.getElementById("bacia-btn-label");
    const btnDot = document.getElementById("bacia-btn-dot");
    const btnClear = document.getElementById("btn-clear-bacia");
    const no = state.filters.baciaNo;
    if (btnClear) btnClear.classList.toggle("hidden", no === "all");
    if (!btnLbl || !btnDot) return;
    if (no === "all") {
      btnLbl.textContent = `Todas (${state.data.bacias.length})`;
      btnDot.classList.add("hidden");
    } else {
      const b = state.data.bacias.find((x) => String(x.no) === String(no));
      btnLbl.textContent = b ? b.nome : `Sub-bacia ${no}`;
      if (b) {
        btnDot.style.background = getRegionStyle(b.regiao, state.theme).main;
        btnDot.classList.remove("hidden");
      }
    }
  }

  // -------------------------------------------------------------------------
  // UI Event Wiring
  // -------------------------------------------------------------------------
  function setupEvents() {
    window.addEventListener("resize", resize);

    // Pan & Zoom on canvas (Mouse)
    canvas.addEventListener("mousedown", (e) => {
      closeAllPopovers();
      state.isDragging = true;
      state.camera.animating = false;
      state.dragStart = { x: e.clientX, y: e.clientY, lon: state.camera.lon, lat: state.camera.lat, moved: false };
    });

    canvas.addEventListener("dblclick", (e) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const hit = hitTest(sx, sy);
      if (hit && hit.type === "state") {
        loadScope(hit.item.sigla);
        return;
      }
      const [lon, lat] = screenToLonLat(sx, sy);
      flyTo(lon, lat, state.camera.zoom * 1.8);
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
      coordsEl.textContent = `${Math.abs(lat).toFixed(2)}${ns}  ${Math.abs(lon).toFixed(2)}${ew}`;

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

    // Touch pan & pinch-to-zoom
    let touchState = null;
    canvas.addEventListener("touchstart", (e) => {
      closeAllPopovers();
      state.camera.animating = false;
      if (e.touches.length === 1) {
        const t = e.touches[0];
        touchState = { mode: "pan", x: t.clientX, y: t.clientY, lon: state.camera.lon, lat: state.camera.lat, moved: false };
      } else if (e.touches.length === 2) {
        const [t0, t1] = e.touches;
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        const mx = (t0.clientX + t1.clientX) * 0.5;
        const my = (t0.clientY + t1.clientY) * 0.5;
        const [mLon, mLat] = screenToLonLat(mx, my);
        touchState = { mode: "pinch", dist, zoom: state.camera.zoom, mLon, mLat };
      }
    }, { passive: true });

    canvas.addEventListener("touchmove", (e) => {
      if (!touchState) return;
      if (touchState.mode === "pan" && e.touches.length === 1) {
        const t = e.touches[0];
        const dx = t.clientX - touchState.x;
        const dy = t.clientY - touchState.y;
        if (Math.hypot(dx, dy) > 6) touchState.moved = true;
        const s = state.baseScale * state.camera.zoom;
        state.camera.lon = touchState.lon - dx / (state.cosLat * s);
        state.camera.lat = touchState.lat + dy / s;
        invalidateStatic();
      } else if (touchState.mode === "pinch" && e.touches.length === 2) {
        e.preventDefault();
        const [t0, t1] = e.touches;
        const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        const mx = (t0.clientX + t1.clientX) * 0.5;
        const my = (t0.clientY + t1.clientY) * 0.5;
        state.camera.zoom = Math.max(0.7, Math.min(18, touchState.zoom * (dist / Math.max(10, touchState.dist))));
        const [lonAfter, latAfter] = screenToLonLat(mx, my);
        state.camera.lon += touchState.mLon - lonAfter;
        state.camera.lat += touchState.mLat - latAfter;
        updateScaleBar();
        invalidateStatic();
      }
    }, { passive: false });

    canvas.addEventListener("touchend", (e) => {
      if (touchState && touchState.mode === "pan" && !touchState.moved && e.changedTouches.length === 1) {
        const t = e.changedTouches[0];
        const rect = canvas.getBoundingClientRect();
        const hit = hitTest(t.clientX - rect.left, t.clientY - rect.top, true);
        openInspector(hit);
      }
      if (e.touches.length === 0) touchState = null;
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
    const setSidebarOpen = (open) => {
      state.sidebarCollapsed = !open;
      document.getElementById("sidebar").classList.toggle("collapsed", !open);
      document.getElementById("btn-toggle-sidebar").setAttribute("aria-expanded", String(open));
      if (open && isMobileViewport()) {
        closeAllPopovers();
        document.getElementById("legend-body").classList.add("hidden");
        document.getElementById("btn-toggle-legend").setAttribute("aria-expanded", "false");
        openInspector(null);
      }
      updateMobileScrim();
      invalidateStatic();
    };
    document.getElementById("btn-toggle-sidebar").addEventListener("click", () => {
      setSidebarOpen(state.sidebarCollapsed);
    });
    document.getElementById("btn-close-sidebar").addEventListener("click", () => {
      setSidebarOpen(false);
    });

    // Legend toggle (collapsed by default)
    const setLegendOpen = (open) => {
      const body = document.getElementById("legend-body");
      const btn = document.getElementById("btn-toggle-legend");
      body.classList.toggle("hidden", !open);
      btn.setAttribute("aria-expanded", String(open));
      if (open) {
        if (isMobileViewport()) {
          closeAllPopovers();
          if (!state.sidebarCollapsed) setSidebarOpen(false);
          openInspector(null);
        }
        drawLocatorInset();
      }
      updateMobileScrim();
    };
    const toggleLegend = () => {
      const isHidden = document.getElementById("legend-body").classList.contains("hidden");
      setLegendOpen(isHidden);
    };
    document.getElementById("btn-toggle-legend").addEventListener("click", toggleLegend);
    const btnCloseLegend = document.getElementById("btn-close-legend");
    if (btnCloseLegend) btnCloseLegend.addEventListener("click", () => setLegendOpen(false));

    // Mobile scrim closes open sheets & popovers
    const mobileScrim = document.getElementById("mobile-scrim");
    if (mobileScrim) {
      mobileScrim.addEventListener("click", () => {
        if (!state.sidebarCollapsed) setSidebarOpen(false);
        setLegendOpen(false);
        closeAllPopovers();
      });
    }

    // Swipe-down gesture on mobile bottom sheet handles/headers
    const bindSheetSwipeDown = (el, onDismiss) => {
      if (!el) return;
      let startY = null;
      el.addEventListener("touchstart", (e) => {
        if (!isMobileViewport() || e.touches.length !== 1) return;
        const target = e.target;
        if (!target.closest(".sheet-handle, .sidebar-header, .inspector-header, .legend-sheet-head")) return;
        startY = e.touches[0].clientY;
      }, { passive: true });
      el.addEventListener("touchend", (e) => {
        if (startY === null || e.changedTouches.length !== 1) return;
        const dy = e.changedTouches[0].clientY - startY;
        startY = null;
        if (dy > 52) onDismiss();
      }, { passive: true });
    };
    bindSheetSwipeDown(document.getElementById("sidebar"), () => setSidebarOpen(false));
    bindSheetSwipeDown(document.getElementById("inspector"), () => openInspector(null));
    bindSheetSwipeDown(document.getElementById("legend-body"), () => setLegendOpen(false));

    // Mobile expandable search bar
    const navBar = document.querySelector(".nav-bar");
    const btnMobileSearch = document.getElementById("btn-mobile-search");
    const btnSearchBack = document.getElementById("btn-search-back");
    const setMobileSearchOpen = (open) => {
      if (!navBar) return;
      navBar.classList.toggle("search-open", open);
      if (btnMobileSearch) btnMobileSearch.setAttribute("aria-expanded", String(open));
      if (open) {
        closeAllPopovers();
        if (isMobileViewport() && !state.sidebarCollapsed) setSidebarOpen(false);
        if (isMobileViewport()) setLegendOpen(false);
        setTimeout(() => document.getElementById("search-input").focus(), 10);
      } else {
        document.getElementById("search-results").classList.add("hidden");
        document.getElementById("search-input").blur();
      }
    };
    if (btnMobileSearch) btnMobileSearch.addEventListener("click", () => setMobileSearchOpen(true));
    if (btnSearchBack) btnSearchBack.addEventListener("click", () => setMobileSearchOpen(false));

    // Theme toggle
    document.getElementById("btn-theme").addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", state.theme);
      document.getElementById("icon-sun").classList.toggle("hidden", state.theme === "light");
      document.getElementById("icon-moon").classList.toggle("hidden", state.theme === "dark");
      renderRegionPopover();
      updateRegionButtonUI();
      renderBaciaList(document.getElementById("bacia-search").value);
      updateBaciaButtonUI();
      drawLocatorInset();
      invalidateStatic();
    });

    // Custom Territory Picker
    const btnTerritory = document.getElementById("btn-territory");
    const popTerritory = document.getElementById("territory-popover");
    const territorySearch = document.getElementById("territory-search");
    const territoryList = document.getElementById("territory-list");

    btnTerritory.addEventListener("click", () => {
      const opening = popTerritory.classList.contains("hidden");
      closeAllPopovers(opening ? "territory-popover" : null);
      if (opening && isMobileViewport()) {
        if (!state.sidebarCollapsed) setSidebarOpen(false);
        setLegendOpen(false);
      }
      popTerritory.classList.toggle("hidden", !opening);
      btnTerritory.setAttribute("aria-expanded", String(opening));
      updateMobileScrim();
      if (opening) {
        territorySearch.value = "";
        renderTerritoryList("");
        setTimeout(() => territorySearch.focus(), 10);
      }
    });

    territorySearch.addEventListener("input", () => {
      renderTerritoryList(territorySearch.value);
    });

    territorySearch.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const first = territoryList.querySelector("button[data-scope]");
        if (first) {
          closeAllPopovers();
          loadScope(first.dataset.scope);
        }
      }
    });

    territoryList.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-scope]");
      if (!btn) return;
      closeAllPopovers();
      loadScope(btn.dataset.scope);
    });

    // Quick back to Brasil button
    document.getElementById("btn-back-br").addEventListener("click", () => loadScope("BR"));
    document.getElementById("btn-fallback-ms").addEventListener("click", () => loadScope("MS"));
    document.getElementById("btn-fallback-br").addEventListener("click", () => loadScope("BR"));

    // Compact Audio Popover
    const btnAudioPop = document.getElementById("btn-audio-popover");
    const popAudio = document.getElementById("audio-popover");
    const btnMusic = document.getElementById("btn-music-toggle");
    const iconPlay = document.getElementById("icon-play");
    const iconPause = document.getElementById("icon-pause");
    const musicLbl = document.getElementById("music-toggle-label");
    const audioDot = document.getElementById("audio-live-dot");

    btnAudioPop.addEventListener("click", () => {
      const opening = popAudio.classList.contains("hidden");
      closeAllPopovers(opening ? "audio-popover" : null);
      if (opening && isMobileViewport()) {
        if (!state.sidebarCollapsed) setSidebarOpen(false);
        setLegendOpen(false);
      }
      popAudio.classList.toggle("hidden", !opening);
      btnAudioPop.setAttribute("aria-expanded", String(opening));
      updateMobileScrim();
    });

    btnMusic.addEventListener("click", () => {
      const playing = audio.toggle();
      iconPlay.classList.toggle("hidden", playing);
      iconPause.classList.toggle("hidden", !playing);
      musicLbl.textContent = playing ? "Pausar" : "Reproduzir";
      btnMusic.setAttribute("aria-pressed", String(playing));
      audioDot.classList.toggle("hidden", !playing);
    });

    document.getElementById("audio-tracks").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-track]");
      if (!btn) return;
      document.querySelectorAll("#audio-tracks .track-opt").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-checked", String(active));
      });
      audio.setTrack(btn.dataset.track);
    });

    document.getElementById("music-volume").addEventListener("input", (e) => {
      const val = Number(e.target.value);
      document.getElementById("volume-val").textContent = `${val}%`;
      audio.setVolume(val / 100);
    });

    // Região Hidrográfica filter (segmented for <=3, custom color popover for >3)
    const regGroup = document.getElementById("filter-regiao");
    const btnRegSel = document.getElementById("btn-region-select");
    const popReg = document.getElementById("region-popover");

    const applyRegiaoFilter = (regValue) => {
      state.filters.regiao = regValue;
      state.filters.baciaNo = "all";
      regGroup.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.regiao === regValue));
      renderRegionPopover();
      updateRegionButtonUI();
      renderBaciaList("");
      updateBaciaButtonUI();
      updateStats();
      invalidateStatic();
    };

    regGroup.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-regiao]");
      if (btn) applyRegiaoFilter(btn.dataset.regiao);
    });

    document.getElementById("btn-clear-regiao").addEventListener("click", () => applyRegiaoFilter("all"));

    btnRegSel.addEventListener("click", () => {
      const opening = popReg.classList.contains("hidden");
      closeAllPopovers(opening ? "region-popover" : null);
      popReg.classList.toggle("hidden", !opening);
      btnRegSel.setAttribute("aria-expanded", String(opening));
    });

    popReg.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-regiao]");
      if (!btn) return;
      closeAllPopovers();
      applyRegiaoFilter(btn.dataset.regiao);
    });

    // Custom Searchable Sub-bacia Picker
    const btnBaciaSel = document.getElementById("btn-bacia-select");
    const popBacia = document.getElementById("bacia-popover");
    const baciaSearch = document.getElementById("bacia-search");
    const baciaList = document.getElementById("bacia-list");

    const selectBaciaByNo = (no) => {
      state.filters.baciaNo = no;
      if (no !== "all") {
        const b = state.data.bacias.find((x) => String(x.no) === String(no));
        if (b) {
          if (state.filters.regiao !== "all" && state.filters.regiao !== b.regiao) {
            state.filters.regiao = "all";
            regGroup.querySelectorAll("button").forEach((btn) =>
              btn.classList.toggle("active", btn.dataset.regiao === "all")
            );
            renderRegionPopover();
            updateRegionButtonUI();
          }
          flyTo(b.center[0], b.center[1], 2.2);
        }
      }
      renderBaciaList(baciaSearch.value);
      updateBaciaButtonUI();
      updateStats();
      invalidateStatic();
    };

    btnBaciaSel.addEventListener("click", () => {
      const opening = popBacia.classList.contains("hidden");
      closeAllPopovers(opening ? "bacia-popover" : null);
      popBacia.classList.toggle("hidden", !opening);
      btnBaciaSel.setAttribute("aria-expanded", String(opening));
      if (opening) {
        baciaSearch.value = "";
        renderBaciaList("");
        setTimeout(() => baciaSearch.focus(), 10);
      }
    });

    baciaSearch.addEventListener("input", () => {
      renderBaciaList(baciaSearch.value);
    });

    baciaList.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-bacia]");
      if (!btn) return;
      closeAllPopovers();
      selectBaciaByNo(btn.dataset.bacia);
    });

    document.getElementById("btn-clear-bacia").addEventListener("click", () => selectBaciaByNo("all"));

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

    // Checkboxes / Switches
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
    bindChk("chk-flow-particles", "flowParticles", (checked) => {
      document.getElementById("flow-speed-wrap").classList.toggle("hidden", !checked);
    }, true);
    bindChk("chk-flow-arrows", "flowArrows");
    bindChk("chk-river-labels", "riverLabels");
    bindChk("chk-cidades", "cidades");
    bindChk("chk-pantanal", "pantanal");
    bindChk("chk-massas", "massas");
    bindChk("chk-bacias-borders", "baciasBorders");
    bindChk("chk-hidrogeo", "hidrogeo", (checked) => {
      document.getElementById("legend-aquifers").classList.toggle("hidden", !checked);
    });

    // Satellite toggle (single source of truth in topbar + opacity slider in sidebar)
    const btnSat = document.getElementById("btn-satelite");
    const satOpWrap = document.getElementById("satelite-opacity-wrap");
    const setSatellite = (enabled) => {
      state.filters.satelite = enabled;
      btnSat.classList.toggle("active", enabled);
      btnSat.setAttribute("aria-pressed", String(enabled));
      satOpWrap.classList.toggle("hidden", !enabled);
      invalidateStatic();
    };
    btnSat.addEventListener("click", () => setSatellite(!state.filters.satelite));
    document.getElementById("satelite-opacity").addEventListener("input", (e) => {
      const val = Number(e.target.value);
      document.getElementById("satelite-opacity-val").textContent = `${val}%`;
      state.filters.sateliteOpacity = val / 100;
      invalidateStatic();
    });

    document.getElementById("flow-speed").addEventListener("input", (e) => {
      const val = Number(e.target.value) / 100;
      document.getElementById("flow-speed-val").textContent = `${val.toFixed(1)}×`;
      state.filters.flowSpeed = val;
    });

    // Inspector actions
    document.getElementById("btn-close-inspector").addEventListener("click", () => openInspector(null));
    document.getElementById("btn-insp-focus").addEventListener("click", focusSelected);
    document.getElementById("btn-insp-bacia").addEventListener("click", (e) => {
      const bn = e.currentTarget.dataset.baciaNo;
      if (bn) selectBaciaByNo(bn);
    });
    document.getElementById("btn-insp-explore").addEventListener("click", (e) => {
      const uf = e.currentTarget.dataset.uf;
      if (uf) loadScope(uf);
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
      document.querySelectorAll("#filter-regime button").forEach((b) => b.classList.toggle("active", b.dataset.regime === "all"));
      ["chk-principais", "chk-afluentes", "chk-corregos", "chk-cidades", "chk-pantanal", "chk-massas", "chk-bacias-borders"].forEach(
        (id) => (document.getElementById(id).checked = true)
      );
      document.getElementById("chk-hidrogeo").checked = false;
      document.getElementById("legend-aquifers").classList.add("hidden");
      renderRegionPopover();
      updateRegionButtonUI();
      renderBaciaList("");
      updateBaciaButtonUI();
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
        renderRegionPopover();
        updateRegionButtonUI();
        changed = true;
      }

      if (state.filters.baciaNo !== "all" && String(state.filters.baciaNo) !== String(itemBaciaNo)) {
        state.filters.baciaNo = "all";
        renderBaciaList("");
        updateBaciaButtonUI();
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

    // Global Search with keyboard navigation
    const searchInput = document.getElementById("search-input");
    const searchResults = document.getElementById("search-results");
    const btnSearchClear = document.getElementById("btn-search-clear");
    let currentMatches = [];
    let activeSearchIdx = -1;

    const selectSearchMatch = (m) => {
      searchResults.classList.add("hidden");
      searchInput.value = m.label;
      btnSearchClear.classList.remove("hidden");
      if (isMobileViewport()) setMobileSearchOpen(false);
      if (m.type === "state") {
        loadScope(m.item.sigla);
      } else if (m.type === "bacia") {
        openInspector(null);
        selectBaciaByNo(m.item.no);
      } else {
        ensureItemVisible(m);
        openInspector(m);
        focusSelected();
      }
    };

    const highlightSearchItem = () => {
      const els = searchResults.querySelectorAll(".search-item[data-idx]");
      els.forEach((el, i) => el.classList.toggle("active", i === activeSearchIdx));
      if (activeSearchIdx >= 0 && els[activeSearchIdx]) {
        els[activeSearchIdx].scrollIntoView({ block: "nearest" });
      }
    };

    searchInput.addEventListener("input", () => {
      const raw = searchInput.value.trim();
      btnSearchClear.classList.toggle("hidden", !raw);
      const q = normalizeStr(raw);
      if (q.length < 2) {
        searchResults.classList.add("hidden");
        currentMatches = [];
        activeSearchIdx = -1;
        return;
      }
      const matches = [];
      if (state.scope === "BR" && state.data.estados) {
        for (const est of state.data.estados) {
          const nome = UF_NAMES[est.sigla] || est.nome || est.sigla;
          if (normalizeStr(nome).includes(q) || est.sigla.toLowerCase() === q) {
            matches.push({ type: "state", item: est, label: `${nome} (${est.sigla})`, meta: "Abrir estado" });
          }
        }
      }
      for (const b of state.data.bacias) {
        if (normalizeStr(b.nome).includes(q)) {
          matches.push({ type: "bacia", item: b, label: b.nome, meta: `Bacia, ${b.regiao}` });
        }
      }
      for (const c of state.data.cidades) {
        if (normalizeStr(c.nome).includes(q)) {
          matches.push({ type: "city", item: c, label: c.nome, meta: `Cidade, ${c.bacia}` });
        }
      }
      for (const f of state.data.allWatercourses) {
        if (normalizeStr(f.n).includes(q)) {
          matches.push({
            type: "water",
            item: f,
            label: f.n,
            meta: `${tierLabel(f.t)}, ${f.b}${f.km ? ` (~${f.km} km)` : ""}`,
          });
        }
        if (matches.length >= 24) break;
      }
      currentMatches = matches.slice(0, 18);
      activeSearchIdx = currentMatches.length ? 0 : -1;

      if (!currentMatches.length) {
        searchResults.innerHTML = `<div class="pop-empty">Nenhum resultado para "${raw}"</div>`;
      } else {
        searchResults.innerHTML = currentMatches.map((m, idx) => `
          <button type="button" class="search-item ${idx === 0 ? "active" : ""}" data-idx="${idx}" role="option">
            <span class="search-item-title">${m.label}</span>
            <span class="search-item-meta">${m.meta}</span>
          </button>
        `).join("");
        searchResults.querySelectorAll(".search-item[data-idx]").forEach((el) => {
          el.addEventListener("click", () => selectSearchMatch(currentMatches[Number(el.dataset.idx)]));
        });
      }
      searchResults.classList.remove("hidden");
    });

    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && currentMatches.length) {
        e.preventDefault();
        activeSearchIdx = (activeSearchIdx + 1) % currentMatches.length;
        highlightSearchItem();
      } else if (e.key === "ArrowUp" && currentMatches.length) {
        e.preventDefault();
        activeSearchIdx = (activeSearchIdx - 1 + currentMatches.length) % currentMatches.length;
        highlightSearchItem();
      } else if (e.key === "Enter" && activeSearchIdx >= 0 && currentMatches[activeSearchIdx]) {
        e.preventDefault();
        selectSearchMatch(currentMatches[activeSearchIdx]);
      } else if (e.key === "Escape") {
        searchResults.classList.add("hidden");
        searchInput.blur();
      }
    });

    btnSearchClear.addEventListener("click", () => {
      searchInput.value = "";
      btnSearchClear.classList.add("hidden");
      searchResults.classList.add("hidden");
      currentMatches = [];
      searchInput.focus();
    });

    // Global click-outside & keyboard shortcuts
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-wrap")) searchResults.classList.add("hidden");
      if (!e.target.closest(".picker-wrap")) closeAllPopovers();
    });

    document.addEventListener("keydown", (e) => {
      const inInput = e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA";
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !inInput)) {
        e.preventDefault();
        closeAllPopovers();
        searchInput.focus();
        searchInput.select();
        return;
      }
      if (e.key === "Escape") {
        closeAllPopovers();
        searchResults.classList.add("hidden");
        setMobileSearchOpen(false);
        if (state.selected) openInspector(null);
        return;
      }
      if (inInput) return;
      if (e.key === "+" || e.key === "=") {
        flyTo(state.camera.lon, state.camera.lat, state.camera.zoom * 1.45);
      } else if (e.key === "-") {
        flyTo(state.camera.lon, state.camera.lat, state.camera.zoom / 1.45);
      } else if (e.key === "0") {
        resetView();
      } else if (e.key === "s" || e.key === "S") {
        setSatellite(!state.filters.satelite);
      } else if (e.key === "l" || e.key === "L") {
        toggleLegend();
      }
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
      titleEl.textContent = scopeName;
    }
    document.title = scope === "BR" ? "Rios Brasil" : `Rios Brasil — ${scopeName}`;

    const codeEl = document.getElementById("territory-code");
    const nameEl = document.getElementById("territory-name");
    if (codeEl) codeEl.textContent = scope;
    if (nameEl) nameEl.textContent = scopeName;

    const btnBackBr = document.getElementById("btn-back-br");
    if (btnBackBr) btnBackBr.classList.toggle("hidden", scope === "BR");

    // Collect distinct hydrographic regions present in bacias or watercourses
    const regSet = new Set();
    for (const b of data.bacias) if (b.regiao) regSet.add(b.regiao);
    for (const f of data.principais) if (f.rg && f.rg !== "Brasil") regSet.add(f.rg);
    const regioes = Array.from(regSet);
    state.availableRegioes = regioes;

    // Update Região Hidrográfica control (segmented buttons for <=3, custom color picker for >3)
    const regGroup = document.getElementById("filter-regiao");
    const regPicker = document.getElementById("region-picker");
    if (regioes.length <= 3) {
      regGroup.classList.remove("hidden");
      if (regPicker) regPicker.classList.add("hidden");
      regGroup.innerHTML = `<button type="button" data-regiao="all" class="active">Todas</button>` +
        regioes.map((rg) => {
          const cls = rg === "Paraguai" ? "seg-paraguai" : (rg === "Paraná" ? "seg-parana" : "");
          return `<button type="button" data-regiao="${rg}" class="${cls}">${rg}</button>`;
        }).join("");
    } else {
      regGroup.classList.add("hidden");
      if (regPicker) regPicker.classList.remove("hidden");
      renderRegionPopover();
    }
    updateRegionButtonUI();

    // Update Sub-bacias section & custom searchable picker
    const sectionBacias = document.getElementById("section-bacias");
    const baciaLbl = document.getElementById("lbl-bacias-section");
    if (baciaLbl) {
      baciaLbl.textContent = scope === "MS" ? "Sub-bacias (UPGs)" : (scope === "BR" ? "Regiões hidrográficas" : "Bacias e sub-bacias");
    }
    if (sectionBacias) {
      sectionBacias.classList.toggle("hidden", !data.bacias.length || (scope === "BR" && regioes.length > 3));
    }
    renderBaciaList("");
    updateBaciaButtonUI();

    // Dynamic legend for regions
    const legReg = document.getElementById("legend-regioes");
    if (legReg) {
      const items = (regioes.length ? regioes : ["Paraná"]).slice(0, 12).map((rg) => {
        const col = getRegionStyle(rg, state.theme).main;
        return `<div class="legend-item"><span class="leg-line" style="background:${col}"></span><span>${rg}</span></div>`;
      }).join("");
      legReg.innerHTML = `<div class="legend-group-title">Regiões hidrográficas</div>${items}`;
    }

    // Layer counts & visibility of optional layers
    document.getElementById("cnt-principais").textContent = data.principais.length.toLocaleString("pt-BR");
    document.getElementById("cnt-afluentes").textContent = data.afluentes.length.toLocaleString("pt-BR");
    document.getElementById("cnt-corregos").textContent = data.corregos.length.toLocaleString("pt-BR");
    const rowAfl = document.getElementById("row-afluentes");
    if (rowAfl) rowAfl.classList.toggle("hidden", !data.afluentes.length);
    const rowCor = document.getElementById("row-corregos");
    if (rowCor) rowCor.classList.toggle("hidden", !data.corregos.length);

    const cntCid = document.getElementById("cnt-cidades");
    if (cntCid) cntCid.textContent = data.cidades.length ? data.cidades.length.toLocaleString("pt-BR") : "";

    const lblPan = document.getElementById("lbl-pantanal");
    if (lblPan) lblPan.textContent = scope === "MS" ? "Pantanal e áreas alagadas" : "Áreas alagadas e várzeas";

    const hasPan = Boolean(data.pantanal && data.pantanal.rings && data.pantanal.rings.length);
    const rowHidro = document.getElementById("row-hidrogeo");
    if (rowHidro) rowHidro.classList.toggle("hidden", !data.hidrogeo.length);
    const rowPan = document.getElementById("row-pantanal");
    if (rowPan) rowPan.classList.toggle("hidden", !hasPan);
    const legPan = document.getElementById("leg-item-pantanal");
    if (legPan) legPan.classList.toggle("hidden", !hasPan);
    const rowMassas = document.getElementById("row-massas");
    if (rowMassas) rowMassas.classList.toggle("hidden", !data.massas.length);

    const locCap = document.getElementById("locator-caption");
    if (locCap) {
      locCap.textContent = scope === "MS"
        ? "Divisor Paraguai e Paraná"
        : (scope === "BR" ? "Brasil, 12 regiões hidrográficas" : `${scopeName} (${scope})`);
    }

    const credits = document.getElementById("credits-text");
    if (credits) {
      credits.innerHTML = scope === "MS"
        ? "Fontes: SGB/CPRM (2024), IMASUL/SEMAC (SIRGAS 2000) e Esri World Imagery."
        : "Fontes: ANA/SNIRH (BHO 6), IBGE (Malhas 2025 e BC250) e Esri World Imagery.";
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

      // Normalize city tiers per state: true state capital + up to 5 main regional polos
      if (scope !== "BR" && Array.isArray(cidades) && cidades.length) {
        const capNorm = normalizeStr(STATE_CAPITALS[scope] || "");
        const poloList = (STATE_POLOS[scope] || []).slice(0, 5).map(normalizeStr);
        const poloSet = new Set(poloList);
        let poloCount = 0;
        for (const c of cidades) {
          const cn = normalizeStr(c.nome);
          if (capNorm && cn === capNorm) {
            c.tier = "capital";
          } else if (poloSet.has(cn) && poloCount < 5) {
            c.tier = "polo";
            poloCount++;
          } else {
            c.tier = "municipio";
          }
        }
      }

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
    if (window.innerWidth <= 960) {
      state.sidebarCollapsed = true;
      document.getElementById("sidebar").classList.add("collapsed");
      document.getElementById("btn-toggle-sidebar").setAttribute("aria-expanded", "false");
    }
    resize();
    setupEvents();
    const params = new URLSearchParams(window.location.search);
    const initialScope = (params.get("uf") || "MS").toUpperCase();
    loadScope(initialScope);
  }

  init();
})();
