# Resultados individuales y administración electoral

La publicación definitiva del portal institucional contiene 105 elecciones con resultados y 173 fórmulas para 2025–2028. Se consultó el 3 de diciembre de 2026. La cifra refleja las fórmulas publicadas con resultados. El archivo `public/calidad-resultados.json` registra la cobertura de la conciliación.

## Estructura y fuentes

La página expone los resultados en el HTML de los paneles desplegables. Los botones Bootstrap con `data-toggle="collapse"` identifican el órgano o consejo. Cada encabezado `h4` identifica el estamento y cada lista contiene las fórmulas, votos en blanco y total. Abrir un panel permite ver las filas que ya están en el documento.

La copia `originales/resultados_2025-2028.html` conserva un extracto del contenido público y sus encabezados, sin imágenes ni rutas de fotografías. La identidad de cada elección se determina por el consejo y el estamento, después de normalizar mayúsculas, espacios y el asterisco de los comités. El importador verifica la cantidad de fórmulas, votos a las fórmulas, blancos y total contra el Excel correspondiente. El porcentaje oficial se conserva con el redondeo publicado, sobre los votos emitidos en esa elección. Las personas aparecen en el orden de la fórmula publicado por el portal. La declaración de elección y la vigencia del cargo requieren evidencias adicionales.

* [Publicación definitiva](https://elecciones.unimagdalena.edu.co/pages/publicaciondefinitivaderesultados)
* [Circulares y adendas](https://elecciones.unimagdalena.edu.co/pages/circulares). Los 18 enlaces a los soportes publicados están en `public/circulares.json`.
* [Normatividad electoral](https://elecciones.unimagdalena.edu.co/pages/normatividad). Los nueve documentos identificados están en `public/normatividad.json`. Los nombres de los archivos reproducen el catálogo institucional.

## Reconstrucción

Desde la raíz del proyecto, con los originales disponibles:

```sh
python scripts/import_excel.py
python scripts/import_portal.py
node --test scripts/test_worker.mjs
```

El segundo comando aplica los resultados conciliados en `observatorio.sqlite`, genera `migrations/0003_candidates.sql`, `public/candidates.json` y el informe de calidad. Para comparar una publicación posterior, ejecute `python scripts/import_portal.py --live` en una copia de trabajo con conexión al portal. Revise la cobertura, las diferencias y la fuente antes de promover cambios. Conserve la copia original y haga una copia de seguridad antes de actualizar una base en uso. No regenere la base de producción mediante el importador de Excel.

## API del Worker

| Operación | Respuesta |
| --- | --- |
| GET /api/elections | Elecciones agregadas, con fuente y fila |
| GET /api/candidates | Fórmulas publicadas |
| GET /api/candidates?election_id=ID | Fórmulas de la elección solicitada |
| POST /api/admin/import | Reemplaza una elección completa y registra la operación |

Asigne `DB` a D1 y configure un secreto aleatorio de al menos 32 caracteres mediante `npx wrangler secret put ADMIN_TOKEN`. Guárdelo únicamente en el gestor de secretos del administrador. El panel usa el encabezado `Authorization: Bearer <secreto>`, siempre sobre HTTPS fuera de desarrollo local. Rote el secreto si se comparte o deja de ser confidencial. La fase electoral incorpora una sola credencial administrativa. Las cuentas personales, separación de roles y auditoría por usuario corresponden a una fase posterior.

La carga manual recibe JSON con `election_id`, `source`, `consulted` (AAAA-MM-DD) y `candidates`. Cada fórmula contiene `ballot` como texto, `names` como lista de nombres, `votes` como entero y `official_pct` como número o null. Una consulta GET a la elección devuelve las fórmulas en este formato para facilitar su revisión. La URL fuente debe pertenecer al dominio electoral o institucional. La operación verifica duplicados y conteos antes de hacer una sustitución atómica en D1. Los datos de la operación quedan en `import_audit`. Para generar una copia de seguridad con Wrangler, ejecute `npx wrangler d1 export NOMBRE_BASE --remote --output respaldo.sql` en un directorio privado.

Los archivos JSON públicos son una instantánea para la consulta estática. La API D1 refleja las actualizaciones administrativas entre dispositivos. Después de una corrección manual, revise y actualice la instantánea antes de distribuir una nueva copia sin conexión.
