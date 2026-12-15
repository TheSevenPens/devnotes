---
description: The web shell - the painting app's window built to the shell spec, around a small demo app that keeps the contract; with a gallery of every control and the spec's conformance checks C1 to C13, run headless, with faults to show each check catches what it should.
---

# The web shell

> Draft 1, December 2026. Built to [the shell spec](../../painting-app-ui/shell-spec/README.md) and [its contract](../../painting-app-ui/shell-spec/contract.md); plan in [devnotes #117](https://github.com/TheSevenPens/devnotes/issues/117).

This is the first ready-made **shell**: the painting app's window (menu bar, tab strip, the two docks, the status bar, menus, flyouts, dialogs and notices) built exactly to the spec, for the web. An agent building the painting app starts from it and builds what is behind it. Behind it here is a **demo app**, just enough to keep the contract so that the shell can be tried and checked; it is not an example of how to build the painting app.

## The files

| File | What it is |
| --- | --- |
| `index.html` | The shell and the demo app. `?stage=2B` picks the stage (2A … 5B); `?theme=light` or `dark` |
| `gallery.html` | Every control alone ([Galleries](../../painting-app-ui/shell-spec/README.md#galleries)) |
| `conformance.mjs` | The checks C1 to C13, in headless Chromium |
| `src/shell.js` | The shell: the window, surfaces, menus, keys, tooltips, notices, dialogs, the canvas host, the docks, the status bar, and drawing the app's snapshot |
| `src/controls.js` | The controls, each a function that knows nothing of the app: icon button, section, setting row, check and choice rows, segmented switch, color panel, layer list |
| `src/commands.js` | The command registry: reads `commands.json`, filters by stage, turns keys into events and labels, finds clashes |
| `src/tokens.js` | Reads the spec's two files and turns `tokens.json` into CSS custom properties |
| `src/picker/` | The color picker reference's `picker.js` and `colour.js`, copied unchanged, so the shell is one folder |
| `src/icons.js` | One SVG path per icon name in `tokens.json`: the paths of the spec's `icons.json`, which the conformance check compares |
| `src/shell.css` | Every style, using only those custom properties for sizes and colors |
| `src/demo-app.js` | The demo app |
| `src/gallery.js` | The gallery page's code |

Here in the guide, the shell's pages read `tokens.json` and `commands.json` from `painting-app-ui/shell-spec/`. The color panel uses `src/picker/`, a copy of the [color picker reference](../../painting-app-ui/colour-picker-reference/README.md)'s code, which the conformance check compares with the original. So **serve the `docs/` folder**, not this one:

```
cd docs
python -m http.server
# open http://localhost:8000/build-a-pen-web-app/reference-shell/?stage=2B
```

## Using it for an app

1. **Copy the shell into the app's repository as one folder,** `shell/`:
   * `src/` without `demo-app.js` and `gallery.js`, into `shell/src/`. It includes `src/picker/`, the [color picker reference](../../painting-app-ui/colour-picker-reference/README.md)'s code, copied unchanged;
   * the spec's three files, `tokens.json`, `commands.json` and `icons.json`, into `shell/spec/`, where `loadSpec()` looks for them by default.
2. **Write the app** as an object with the contract's calls: `snapshot`, `isEnabled`, `run`, `setValue`, `thumbnail`, `attachCanvas`, `keyHeld`, and optionally `submenu` and `notes`. `demo-app.js` shows each one in the smallest form.
3. **Start it:** `window.shell = await createShell({ root, app, stage })`, and `window.app = app`. Link `shell/src/shell.css`. The shell calls `app.attachCanvas(host, shell)` once; keep `shell` to call `changed`, `notice`, `error`, `ask` and `pickFile`.
4. **Paint only on contacts the host owns:** `if (!host.owns(e)) return` at the top of the canvas's `pointerdown`. That is how a tap that closes a menu never paints.
5. **Run the checks on the app**, as below, at the end of every stage.
6. **Change nothing in `shell/`** to make the app fit. If the shell is wrong for the app, that is a bug in the shell or the spec: report it on #117.

## The checks

`node conformance.mjs` needs [Playwright](https://playwright.dev) (`npm i playwright`). It serves `docs/` itself, opens the shell at 1240 × 800, runs C1 to C13 in the dark and light themes at display scales 1, 1.5 and 2, and prints what fails. `--stage 4A` checks another stage. `--faults` then loads the shell thirteen more times, each with one rule broken on purpose (`?fault=` in `index.html`), and shows that the right check catches it. `--shots DIR` saves a screenshot of each run.

**On an app built behind the shell:** `node conformance.mjs --root <the app's repository> --page /stage-2b/ --tokens <the app's repository>/shell/spec/tokens.json --stage 2B`. The page must set `window.shell` and `window.app`, set `document.documentElement.dataset.ready` once it has started, and take `?theme=light` or `dark`. This was tried on a copy of the shell laid out as an app would lay it out, with the demo app as the app: all thirteen checks pass.

Results, December 2026, headless Chromium:

* **Stage 2B:** all thirteen checks pass in both themes at all three scales.
* **Stages 2A, 3A, 3C, 4A, 4B and 5B:** the same.
* **Faults:** all thirteen are caught, each by its own check.

| Fault (`?fault=`) | What it breaks | Caught by |
| --- | --- | --- |
| `wideDock` | the left dock is 260 wide | C1 |
| `noShortcut` | menus hide their shortcuts | C2 |
| `noTip` | one tool button has no tooltip | C3 |
| `tallRows` | setting rows are 34 high | C4 |
| `narrowField` | number fields are 24 wide | C5 |
| `statusPushes` | a long status line wraps and the status bar grows | C6 (and C1) |
| `menuOffscreen` | menus open below the window | C7 |
| `tapThrough` | a tap that closes a menu also reaches the canvas | C8 |
| `clash` | Eyedropper also takes B | C9 |
| `themeLeak` | the light theme dims the canvas | C10 |
| `minCut` | the status bar is wider than the minimum window | C11 |
| `keysInFields` | shortcuts work while typing in a field | C12 |
| `rebuildRows` | the brush panel's rows are built again on every tool or brush switch | C13 |

## What the gallery found

Before it was wired into the window, each control was checked in the gallery at 210, 240, 260, 320 and 380 units, in both themes, disabled, and with data at its limits. That found three faults the conformance checks had not, because the app's own data never reached the limits:

* **Number fields with spin buttons** showed "100" for 1000: the spin buttons took a third of the 48-unit field. The shell now draws number fields without them; the slider beside each does their job.
* **A long section title** wrapped onto three lines and made its header taller. Titles now stay on one line, cut with an ellipsis.
* **The color row** of swatches, swap and hex was marked as a setting row but is 40 high. It is now its own kind of row.

One limit remains: at 210 units, narrower than the real dock, layer names are cut to a word. The dock is 240, where they fit.

## Known limits

* The demo app has one document; Open, Save, the tabs' close buttons and the stage 3 and 5 tools are shown, disabled with the reason "Not in this demo app".
* Pen pressure is not used; the demo paints round dabs of the brush's size.
* The shell is checked in Chromium only.
