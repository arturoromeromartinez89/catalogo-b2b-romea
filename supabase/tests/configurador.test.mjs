// Test del motor del configurador (corre el código REAL de
// src/configurator/configuratorEngine.js, sin React ni Supabase).
//
// Correr:  node supabase/tests/configurador.test.mjs
import assert from "node:assert/strict";
import {
  applyConfigurableSelection,
  configuredWeight,
  getConfigurableOptions,
  isConfigurableItemComplete,
  largoEnCm,
} from "../../src/configurator/configuratorEngine.js";

const componentGroups = {
  tejido: [{ codigo: "CHI-10MM", nombre: "Chino 10 mm", tipo: "tejido", peso: 2.19, unidad: "g", metadata: {} }],
  broche: [
    { codigo: "BROCHE-CAJA", nombre: "Broche de caja", tipo: "broche", peso: 0.25, unidad: "g", metadata: { es_placa_militar: false } },
    { codigo: "PLACA-MILITAR", nombre: "Placa Militar", tipo: "broche", peso: 2, unidad: "g", metadata: { es_placa_militar: true } },
  ],
  "diseño_placa": [{ codigo: "PLACA-GRECA", nombre: "Con greca", tipo: "diseño_placa", peso: 0, unidad: "pza", metadata: {} }],
  largo: [
    { codigo: "20CM", nombre: "20 cm", tipo: "largo", peso: 0, unidad: "cm", metadata: {} },
    { codigo: "60CM", nombre: "60 cm", tipo: "largo", peso: 0, unidad: "cm", metadata: {} },
  ],
  terminado: [{ codigo: "LISO", nombre: "Liso", tipo: "terminado", peso: 0, unidad: "pza", metadata: {} }],
};

const baseItem = (baseCode = "CHI-10MM") => ({
  producto_codigo: `CFG-001-${baseCode}`,
  producto_descripcion: "Chino 10MM",
  producto_foto_url: "base.jpg",
  piezas: 1,
  gramos_por_pieza: 40,
  comentarios: "Pendiente de configurar tipo de pieza",
  _configurable_group: true,
  _configurable_base_code: baseCode,
  _configurable_title: "Chino 10MM",
  _configurable_base_description: "Chino 10MM",
  _configurable_base_weight: 40,
  _configurable_selections: {},
  _configurable_variants: [
    { code: "CHN", label: "Cadena", product: { codigo: "001-CHI-CHN-10MM", pesoPromedio: 130, fotoUrl: "cadena.jpg" } },
    { code: "BRC", label: "Pulso", product: { codigo: "001-CHI-BRC-10MM", pesoPromedio: 44, fotoUrl: "pulso.jpg" } },
  ],
});

const pick = (item, ...steps) => steps.reduce((acc, [type, code]) => applyConfigurableSelection(acc, type, code, componentGroups), item);

// 1) Largos en cm
assert.equal(largoEnCm({ codigo: "21CM", nombre: "21 cm", unidad: "cm" }), 21);
assert.equal(largoEnCm({ codigo: "L210", nombre: "210 mm", unidad: "mm" }), 21);
assert.equal(largoEnCm({ codigo: "X", nombre: "Especial", metadata: { cm: 19.5 } }), 19.5);

// 2) El tipo de pieza toma peso y foto de su variante (antes no lo hacía)
let item = pick(baseItem(), ["tipo_pieza", "PULSO"]);
assert.equal(item._configurable_variant_code, "001-CHI-BRC-10MM");
assert.equal(item._configurable_base_weight, 44);
assert.equal(item.producto_foto_url, "pulso.jpg");

// 3) El peso cambia con el largo: g/cm × largo + broche
item = pick(item, ["broche", "BROCHE-CAJA"], ["largo", "20CM"], ["terminado", "LISO"]);
assert.equal(item.gramos_por_pieza, 44.05); // 2.19 × 20 + 0.25 = 44.05
item = pick(item, ["largo", "60CM"]);
assert.equal(item.gramos_por_pieza, 131.65); // 2.19 × 60 + 0.25
assert.equal(isConfigurableItemComplete(item), true);
assert.equal(item.comentarios, "");

// La pulsera de 20 cm pesa 1/3 de la cadena de 60 cm (sin contar broche)
assert.equal(Math.round((44.05 - 0.25) * 3 * 100) / 100, Math.round((131.65 - 0.25) * 100) / 100);

// 4) Sin g/cm registrado se usa el peso del SKU + componentes (como antes)
const sinTejido = pick(baseItem("FIG-6MM"), ["tipo_pieza", "PULSO"], ["broche", "BROCHE-CAJA"], ["largo", "20CM"]);
assert.equal(sinTejido.gramos_por_pieza, 44.25);
assert.equal(configuredWeight(baseItem("FIG-6MM"), {}, componentGroups), 40);

// 5) Esclava militar: solo placas militares y pide diseño de placa
let esclava = pick(baseItem(), ["tipo_pieza", "ESCLAVA-MILITAR"]);
assert.equal(esclava._configurable_selections.broche.codigo, "PLACA-MILITAR"); // única opción, se elige sola
assert.deepEqual(getConfigurableOptions(esclava, "broche", componentGroups).map((c) => c.codigo), ["PLACA-MILITAR"]);
esclava = pick(esclava, ["largo", "20CM"], ["terminado", "LISO"]);
assert.equal(isConfigurableItemComplete(esclava), false); // falta diseño de placa
esclava = pick(esclava, ["diseño_placa", "PLACA-GRECA"]);
assert.equal(isConfigurableItemComplete(esclava), true);
assert.equal(esclava.gramos_por_pieza, 45.8); // 2.19 × 20 + 2

// 6) Cadena no muestra placas ni diseño de placa
const cadena = pick(baseItem(), ["tipo_pieza", "CADENA"]);
assert.deepEqual(getConfigurableOptions(cadena, "broche", componentGroups).map((c) => c.codigo), ["BROCHE-CAJA"]);
assert.deepEqual(getConfigurableOptions(cadena, "diseño_placa", componentGroups), []);

// 7) Cambiar tipo de pieza limpia broche y diseño
const cambiado = pick(esclava, ["tipo_pieza", "PULSO"]);
assert.equal(cambiado._configurable_selections.broche, undefined);
assert.equal(cambiado._configurable_selections["diseño_placa"], undefined);

console.log("configurador: todas las pruebas pasaron");
