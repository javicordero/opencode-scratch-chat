<h1 align="center">Scratch Chat</h1>

<p align="center"><strong>Empieza con una conversación, termina con un proyecto.</strong></p>

<p align="center">Un plugin nativo para OpenCode Desktop que te permite explorar ideas sin crear un proyecto primero.</p>

<p align="center">
  <a href="LICENSE"><img alt="Licencia: MIT" src="https://img.shields.io/badge/license-MIT-242424?style=flat-square&labelColor=161616"></a>
  <a href="docs/INSTALL.md"><img alt="Plataformas: Windows y Linux" src="https://img.shields.io/badge/platform-Windows%20%C2%B7%20Linux-242424?style=flat-square&labelColor=161616"></a>
  <a href="plugin.toml"><img alt="Versión 2.1.2" src="https://img.shields.io/badge/version-2.1.2-242424?style=flat-square&labelColor=161616"></a>
  <a href="plugin.toml"><img alt="Contrato de plugins 1.20" src="https://img.shields.io/badge/contract-1.20-242424?style=flat-square&labelColor=161616"></a>
  <a href="https://x.com/javicordero_dev"><img alt="X: @javicordero_dev" src="https://img.shields.io/badge/X-@javicordero__dev-000000?style=flat-square&logo=x&logoColor=white"></a>
</p>

<p align="center">
  <strong>¿Te gusta Scratch Chat?</strong><br>
  <a href="https://ko-fi.com/javicordero"><img alt="Apoya su desarrollo en Ko-fi" src="https://img.shields.io/badge/Apoya%20su%20desarrollo%20en%20Ko--fi-242424?style=flat&amp;logo=ko-fi&amp;logoColor=white" height="26"></a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="https://github.com/javicordero/opencode-scratch-chat/tree/legacy/electron">Electron 1.x</a>
</p>

Por defecto, OpenCode te obliga a iniciar cada sesión dentro de un proyecto.

Cada vez que tenía una idea para un nuevo proyecto, abría una conversación en ChatGPT o Claude, iteraba sobre ella hasta darle forma y, una vez definida, le pedía a la IA que me generase un prompt para llevarlo a OpenCode y comenzar el desarrollo.

¿Por qué no hacer todo este proceso directamente desde OpenCode?

De esta necesidad nace Scratch Chat. Inicia una conversación sin necesidad de tener un proyecto, explora tus ideas y conviértelas en un proyecto cuando estén listas, conservando los archivos y el historial de la conversación.

Sin cambiar de herramienta. Sin copiar prompts. Sin perder el contexto.

[![Un chat scratch sobre un temporizador se convierte en proyecto y conserva la conversación y los archivos](docs/media/demo-es.webp)](https://raw.githubusercontent.com/javicordero/opencode-scratch-chat/main/docs/media/demo-es.mp4)

<p align="center"><sub><a href="https://raw.githubusercontent.com/javicordero/opencode-scratch-chat/main/docs/media/demo-es.mp4">Ver el vídeo con sonido</a> · 0:18 · MP4 · Recreación animada de la interfaz</sub></p>

## Características

- **Nuevo chat scratch** — Inicia una conversación sin seleccionar ni crear un proyecto.
- **Convertir en proyecto** — Convierte un chat scratch en un proyecto independiente, conservando sus archivos y el historial de la conversación.
- **Nuevo proyecto** — Crea un proyecto, elige su ubicación, inicializa Git y empieza a trabajar sin salir de OpenCode.
- **Chats scratch** — Mantén tus conversaciones scratch organizadas dentro de un grupo de proyectos compartido.
- **Buscar actualizaciones** — En Linux, comprueba, descarga, verifica e instala una versión más reciente desde los ajustes del plugin tras confirmar, con notas y copia de seguridad.

## Instalación

Esta versión es para **OpenCode Desktop nativo (Rune)**. Si aún usas Electron, conserva [la versión 1.2.2](https://github.com/javicordero/opencode-scratch-chat/tree/legacy/electron). Si ya tienes Scratch Chat en Rune, actualiza en el mismo perfil con `--force` (Linux) o `-Force` (Windows).

### Usar tu agente de IA

Copia y pega este prompt en tu agente:

```text
Instala el plugin Scratch Chat para OpenCode Desktop desde https://github.com/javicordero/opencode-scratch-chat usando el script de instalación para mi sistema operativo. Conserva mi configuración y mis espacios de trabajo existentes. Cuando termines, dime que debo reiniciar OpenCode y aceptar el aviso de confianza del plugin.
```

### Instalación manual

Clona el repositorio:

```sh
git clone https://github.com/javicordero/opencode-scratch-chat.git
cd opencode-scratch-chat
```

**Windows**

```powershell
powershell -NoProfile -File scripts/install.ps1
```

**Linux**

```sh
bash scripts/install.sh
```

Los comandos usan el perfil `dev`. Para `stable` o `beta`, añade `--channel stable` en Linux o `-Channel stable` en Windows, sustituyendo `stable` por tu canal. Cada perfil guarda sus propios ajustes.

Reinicia OpenCode y selecciona **Enable**. Scratch Chat usa `process` para archivos y Git, `network` solo para comprobar actualizaciones y `server-write` para sesiones y proyectos.

Consulta la [guía de instalación](docs/INSTALL.md) para actualizaciones, desinstalación y solución de problemas.

## Atajos

| Acción | Atajo |
| --- | --- |
| Nuevo chat scratch | `Ctrl+Alt+Shift+N` |
| Nuevo proyecto | `Ctrl+Alt+Shift+M` |
| Convertir en proyecto | `Ctrl+Shift+C` |

Los atajos se pueden personalizar en los ajustes de OpenCode.

También puedes cambiar la ubicación del espacio de trabajo scratch, configurar la inicialización de Git y elegir si se muestran las acciones en la barra de título.

## Compatibilidad

- OpenCode Desktop con contrato de plugins 1.20 o una versión 1.x más reciente compatible.
- Windows y Linux.
- Git instalado.

Los espacios de trabajo scratch ofrecen separación organizativa, no un sandbox de seguridad.

## Documentación

- [Instalación](docs/INSTALL.md)
- [Arquitectura](docs/ARCH.md)
- [Limitaciones](docs/LIMITATIONS.md)
- [Publicación](docs/RELEASING.md)
- [Changelog](CHANGELOG.md)

## Autor

Creado y mantenido por Javier Cordero.

Sígueme para nuevos proyectos, desarrollo de software y experimentos con IA.

[GitHub](https://github.com/javicordero) · [X / Twitter](https://x.com/javicordero_dev) · [LinkedIn](https://www.linkedin.com/in/javier-cordero-toscano/)

## Licencia

[MIT](LICENSE)

Un plugin independiente y de código abierto para OpenCode Desktop.
