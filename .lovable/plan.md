# Auditoría: `removeChild` en NOVA > Música y NOVA > Ajustes

Solo lectura. No se modificó ningún archivo de la app, ni base de datos, ni se publicó nada. Commit inspeccionado: `e165435` (árbol limpio). La app publicada sigue en una versión anterior: el cambio de idioma del documento a español todavía no está publicado.

## Conclusión

La causa raíz más probable es la combinación de dos cosas:

1. Algo externo a React (traducción automática del navegador o una extensión) envuelve los nodos de texto de la página en etiquetas `<font>`.
2. Tres indicadores de carga, que solo existen en Música y Ajustes, se sustituyen "en el mismo contenedor" y obligan a React a retirar un nodo de texto suelto. Si ese texto fue envuelto, React ya no lo encuentra y lanza exactamente `NotFoundError: Failed to execute 'removeChild' on 'Node'`.

El punto 2 está confirmado en el código y reproducido en un navegador real con una página de prueba aislada. El punto 1 lo confirmó el usuario: el error desapareció al desactivar la traducción automática. Es un dato informado por el usuario, no observado por mí en su equipo.

`SectionErrorBoundary` no causa el error: lo captura. Sin él, el mismo fallo derribaba toda la página.

## 1. Hallazgos confirmados

| # | Hallazgo | Evidencia |
|---|---|---|
| C1 | No hay manipulación directa del DOM en el camino de Música ni Ajustes. Sin `createPortal`, `AnimatePresence`, framer-motion, react-transition-group, `innerHTML` ni `replaceChild`. | Búsqueda en `src/`: solo `personalization.ts:172` (añade un `<style>` al `<head>`), `module-data.ts:90-92` (enlace de descarga al pulsar) y `ai-elements/shimmer.tsx` (no se usa en estas secciones). |
| C2 | No se monta ningún diálogo, popover ni tooltip de Radix al entrar. El único portal es el menú móvil (`nova.tsx:106-112`) y el `Toaster` global. | `nova.tsx`, `ModuleSections.tsx:132-179, 221-234` |
| C3 | El contenedor común (`smart-room`, `AmbientParticles`, `RoomHeader`, `Icon3D`) lo usan también Conversación, Imágenes, Documentos, Memoria y WhatsApp, que no fallan. No es el responsable. | `ModuleSections.tsx:134, 223, 275, 382, 426, 468, 511, 593` |
| C4 | Música: `SpotifyConnectButton` muestra `<div>icono + "Verificando Spotify…"</div>` y, al terminar, devuelve otro `<div>` en la misma posición. React reutiliza el `<div>` y retira el texto suelto. | `SpotifyConnectButton.tsx:74-80` → `82-95` |
| C5 | Música: `MusicPlayerWidget` hace lo mismo con `"Conectando con Spotify…"` cuando Spotify no está conectado. | `MusicPlayerWidget.tsx:114` → `116-122` |
| C6 | Ajustes: `StatsDashboard` hace lo mismo con `"Calculando estadísticas…"`. | `StatsDashboard.tsx:122-128` → `147-148` |
| C7 | En Ajustes el indicador aparece en cada montaje, también al reintentar: `useAuth` empieza sin usuario, así que la consulta arranca desactivada y sin datos. Eso explica que "Reintentar" repita el error. | `use-auth.ts:6-15`, `stats-data.ts:110-118` |
| C8 | Las secciones que no fallan usan `<LoadingRow />` como componente aparte; React retira el elemento entero, operación que sigue siendo válida aunque el texto haya sido envuelto. | `ModuleSections.tsx:370-376, 402, 436, 473, 542, 622` |
| C9 | El documento principal ya declara `lang="es"` en el repositorio (commit `e165435`), pero la versión publicada aún sirve `lang="en"` con contenido en español, lo que invita al navegador a traducir. La página de error del servidor conserva `lang="en"` porque su texto es inglés. | `__root.tsx:134`, `error-page.ts:3` |
| C10 | Reproducción aislada en Chromium, con React 19 del proyecto y el `SectionErrorBoundary` real: sin envoltura de texto no hay error; con envoltura, el patrón de C4–C6 produce el mismo mensaje, el log `[section-error]` con `scope: nova:musica`, el shell sigue montado y "Reintentar" falla otra vez; el patrón de C8 no falla. | Página de prueba temporal fuera del proyecto |

