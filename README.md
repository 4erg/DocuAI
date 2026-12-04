# DocuAI — Analizador inteligente de documentos

Aplicación web de una sola página que recibe un documento, extrae su contenido en el servidor y usa la API de OpenAI (Responses API) para generar:

- resumen general y resumen ejecutivo,
- puntos clave, hallazgos (diferenciando hechos de interpretaciones) e insights,
- indicadores y gráficos interactivos (barras, líneas, área y circular) cuando el documento tiene datos,
- conclusiones y limitaciones del análisis.

Los resultados se pueden copiar, descargar en Markdown o JSON e imprimir o guardar como PDF.

## Stack

Next.js 16 (App Router, Route Handlers, salida `standalone`) · React 19 · TypeScript · Tailwind CSS 4 · shadcn/ui · Lucide · Recharts 3 · SDK oficial de OpenAI · Zod 4 · unpdf (pdf.js) · Mammoth · SheetJS · Vitest · Node.js 22 · Docker.

No hay base de datos ni servicios externos aparte de OpenAI.

## Requisitos

- Node.js 22 o superior y npm 10 o superior (solo para desarrollo local).
- Docker con Compose v2.24 o superior (para despliegue).
- Una API Key de OpenAI con acceso al modelo configurado.

## Instalación local

```bash
cd docuai
npm ci
cp .env.example .env      # completar valores
npm run dev               # http://localhost:3000
```

