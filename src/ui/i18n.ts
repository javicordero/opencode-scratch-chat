// Every string the plugin shows, English and Spanish, inline in the bundle as the GUI SDK's
// `i18n` catalog requires: no locale files are loaded at runtime. Keys are flat and dotted, grouped
// by area (`command.*`, `surface.*`, `dialog.*`, `settings.*`, `session.*`, `pill.*`,
// `slot.*`, `toast.*`, `common.*`, `error.*`).
// Rune's keys are kept verbatim where the concept survives the port; `errors.<code>` became
// `error.<code>` so the whole catalog follows one prefix convention, one key per Result code.
// Plural keys follow the SDK: `<base>.one`/`<base>.other` read by `ctx.plural`.

/**
 * The English copy, the source of truth and the fallback for every key.
 */
export const en = {
  "command.group": "Scratch Chats",
  "command.new.title": "New scratch session",
  "command.new.description": "Start a private conversation in a folder of its own under Scratch Chats.",
  "command.project.title": "Start New Project",
  "command.project.description": "Create a project folder anywhere and open a new chat inside.",
  "command.convert.title": "Convert to Project",
  "command.convert.description": "Copy this scratch chat into a project folder of its own.",
  "command.settings.title": "Scratch Chat Settings",
  "command.settings.description": "The root folder, the defaults and the shortcut.",
  "command.adopt.title": "Convert to project…",
  "command.adopt.description": "Move this root conversation into a project folder of its own under Scratch Chats.",
  "command.delete.title": "Delete conversation…",
  "command.delete.description": "Delete this scratch conversation and its folder.",

  "surface.newSession": "New scratch session",
  "surface.newProject": "New project",

  "dialog.project.title": "Start New Project",
  "dialog.project.name": "Name",
  "dialog.project.namePlaceholder": "my-project",
  "dialog.project.location": "Location",
  "dialog.project.locationPlaceholder": "Choose a parent folder",
  "dialog.project.preview": "Folder",
  "dialog.project.browse": "Choose…",
  "dialog.project.confirm": "Create project",
  "dialog.project.cancel": "Cancel",

  "dialog.convert.title": "Convert to Project",
  "dialog.convert.from": "From",
  "dialog.convert.name": "Name",
  "dialog.convert.namePlaceholder": "my-project",
  "dialog.convert.location": "Location",
  "dialog.convert.locationPlaceholder": "Choose a parent folder",
  "dialog.convert.preview": "Folder",
  "dialog.convert.browse": "Choose…",
  "dialog.convert.confirm": "Convert",
  "dialog.convert.cancel": "Cancel",

  "dialog.adopt.title": "Convert to project…",
  "dialog.adopt.name": "Project name",
  "dialog.adopt.folder": "Folder",
  "dialog.adopt.location": "Location",
  "dialog.adopt.confirm": "Convert",

  "dialog.delete.title": "Delete this scratch chat?",
  "dialog.delete.body": "The conversation and its folder are deleted. This cannot be undone.",

  "settings.title": "Scratch Chats",
  "settings.description": "Where conversations live, and the shortcut.",
  "settings.root": "Root folder",
  "settings.root.default": "Default: {{path}}",
  "settings.root.unset": "Not set yet; the root folder is created on first use.",
  "settings.reveal": "Show",
  "settings.initGit": "Initialize Git in new projects",
  "settings.initGit.description": "Runs git init when a new project folder is created.",
  "settings.shortcut": "New scratch session shortcut",
  "settings.shortcut.description": "Change it in Settings > Shortcuts.",
  "settings.shortcut.unbound": "No shortcut bound",
  "settings.convertShortcut": "Convert to Project shortcut",

  "home.rootPending": "The root folder is created on first use.",

  "session.convert": "Convert to Project…",
  "session.adopt": "Convert to project…",

  "pill.convert": "Convert",
  "pill.adopt": "Convert to project…",

  "slot.panel.title": "Scratch Chats",
  "slot.panel.empty": "No scratch chats yet.",
  "slot.panel.count.one": "{{count}} scratch chat",
  "slot.panel.count.other": "{{count}} scratch chats",
  "slot.location.copyPath": "Copy path",
  "slot.warning.rootUnavailable": "The scratch chat root is unavailable, so new chats cannot be created.",

  "toast.newChat": "Scratch chat ready",
  "toast.adopted": "Moved into its own folder",
  "toast.deleted": "Scratch chat deleted",
  "toast.converted": "Converted to a project: {{name}}",
  "toast.projectNoGit": "Project created without a Git repository",

  "common.cancel": "Cancel",
  "common.delete": "Delete",
  "common.create": "Create",
  "common.convert": "Convert",
  "common.browse": "Choose…",
  "common.close": "Close",
  "common.working": "Working…",

  "error.name.empty": "Enter a name.",
  "error.name.tooLong": "Names are at most 64 characters.",
  "error.name.illegalChars": "A name cannot contain < > : \" / \\ | ? * or %.",
  "error.name.reservedWord": "That name is reserved by the system.",
  "error.name.trailingDotSpace": "A name cannot end with a dot or a space.",
  "error.name.exists": "That folder already exists. Choose another name.",
  "error.target.exists": "That folder already exists. Convert will not overwrite it; choose another name.",
  "error.path.empty": "Choose a folder.",
  "error.path.notAbsolute": "Enter a full path.",
  "error.path.missing": "That folder does not exist.",
  "error.path.notDirectory": "That path is not a folder.",
  "error.path.exists": "That path already exists.",
  "error.path.notWritable": "That folder cannot be written to.",
  "error.path.notWritable.withPath": "Cannot write to {{path}}: check permissions or change the root folder in Settings.",
  "error.path.illegal": "The path contains characters a command line would reinterpret.",
  "error.root.unavailable": "The root folder is unavailable.",
  "error.git.missing": "Git is not installed.",
  "error.git.failed": "Git could not start a repository.",
  "error.server.unavailable": "No server is connected, so a scratch chat cannot be opened.",
  "error.location.failed": "The project could not be opened.",
  "error.session.notFound": "That conversation no longer exists.",
  "error.session.failed": "The conversation could not be read.",
  "error.session.move.failed": "The server refused to move the conversation.",
  "error.session.busy": "The conversation is working. Try again when it finishes.",
  "error.session.duplicate": "That session already exists.",
  "error.copy.failed": "The folder could not be copied.",
  "error.copy.partial": "The folder was copied, but the rest of the conversion failed.",
  "error.move.failed": "The conversation could not be moved. Its files are where they were.",
  "error.move.directoryMissing": "The destination folder is missing.",
  "error.delete.locked": "The folder is in use and could not be deleted.",
  "error.delete.failed": "The conversation could not be deleted.",
  "error.adopted.nothing": "This conversation is already in its own folder.",
  "error.convert.sameFolder": "Choose a folder outside the scratch chat.",
  "error.convert.unavailable": "Converting needs the desktop app; a browser window has no file access.",
  "error.http.error": "The server refused the request.",
  "error.network.error": "The app could not reach its server.",
  "error.ipc.unavailable": "File access is unavailable. Restart the app and try again.",
  "error.unknown": "Something went wrong. Try again.",
} as const

