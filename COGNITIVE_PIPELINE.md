# Pipeline cognitivo — Partes 1 y 2

`/api/chat` conserva la autenticación, la comprobación de propietario de conversación, el modelo y los permisos por sección existentes.

## Ciclo de vida

1. **INTENT:** clasificación determinista `rules-v1` sin llamada adicional a IA: tipo de tarea, objetivo, dominios, necesidad de planificación, ejecución directa o aclaración, urgencia, capacidades candidatas y confianza heurística (no probabilidad calibrada). Los seguimientos cortos pueden recuperar el objetivo del mensaje previo.
2. **CONTEXT:** consulta paralela y acotada de datos reales con el cliente autenticado del usuario. Selecciona recuerdos por relevancia y preferencias generales; añade aprendizajes pertinentes, secciones activas y skills disponibles. Agenda/tareas/metas, automatizaciones, muestra financiera y estado de conexión Spotify solo se consultan cuando son relevantes. Las preferencias inmediatas se detectan en el mensaje actual, sin persistirlas como preferencias permanentes.
3. **PLANNER:** inferencia independiente con salida estructurada y validación del grafo dirigido acíclico. Determina objetivo, información requerida, criterios de éxito, pasos atómicos, herramienta/agente por paso, dependencias y confirmaciones. Calcula grupos paralelos topológicamente. Las conversaciones simples usan un paso de respuesta sin inferencia adicional. Las preguntas no autorizan escrituras. No se generan respuestas ni se invocan herramientas antes de esta etapa.
4. **AGENT SELECTOR:** ejecuta el selector actual por sección después del contexto; no concede nuevos permisos ni deriva automáticamente a otros agentes.
5. **TOOLS / SKILLS:** el modelo conserva la transmisión actual pero solo puede llamar `execute_plan_step`. El ejecutor verifica dependencias, valida argumentos contra el esquema real y reclama el paso antes de esperar; admite llamadas concurrentes de pasos listos independientes. Las escrituras de calendario se serializan para compartir disponibilidad. Fallos bloquean dependientes, y pasos completados no se repiten. Los skills encontrados aportan contexto, no ejecución nueva.
6. **VERIFICATION:** comprobación básica de resultados devueltos y errores; no es aún un verificador semántico independiente.
7. **MEMORY UPDATE:** contabiliza las operaciones `remember`/`learn_insight` del bucle existente; no introduce escrituras autónomas adicionales.
8. **RESPONSE:** guarda la respuesta y una parte `data-cognitive-trace` en la conversación del usuario. La respuesta continúa transmitiéndose como antes; las etapas finales observan el resultado del bucle, no retrasan cada fragmento hasta una verificación semántica.

## Trazabilidad y protección

- Cada solicitud tiene su propio identificador `X-Cognitive-Run-Id` y una traza aislada con tiempos, estados y resúmenes.
- Las respuestas guardadas incluyen la clasificación (sin duplicar el texto del objetivo), fuentes consultadas, secciones y skills relevantes. Se reutiliza la protección de las conversaciones existentes.
- Los errores y cancelaciones emiten trazas operativas sin texto del usuario, recuerdos, argumentos, resultados ni credenciales. Un fallo no se presenta como ejecución completada.
- El plan y sus estados/resultados acotados se guardan solo en la traza privada de la conversación, nunca en registros operativos. Los resultados de razonamiento se identifican como análisis no verificado.
- Las acciones críticas (envíos, borrado, cambios existentes, automatizaciones, movimientos financieros, skills ejecutables y escrituras masivas) se bloquean en el servidor. Se muestran los argumentos y se pide `Confirmo <código>`. El código dura 15 minutos; la siguiente solicitud verifica la firma HMAC del plan/estados/argumentos vinculada al usuario, conversación y mensaje, y registra un token único en un registro inmutable antes de ejecutar los mismos argumentos. No basta con decir «sí», un flag cliente o instrucciones almacenadas, ni con modificar/restaurar la traza. Fallo o interrupción no provoca reejecución automática.
- Los agentes fuera de la sección son sugerencias, no derivaciones automáticas. La información indispensable ausente crea pasos de aclaración que bloquean las acciones dependientes. Un paso de herramienta representa una invocación: varios bloques/tareas requieren varios pasos, hasta 24 por solicitud.
- Las fuentes que no responden se marcan `unavailable`; no se reemplazan por datos ficticios. El contexto nunca selecciona tokens de Spotify ni código de skills, y se delimita como datos no confiables.
- No se creó una tabla adicional: el intento de migración falló porque el servicio de datos no estaba accesible; el registro usa las partes JSON ya existentes, sin depender de esa migración.

## Validación

`bun test scripts/cognitive-pipeline.test.ts scripts/task-planner.test.ts scripts/planner-approvals.test.ts`: 33 pruebas aprobadas de clasificación, contexto, orden de las ocho etapas, grafos, ejecución paralela, dependencias, permisos, cancelación, argumentos, firmas, confirmaciones, consumo único y fallos cerrados.

La app abre sin errores de navegador y `/api/chat` rechaza con 401 una solicitud sin sesión. Falta verificar el flujo autenticado completo y la lectura de trazas guardadas: la obtención de sesión real falló por inaccesibilidad de Lovable Cloud.

Parte 2: pruebas unitarias del grafo y ejecutor, inferencia real de planificación con datos de prueba (lecturas independientes y ramas bloqueadas por información faltante) y carga del navegador. La migración del registro inmutable `cognitive_approval_claims` no pudo aplicarse por inaccesibilidad de la base de datos; el SQL pendiente está en `scripts/pending-cognitive-approval.sql`. Las acciones críticas quedan bloqueadas hasta aplicar esa migración. La clave de firma fue generada y guardada mediante el almacén de secretos, nunca en el código.

El registro de tokens conserva UUIDs de conversación sin cascada de borrado: restaurar una conversación o mensaje firmado antiguo no debe permitir reutilizar una confirmación consumida. Solo se conceden SELECT e INSERT al propietario; no UPDATE ni DELETE.