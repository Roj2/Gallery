# Contributing

Gallery is a personal project, built around how I use it. Bug reports are welcome. For a new
feature, please open an issue first, because I may not want it in the app even if it is good.
Forks are always fine.

## Reporting a bug

Include the Gallery version (in **About**), Windows or Android and its version, the steps,
and what you expected. Please do not attach private photos. For security problems, see
[SECURITY.md](SECURITY.md).

## Making a change

1. Set up the project with the [README](README.md#prerequisites), and read
   [docs/architecture.md](docs/architecture.md) for how it fits together.
2. Try it in the real app with `npm run tauri dev`. The browser preview cannot save, rename
   or delete.
3. Check both the Windows and the touch layout, in light and dark.
4. Run `npm test`, `npm run test:rust` and `npm run build`, which also checks the types.
5. Add a line under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md), written for someone
   who uses the app.

The tests do not cover the screens or the editor, so say in the pull request what you tried.

Contributions are released under the [MIT license](LICENSE).
