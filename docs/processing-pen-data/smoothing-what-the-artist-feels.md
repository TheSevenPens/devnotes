---
description: Stroke smoothing from the artist's side - why strokes are not smooth, what smoothing costs (lag), the kinds of smoothing apps use, smoothing already inside the tablet, pressure smoothing, per-brush settings, the artifacts smoothing causes, what to call it, and how a person tests it with a real pen. The pilot chapter for teaching from the dev notes (devnotes #128).
---

# Smoothing: what the artist feels

> **A pilot chapter** ([devnotes #128](https://github.com/TheSevenPens/devnotes/issues/128)). It is written to be taught from: an agent should be able to explain smoothing from it, build a test app from it, or judge an app's smoothing from it. Its knowledge comes from Seven's experience with about 130 drawing tablets and pen displays, his [drawing tablet docs](https://docs.sevenpens.com/drawtab/guides/drawing/drawing-smooth-strokes), and the apps' own documentation and code. Where something is believed rather than measured, the page says so.

[Position smoothing](position-smoothing.md) explains the techniques: the moving averages, Krita's four modes, curve fitting. This page explains what those techniques are *for*, and how they feel to the person holding the pen. Read it first.

## A few words first

* A **sample** is one report from the pen: a position, a pressure and the time. A pen sends between 100 and 300 a second.
* **Smoothing** changes the samples before the brush draws them, so the line comes out smoother than the hand and the hardware made it.
* **Lag** is how far the drawn line trails behind the pen tip.
* **Wobble** and **jitter** are the unwanted wiggles smoothing removes. *Wobble* is a regular waviness most tablets show on slow diagonal lines; *jitter* is random noise.

## Why strokes are not smooth to begin with

A stroke drawn with a pen is never perfectly smooth. The causes are in the hardware and in the hand ([Drawing smooth strokes](https://docs.sevenpens.com/drawtab/guides/drawing/drawing-smooth-strokes)):

* **The tablet.** All tablets show some diagonal wobble, and some random noise.
* **The surface.** A very smooth surface (an iPad's glass, for example) lets the pen slip off the intended path.
* **The hand and arm.** Drawing from the wrist rather than the shoulder, or at an awkward angle, makes a less steady line.
* **Speed.** **Slow strokes are the least smooth.** A fast stroke carries the hand through small errors; a slow one shows every one of them.

Smoothing is one remedy among several. Artists also zoom in, rotate the canvas to suit the hand, or use a felt nib. An app cannot change those, but it should know that its smoothing is fighting the slow, careful strokes most of all.

## The cost: lag

**Smoothing works by holding the line back,** so all smoothing adds lag. Every app's ordinary smoothing produces good, clean strokes; what differs is how much lag it costs, and how the artist feels it.

**Lag is a distance, not a time.** A delay of 50 ms at a slow speed is a gap of a few pixels; at a fast speed, the same 50 ms is a long gap. So:

* **Slow strokes hide lag.** Someone inking slowly and carefully may not notice it at all. Slow strokes are also where smoothing helps most, so this is where to spend it.
* **Fast strokes show it,** because the pen travels further in the same time.
* **Very short, fast strokes hide it again.** A flick that lasts 0.2 seconds is over before the gap can be seen.
* **Handwriting shows it worst.** Writing is fast, with sudden changes of direction: the line cuts corners, so a capital A gets a rounded top, and small parts of letters can go missing.
* **Sometimes the lag is wanted.** An artist who turns smoothing up for a long, perfectly smooth curve accepts the lag as the price.

**Lag is more visible on a pen display than on a pen tablet.** On a pen display (a screen you draw on directly), the pen tip and the drawn line are on the same glass, so the gap is right there to see. On a pen tablet (a pad without a screen), the tip is on the pad and the line is on the monitor, so the same lag is much less noticeable. Seven would like to test this one day: ask people who dislike lag to cover their pen display with a sheet of paper, use it like a pen tablet, and see whether the lag still bothers them.

**Pen displays may also have more lag.** *Believed, not measured.* The pen display's digitizer (the part that senses the pen) sits under the screen, and the screen gives off electromagnetic noise. Wacom has said the digitizer must compensate for that noise. How it does so is not public, but the general belief is that it adds some lag.

## Four ways apps smooth

| Kind | What it does | How it feels |
| --- | --- | --- |
| **Filtering** (moving averages such as the EMA) | Each new sample is pulled part of the way towards the ones before it | Clean lines in every app that does it; the lag is always felt. The common kind |
| **Prediction** (Procreate) | The app guesses a little way ahead along the pen's path and draws there | Seems more responsive than it is: it hides part of the lag |
| **Correction after the stroke** (Procreate, Clip Studio Paint) | The stroke is drawn as it comes, then redrawn smoother once the pen lifts | No lag while drawing, but the artist does not see the final line until after lifting; a sharp corner can be taken for a curve and rounded |
| **The pulled string** (Krita's Stabilizer with its delay, Lazy Nezumi) | The pen drags a weight on a string; the line is drawn where the weight goes, and nothing is drawn until the string is pulled tight. The app draws the string or a circle, so the artist sees the connection | Very steady lines for slow, deliberate inking. Some artists love it; to others, Seven included, it feels disconnected from the pen |

Filtering is the one every app needs. The other three are additions for particular kinds of drawing. [Position smoothing](position-smoothing.md) covers how each is built.

## Smoothing already inside the tablet

Many tablets and drivers smooth the position before the app ever sees it. Its purpose is not artistic: it suppresses jitter from electromagnetic noise. From Seven's testing and from tablet tester Kuuube's ([Pointer lag](https://docs.sevenpens.com/drawtab/core/pointer-lag)):

* **It is small,** far less than an app's smoothing, and too little to cause the hooks and shoelaces described below.
* **It feels "floaty":** a subtle extra lag, as if the pointer were drifting very slightly behind the pen.
* **It differs little between brands.** Between the best and the worst pen display, the difference is perhaps 10 to 15%. Wacom has the least; Huion a little more, close to Wacom; XP-Pen a little more than Huion. No device has none at all, and none has a great deal: on every pen display, some lag between the tip and the pointer is always visible.
* **Most people cannot tell it is there,** because they have never used a tablet without it. It takes many tablets to have something to compare with.

An app's smoothing adds to this. An app cannot remove it, and should not try to measure the pen against a smoothing-free ideal it will never receive.

## Pressure smoothing is separate

Smoothing is not only for position. **Pressure smoothing** removes jumps in the pressure reading ([Pressure smoothing](https://docs.sevenpens.com/drawtab/guides/customizing/pressure-smoothing)).

**Why it matters.** Almost all EMR pens (the kind Wacom, Huion and XP-Pen make, powered by the tablet) are hypersensitive at the light end. Near the **initial activation force** (the lightest press that registers), a tiny change in hand pressure swings the reading between 0 and 20%. That makes a bumpy stroke. A [pressure curve](pressure-curves/README.md) helps; **a pressure curve plus pressure smoothing helps more** than either alone.

**Keep it separate from position smoothing.** Pressure smoothing on its own adds no position lag. Rebelle lets the artist smooth pressure and position independently. Krita offers pressure smoothing only inside its Weighted position smoothing, so to fix a pressure problem the artist must also take position lag they did not want. **Rebelle's model is the better one:** two separate settings.

## Smoothing belongs to the brush

**Both settings, position and pressure, belong to each brush,** not to the whole app. Two reasons:

* **Feel.** Smoothing is part of a brush's character. Settings that change no number an artist would name still change how a brush feels: one brush feels like a slippery crayon, another like chalk. Smoothing contributes to that.
* **Use.** A brush for long, flowing, fast strokes needs little smoothing, and so keeps its lag low. A brush for slow, careful work faces hand jitter and digitizer noise, needs more, and its lag does not show at slow speeds anyway. Re-setting smoothing on every brush switch is irritating.

So each brush keeps its own smoothing, as it keeps its own size and pressure curve ([Each brush keeps its own settings](../build-a-pen-web-app/painter/4-brushes-and-tools.md#each-brush-keeps-its-own-settings)).

## Adjusting smoothing by speed

Since slow strokes need smoothing and fast ones show its lag, it is tempting to make smoothing change with speed automatically.

* **Krita's Weighted mode already does this,** without saying so: its smoothing window shrinks as the pen moves faster ([Position smoothing](position-smoothing.md), section *Weighted smoothing*).
* **Clip Studio Paint offers it as a choice,** *Adjust by speed*: more stabilization when drawing slowly, or when drawing quickly. What it changes, and by how much, is not documented. Seven has sometimes found it gives a better result.

**Recommendation for now: give the artist explicit control,** and do not add an automatic change the artist cannot see or understand. If an app adjusts by speed, it should say so, and say how. Testing what Clip Studio Paint does is [devnotes #137](https://github.com/TheSevenPens/devnotes/issues/137).

## The artifacts smoothing causes

Two flaws show up at the ends of fast strokes. Both start with the hand; smoothing is believed to make them worse.

**Hooks at the start** ([Hooks at start of strokes](https://docs.sevenpens.com/drawtab/troubleshoot/tsg-strokes-hooks-at-start)). In a quick flick, the pen lands while still travelling in the direction it came from, then turns. A stroke heading northeast, flicked down from above, first moves a little south. The first few samples point the wrong way, and the line starts with a hook. *Believed, not proven:* smoothing exaggerates it.

**Shoelaces at the end** ([Shoelaces at end of strokes](https://docs.sevenpens.com/drawtab/troubleshoot/tsg-shoelaces-at-end-of-strokes)). A stroke that ends in a fast flick covers a long distance with only a few samples. On some pens, pressure is updated at half the rate of position (100 times a second while position comes 200 times), so as the pen lifts, the pressure falls in visible steps, and the end of the line trails off in a long, thin "shoelace". *Believed, not proven:* lag is involved too, because people have fixed shoelaces by changing their smoothing. The exact mechanism is not known.

**Technique improves both:** a more careful landing, and ending a line slowly rather than flicking away.

## The end of the stroke

With smoothing on, the drawn line is still behind the pen when the pen stops or lifts. Apps differ in what happens then: some let the line catch up to the pen, some leave it where the smoothing had reached. [Pressure and smoothing](../build-a-pen-web-app/painter/3-pressure-and-smoothing.md#the-catch-up-at-the-end-of-a-stroke) describes the catch-up the guide builds. What Krita, Clip Studio Paint and Rebelle each do, and which feels better for which kind of drawing, is being tested in [devnotes #137](https://github.com/TheSevenPens/devnotes/issues/137); this section will say when that is known.

## What to call it, and how to show it

**Smoothing or stabilization?** Artists use the two words interchangeably, about half and half. A useful distinction, used in these pages:

* **Smoothing** is filtering the samples, as a moving average does.
* **Stabilization** is broader: smoothing, plus techniques like the pulled string, and on-screen aids that show or control it.

**The scale.** A strength from 0 (none) to 100 (the most), as Clip Studio Paint has, is easy to understand. Krita's *distance* is not: Krita's own manual describes it loosely, and in its code it is a window along the stroke, measured in pixels, that shrinks with speed ([Position smoothing](position-smoothing.md), section *Weighted smoothing*). An artist adjusting it has no way to know that. If an app shows a technical unit, it should also say what a larger number does: "more smoothing, more lag".

**How much is enough.** From Seven's tablet reviews: to remove most tablets' diagonal wobble, Krita's Weighted smoothing at a distance of 130 to 200, or Clip Studio Paint's Stabilization at about 50. Some tablets need only 100 in Krita. These are a starting point for an app's defaults, not a rule.

## Testing smoothing with a real pen

Numbers can show lag, but a person with a pen judges it. Two tests, both from Seven's practice:

1. **The desktop test.** With no app open, move the pen around an empty desktop and watch how far the mouse pointer trails the tip. This shows the lag from the tablet, its driver and the operating system, before any app adds its own. It works best on a pen display, where tip and pointer are on the same glass. Repeat in the app, with its smoothing off, then at its usual setting: the difference is what the app adds.
2. **The writing test.** Write your name, or a sentence, quickly. Too much smoothing rounds sharp corners (the top of a capital A) and drops small parts of letters. It is the quickest way to feel smoothing's lag.

And three more, for the artifacts above:

3. **Slow diagonal lines** at a few angles: the wobble should be gone at the brush's usual setting.
4. **Quick flicks,** one after another: look for hooks at the starts.
5. **Lines ending in a flick:** look for shoelaces at the ends.

Do each with smoothing off and on, so the difference is the app's.

## Checks an app's code can run

A person judges the feel; these checks show the code does what it says. Run them on recorded strokes ([Recorded strokes](../build-a-pen-web-app/4-recordings.md)), with no pen.

| Check | What it shows | Fails when |
| --- | --- | --- |
| SF1 | With smoothing at 0, the drawn path is the pen's path, sample for sample | Smoothing that is never fully off |
| SF2 | A slow, wobbly recorded line comes out within a set distance of its average path, and the wobble's size goes down as the strength goes up | Smoothing that does nothing, or does the reverse |
| SF3 | The lag, in pixels, of a straight line drawn at a steady speed, at three speeds and three strengths: it grows with both, as a table | Lag measured in time only, which hides that it grows with speed |
| SF4 | The same motion recorded at 100 and at 200 samples a second gives the same smoothed path, within a set tolerance; or, if the smoother works per sample, the page says so and the test shows by how much they differ | A smoother whose strength silently changes with the pen's report rate |
| SF5 | Pressure smoothing on, position smoothing off: every drawn position equals the pen's | Pressure smoothing that drags position smoothing in with it |
| SF6 | Each brush keeps its own two smoothing settings across a brush switch | Smoothing as one app-wide setting |
| SF7 | A stroke whose last sample is dropped (the pen lifted between two reports) still ends at the pen's last known position, as the app's catch-up rule says | A stroke that ends short of where the pen lifted |
| SF8 | A sharp corner (a capital A's peak) drawn quickly stays within a set distance of the corner at the default strength | Default smoothing that rounds every corner |

For each check, put back the fault it guards against and show the check fails, as every page in these notes does.

## What is known, and what is believed

| Statement | Status |
| --- | --- |
| All smoothing adds lag, and lag grows with speed | Known: it follows from how smoothing works |
| Lag is easier to see on a pen display than on a pen tablet | Known from experience; the paper-sheet experiment would measure it |
| Pen displays have more lag than pen tablets | Believed: Wacom confirms noise compensation, not its cost |
| Tablet and driver smoothing differ by about 10 to 15% between brands; Wacom least | Seven's comparison of many devices; not measured with instruments |
| Pressure and position smoothing should be separate settings | Recommended, from the EMR pen's hypersensitivity at the light end |
| Smoothing makes hooks and shoelaces worse | Believed, from experience; the mechanism is not known |
| Whether an app should catch the line up to the pen | Open: [devnotes #137](https://github.com/TheSevenPens/devnotes/issues/137) |
| What Clip Studio Paint's Adjust by speed does | Open: [devnotes #137](https://github.com/TheSevenPens/devnotes/issues/137) |

## See also

* [Position smoothing](position-smoothing.md): the techniques, and Krita's four modes in detail.
* [Pressure curves](pressure-curves/README.md): the other half of taming light pressure.
* [3. Pressure and smoothing](../build-a-pen-web-app/painter/3-pressure-and-smoothing.md): building it into the painter, with the catch-up and taper.
* [10. Stabilisers and symmetry](../build-a-pen-web-app/painter-depth/10-stabilisers-and-symmetry.md): the stabilizer the painter builds.
* From the drawing tablet docs: [Drawing smooth strokes](https://docs.sevenpens.com/drawtab/guides/drawing/drawing-smooth-strokes), [Configure smoothing in applications](https://docs.sevenpens.com/drawtab/guides/drawing/configure-smoothing-in-apps), [Pressure smoothing](https://docs.sevenpens.com/drawtab/guides/customizing/pressure-smoothing), [Pointer lag](https://docs.sevenpens.com/drawtab/core/pointer-lag).
