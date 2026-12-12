# Auditoría técnica: error "Esta página no se cargó" en NOVA REAL

## Resumen ejecutivo

- No hay evidencia de que NOVA "solo necesite más tiempo de carga". Esa explicación no está demostrada.
- El mensaje viene de la pantalla de error global de la app (texto en inglés: "This page didn't load / Something went wrong on our end"). La app no tiene ese texto en español. Si el usuario lo ve en español, la página estaba traducida por el navegador o la ventana de Lovable. Esto no se puede confirmar desde aquí.
- La traducción automática del navegador modifica la página por debajo de React. Es una causa conocida de cierres al cambiar contenido condicional, que coincide con "al cambiar de sección o usar una función". Es la hipótesis más fuerte, pero aún no está demostrada.
- Las secciones de NOVA y NEVIRA no son páginas distintas, sino cambios de estado dentro de una misma página. Cualquier fallo de una sección derriba la app entera porque solo existe la pantalla de error global.
- En la app publicada casi no hay tráfico registrado. Lo más probable es que los incidentes ocurran en la vista previa del editor, que no guarda errores consultables.

## Evidencia observada (registros reales)

- Errores de navegador publicados, del 2026-11-28 al 2026-12-12: 1 solo evento. Error de hidratación de React #418 en "/", 2026-12-10 04:41:22 UTC, no controlado. No se registró el error de la pantalla global.
- Tráfico publicado en 7 días: 8 páginas vistas (4 en "/", 4 en "/nova"). Muestra insuficiente.
- Métricas web publicadas en 7 días, solo 4 lecturas: INP p75 ≈ 2,0 s (3 de 4 malas), FCP p75 ≈ 3,2 s, LCP p75 ≈ 3,3 s, CLS 0,03. Indica un hilo principal cargado, no un fallo.
- Registros del servidor: sin errores en la última hora consultable. La auditoría anterior registró 0 respuestas 5xx entre el 4 y el 11 de diciembre.
- Consola y errores de la vista previa: no hay archivos disponibles en esta sesión.
- Datos guardados (solo lectura): las 7 secciones personalizadas activas tienen una estructura válida. Los resultados de herramientas guardados en el chat usan textos donde la interfaz espera texto. No hay datos corruptos que expliquen un cierre hoy.

## Hallazgos priorizados

| P | Hallazgo | Evidencia | Impacto | Confianza | Verificación segura | Corrección |
|---|---|---|---|---|---|---|
| P1 | Un solo límite de error para toda la app | `__root.tsx:39-72,129`; `nova.tsx:41,158-170`; `nevira.tsx:46,212-225` (secciones = `useState`) | Cualquier fallo de una sección o del 3D reemplaza toda la pantalla | Alta (estático) | Leer el código | Límites de error por sección y por escena 3D |
| P1 | La pantalla de error no deja rastro | `__root.tsx:40` solo `console.error`; no llama `reportLovableError`; 0 eventos de esa pantalla en `runtime_errors` | No se puede saber la causa real | Alta | Consulta de `runtime_errors` | Reportar el error sanitizado desde la pantalla global |
| P1 | Traducción automática probable | Texto citado en español ≠ texto de la app (inglés); `<html lang="en">` con contenido en español (`__root.tsx:134`) | Errores DOM (`removeChild`/`insertBefore`) al cambiar secciones | Media (hipótesis) | Preguntar si Chrome traduce la página; reproducir localmente con traducción activada | `lang="es"` y `translate="no"` en áreas dinámicas |
| P2 | Esfera 3D siempre activa | `nova.tsx:148-157` la mantiene montada con opacidad 0; `NovaSphere.tsx:259-298` (Bloom, 5000 estrellas, 2200 partículas, dpr hasta 2); sin `frameloop` ni pausa en segundo plano | Explica el INP de unos 2 s y los avisos de GPU anteriores; en equipos débiles puede perder el contexto WebGL | Media | Perfil de rendimiento local en `/nova` con una sección abierta | Pausar o desmontar la escena cuando está oculta |
| P2 | Tormenta de recargas en eventos de sesión | `__root.tsx:161-166` invalida todo el router y todas las consultas en cualquier evento de autenticación (incluida la renovación del token) | Ráfagas de peticiones en paralelo, parpadeos y una posible carrera durante la navegación | Media | Contar peticiones al renovar la sesión en local | Invalidar solo en inicio y cierre de sesión |
| P2 | Promesas sin control | `LiquidChatBar.tsx:30-53` (`getSession` fuera de `try`, sin `catch`); `use-auth.ts:11` sin `catch`; `nova.$threadId.tsx` navega cuando hay error | Rechazos no controlados; normalmente no derriban React | Media | Simular fallo de red en local | Añadir `catch` y avisos |
| P2 | Validación ausente al leer secciones | `sections.functions.ts:19-30` devuelve `layout` sin validar; `DynamicSection.tsx:260` usa `layout.blocks.map` | Un dato mal formado derribaría la app; hoy los datos son válidos | Baja (riesgo latente) | Consulta ya hecha: 0 mal formados | Validar con `LayoutSchema.safeParse` al leer |
| P3 | Error de hidratación #418 en "/" | 1 evento real | Recuperable; probablemente no es la pantalla de error | Baja | Reproducir "/" publicado con la consola abierta | Investigar el texto que no coincide |
| P3 | Sondeo cada 30 s | `use-automations-runner` llama a `list()` cada 30 s | Carga menor | Alta | — | Aumentar el intervalo o usar la caché |
| P3 | Fuente única de Google con 5 familias | `__root.tsx:96-98` | Retrasa FCP/LCP | Media | Panel de red | Reducir familias |

