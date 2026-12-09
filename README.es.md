# Scratch Chat

[English](README.md) · Español

Un plugin de interfaz para **OpenCode Desktop V2** que inicia una conversación sin un proyecto
propio y la convierte en uno cuando lo merece.

Código y problemas: [javicordero/opencode-scratch-chat](https://github.com/javicordero/opencode-scratch-chat) · npm: [opencode-scratch-chat](https://www.npmjs.com/package/opencode-scratch-chat).

> **Estado: implementado y publicado en npm, aún sin ejecutar en la app.** La entrada, los flujos,
> los adaptadores del host y la interfaz están en el árbol, y la compilación y la suite unitaria
> pasan. Lo que está y no está verificado está en [`STATUS.md`](STATUS.md), con el registro de
> ejecución en [`docs/ROADMAP.md` §Verification](docs/ROADMAP.md#verification) y el guion manual en
> [`docs/VALIDATION.md`](docs/VALIDATION.md).

## Por qué Scratch Chat

OpenCode está pensado alrededor de proyectos y, por defecto, exige uno para que el agente empiece
una conversación. El flujo habitual era iterar en ChatGPT o Claude, preparar el prompt y trasladarlo
a OpenCode. ¿Por qué no hacer todo el proceso directamente en OpenCode?

Scratch Chat cubre ese hueco: un espacio de trabajo scratch compartido, una carpeta por conversación
y una forma de convertir una conversación en proyecto sin perder contexto.

## Qué hace

- **Nuevo chat scratch.** Crea `<raíz>\<AAAA-MM-DD>-<slug>` (la fecha local y un slug del prompt,
  `chat` cuando no hay ninguno), asegura que existan la raíz y su único `.git`, y abre un chat nuevo
  en esa carpeta. Sin diálogo. La app muestra la raíz como un único proyecto, **Scratch Chats**,
  mientras cada conversación trabaja en su propio directorio.
- **Nuevo proyecto.** Un diálogo con nombre y ubicación: una carpeta dentro de una carpeta
  contenedora existente, `git init` en ella (activado por defecto; `vcs.init` del servidor como
  alternativa) y un chat nuevo vacío abierto dentro.
- **Convertir en proyecto.** Copia el chat scratch abierto a una carpeta propia, inicializa allí un
  repositorio y mueve la sesión. El id y el historial de la sesión se mantienen; la carpeta de origen
  nunca se borra.
- **Convertir en proyecto… (adoptar).** Mueve a su propia carpeta una conversación que se había
  iniciado en la propia raíz, conservando id e historial.
- Catálogos en inglés y español, y una franja bajo la ventana con las dos acciones de sesión.

No todas las conversaciones necesitan convertirse en proyecto: los chats scratch siguen como
carpetas dentro de la raíz compartida, y un proyecto se puede crear en cualquier momento. Scratch
Chat es código abierto (MIT).

## Demo

Vídeo próximamente: `docs/assets/demo.mp4`.

![Interfaz actual de Scratch Chat: Nuevo chat scratch, Nuevo proyecto y Convertir en proyecto](docs/assets/ui-overview.png)

La interfaz actual del plugin, con **Nuevo chat scratch**, **Nuevo proyecto** y el botón
**Convertir en proyecto** anotados.

## Cómo se vería en OpenCode Rune

![Barra lateral de Rune en el fork OpenCode Rune](docs/assets/rune-sidebar.png)

Esto es solo una prueba de cómo se vería en el fork OpenCode Rune: con el fork se puede editar la UI
nativa, más de lo que permite un plugin. NO representa el plugin actual.

## Acciones y atajos

Todo está en el grupo de la paleta **Scratch Chats**; las dos acciones de sesión también aparecen en
la franja bajo la ventana.

| Acción | También en | Atajo (Windows) |
| --- | --- | --- |
| Nuevo chat scratch | Franja bajo la ventana | `Ctrl+Alt+Shift+N` |
| Nuevo proyecto | Franja bajo la ventana | `Ctrl+Alt+Shift+M` |
| Convertir en proyecto | Píldora del compositor (dentro de una carpeta scratch) | `Ctrl+Shift+C` |
| Convertir en proyecto… (adoptar) | Píldora del compositor (en la raíz) | `Ctrl+Shift+E` |
| Ajustes de Scratch Chat | Página de ajustes | ninguno |

La píldora del compositor se oculta mientras la conversación está trabajando. El menú de ubicación de
la conversación añade **Copiar ruta**, y la página de ajustes contiene la carpeta raíz, el interruptor
de Git y las dos filas de atajos.

Las cuatro acciones tienen atajos por defecto, y todos se pueden reasignar o borrar en
**Ajustes › Atajos** del host; las filas de la página de ajustes del plugin son solo informativas. El
host los guarda en su propio `settings.v3`, no en `opencode.json`. Los valores por defecto usan `mod`
(Ctrl en Windows) con un `shift` extra: en Windows `Ctrl+Alt` es **AltGr** y el compositor se queda
con la letra antes de que el atajo la vea, así que el `shift` extra mantiene la combinación fuera del
AltGr simple.

## Ajustes

| Ajuste | Por defecto | Qué hace |
| --- | --- | --- |
| Carpeta raíz | `%LOCALAPPDATA%\Scratch Chat` | Dónde viven los chats scratch. Se crea al primer uso; cámbiala cuando quieras. |
| Inicializar Git en proyectos nuevos | Activado | Ejecuta `git init` cuando el flujo Nuevo proyecto crea una carpeta. Desactivado, la carpeta se crea sin repositorio. |
| Filas de atajos de Nuevo chat scratch y Convertir en proyecto | — | Solo informativas; cambia o borra las combinaciones en Ajustes › Atajos. |

Estas preferencias viven en el almacén `prefs` del propio plugin, no en `opencode.json`.

## Requisitos

- **OpenCode Desktop V2** con la API de plugins de interfaz. Compilado contra el SDK
  `@opencode/plugin` **2.4.6** (de npm); la app objetivo es **2.4.5**. La API GUI apareció por
  primera vez en 2.2.0. Fija la versión de la app: no hay `apiVersion` y el contrato es experimental.
- **Windows 10/11.** El plugin declara `os: ["windows"]`; sus reglas de rutas, el trabajo de sistema
  de archivos y las pruebas son Windows-first, y el host no lo carga en otro sistema.
- **Git** en el `PATH`. Inicializa el repositorio de la raíz y el destino de una conversión.
- **Node.js 20 o superior** para compilar el bundle (CI usa Node 24).

## Instalación

**npm:** [opencode-scratch-chat](https://www.npmjs.com/package/opencode-scratch-chat) 1.0.0 está
publicado en npm:

```powershell
npm install opencode-scratch-chat
```

Después, añádelo a `%USERPROFILE%\.config\opencode\opencode.json` (la app lee `opencode.json(c)`,
nunca `cli.json`):

```json
{
  "plugins": ["opencode-scratch-chat"]
}
```

Reinicia la app. **Ajustes › Extensiones › Plugins** lista el plugin y si se cargó.

**Local, para desarrollo:** compila el bundle y apunta la app a la carpeta.

1. Compila el bundle:

   ```powershell
   npm ci
   npm run build
   ```

   Escribe `dist/gui-experimental.cjs`, un único archivo CommonJS.

2. Copia el bundle a una carpeta de plugins local, por ejemplo
   `%USERPROFILE%\.config\opencode\plugins\local\gui-experimental.cjs`.

3. Apunta la configuración de la app a esa carpeta:

   ```json
   {
     "plugins": ["./plugins/local"]
   }
   ```

   [`examples/opencode.json`](examples/opencode.json) tiene la misma forma.

4. Reinicia la app. **Ajustes › Extensiones › Plugins** lista el plugin y si se cargó.

Un directorio de plugins local se resuelve a través de su `package.json` cuando tiene `name` y un
mapa `exports` (este paquete exporta `./gui-experimental`); sin él, el host carga
`gui-experimental.cjs` en la raíz del directorio. Para una prueba que no toque tu configuración
real, [`docs/VALIDATION.md`](docs/VALIDATION.md) explica cómo apuntar `OPENCODE_CONFIG_DIR` a una
raíz temporal.

## Cómo organiza tus archivos

```text
%LOCALAPPDATA%\Scratch Chat\     <- raíz de trabajo (cambiable en Ajustes)
  .git\                          <- creado una vez, sin commits ni remoto
  2026-12-08-chat\               <- una conversación
  2026-12-08-chat-2\
```

- El nombre de la carpeta es `<AAAA-MM-DD>-<slug>`: la fecha local y un slug del prompt (`chat`
  cuando no hay ninguno), con `-2`, `-3`… cuando el nombre ya existe.
- El plugin escribe **solo** `.git` y carpetas de conversaciones en la raíz: ni `AGENTS.md`, ni
  `.gitignore`, ni archivo marcador.
- **Es una separación organizativa, no un sandbox de seguridad.** Una raíz implica un único árbol de
  trabajo de git: las herramientas de archivos y la shell llegan a todas las carpetas de debajo, y un
  `AGENTS.md` en la raíz se aplica a todos los chats. Ver
  [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md).

## API experimental, sin contrato

La API de plugins de interfaz es experimental: el export se llama `gui-experimental` por eso. No hay
campo `apiVersion`, ni firma, ni sandbox, ni modelo de permisos; el bundle se evalúa en cada ventana y
una vez en el proceso principal de escritorio con acceso completo a Node y Electron. La API ya se
rompió entre versiones menores (la 2.4.0 quitó dos nombres de icono y restringió `System.open`). Trata
una actualización de la app como un posible cambio incompatible, fija la versión y revisa la lista de
plugins después de actualizar. La lista completa está en
[`docs/LIMITATIONS.md`](docs/LIMITATIONS.md).

## Desarrollo

```powershell
npm ci                  # toolchain fijado
npm run build           # vite build -> dist/gui-experimental.cjs
npx vite build --watch  # bucle de recompilación para una instalación local
npm run typecheck       # tsc --noEmit
npm test                # node --test "test/**/*.test.ts"
npm run check           # typecheck + test
```

CI ejecuta `npm ci`, `npm run check` y `npm run build` en `windows-latest`
([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

### Estructura del repositorio

```text
src/
  gui.tsx            entrada: Plugin.define({ stores, i18n, icons, os, setup, main })
  shared/            tipos puros, Result, rutas, predicados de acciones, contrato Ipc
  main/              código del proceso principal tras Ipc: node:fs y git
  host/              adaptadores sobre ctx: el almacén prefs y el puente
  flows/             workspaces, projects, convert, group
  ui/                comandos, píldora, slots, diálogos, ajustes, franja, catálogos, estilos,
                     iconos, atajos, formato
test/                suites de node:test para las capas puras
docs/                arquitectura, limitaciones, hoja de ruta, notas del port, guion de validación
```

Capas y el motivo de cada límite: [`docs/ARCH.md`](docs/ARCH.md).

## Documentación

| Documento | Qué cubre |
| --- | --- |
| [`docs/ARCH.md`](docs/ARCH.md) | Cómo encaja el plugin en la API V2, sus capas y el id de Ipc |
| [`docs/LIMITATIONS.md`](docs/LIMITATIONS.md) | Lo que la API no puede hacer y lo que el port no puede replicar |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | Fases, estado y registro de verificación |
| [`docs/PORT-NOTES.md`](docs/PORT-NOTES.md) | Qué se reutilizó del plugin Rune y qué se reescribió |
| [`docs/PARITY.md`](docs/PARITY.md) | Paridad Rune ↔ V2 fila por fila |
| [`docs/VALIDATION.md`](docs/VALIDATION.md) | El guion manual para demostrar el port en la app |
| [`STATUS.md`](STATUS.md) | Qué está verificado, qué no, y decisiones tomadas |
| [`CHANGELOG.md`](CHANGELOG.md) | Notas de versión |

## Licencia

MIT, ver [LICENSE](LICENSE).
