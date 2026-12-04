# Contributing to BrowserLinux

Contributions to the Chrome extension, documentation, and bug reports are
welcome. Our expectations for participation are in the [Code of Conduct](CODE_OF_CONDUCT.md).

## Report a bug or propose a change

Search existing issues before opening one. For a bug, include the expected
behavior, steps to reproduce it, and your Chrome and BrowserLinux versions.
For VM issues, include the selected Unkernel release and Linux image. For a
feature, describe the workflow you want to improve and how you would use it.
[GitHub issues](https://github.com/aravind-manoj/BrowserLinux/issues)

Remove credentials such as Tailscale auth keys and personal information from
logs and screenshots. Keep guest disks and snapshots private. Follow the
private reporting instructions for potential vulnerabilities. [Security policy](SECURITY.md)

## Develop locally

Use Bun and Chrome 137 or later. Run `bun install --frozen-lockfile` to install
dependencies and `bun run dev` to start WXT with live reload. For the project
layout and local conventions, see the [repository guidelines](AGENTS.md).

Run `bun run compile` and `bun run build` before opening a pull request. Load
`.output/chrome-mv3` as an unpacked extension and test the affected flow.
For VM lifecycle changes, exercise the relevant controls from the side panel
and confirm the resulting state in the console. For UI changes, check both
themes. [Build and load](README.md#build-and-load)

## Open a pull request

Use a short commit subject such as `fix: preserve suspended sessions`.
Describe the change and how you verified it, link any related issue, and
include screenshots for visible UI changes.
