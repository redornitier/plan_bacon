# Trabajar en Plan Bacon desde dos ordenadores

La carpeta que se sube a GitHub es `plan-bacon`, que contiene este README, `src`, `worker` y `package.json`. No subir la carpeta superior del proyecto de ChatGPT, su espejo de fuentes ni el ZIP antiguo.

Para abrir otro chat en el mismo PC, selecciona el proyecto local **Plan Bacon** en Codex. Comparte la carpeta de código con el proyecto de ChatGPT. El [documento de contexto](CONTEXTO.md) reúne las decisiones que conviene conocer aunque el historial de chats sea distinto.

## Repositorio conectado

- URL: https://github.com/redornitier/plan_bacon
- Remoto SSH: `git@github.com:redornitier/plan_bacon.git`
- Rama compartida: `main`.
- Primera subida completada el 15 de noviembre de 2026. Las comprobaciones automáticas del código inicial han pasado en GitHub.
- El repositorio es público según su configuración actual. Las credenciales, las sesiones y los datos locales están excluidos de Git.

El remoto `origin` ya está configurado en este ordenador. En el segundo, la clonación configura su propio `origin`; no hay que crear otro repositorio. Cada ordenador debe autorizarse por separado en GitHub. No copiar la clave privada entre equipos.

GitHub Actions comprueba tipos, pruebas y compilación. El flujo no publica en Cloudflare y no necesita credenciales de producción.

## Preparar el segundo ordenador

1. Instalar Git, Node 22.22.1 (indicado en `.nvmrc`) y pnpm 11.25.0 (indicado en `package.json`). Instalar Codex e iniciar sesión en la cuenta que corresponda.
2. Comprobar en el primer equipo qué cambios se han subido a GitHub. La clonación solo incluye lo que se haya subido, aunque la web ya muestre mejoras más recientes. Clonar el repositorio, entrar en la carpeta y arrancar.

   ```sh
   git clone git@github.com:redornitier/plan_bacon.git plan-bacon
   cd plan-bacon
   pnpm install --frozen-lockfile
   pnpm setup
   pnpm dev
   ```

3. Abrir `http://127.0.0.1:5173` y añadir esa carpeta como proyecto en Codex.
4. Abrir un chat dentro del proyecto. [AGENTS.md](../AGENTS.md) indica que se empiece por [el contexto](CONTEXTO.md) y [las últimas novedades](ESTADO.md).

La base y las fotos locales empiezan vacías en cada ordenador. La web publicada mantiene los datos compartidos del equipo en Cloudflare.

## Cada vez que cambies de ordenador

Al empezar, revisar `git status`. Si hay cambios locales o las ramas han divergido, revisarlos antes de descargar nada. Evitar `reset --hard` y las subidas forzadas. Con la carpeta limpia y las ramas compatibles, actualizar la copia local.

```sh
git pull --ff-only
pnpm install --frozen-lockfile
pnpm db:migrate
```

Antes de marcharte, comprobar los cambios, ejecutar las verificaciones pertinentes, actualizar `docs/ESTADO.md` si cambió el comportamiento o quedaron pendientes y guardar/subir:

```sh
git diff
pnpm check
pnpm test
pnpm build
git add RUTAS_REVISADAS
git commit -m "Describe el cambio realizado"
git push
```

`RUTAS_REVISADAS` representa los archivos que has comprobado. También puedes pedir a Codex que haga estos pasos. Evitar trabajar en los mismos archivos desde ambos ordenadores a la vez; si se necesita trabajo paralelo, usar ramas diferentes y revisar la unión de los cambios.

## Publicar desde el segundo ordenador

Para desarrollar y ejecutar las pruebas no hace falta conexión con Cloudflare. Para publicar en la misma web existente:

1. Copiar `wrangler.production.example.json` a `wrangler.production.json`. Puede hacerse con el explorador de archivos en cualquier sistema. En Linux/macOS:

   ```sh
   cp -n wrangler.production.example.json wrangler.production.json
   ```

   El ejemplo contiene los identificadores de la cuenta, D1 y R2 existentes, que no son secretos. La copia activa se ignora en Git; conservar cualquier ajuste local que ya tuviera ese archivo.
2. Autorizar esa cuenta de Cloudflare en el navegador de ese ordenador:

   ```sh
   pnpm exec wrangler login --scopes account:read user:read workers:write workers_scripts:write d1:write
   pnpm exec wrangler whoami
   ```

3. Comprobar que se utiliza la cuenta indicada en el archivo y que la copia de código está actualizada. Si hay migraciones nuevas, hacer copia de seguridad y aplicarlas según el README; no crear otra base ni otro bucket.
4. Verificar el proyecto y preparar/publicar cuando corresponda:

   ```sh
   pnpm deploy:dry
   pnpm deploy
   ```

Coordinar las publicaciones: solo un ordenador debe publicar cada cambio. La copia más antigua no debe reemplazar una versión más nueva. Las fotos y opiniones reales no se sincronizan con Git ni se sustituyen al clonar.

## Conversaciones e instrucciones

Git lleva el código, los documentos y `AGENTS.md`, incluidas las preferencias duraderas registradas. El usuario no requiere doble autorización: cada chat debe respetar el alcance ya encargado y completar los pasos autorizados sin pedir una segunda confirmación. Las sesiones y credenciales de las herramientas se configuran por separado en cada ordenador. Para conservar exactamente una conversación entre equipos, el traslado del chat de Codex se configura aparte.
