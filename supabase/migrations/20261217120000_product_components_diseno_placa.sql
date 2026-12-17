-- ============================================================
-- Permitir componentes tipo 'diseño_placa' en product_components.
--
-- El configurador ya usa 'diseño_placa' (esclava placa en medio y
-- esclava placa militar), pero el CHECK original no lo incluía, así que
-- esos diseños solo existían en el respaldo escrito en el código.
--
-- Solo cambia el CHECK. No borra ni modifica filas.
-- PENDIENTE: revisar y correr manualmente en Supabase.
-- ============================================================

alter table public.product_components
  drop constraint if exists product_components_tipo_check;

alter table public.product_components
  add constraint product_components_tipo_check check (tipo in (
    'tejido',
    'tipo_pieza',
    'broche',
    'ancho_cadena',
    'ancho_placa',
    'diseño_placa',
    'largo',
    'terminado',
    'piedra',
    'accesorio',
    'otro'
  ));
