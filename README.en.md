<p align="center">
  <img src="assets/icon.svg" alt="dsh-plantuml logo" width="88">
</p>

<h1 align="center">dsh-plantuml</h1>

<p align="center"><strong>Render, preview, and edit PlantUML diagrams in DeepSeek Harness</strong></p>

<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

<p align="center">
  <a href="https://www.npmjs.com/package/@tanhonn/dsh-plantuml"><img src="https://img.shields.io/npm/v/%40tanhonn%2Fdsh-plantuml?logo=npm&label=npm" alt="npm version"></a>
  <a href="https://github.com/TanHonN/dsh-plantuml/actions/workflows/ci.yml"><img src="https://github.com/TanHonN/dsh-plantuml/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="https://github.com/TanHonN/dsh-plantuml/releases"><img src="https://img.shields.io/github/v/release/TanHonN/dsh-plantuml?display_name=tag" alt="GitHub release"></a>
  <a href="https://github.com/TanHonN/dsh-plantuml/blob/main/LICENSE"><img src="https://img.shields.io/github/license/TanHonN/dsh-plantuml" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@tanhonn/dsh-plantuml">npm package</a> ·
  <a href="https://github.com/TanHonN/dsh-plantuml/releases">GitHub Release</a> ·
  <a href="#installation-and-setup">Quick start</a>
</p>

<p align="center"><img src="assets/screenshots/conversation.webp" alt="dsh-plantuml conversation diagram card preview" width="880"></p>

Preview `plantuml` and `puml` code blocks in DeepSeek Harness web and desktop conversations and in the built-in sidebar Markdown preview. Unrendered diagrams keep a fixed-height preview area and render only as they approach the visible area. Each diagram card offers **Diagram**, **Code**, and **Edit** views.

## Installation and setup

Starting with plugin `0.1.6`, the supported DeepSeek Harness range is `>=0.4.0-rc.1 <0.5.0-0`. It starts at `0.4.0-rc.1` and excludes `0.5.0` and its prereleases. If you still use DSH `0.2` or `0.3`, use an earlier plugin release.

1. In DSH, open **Plugins → Add plugin** and enter `@tanhonn/dsh-plantuml` in the package name or URL field. You can also enter the absolute path to a local tarball or plugin directory.
2. Open **Plugins → dsh-plantuml → PlantUML rendering**, select a rendering mode, and click **Save**.
3. Check the sample diagram on the settings page to confirm that the selected renderer works.

When switching from the legacy GitHub package, note your custom settings and uninstall the old package before adding the npm package. Do not enable both packages at the same time.

| Rendering mode | Configuration |
| --- | --- |
| Auto-detect local command | The default. Searches the DSH Host’s `PATH` and, on macOS, the standard Homebrew binary directories. |
| Local JAR | Enter the absolute path to the JAR on the DSH Host. The Host must be able to run Java. On Windows, this mode is an alternative to using a batch launcher. |
| PlantUML server | Enter a base URL such as `http://localhost:8080/plantuml`. The plugin tries `/svg` first and falls back to `/png` if the server does not provide SVG. |