/**
 * The catalog's shape: Spanish must carry exactly the keys English carries.
 */
export type Catalog = { readonly [K in keyof typeof en]: string }

/**
 * Any key of the catalog, for helpers that take a message key.
 */
export type MessageKey = keyof Catalog

/**
 * What a translate call accepts: the catalog key and its placeholders.
 */
export type Translate = (key: string, params?: Record<string, string | number | boolean>) => string

/**
 * The description of a failed flow call: the catalog's message for the Result code, with the
 * Result's detail when there is one (usually the path that failed). An unwritable path names the
 * path and points at Settings, where the root can be changed; other codes keep the detail in
 * parentheses so nothing the flow knew is hidden.
 */
export function failureMessage(t: Translate, code: string, detail?: string): string {
  if (code === "path.notWritable" && detail) {
    return t("error.path.notWritable.withPath", { path: detail })
  }
  const message: string = t("error." + code)
  return detail ? message + " (" + detail + ")" : message
}

/**
 * The Spanish copy, key for key with {@link en}.
 */
export const es: Catalog = {
  "command.group": "Scratch Chats",
  "command.new.title": "Nueva sesión scratch",
  "command.new.description": "Empieza una conversación privada en su propia carpeta dentro de Scratch Chats.",
  "command.project.title": "Nuevo proyecto",
  "command.project.description": "Crea una carpeta de proyecto donde quieras y abre un chat nuevo dentro.",
  "command.convert.title": "Convertir en proyecto",
  "command.convert.description": "Copia este chat de pruebas a una carpeta de proyecto propia.",
  "command.settings.title": "Ajustes de Scratch Chat",
  "command.settings.description": "La carpeta raíz, los valores por defecto y el atajo.",
  "command.adopt.title": "Convertir en proyecto…",
  "command.adopt.description": "Mueve esta conversación de la raíz a una carpeta de proyecto propia dentro de Scratch Chats.",
  "command.delete.title": "Eliminar conversación…",
  "command.delete.description": "Elimina esta conversación de pruebas y su carpeta.",

  "surface.newSession": "Nueva sesión scratch",
  "surface.newProject": "Nuevo proyecto",

  "dialog.project.title": "Nuevo proyecto",
  "dialog.project.name": "Nombre",
  "dialog.project.namePlaceholder": "mi-proyecto",
  "dialog.project.location": "Ubicación",
  "dialog.project.locationPlaceholder": "Elige una carpeta contenedora",
  "dialog.project.preview": "Carpeta",
  "dialog.project.browse": "Elegir…",
  "dialog.project.confirm": "Crear proyecto",
  "dialog.project.cancel": "Cancelar",

  "dialog.convert.title": "Convertir en proyecto",
  "dialog.convert.from": "Desde",
  "dialog.convert.name": "Nombre",
  "dialog.convert.namePlaceholder": "mi-proyecto",
  "dialog.convert.location": "Ubicación",
  "dialog.convert.locationPlaceholder": "Elige una carpeta contenedora",
  "dialog.convert.preview": "Carpeta",
  "dialog.convert.browse": "Elegir…",
  "dialog.convert.confirm": "Convertir",
  "dialog.convert.cancel": "Cancelar",

  "dialog.adopt.title": "Convertir en proyecto…",
  "dialog.adopt.name": "Nombre del proyecto",
  "dialog.adopt.folder": "Carpeta",
  "dialog.adopt.location": "Ubicación",
  "dialog.adopt.confirm": "Convertir",

  "dialog.delete.title": "¿Eliminar este chat de pruebas?",
  "dialog.delete.body": "Se eliminan la conversación y su carpeta. No se puede deshacer.",

  "settings.title": "Scratch Chats",
  "settings.description": "Dónde viven las conversaciones y el atajo.",
  "settings.root": "Carpeta raíz",
  "settings.root.default": "Por defecto: {{path}}",
  "settings.root.unset": "Sin definir todavía; la carpeta raíz se crea al primer uso.",
  "settings.reveal": "Mostrar",
  "settings.initGit": "Inicializar Git en proyectos nuevos",
  "settings.initGit.description": "Ejecuta git init al crear la carpeta de un proyecto nuevo.",
  "settings.shortcut": "Atajo de nueva sesión scratch",
  "settings.shortcut.description": "Cámbialo en Ajustes › Atajos.",
  "settings.shortcut.unbound": "Sin atajo asignado",
  "settings.convertShortcut": "Atajo de Convertir en proyecto",

  "home.rootPending": "La carpeta raíz se crea al primer uso.",

  "session.convert": "Convertir en proyecto…",
  "session.adopt": "Convertir en proyecto…",

  "pill.convert": "Convertir",
  "pill.adopt": "Convertir en proyecto…",

  "slot.panel.title": "Scratch Chats",
  "slot.panel.empty": "Todavía no hay chats de pruebas.",
  "slot.panel.count.one": "{{count}} chat de pruebas",
  "slot.panel.count.other": "{{count}} chats de pruebas",
  "slot.location.copyPath": "Copiar ruta",
  "slot.warning.rootUnavailable": "La carpeta raíz de los chats de pruebas no está disponible, así que no se pueden crear chats nuevos.",

  "toast.newChat": "Chat de pruebas listo",
  "toast.adopted": "Movido a su propia carpeta",
  "toast.deleted": "Chat de pruebas eliminado",
  "toast.converted": "Convertido en proyecto: {{name}}",
  "toast.projectNoGit": "Proyecto creado sin repositorio Git",

  "common.cancel": "Cancelar",
  "common.delete": "Eliminar",
  "common.create": "Crear",
  "common.convert": "Convertir",
  "common.browse": "Elegir…",
  "common.close": "Cerrar",
  "common.working": "Trabajando…",

  "error.name.empty": "Escribe un nombre.",
  "error.name.tooLong": "Los nombres tienen como máximo 64 caracteres.",
  "error.name.illegalChars": "Un nombre no puede contener < > : \" / \\ | ? * ni %.",
  "error.name.reservedWord": "El sistema reserva ese nombre.",
  "error.name.trailingDotSpace": "Un nombre no puede terminar en punto o espacio.",
  "error.name.exists": "Esa carpeta ya existe. Elige otro nombre.",
  "error.target.exists": "Esa carpeta ya existe. Convertir no la sobrescribe: elige otro nombre.",
  "error.path.empty": "Elige una carpeta.",
  "error.path.notAbsolute": "Escribe una ruta completa.",
  "error.path.missing": "Esa carpeta no existe.",
  "error.path.notDirectory": "Esa ruta no es una carpeta.",
  "error.path.exists": "Esa ruta ya existe.",
  "error.path.notWritable": "No se puede escribir en esa carpeta.",
  "error.path.notWritable.withPath": "No se puede escribir en {{path}}: comprueba los permisos o cambia la carpeta raíz en Ajustes.",
  "error.path.illegal": "La ruta contiene caracteres que una línea de comandos reinterpretaría.",
  "error.root.unavailable": "La carpeta raíz no está disponible.",
  "error.git.missing": "Git no está instalado.",
  "error.git.failed": "Git no pudo iniciar un repositorio.",
  "error.server.unavailable": "No hay ningún servidor conectado, así que no se puede abrir un chat de pruebas.",
  "error.location.failed": "No se pudo abrir el proyecto.",
  "error.session.notFound": "Esa conversación ya no existe.",
  "error.session.failed": "No se pudo leer la conversación.",
  "error.session.move.failed": "El servidor rechazó mover la conversación.",
  "error.session.busy": "La conversación está trabajando. Inténtalo cuando termine.",
  "error.session.duplicate": "Esa sesión ya existe.",
  "error.copy.failed": "No se pudo copiar la carpeta.",
  "error.copy.partial": "La carpeta se copió, pero el resto de la conversión falló.",
  "error.move.failed": "No se pudo mover la conversación. Sus archivos siguen donde estaban.",
  "error.move.directoryMissing": "Falta la carpeta de destino.",
  "error.delete.locked": "La carpeta está en uso y no se pudo eliminar.",
  "error.delete.failed": "No se pudo eliminar la conversación.",
  "error.adopted.nothing": "Esta conversación ya está en su propia carpeta.",
  "error.convert.sameFolder": "Elige una carpeta fuera del chat de pruebas.",
  "error.convert.unavailable": "Convertir necesita la aplicación de escritorio; una ventana del navegador no tiene acceso a archivos.",
  "error.http.error": "El servidor rechazó la petición.",
  "error.network.error": "La aplicación no pudo conectar con su servidor.",
  "error.ipc.unavailable": "El acceso a archivos no está disponible. Reinicia la aplicación e inténtalo de nuevo.",
  "error.unknown": "Algo falló. Inténtalo de nuevo.",
}
