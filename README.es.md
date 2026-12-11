<div align="center">

<h1>Scratch Chat</h1>

<p>Empieza con una conversación, termina con un proyecto.</p>

<p>Un plugin para OpenCode Desktop V2 que te permite explorar ideas sin crear un proyecto primero.</p>

<p>
  <a href="https://www.npmjs.com/package/opencode-scratch-chat"><img src="https://img.shields.io/npm/v/opencode-scratch-chat?style=flat-square" alt="versión en npm"></a>
  <a href="https://x.com/javicordero_dev"><img src="https://img.shields.io/badge/X-@javicordero__dev-000000?style=flat-square&amp;logo=x" alt="X"></a>
</p>

<p><a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="https://github.com/javicordero/opencode-rune-scratch-chat">Rune version</a></p>

</div>

Por defecto, OpenCode te obliga a iniciar cada sesión dentro de un proyecto.

Cada vez que tenía una idea para un nuevo proyecto, abría una conversación en ChatGPT o Claude, iteraba sobre ella hasta darle forma y, una vez definida, le pedía a la IA que me generase un prompt para llevarlo a OpenCode y comenzar el desarrollo.

¿Por qué no hacer todo este proceso directamente desde OpenCode?

De esta necesidad nace Scratch Chat. Inicia una conversación sin necesidad de tener un proyecto, explora tus ideas y conviértelas en un proyecto cuando estén listas, conservando los archivos y el historial de la conversación.

Sin cambiar de herramienta. Sin copiar prompts. Sin perder el contexto.

![Vista previa animada de Scratch Chat](docs/assets/teaser.gif)

## Características

- **Nuevo chat scratch** — Inicia una conversación sin seleccionar ni crear un proyecto.
- **Convertir en proyecto** — Convierte un chat scratch en un proyecto independiente, conservando sus archivos y el historial de la conversación.
- **Nuevo proyecto** — Crea un proyecto, elige su ubicación, inicializa Git y empieza a trabajar sin salir de OpenCode.

## Instalación

### Usando tu agente de IA

Copia y pega este prompt en tu agente:

```text
Instala opencode-scratch-chat para OpenCode Desktop V2 añadiéndolo al array de plugins de mi opencode.json global. Conserva mi configuración actual y reinicia OpenCode.
```

### Instalación manual

Añade el plugin a tu `opencode.json` global:

```json
{
  "plugins": ["opencode-scratch-chat"]
}
```

Reinicia OpenCode y comprueba Ajustes → Extensiones → Plugins.

Disponible en [npm](https://www.npmjs.com/package/opencode-scratch-chat).

## Atajos

| Acción | Atajo |
| --- | --- |
| Nuevo chat scratch | `Ctrl+Alt+Shift+N` |
| Nuevo proyecto | `Ctrl+Alt+Shift+M` |
| Convertir en proyecto | `Ctrl+Shift+C` |

Los atajos se pueden personalizar en los ajustes de OpenCode.

También puedes cambiar la ubicación del espacio de trabajo scratch y activar o desactivar la inicialización de Git para los proyectos nuevos.

## Compatibilidad

- OpenCode Desktop V2 (versión objetivo: 2.4.5).
- Windows, macOS y Linux.
- Git instalado.

Actualmente verificado en Windows. macOS y Linux están pendientes de validación manual.

La API de plugins de interfaz es experimental y puede introducir cambios incompatibles entre versiones de OpenCode. Los espacios de trabajo scratch ofrecen separación organizativa, no un sandbox de seguridad.

## Documentación

- [Arquitectura](docs/ARCH.md)
- [Limitaciones](docs/LIMITATIONS.md)
- [Desarrollo y validación](docs/VALIDATION.md)
- [Changelog](CHANGELOG.md)

## Autor

Desarrollado y mantenido por Javier Cordero.

Sígueme para conocer nuevos proyectos, desarrollo de software y experimentos con IA.

[GitHub](https://github.com/javicordero) · [X / Twitter](https://x.com/javicordero_dev) · [LinkedIn](https://www.linkedin.com/in/javier-cordero-toscano/)

## Licencia

[MIT](LICENSE)

Un plugin independiente y de código abierto para OpenCode.
