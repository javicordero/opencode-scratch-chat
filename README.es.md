# Scratch Chat

[English](README.md) · Español

Un plugin de interfaz para **OpenCode Desktop V2** que inicia una conversación sin un proyecto
propio y la convierte en uno cuando lo merece.

Código y problemas: [javicordero/opencode-scratch-chat](https://github.com/javicordero/opencode-scratch-chat) · npm: [opencode-scratch-chat](https://www.npmjs.com/package/opencode-scratch-chat).

## Por qué Scratch Chat

OpenCode está pensado alrededor de proyectos y, por defecto, exige uno para que el agente empiece
una conversación. El flujo habitual era iterar en ChatGPT o Claude, preparar el prompt y trasladarlo
a OpenCode. ¿Por qué no hacer todo el proceso directamente en OpenCode?

Scratch Chat cubre ese hueco: un espacio de trabajo scratch compartido, una carpeta por conversación
y una forma de convertir una conversación en proyecto sin perder contexto.

## Qué hace

- **Nuevo chat scratch.** Abre una conversación sin proyecto asociado.
- **Nuevo proyecto.** Pide un nombre y una ubicación, crea la carpeta y abre dentro un chat nuevo y
  vacío, listo para trabajar.
- **Convertir en proyecto.** Convierte el chat scratch abierto en un proyecto propio. La
  conversación conserva su historial y no se borra nada.
- Disponible en inglés y español. Las dos acciones de sesión también están en una barra bajo la
  ventana.

No todas las conversaciones necesitan convertirse en proyecto: los chats scratch siguen como
carpetas dentro de la raíz compartida, y un proyecto se puede crear en cualquier momento. Scratch
Chat es código abierto (MIT).

## Demo

![Vista previa animada de Scratch Chat](docs/assets/teaser.gif)

![Interfaz actual de Scratch Chat: Nuevo chat scratch, Nuevo proyecto y Convertir en proyecto](docs/assets/ui-overview.png)

La interfaz actual del plugin, con **Nuevo chat scratch**, **Nuevo proyecto** y el botón
**Convertir en proyecto** anotados.

## Cómo se vería en OpenCode Rune

![Barra lateral de Rune en el fork OpenCode Rune](docs/assets/rune-sidebar.png)

(Solo una vista previa de cómo se vería en el fork OpenCode Rune: el fork permite editar la UI
nativa, que va más allá de un plugin. No representa el plugin actual.)

## Acciones y atajos

Todo está en el grupo de la paleta **Scratch Chats**; las dos acciones de sesión también aparecen en
la franja bajo la ventana.

| Acción | También en | Atajo |
| --- | --- | --- |
| Nuevo chat scratch | Franja bajo la ventana | `Mod+Shift+N` |
| Nuevo proyecto | Franja bajo la ventana | `Mod+Shift+M` |
| Convertir en proyecto | Píldora del compositor | `Mod+Shift+E` |
| Ajustes de Scratch Chat | Página de ajustes | ninguno |

`Mod` es Ctrl en Windows y Linux, y Cmd en macOS.

La píldora del compositor se oculta mientras la conversación está trabajando. El menú de ubicación de
la conversación añade **Copiar ruta**, y la página de ajustes contiene la carpeta raíz, el interruptor
de Git y las dos filas de atajos.

Las tres acciones tienen atajos por defecto, y todos se pueden reasignar o borrar en
**Ajustes › Atajos** del host; las filas de la página de ajustes del plugin son solo informativas. El
host los guarda en su propio `settings.v3`, no en `opencode.json`. Los valores por defecto usan `mod`
(Ctrl en Windows y Linux, Cmd en macOS) con `shift`, y ninguno escribe `ctrl+alt`: en Windows eso es
**AltGr** y el compositor se queda con la letra antes de que el atajo la vea.

## Ajustes

| Ajuste | Por defecto | Qué hace |
| --- | --- | --- |
| Carpeta raíz | La carpeta de datos del SO (ver [Requisitos](#requisitos)) | Dónde viven los chats scratch. Se crea al primer uso; cámbiala cuando quieras. |
| Inicializar Git en proyectos nuevos | Activado | Ejecuta `git init` cuando el flujo Nuevo proyecto crea una carpeta. Desactivado, la carpeta se crea sin repositorio. |
| Filas de atajos de Nuevo chat scratch y Convertir en proyecto | — | Solo informativas; cambia o borra las combinaciones en Ajustes › Atajos. |

Estas preferencias viven en el almacén `prefs` del propio plugin, no en `opencode.json`.

## Requisitos

- **OpenCode Desktop V2** con la API de plugins de interfaz. Compilado contra el SDK
  `@opencode/plugin` **2.4.6** (de npm); la app objetivo es **2.4.5**. La API GUI apareció por
  primera vez en 2.2.0. Fija la versión de la app: no hay `apiVersion` y el contrato es experimental.
- **Windows 10/11, macOS y Linux.** El plugin declara `os: ["windows", "macos", "linux"]`. La raíz
  de datos por defecto es `%LOCALAPPDATA%\Scratch Chat` en Windows,
  `~/Library/Application Support/Scratch Chat` en macOS y `$XDG_DATA_HOME/Scratch Chat` en Linux
  (`~/.local/share/Scratch Chat` si `XDG_DATA_HOME` no está definida); cámbiala en Ajustes.
- **Git** en el `PATH`. Inicializa el repositorio de la raíz y el destino de una conversión.
- **Node.js 20 o superior** para compilar el bundle (CI usa Node 24).

## Instalación

### Instálalo con tu agente de IA

Copia este prompt en tu agente de IA:

```text
Instala el plugin Scratch Chat en OpenCode Desktop: añade "opencode-scratch-chat" al array plugins de mi opencode.json global (~/.config/opencode/opencode.json) y reinicia OpenCode.
```

**npm:** [opencode-scratch-chat](https://www.npmjs.com/package/opencode-scratch-chat) 1.0.0 está
publicado en npm:

```sh
npm install opencode-scratch-chat
```

El `opencode.json` global está en `C:\Users\<tú>\.config\opencode\opencode.json` en Windows y en
`~/.config/opencode/opencode.json` en macOS y Linux. Después, añade el plugin a ese archivo (la app
lee `opencode.json(c)`, nunca `cli.json`):

```json
{
  "plugins": ["opencode-scratch-chat"]
}
```

Reinicia la app. **Ajustes › Extensiones › Plugins** lista el plugin y si se cargó.

**Local, para desarrollo:** compila el bundle y apunta la app a la carpeta.

1. Compila el bundle:

   ```sh
   npm ci
   npm run build
   ```

   Escribe `dist/gui-experimental.cjs`, un único archivo CommonJS.

2. Copia el bundle a una carpeta de plugins local, por ejemplo
   `~/.config/opencode/plugins/local/gui-experimental.cjs`.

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
<root>/                          <- raíz de trabajo (cambiable en Ajustes)
  .git/                          <- creado una vez, sin commits ni remoto
  2026-12-08-chat/               <- una conversación
  2026-12-08-chat-2/
```

`<root>` es la carpeta de datos del SO: `%LOCALAPPDATA%\Scratch Chat` en Windows,
`~/Library/Application Support/Scratch Chat` en macOS y `$XDG_DATA_HOME/Scratch Chat` en Linux
(`~/.local/share/Scratch Chat` si `XDG_DATA_HOME` no está definida).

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

```sh
npm ci                  # toolchain fijado
npm run build           # vite build -> dist/gui-experimental.cjs
npx vite build --watch  # bucle de recompilación para una instalación local
npm run typecheck       # tsc --noEmit
npm test                # node --test "test/**/*.test.ts"
npm run check           # typecheck + test
```

CI ejecuta `npm ci`, `npm run check` y `npm run build` en `windows-latest`, `ubuntu-latest` y
`macos-latest` con Node 24 ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)). La ejecución
manual en la app está verificada solo en Windows; macOS y Linux siguen pendientes de validación
manual.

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