## 2. Hipótesis por probabilidad

1. **Confirmada por el usuario — traducción automática del navegador.** El error desaparece al desactivarla. Además, en informes anteriores el usuario citó "Esta página no se cargó. Se produjo un error por nuestra parte", texto que en el código solo existe en inglés (`__root.tsx:48-52`). Ver ese texto en español implica un traductor activo.
2. **Media — una extensión que reescribe texto** (correctores, lectores, modos oscuros, gestores de contraseñas). Mismo mecanismo, distinto origen.
3. **Baja — error propio de React o de hidratación.** `/nova` se renderiza en cliente tras iniciar sesión y la reproducción sin envoltura no falla.
4. **Descartado por inspección — boundary, esfera 3D, transiciones CSS, Radix.** No tocan los nodos implicados.

## 3. Datos que faltan

- Si tras publicar el cambio de idioma el navegador deja de traducir por sí solo.
- Si alguna extensión, además del traductor, envuelve textos. En la consola, sobre la sección que falla:
  - `document.documentElement.className` (un traductor de Chrome añade `translated-ltr`)
  - `document.querySelectorAll('font').length` (mayor que 0 si hay envoltura)
  - `document.documentElement.lang`
- Si el fallo desaparece en una ventana de incógnito sin extensiones y con la traducción desactivada.
- Estado de Spotify del usuario (conectado o no), para saber si en Música dispara C4, C5 o ambos.
- El stack minificado no identifica el componente; un build con mapas de origen no es necesario si lo anterior se confirma.

## 4. Pruebas mínimas para aislar

1. Abrir Música con la traducción desactivada para el sitio y sin extensiones: no debe fallar.
2. Activar la traducción y volver a entrar: debe fallar.
3. Entrar a Conversación o Imágenes con la traducción activa: no debe fallar (confirma C8).

Prueba automatizada: no existe ninguna que cubra esto. `scripts/section-error-boundary.test.tsx` solo prueba errores lanzados en render. La prueba viable es un script de navegador que envuelva los textos en `<font>` antes del cambio de estado y compruebe que no aparece `section-error`; en happy-dom hay que verificar primero que `removeChild` lance como un navegador real.

## 5. Corrección recomendada (pendiente de aprobación)

Alcance mínimo, solo presentación:

1. En los tres indicadores (C4, C5, C6), meter el texto dentro de un `<span>` y dar una `key` distinta al estado de carga y al estado cargado, para que React retire elementos completos y nunca un texto suelto.
2. Ya hecho en el repositorio y pendiente de publicar: `lang="es"` en `__root.tsx`. `error-page.ts` se deja en inglés.
3. Añadir la prueba de navegador del punto 4.

Riesgos:

- El paso 1 no cambia el aspecto ni la lógica de Spotify, estadísticas o ajustes.
- El paso 2 no impide que un usuario fuerce la traducción a otro idioma; por eso el paso 1 es el arreglo de fondo y el 2 solo reduce el disparador.
- Quedan otros textos sueltos condicionales en la app que no se ejecutan al entrar (por ejemplo dentro de botones). Con un traductor activo pueden mostrar texto desactualizado, pero no se ha demostrado que lancen error; revisarlos sería una fase aparte.
- No se recomienda marcar toda la app como no traducible sin decisión del usuario, porque quita la traducción a quien la necesite.

## Detalles técnicos

- Mecanismo: React conserva referencias a los nodos de texto que creó. Un traductor sustituye `texto` por `<font><font>texto</font></font>`. Cuando el `<div>` padre se reutiliza y sus hijos cambian, React llama `padre.removeChild(nodoTexto)`; el nodo ya no es hijo directo y el navegador lanza `NotFoundError`. Si en cambio se retira el elemento padre entero, la llamada es válida.
- Reintento: `SectionErrorBoundary.retry` remonta el subárbol (`SectionErrorBoundary.tsx:80-83, 117`); el remontaje vuelve a mostrar el indicador, el traductor vuelve a envolverlo y el cambio de estado vuelve a fallar.
- `DjPanel`, `AjustesPanel`, `CustomWidgets` y `useLivePerf` solo actualizan el valor de textos existentes o montan elementos completos al entrar; no retiran textos sueltos en el montaje inicial.