The DSH Host resolves commands and paths and makes network requests, including when you connect remotely. In server mode, the Host sends diagram source to the configured URL when it makes a render request. Choose a server you trust and apply the security profile appropriate to your deployment. The local command and JAR run in `SANDBOX` mode, which blocks external file and URL references. Keep diagrams self-contained when using either local mode. [PlantUML security profiles](https://plantuml.com/security)

All three modes prefer SVG so diagrams stay sharp when zoomed in. Diagram types that only produce raster images, such as Ditaa, can still be previewed as PNG.

Paste the following fenced block into a conversation message or a Markdown file opened in the built-in DSH preview.

````markdown
```plantuml
@startuml
Alice -> Bob: Hello
Bob --> Alice: OK
@enduml
```
````

## Conversation system prompt

By default, the plugin adds a short English instruction to the conversation’s system prompt. It guides the agent to use a code block labeled `plantuml` when asked to show a PlantUML diagram in the chat. In **Plugins → dsh-plantuml → PlantUML rendering → Diagram guidance for agents**, you can turn off the instruction or replace it with your own text. Clear the field or click **Restore default prompt** to use the built-in wording again. Click **Save** to apply changes to subsequent model requests.

## Conversation diagram cards

- **Preview during generation.** Unrendered blocks keep a fixed-height preview area. A block near the visible area can render once before the reply finishes, after matching `@start…` and `@end…` markers appear; other blocks start rendering only when they approach the visible area. If the source and render settings stay the same, the plugin reuses the earlier request. Syntax diagnostics appear after the reply finishes. In server mode, early previews also send the source to the configured server.
- **View a diagram or its source.** **Diagram** and **Code** have the same fixed height. Scroll inside the card to read long source. In **Diagram**, you can zoom, fit the diagram to the card, or drag to pan when it extends beyond the viewport. In fullscreen, you can also zoom with the scroll wheel, restore actual size, fit the diagram to the window, or press **Esc** to exit. On touchscreens, pinch to zoom or double-tap to switch zoom levels.
- **Edit a draft.** Once the reply finishes, open **Edit** to see the source and live preview side by side or stacked vertically in narrow cards. If rendering fails, the card shows an error and keeps the last successful preview. **Restore original** restores the source from the message. When the plugin can identify the message, recent drafts survive conversation switches. Copy the source or export a `.puml` file to keep your changes across a refresh.
- **Inspect syntax errors.** When the original message source first produces a syntax error, the card opens **Edit** automatically. It keeps the current view if you selected it manually or if focus is in the diagram area. If the renderer reports a valid line number, choose **Go to line N** to select that line in the source. Open **Error details** to view or copy the diagnostic. Enable **Include diagram source** to copy the source along with it.
- **Copy and export.** **Copy source** and `.puml` downloads use the current source, including any draft. Once that source renders successfully, the available downloads may include SVG, PNG, or PNG without the canvas background. For raster-only diagrams, you can download the original PNG.

## Sidebar Markdown preview

Open a Markdown file with DSH’s built-in preview. The plugin recognizes nonempty fenced code blocks explicitly labeled `plantuml` or `puml`. DSH handles ordinary code blocks and standalone `.puml` files as usual. If the plugin cannot reliably identify a block because it has the same source as another block, it leaves it as a code block.

- **Local rendering.** With a local command or JAR, diagram blocks render automatically as they approach the visible area.
- **Per-block sending.** In server mode, select **Send to server and render** to send the current source for that block. After editing a draft, select the button again to send the updated source.
- **Automatic sending for a specific server.** If you trust the configured server, enable **Automatically send sidebar diagrams to this server** in **PlantUML rendering** and click **Save**. The plugin can then send source when diagram blocks approach the visible area or when you edit a draft. Changing the server URL restores per-block sending. Enable the setting again and save to grant permission for the new URL.

Sidebar drafts are kept until you switch tabs or close the preview. Copy the source or export a `.puml` file to keep your changes. On touchscreens, scroll vertically in the sidebar and pinch to zoom in fullscreen.

## Rendering style

On the settings page, choose **PlantUML default**, **Light**, or **Dark** for the theme and **Standard** or **Hand-drawn** for the drawing style. Expand **Colors and font** to set the background, text, and arrow colors (`#RRGGBB`), font family, and font size. Leave fields blank to use theme defaults. Choose a font available to the renderer.

The live preview renders a built-in sequence diagram with the saved rendering mode. After you save, these styles become defaults for PlantUML diagrams in conversations and the sidebar Markdown preview. Styles in the diagram source can override them. Specialized diagram types such as Ditaa ignore these settings. In server mode, the settings preview sends the built-in sample with the selected styles.
