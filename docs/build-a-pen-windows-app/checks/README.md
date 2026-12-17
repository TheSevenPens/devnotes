---
description: >-
  The check manifest - one machine-readable row for every check ID the Windows
  track must account for, built from the guide's check tables and the web
  references' checks and faults, with where each is s
---

# The check manifest

The second Windows run asked for this ([devnotes #148](https://github.com/TheSevenPens/devnotes/issues/148)): instead of each run hunting through the pages for check IDs and building its own coverage table, the guide ships one list. [Testing](../5-testing.md#the-core-checks-ported-by-id) still says _account for every ID_; this is the list to account against.

## The files

| File                | What it is                                                                                                                                                  |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `manifest.json`     | The list: `pen-check-manifest/1`, one row per check                                                                                                         |
| `make-manifest.mjs` | Builds it from the pages and the references: `node docs/build-a-pen-windows-app/checks/make-manifest.mjs`. With `--check`, fails if the list is out of date |

The manifest is generated, never edited by hand. To change a check, change its page or its reference, then run the script.

## A row

| Field           | What it holds                                                                                                                                                                                                                                                                                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`            | The check's ID, as the page gives it. IDs are unique within a page, not across the guide: `page` and `id` together name a check                                                                                                                                                                                                              |
| `area`, `stage` | What it checks, and the stage it belongs to (`1`, `2A` … `5B`; `every` for checks run at every stage; `measure` for measurement pages)                                                                                                                                                                                                       |
| `page`          | The table row that states it, as `path#Lline`                                                                                                                                                                                                                                                                                                |
| `assertion`     | The row's text: what must hold, and what failing looks like                                                                                                                                                                                                                                                                                  |
| `reference`     | The web reference's test for it, as `path#Lline`, or null. Its inputs, fixtures and limits are the ones a port uses                                                                                                                                                                                                                          |
| `faults`        | The mistakes the reference puts back (`check-faults.mjs`) that this check must catch. A port puts each back too                                                                                                                                                                                                                              |
| `platforms`     | `web` and `windows`, or `windows` only for the Windows track's own checks                                                                                                                                                                                                                                                                    |
| `windows`       | Where Windows stands: **`supplied`** (already code the run receives, such as the shell's C1 to C17, K3 and K4), **`port`** (a web test exists: port it by ID), **`write`** (stated on a page, with no test yet: write one), **`review`** (an item of the [evaluation checklist](../../build-a-pen-web-app/checklist.md), judged, not tested) |

## How a run, or the foundation, uses it

* **The coverage table is this list plus one column:** the test that checks each row. A row with no test, or a fault that no test catches, is reported, as [Testing](../5-testing.md#putting-faults-back) says.
* **`write` rows are the gaps.** Most are the Windows track's own checks (WA, WS, V, WI, WP, WF, BD) and live-input checks with no web test. The [foundation](../foundation.md) build is where the ones it owns get tests, once, so runs receive them as `supplied`.
* **Expected values and limits are not copied into the list.** They live in the reference's test and on the page, and the list points to both. Copying them would give two places to change and one to forget.

## What the list says today

Generated December 2026: 427 rows. 19 supplied, 234 to port, 112 to write, 62 checklist items to review; 200 rows have at least one fault. The counts are in the file's `counts`, and change as pages and references do.