Descartado o sin evidencia: caída del servidor, chunks que fallan (en la auditoría anterior cargaron 18/18), dependencias circulares (no analizadas con herramienta; sin indicios), estados de carga infinitos (los `useQuery` terminan en error).

## Evaluación por área

- Lentitud de carga: FCP y LCP de unos 3 s con 4 lecturas. Es lento, pero no produce la pantalla de error. El enrutador no tiene tiempos de espera que conviertan la lentitud en error.
- Recursos excesivos: la esfera 3D con posprocesado se ejecuta siempre, incluso oculta. Es la carga principal del hilo y de la GPU. Por sí sola no lanza excepciones de React, salvo que se pierda el contexto WebGL.
- Errores de ejecución: sin registro real del fallo. Puntos estáticos de riesgo: falta de límites locales, traducción del DOM y datos sin validar.
- Backend y red: sin 5xx. Cada fallo de función de servidor se muestra como aviso, no como cierre. Riesgo de ráfagas por invalidación global.
- Vista previa frente a publicado: la vista previa corre en modo desarrollo (errores más ruidosos y recarga en caliente) y no guarda telemetría consultable. La publicada sí la guarda, pero apenas tiene tráfico.

## Mediciones que faltan

1. Confirmar con el usuario: ¿aparece en la vista previa, en la app publicada o en ambas? ¿Su navegador traduce la página?
2. Cuando ocurra, el error real de la consola (nombre y mensaje), la sección y la hora UTC.
3. Que la pantalla global reporte errores sanitizados (solo nombre, mensaje recortado y ruta) a la telemetría ya existente.
4. Un perfil de rendimiento local de `/nova` con una sección abierta durante 60 s.

Pruebas seguras de ejecutar: `scripts/*.test.ts` (unitarias simuladas). Prohibido: `scripts/e2e-assistant.mjs`, porque envía WhatsApp, genera imágenes y usa Spotify.

## Plan por etapas (sin implementar hasta aprobación)

1. Diagnóstico: preguntar por la traducción y el entorno; añadir el reporte sanitizado en la pantalla de error global; esperar a que ocurran incidentes reales.
2. Contención: límites de error por sección y por escena 3D, con un mensaje local para que el resto de la app siga usable.
3. Causa probable: `lang="es"` y protección frente a traducción; validar `layout` al leerlo; añadir `catch` en adjuntos y sesión.
4. Rendimiento: pausar o desmontar la esfera cuando está oculta o la pestaña no está visible; invalidar solo en inicio y cierre de sesión.
5. Verificar con navegación local, pruebas unitarias seguras y una nueva lectura de `runtime_errors` tras publicar.

## Conclusión

No hay evidencia que atribuya el fallo a que NOVA necesite más tiempo de carga. La lentitud medida es real pero leve en muestra, y no genera esta pantalla. La causa más probable es una excepción de render en el cliente. Ningún límite local la contiene, y la traducción del navegador es la principal sospecha. Sigue sin demostrarse hasta capturar el error real.
