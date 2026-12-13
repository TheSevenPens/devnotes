# Layer stack model

The working rules behind [Layer management](../layer-management.md): layers with stable ids, groups, visibility, locks, alpha lock, opacity, blend modes, the paper, an adjustment layer, isolated and pass-through groups, transparent export, and undo. No user interface; small pictures of a few pixels, so every expected value can be worked out by hand.

* **Run the checks:** `node test.mjs` (Node 18 or later; nothing to install).
* **Confirm the checks can fail:** `node check-faults.mjs`.

| File | Contents |
| --- | --- |
| `layerstack.js` | The model |
| `test.mjs` | Checks LM1–LM11 |
