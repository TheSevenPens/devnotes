# Architecture reference

The three layers of the [Architecture](../architecture.md) page, in miniature, with two user interfaces on one core, and checks that they stay separate.

| File | What it is |
| --- | --- |
| `src/document.js` | Layer 1, the document model: layers of marks, undo, the colour under a point |
| `src/interaction.js` | Layer 2, the interaction model: tools, brush, view, commands, modifiers held by sources, what a pen stroke does |
| `src/shells/desktop.js` | Layer 3, a desktop presentation: keys (with tap-or-hold E), a slider, its own layout |
| `src/shells/tablet.js` | Layer 3, a tablet presentation: a rail of tap and hold buttons, a dial, another layout and zoom |
| `test.mjs` | Checks AR1–AR4 |
| `check-faults.mjs` | Puts 5 known mistakes back one at a time; each must fail its check |

```
node test.mjs
node check-faults.mjs
```

It is not an app: events are plain objects, so the checks can drive both presentations. Do not copy it; use its checks as a list of what to test.