Para trabajar **sin consumir saldo**, usa `MOCK_AI=true` en `.env` (ver [Modo simulado](#modo-simulado)).

## Scripts

| Comando | Descripción |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compilación de producción (`.next/standalone`) |
| `npm start` | Ejecuta el build con `next start` |
| `npm test` | Pruebas (Vitest). Nunca llaman a la API real |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript sin emitir |
| `npm run samples` | Regenera los archivos de ejemplo en `samples/` |

## Variables de entorno

| Variable | Valor por defecto | Descripción |
|---|---|---|
| `OPENAI_API_KEY` | — | **Obligatoria** salvo en modo simulado. Solo se usa en el servidor |
| `OPENAI_MODEL` | `gpt-4.1-mini` | Modelo compatible con Responses API y Structured Outputs |
| `OPENAI_TIMEOUT_SECONDS` | `90` | Tiempo máximo de espera de OpenAI (se hace 1 reintento) |
| `MAX_FILE_SIZE_MB` | `20` | Tamaño máximo de archivo |
| `MAX_INPUT_TOKENS` | `30000` | Presupuesto de entrada (estimado) por análisis |
| `MAX_OUTPUT_TOKENS` | `4000` | Límite de salida del modelo |
| `ENABLE_PDF_VISION_FALLBACK` | `false` | Lectura visual de PDF escaneados |
| `PDF_VISION_MAX_PAGES` / `PDF_VISION_MAX_SIZE_MB` | `10` / `10` | Límites de coste de la lectura visual |
| `MOCK_AI` | `false` | Modo simulado sin IA |
| `APP_PASSWORD` | vacío | Si se define, se pide contraseña para usar la app |
| `SESSION_SECRET` | aleatorio por arranque | Firma de la cookie de sesión. Definirlo para que las sesiones sobrevivan reinicios |
| `SESSION_HOURS` | `12` | Duración de la sesión |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_MINUTES` | `20` / `60` | Análisis permitidos por IP y ventana |
| `MAX_DAILY_ANALYSES` | `200` | Límite global diario de llamadas a OpenAI (`0` = sin límite) |
| `MAX_CONCURRENT_ANALYSES` | `3` | Análisis simultáneos |
| `RESULT_CACHE_MINUTES` | `15` | Caché en memoria por contenido idéntico (`0` = desactivada) |
| `TRUST_PROXY` | `true` | Usa `X-Forwarded-For` para identificar al cliente |
| `MAX_PDF_PAGES`, `MAX_ROWS_PER_SHEET`, `MAX_SHEETS`, `MAX_SLIDES`, `MAX_UNCOMPRESSED_MB`, `MAX_ZIP_ENTRIES` | 300, 50000, 20, 200, 150, 5000 | Límites de extracción |
| `HOST_PORT` | `3000` | Puerto publicado por `docker compose` |

## Configuración de OpenAI

1. Coloca la API Key en `OPENAI_API_KEY` (archivo `.env`, nunca en el código ni en Git).
2. Define `OPENAI_MODEL`. El modelo debe admitir la **Responses API** con `text.format` de tipo `json_schema` estricto (por ejemplo, la familia `gpt-4.1` o modelos posteriores). Para la lectura visual de PDF también debe admitir archivos PDF como entrada.
3. Deja `MOCK_AI=false` y reinicia la aplicación.
4. Haz **una** prueba real con un archivo pequeño (por ejemplo `samples/acta-reunion.txt`).

Cada análisis hace **una sola llamada** a OpenAI con `store: false`, así OpenAI no conserva la respuesta para recuperarla después. Las respuestas se validan con Zod. Si el modelo configurado no existe o no admite salidas estructuradas, la interfaz muestra un error claro.

## Modo simulado

Con `MOCK_AI=true` la aplicación no llama a OpenAI ni requiere API Key. El servidor genera un análisis determinista con el texto extraído y las estadísticas calculadas realmente, así que se prueban el flujo completo, los gráficos y las exportaciones. La interfaz lo indica con un aviso «Modo simulado activo» y la etiqueta «Simulado». **Está desactivado por defecto** y debe quedar en `false` en producción.

## Formatos y límites de procesamiento

| Formato | Extracción |
|---|---|
| PDF | Texto por página («Página N») con pdf.js (unpdf). Detecta PDF escaneados o protegidos con contraseña |
| Word `.docx` | Texto con títulos, listas y tablas (Mammoth). Las tablas numéricas generan estadísticas |
| Excel `.xlsx` / `.xls` | Hojas, encabezados, valores numéricos, fechas, formatos de porcentaje y moneda (SheetJS). Las fórmulas no se evalúan: se usa el último valor guardado |
| PowerPoint `.pptx` | Títulos, textos, tablas y notas del orador en el orden real de las diapositivas |
| CSV | Delimitador automático (`,` `;` tab `|`), comillas, UTF-8 o Windows-1252 |
| TXT | UTF-8, UTF-16 o Windows-1252 |

Las estadísticas (sumas, promedios, medianas, desviación, variación, valores atípicos y agregaciones por mes o categoría) **se calculan en el servidor**. La IA recibe esos resultados y una muestra de filas, no las tablas completas. Los gráficos solo usan datasets calculados en el servidor o cifras que aparecen literalmente en el documento. Los gráficos con cifras que no se pueden verificar se descartan, y los indicadores sin verificar se marcan como «Verificar».

Si el documento supera `MAX_INPUT_TOKENS`, el presupuesto se reparte entre todas las secciones para cubrir el documento completo, y la sección de limitaciones lo indica.

## Despliegue con Docker (DCM)

```bash
cd docuai
cp .env.example .env    # completar OPENAI_API_KEY, APP_PASSWORD, SESSION_SECRET
docker compose up -d --build
docker compose ps       # estado "healthy"
curl http://localhost:3000/api/health
```

- Imagen multi-stage `node:22-alpine` con salida standalone, usuario no root (`nextjs`, UID 1001), puerto interno 3000 y escucha en `0.0.0.0`.
- `HEALTHCHECK` contra `GET /api/health`.
- Compose: sistema de archivos de solo lectura, `no-new-privileges`, `cap_drop: ALL`, límite de 1 GB de memoria y rotación de logs.
- El build no necesita internet más allá del registro npm: SheetJS se incluye en `vendor/`.

### Detrás del proxy inverso de DCM

- El proxy termina HTTPS y reenvía al contenedor por HTTP en el puerto 3000.
- El proxy debe enviar `X-Forwarded-For` y `X-Forwarded-Proto`. Con `X-Forwarded-Proto: https` la cookie de sesión se marca como `Secure`.
- Ajusta el límite de tamaño del cuerpo del proxy a **≥ 21 MB** (por ejemplo `client_max_body_size 25m` en Nginx); muchos proxies usan 1 MB por defecto.
- Desactiva el buffering de respuesta para `/api/analyze` (la app envía `X-Accel-Buffering: no`) y usa un timeout de lectura de **≥ 180 s**.
- No se necesita sticky session si hay una sola réplica (ver limitaciones).

## Seguridad

- La API Key solo existe en el servidor. No hay variables `NEXT_PUBLIC_*` con secretos y la página solo recibe valores públicos.
- Se valida la extensión **y** la firma real del archivo (PDF, ZIP/OOXML con su parte principal, OLE para `.xls`, texto sin bytes binarios).
- Protección contra ZIP bombs: se revisan el directorio central (tamaño total, entradas, ratio) y la descompresión tiene un límite real de bytes.
- Hay límites de páginas, hojas, filas, diapositivas y caracteres.
- Prompt injection: el documento se entrega como `<documento_no_confiable>`, se neutralizan los intentos de cerrar el delimitador y el prompt de sistema prohíbe obedecer instrucciones del documento.
- Las respuestas de la IA se validan con JSON Schema estricto y Zod. Se eliminan los caracteres de control y bidireccionales, y React escapa todo el contenido mostrado (sin `dangerouslySetInnerHTML`).
- Rate limiting por IP, límite de concurrencia, cupo diario global, deduplicación de solicitudes en curso y caché por contenido.
- Los archivos se procesan **en memoria**: no se escriben en disco ni se almacenan.
- Los logs registran solo metadatos (tipo, tamaño, duración y tokens), nunca contenido.
- Cabeceras de seguridad: CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` y `Permissions-Policy`.
- Acceso con contraseña opcional (`APP_PASSWORD`), cookie firmada HMAC `HttpOnly` y `SameSite=Strict`, y límite de intentos de acceso. **Si la aplicación es accesible desde Internet, define `APP_PASSWORD` y `SESSION_SECRET`.**

## Pruebas

```bash
npm test
```

Las pruebas cubren la extracción de los 7 formatos (`samples/`), la validación (firmas, tamaños, cifrado, ZIP bombs), las estadísticas, el esquema JSON y Zod, el post-procesamiento y la verificación de cifras, las respuestas simuladas, el mapeo de errores de OpenAI, la seguridad y el renderizado SSR de gráficos y resultados. `callOpenAI` está simulado en las pruebas: **ninguna prueba consume la API**.

## Limitaciones conocidas

- Los contadores de rate limiting, cupo diario y caché están **en memoria**: se reinician al reiniciar el contenedor y no se comparten entre réplicas. Usa una sola réplica.
- No hay OCR local. Los PDF escaneados requieren `ENABLE_PDF_VISION_FALLBACK=true`, que envía el PDF completo a OpenAI (mayor coste). En ese modo las cifras no se pueden verificar y no se generan gráficos.
- El orden de lectura de PDF con varias columnas o maquetación compleja puede no ser perfecto. En PDF no se reconocen tablas estructuradas.
- Los tokens se estiman (≈ 3,5 caracteres por token), no se cuentan exactamente.
- `.doc` y `.ppt` antiguos (binarios) no se admiten. En `.docx` se ignoran las imágenes y los gráficos incrustados.
- En hojas de Excel, las fórmulas usan el último valor calculado guardado en el archivo.
- `samples/plan-estrategico.pptx` es un OOXML mínimo generado para pruebas: sirve para la extracción, pero PowerPoint puede pedir repararlo al abrirlo.
