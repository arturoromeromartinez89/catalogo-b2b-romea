// ============================================================================
// Motor del configurador de piezas (cadenas, pulsos y esclavas)
//
// Lógica pura: sin React, sin Supabase. La usan el editor de preorden del ERP
// y, más adelante, la página white label para clientes.
//
// Peso de una pieza configurada:
//   - Si hay g/cm del tejido (componente tipo "tejido" con el mismo código
//     base, ej. "CHI-10MM") y un largo en cm:
//         peso = g/cm × largo + gramos de broche, placa y demás componentes
//   - Si falta alguno de los dos, se usa el peso promedio del SKU base
//     más los gramos de los componentes (comportamiento anterior).
// ============================================================================

const roundUp2 = (value) => {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 0;
  return Math.ceil(number * 100) / 100;
};

// Tipos de pieza — selector lógico, NO es un componente con peso.
// Determina qué componentes físicos se activan (broche, diseño de placa).
export const PIECE_TYPES = [
  { codigo: "CADENA",          nombre: "Cadena",                 metadata: { excluye_placa_militar: true } },
  { codigo: "PULSO",           nombre: "Pulso",                  metadata: { excluye_placa_militar: true } },
  { codigo: "ESCLAVA-MEDIO",   nombre: "Esclava placa en medio", metadata: { excluye_placa_militar: true, requiere_diseño_placa: true } },
  { codigo: "ESCLAVA-MILITAR", nombre: "Esclava placa militar",  metadata: { fuerza_placa_militar: true,  requiere_diseño_placa: true } },
];

// Código de variante en el SKU → tipo de pieza
export const VARIANT_TO_PIECE_TYPE = {
  CHN: "CADENA",
  BRC: "PULSO",
  IDB: "ESCLAVA-MEDIO",
  IDL: "ESCLAVA-MILITAR",
};

// Pasos del configurador. tipo_pieza es un selector aparte que activa los demás.
export const CONFIGURABLE_COMPONENT_STEPS = [
  { key: "broche",       label: "Broche",          required: true,  conditional: false },
  { key: "diseño_placa", label: "Diseño de placa", required: false, conditional: true  },
  { key: "largo",        label: "Largo",           required: true,  conditional: false },
  { key: "terminado",    label: "Terminado",       required: true,  conditional: false },
];

// Tipos de componente que NO suman gramos como extra
const NON_WEIGHT_TYPES = new Set(["tipo_pieza", "largo", "tejido"]);

// ── Reglas (leen metadata del tipo de pieza seleccionado) ───────────────────
const selectedPieceMeta = (item) => item?._configurable_selections?.tipo_pieza?.metadata || {};

export const tipoPiezaExcluyePlacaMilitar = (item) => Boolean(selectedPieceMeta(item).excluye_placa_militar);
export const tipoPiezaFuerzaPlacaMilitar = (item) => Boolean(selectedPieceMeta(item).fuerza_placa_militar);
export const tipoPiezaRequiereDiseñoPlaca = (item) => Boolean(selectedPieceMeta(item).requiere_diseño_placa);

// ── Opciones de cada paso ───────────────────────────────────────────────────

// Tipos de pieza con su variante (SKU) cuando el tejido la tiene.
export const pieceTypeOptions = (item) => {
  const variants = item?._configurable_variants || [];
  return PIECE_TYPES.map((pieceType) => {
    const variant = variants.find((v) => VARIANT_TO_PIECE_TYPE[String(v.code || "").toUpperCase()] === pieceType.codigo);
    return variant?.product ? { ...pieceType, product: variant.product } : { ...pieceType };
  });
};

export const getConfigurableOptions = (item, componentType, componentGroups = {}) => {
  if (componentType === "tipo_pieza") return pieceTypeOptions(item);

  if (componentType === "broche") {
    const allBroches = componentGroups.broche || [];
    if (tipoPiezaFuerzaPlacaMilitar(item)) return allBroches.filter((b) => b.metadata?.es_placa_militar);
    if (tipoPiezaExcluyePlacaMilitar(item)) return allBroches.filter((b) => !b.metadata?.es_placa_militar);
    return allBroches;
  }

  if (componentType === "diseño_placa") {
    if (!tipoPiezaRequiereDiseñoPlaca(item)) return [];
    return componentGroups["diseño_placa"] || [];
  }

  return componentGroups[componentType] || [];
};

// ── Validación y descripción ────────────────────────────────────────────────

export const isConfigurableItemComplete = (item) => {
  if (!item?._configurable_group) return true;
  const selections = item._configurable_selections || {};
  if (!selections.tipo_pieza?.codigo) return false;
  return CONFIGURABLE_COMPONENT_STEPS.every((step) => {
    if (step.key === "diseño_placa") {
      return !tipoPiezaRequiereDiseñoPlaca(item) || Boolean(selections["diseño_placa"]?.codigo);
    }
    return !step.required || Boolean(selections[step.key]?.codigo);
  });
};

export const hasUnconfiguredItems = (items = []) => items.some((item) => !isConfigurableItemComplete(item));

