# Observatorio de Democracia Universitaria

**Más allá del voto.** Primera fase del observatorio independiente de la Universidad del Magdalena. El núcleo funcional abarca participación, resultados individuales de 2025–2028 y trazabilidad desde una ficha hasta la fila de origen.

## Abrir el observatorio

El archivo HTML autónomo distribuido junto al código funciona al abrirlo en un navegador, incluso sin conexión. Incluye una instantánea de los datos y conserva las selecciones en la URL. Para usar datos compartidos y administrar resultados, ejecuta el Worker con D1. La edición está deshabilitada en la copia autónoma.

## Contenido

| Ruta | Función |
|---|---|
| public/ | Interfaz en español, estilos adaptables, archivo estadístico y catálogo documental |
| worker.js | API pública y punto privado de importación transaccional |
| originales/ | Libros originales y captura de la publicación de resultados |
| migrations/ | Esquema relacional y cargas reproducibles para Cloudflare D1 |
| observatorio.sqlite | Base distribuida para investigación y consultas SQL |
| scripts/ | Importadores, controles y generador del visor sin conexión |
| CALIDAD.md | Validaciones, cobertura y criterios de normalización |

## Despliegue con Cloudflare

Se requiere Node.js 22 o posterior con npm, acceso a Workers y D1 en la cuenta destino y Python 3 con openpyxl para reconstruir los Excel. Desde la carpeta del proyecto:

```sh
npm install
npx wrangler login
npx wrangler d1 create democracia-universitaria
```

Copia el identificador que devuelva Cloudflare en el campo database_id de wrangler.jsonc. Para probar la base aislada de desarrollo:

```sh
npx wrangler d1 migrations apply democracia-universitaria --local
npx wrangler dev
```

Para habilitar importaciones en desarrollo, define ADMIN_TOKEN en .dev.vars, usando un secreto aleatorio de al menos 32 caracteres. El control administrativo inicial permite a un operador autorizado sustituir un desglose completo de candidaturas con respaldo institucional. Para la instalación compartida:

```sh
npx wrangler d1 migrations apply democracia-universitaria --remote
npx wrangler secret put ADMIN_TOKEN
npx wrangler deploy
```

Conserva la credencial fuera del repositorio. En la URL del despliegue comprueba /api/elections, /api/candidates y /#/resultados. El panel se abre en /#/administracion. Las lecturas son públicas. Las importaciones se validan en el servidor y quedan registradas en import_audit. El panel inicial utiliza una credencial de operador. La gestión de usuarios nominales y los roles de editor y representante corresponden a la ampliación de representación y gestión.

## Consulta y exportación

La portada inicia en la elección estudiantil al Consejo Superior. Cambia el órgano y, cuando corresponda, el consejo concreto. En Participación histórica selecciona uno o varios periodos, un estamento y un consejo. El CSV contiene las filas filtradas, la referencia al Excel, el denominador y la fecha de generación. Cada ficha de resultados tiene enlace propio. En Fuentes se encuentra el informe de validación descargable. En el gráfico histórico, cada punto conduce a su elección. Para generar la copia HTML desde datos actualizados, ejecuta `npm run build` y distribuye dist/index.html.

## Verificación y mantenimiento

```sh
python -m pip install openpyxl
python -B scripts/test_import.py
node --check public/app.js
node --check worker.js
```

Para reconstruir el archivo histórico ejecuta `python scripts/import_excel.py` desde una copia limpia del proyecto. Consulta las instrucciones del importador del portal para reconciliar la publicación institucional. Conserva las fuentes y añade migraciones para actualizar una base que ya tenga actividad. Antes de cambios remotos, exporta una copia mediante `npx wrangler d1 export democracia-universitaria --remote --output respaldo.sql`.

## Cobertura

Las elecciones sin registro en un periodo se muestran sin dato. Los libros no establecen por sí mismos la afiliación de cada programa a una facultad. Las fotos precisan autorización y las calidades de electo o en ejercicio requieren soporte documental específico. Directorio de representantes, seguimiento, solicitudes privadas, agenda y consultas estudiantiles corresponden a fases posteriores. Esta versión no recoge datos de votantes ni peticiones personales.
