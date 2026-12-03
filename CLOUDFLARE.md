# Publicar en Cloudflare Workers

Importa `JUAN-JOSE5/prueba` en Workers Builds y selecciona la rama `master`.
El nombre del Worker debe coincidir con `observatorio-democracia-universitaria`.
Usa la raíz del repositorio. Deja vacío el comando de compilación y utiliza
`npm run deploy` como comando de despliegue. El frontend ya está en `public/`.

El token de compilación de Cloudflare necesita acceso de edición a Workers y D1
de la cuenta destino. El script busca por nombre la base `democracia-universitaria`,
la crea si falta, aplica las migraciones pendientes y publica el Worker con el enlace `DB`.
La ruta de importación administrativa requiere el secreto `ADMIN_TOKEN` de 32 caracteres o más
en el entorno del Worker. Sin ese secreto la consulta pública funciona y la escritura queda bloqueada.

Comprueba la portada, `/api/elections` y `/api/candidates` en el dominio que devuelva
Cloudflare. La base inicial contiene 272 elecciones y 173 candidaturas.