const componentLabel = (component) => component?.nombre || component?.label || component?.codigo || "";

export const buildConfiguredDescription = (item, selections = {}) => {
  const base = item?._configurable_base_description || item?._configurable_title || item?.producto_descripcion || "";
  const type = componentLabel(selections.tipo_pieza);
  const broche = componentLabel(selections.broche);
  const placa = componentLabel(selections["diseño_placa"]);
  const largo = componentLabel(selections.largo);
  const terminado = componentLabel(selections.terminado);
  return [
    type ? `${type} ${base}` : base,
    broche,
    placa ? `placa ${placa}` : "",
    largo ? `${largo} largo` : "",
    terminado ? `terminado ${terminado}` : "",
  ].filter(Boolean).join(", ");
};

// ── Peso ────────────────────────────────────────────────────────────────────

// Largo en cm de un componente "largo" (21CM, "21 cm", 210 mm, metadata.cm).
export const largoEnCm = (component) => {
  if (!component) return 0;
  const fromMeta = Number(component.metadata?.cm);
  if (Number.isFinite(fromMeta) && fromMeta > 0) return fromMeta;
  const text = `${component.codigo || ""} ${component.nombre || ""}`;
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*(mm|cm)?/i);
  if (!match) return 0;
  const value = Number(match[1].replace(",", "."));
  const unit = (match[2] || component.unidad || "cm").toLowerCase();
  return unit === "mm" ? value / 10 : value;
};

// g/cm del tejido base: componente tipo "tejido" cuyo código es el código
// base del renglón (ej. "CHI-10MM"). Usa metadata.g_por_cm o, si no, peso.
export const tejidoGramosPorCm = (item, componentGroups = {}) => {
  const baseCode = String(item?._configurable_base_code || "").trim().toUpperCase();
  if (!baseCode) return 0;
  const tejido = (componentGroups.tejido || []).find((c) => String(c.codigo || "").trim().toUpperCase() === baseCode);
  if (!tejido) return 0;
  const gPorCm = Number(tejido.metadata?.g_por_cm ?? tejido.peso ?? 0);
  return Number.isFinite(gPorCm) && gPorCm > 0 ? gPorCm : 0;
};

const extraGrams = (selections = {}) =>
  Object.entries(selections || {}).reduce((sum, [type, component]) => {
    if (NON_WEIGHT_TYPES.has(type)) return sum;
    const unit = component?.unidad || "g";
    return unit === "g" ? sum + Number(component?.peso || 0) : sum;
  }, 0);

export const configuredWeight = (item, selections = {}, componentGroups = {}) => {
  const extras = extraGrams(selections);
  const gPorCm = tejidoGramosPorCm(item, componentGroups);
  const largoCm = largoEnCm(selections.largo);
  if (gPorCm > 0 && largoCm > 0) return roundUp2(gPorCm * largoCm + extras);
  const baseWeight = Number(item?._configurable_base_weight ?? item?.gramos_por_pieza ?? 0);
  return roundUp2(baseWeight + extras);
};

// ── Aplicar una selección ───────────────────────────────────────────────────
// Devuelve el renglón con la selección aplicada, su descripción y su peso.
// No calcula subtotal: eso lo hace calcItem del editor.
export const applyConfigurableSelection = (item, componentType, componentCode, componentGroups = {}) => {
  const selected = getConfigurableOptions(item, componentType, componentGroups)
    .find((component) => String(component.codigo) === String(componentCode));

  const selections = { ...(item._configurable_selections || {}) };
  if (selected) selections[componentType] = selected;
  else delete selections[componentType];

  if (componentType === "tipo_pieza") {
    delete selections.broche;
    delete selections["diseño_placa"];
    if (selected?.metadata?.fuerza_placa_militar) {
      const placaOptions = (componentGroups.broche || []).filter((b) => b.metadata?.es_placa_militar);
      if (placaOptions.length === 1) selections.broche = placaOptions[0];
    }
  }

  if (componentType === "broche") delete selections["diseño_placa"];

  const next = {
    ...item,
    _configurable_selections: selections,
    producto_descripcion: buildConfiguredDescription(item, selections),
  };

  if (/pendiente de configurar/i.test(String(item.comentarios || ""))) {
    next.comentarios = isConfigurableItemComplete(next) ? "" : "Pendiente de configurar componentes";
  }

  const sourceProduct = componentType === "tipo_pieza" ? selected?.product : null;
  if (sourceProduct) {
    next.producto_foto_url = sourceProduct.fotoUrl || item.producto_foto_url;
    next.producto_metal = sourceProduct.metal || item.producto_metal;
    next.producto_kilataje = sourceProduct.kilataje || item.producto_kilataje;
    next.producto_linea = sourceProduct.linea || item.producto_linea;
    next._configurable_variant_code = sourceProduct.codigo;
    next._configurable_base_weight = Number(sourceProduct.pesoPromedio || item._configurable_base_weight || item.gramos_por_pieza || 0);
  }

  return {
    ...next,
    gramos_por_pieza: configuredWeight(next, selections, componentGroups),
    _gt_manual: null,
  };
};
