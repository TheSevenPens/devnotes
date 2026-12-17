---
description: >-
  Basic drawing acceptance for the Windows track - launch the ordinary app with
  no test flags, draw through the operating system, and prove the stroke
  appears, stays, and lets the next one start. Checks
---

# Basic drawing acceptance

> **New, December 2026,** from the second Windows run ([devnotes #148](https://github.com/TheSevenPens/devnotes/issues/148#issuecomment-7751630917)). That run passed 259 automated cases, 108 fault proofs and 140 speed trials, and on the first hands-on try the pen drew nothing and the mouse crashed the app. Every check had tested a part; none had launched the app and drawn.

**A stage is not done until a person could open it and draw.** Basic drawing acceptance is the check that says so. It is short, it runs before anything expensive, and nothing else stands in for it: a replay, a unit test, a speed trial or a history count cannot pass it.

## The rules

* **The ordinary app.** Launch the normal Release executable the way a person would: no test flags, no input API override, the normal settings and window layout. If the app needs a flag to draw, it fails.
* **Through the operating system.** Input comes through Windows: the mouse with `SendInput`, the pen with injected pointer input ([Testing](5-testing.md#pen-input-without-a-person)). Calling the app's own methods is not acceptance.
* **Only while the app is in front.** Bring the window to the front, check it is the foreground window before each stroke, and stop with "could not run" (not a failure) if something else comes forward. Never while Seven might be using the PC without saying so first.
* **Look at the screen.** Capture the canvas before contact, mid-stroke, and after lift with the pointer moved away. Assert **new brush-colored pixels along the intended path**, that they stay after the lift, and that the right layer changed. Two matching blank images, a history step, or a non-empty buffer cannot pass.
* **A missing mark, a crash, a hang, or not being able to draw again fails the stage.** Fix it and run acceptance again before any speed trial.

## The checks

| Check | What it does                                                                   | Fails when                                                                                    |
| ----- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| BD1   | Cold start, then one full-pressure stroke with the left mouse button           | No ink under the path while drawing, or none after the lift                                   |
| BD2   | Ten distinct strokes in a row                                                  | Any stroke missing, merged with the previous one, or erasing an earlier one                   |
| BD3   | Ten seconds of continuous drawing                                              | Ink stops, lags behind by more than the brush's smoothing, or the app hangs                   |
| BD4   | Hold still for two seconds mid-stroke, then continue                           | The stroke ends, a blob grows where the brush has no build-up, or the continuation is missing |
| BD5   | Cross every edge and every corner of the page and of the canvas, and come back | A crash, a stroke cut where it should continue, or ink outside the page                       |
| BD6   | Release outside the canvas, then start another stroke                          | The first stroke never ends, or the second does not start                                     |
| BD7   | Rapid zigzags                                                                  | Missing segments, straight chords across turns, or a crash                                    |
| BD8   | Switch brush and draw at once                                                  | The first stroke after the switch is missing or uses the old brush                            |
| BD9   | Paint, erase, undo and redo                                                    | Any step without its visible result                                                           |
| BD10  | Alt+Tab away and back, then draw at once                                       | The first stroke after coming back is missing                                                 |
| BD11  | Resize the window, zoom, pan and rotate the view, then draw                    | Ink not under the pointer, or missing                                                         |
| BD12  | Leave the app idle for one minute, then draw                                   | The first stroke after idling is missing or late                                              |

**Then the same with injected pen input,** where it applies, so the pen path is checked as well as the mouse's: with pressure, and with the eraser end.

**Save the evidence:** the build, the screenshots, the event log, the random seed of any random path, the exit code or time-out, and anything that differed from ordinary startup.

## When it runs

* **From the first stage that draws,** and from step 0 when the run starts from [the foundation](foundation.md).
* **At each integration:** the shell, the layers, the documents.
* **After any change to input or rendering.**
* **Before any speed trial,** and before tagging a stage.
* **On the final build** handed to Seven.

It takes about a minute. Run it before the speed gate, never after: a stage that cannot draw has nothing to time.

## The real pen

Automated acceptance uses the mouse and injected pen input, and injection reaches only one input API ([Testing](5-testing.md#pen-input-without-a-person)). So:

* **A person confirms the first physical pen stroke on the default input API** before a stage is called ready. On Seven's PC the default was Wintab, which no automated path reached in the second run.
* Until then, the stage's real-pen status is _pending_, and the report says so in its first lines.

## Reporting

Report five things separately, for every stage: **the build**, **the component tests**, **ordinary drawing** (this page), **speed**, and **the physical pen**. A tag made on automated results only says so. A run that reaches its time limit with acceptance failing ends with that failure at the top of its report, not with a "ready".

Log the **time to the first visible stroke** in the ordinary app, beside the time to final qualification: it is the first sign that a run is on track.
