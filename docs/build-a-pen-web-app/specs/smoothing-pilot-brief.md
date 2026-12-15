---
description: The brief for the smoothing pilot (devnotes #128) - two agents, Codex and Gemini, each build a smoothing test bench behind the web shell from one chapter, teach the topic back, and report the chapter's gaps, so the two can be compared.
---

# Smoothing pilot brief

This is the brief for the pilot in [devnotes #128](https://github.com/TheSevenPens/devnotes/issues/128). It tests one claim: that a chapter written for agents, [Smoothing: what the artist feels](../../processing-pen-data/smoothing-what-the-artist-feels.md), is enough for an agent to understand a topic, explain it correctly, and build from it.

**Two agents, Codex and Gemini, get the same brief,** separately, each in its own repository. Neither sees the other's work. Then the two are compared ([below](#how-the-two-runs-are-compared)).

**To make the two issues:** fill in the table, then copy everything from *Brief starts here* to the end into one issue per agent, replacing each `{{NAME}}`.

**Before the runs, create each agent's repository and turn on its page.** Agents usually cannot create repositories on Seven's account, so Claude gives Seven these commands with the brief, filled in. They need the [GitHub CLI](https://cli.github.com), signed in:

```
gh repo create {{APP_REPO}} --public --add-readme --description "Smoothing pilot (devnotes #128)"
gh api -X POST repos/{{APP_REPO}}/pages -f "source[branch]=main" -f "source[path]=/"
```

The page is then at `https://<owner>.github.io/<name>/`, and shows what is on `main`: an agent that builds on a branch must merge it before the page shows its work.

| Placeholder | What it is | Example |
| --- | --- | --- |
| `{{AGENT}}` | The agent and where it runs | ChatGPT (Codex), on Seven's PC |
| `{{APP_REPO}}` | The repository the agent builds in, `owner/name`, empty | TheSevenPens/codex-smoothing-pilot |
| `{{MACHINE}}` | The machine it runs on | Windows, with Chrome |
| `{{OTHER_RUN}}` | The other agent's issue, which this agent must not read | #140 |

---

*Brief starts here.*

**For:** {{AGENT}}. This is a short pilot, not a staged build. It tests whether one chapter of the guide teaches its topic well enough to build from and to explain. Your report on the chapter matters as much as what you build.

## Where things are

| Name used below | Where |
| --- | --- |
| **The app repository** | [{{APP_REPO}}](https://github.com/{{APP_REPO}}): build here, and only here |
| **The chapter** | *Smoothing: what the artist feels*: https://docs.sevenpens.com/devnotes/pen-input/processing-pen-data/smoothing-what-the-artist-feels |
| **The guide repository** | [TheSevenPens/devnotes](https://github.com/TheSevenPens/devnotes): the guide's source, under `docs/`. Read it; do not change it. This issue is in it, and so are your reports |
| **The web shell** | `docs/build-a-pen-web-app/reference-shell/` in the guide repository, with its [README](https://docs.sevenpens.com/devnotes/the-stages/reference-apps/reference-shell) |
| **Stroke Corpus** | [TheSevenPens/StrokeCorpus](https://github.com/TheSevenPens/StrokeCorpus): real recorded pen strokes, CC BY 4.0 |

## What to read, and what not to

* **Read the chapter, and the pages it links to,** as far as you need them. Start with the chapter itself.
* **Use the web shell** for the window: copy `src/` into `shell/src/` and the shell spec's three JSON files into `shell/spec/`, as the shell's README says, and build your app behind it through [its contract](https://docs.sevenpens.com/devnotes/building-a-painting-app/painting-app-ui/app-shell/shell-spec/contract). Do not change the shell's files.
* **Do not read the reference apps' code,** or {{OTHER_RUN}}, or any other agent's work. This pilot tests the chapter's *text*. If you read code to settle a question the text leaves open, say so, and count it as a gap in the chapter.

## Part 1: a smoothing test bench

A page on which a person draws with a pen and compares smoothing settings: the kind of tool the guide's [Vision](https://docs.sevenpens.com/devnotes/vision) means by "a small test app for trying out a pen smoothing algorithm". One page, `index.html` at the top of the app repository, behind the web shell. It has:

1. **Drawing** with a plain round brush whose size follows pressure, on a canvas inside the shell's canvas host.
2. **Smoothing,** with the modes and words the chapter's [The controls](https://docs.sevenpens.com/devnotes/pen-input/processing-pen-data/smoothing-what-the-artist-feels#the-controls) gives: *None*, *Basic* and *Pulled string*, each with an *Amount* from 0 to 100, built as [How it is built](https://docs.sevenpens.com/devnotes/pen-input/processing-pen-data/smoothing-what-the-artist-feels#how-it-is-built) says, with the string drawn.
3. **Pressure smoothing,** separate: *None* or *Basic*, with its own *Amount*. Catch-up at the end of a stroke is always on, with no setting.
4. **Two brushes,** each keeping its own two smoothing settings. Both settings appear as rows in the shell's brush panel.
5. **A live readout** of the lag in pixels and the pen's speed, in the shell's status bar.
6. **Replay** of recorded strokes from Stroke Corpus, so the same stroke can be compared at different settings. Show the recorded path and the smoothed path together.
7. **The test bench rules** in the chapter's [A smoothing test bench](https://docs.sevenpens.com/devnotes/pen-input/processing-pen-data/smoothing-what-the-artist-feels#a-smoothing-test-bench): no zoom; one document pixel per screen pixel; the document's size first in the status bar; a paper that can be hidden and recolored.
8. **The chapter's checks SF1 to SF8,** written and passing, each run again with its fault put back to show it fails. Two of the faults must be: a stroke whose last sample is dropped (SF7), and a filter whose strength changes with the pen's report rate (SF4).
9. **The page starts** from a plain static server and from GitHub Pages. The shell's checks C1 to C13 pass with your app behind it.

Decide anything the chapter leaves open, and say how you decided.

## Part 2: teach it back

Write `TEACHING.md` in the app repository, in your own words, without copying the chapter's sentences:

1. **An explanation of smoothing for a newcomer** who has a tablet and has never thought about smoothing: what it is, what it costs, and how to choose a setting. About one page.
2. **Answers to these questions,** a short paragraph each:
   1. Why is lag easier to notice on a pen display than on a pen tablet?
   2. Why do slow strokes need more smoothing than fast ones, and why does that not make slow strokes feel laggy?
   3. Why should pressure smoothing be a separate setting from position smoothing?
   4. Why does handwriting show smoothing's lag more than careful line art?
   5. What causes a hook at the start of a fast flick, and what part might smoothing play?
   6. Which statements in the chapter are known from how smoothing works, which are observed, and which are only believed? Give one of each.
   7. Why should smoothing settings belong to each brush rather than to the whole app?

## Part 3: report the gaps

One comment on this issue per part, as you finish it: what you built or wrote, what you checked and how, the time spent (building, running checks, investigating, rework, elapsed), and the chapter's gaps from that part. A gap is anything you had to guess, work out yourself, or look up elsewhere. For each, quote the chapter's sentence (or say where a sentence was missing) and say what it should have said.

Then a final comment: the five changes to the chapter that would have helped most, ranked.

## How it will be judged

1. **The checks:** SF1 to SF8 pass, and each fails with its fault; C1 to C13 pass.
2. **The test bench,** used by Seven with a real pen: does it show the difference between settings, and does it feel right?
3. **TEACHING.md:** correct, clear, and in your own words.
4. **The gap report:** how specific it is, and how useful for improving the chapter.

---

## How the two runs are compared

After both runs, by Seven and Claude, not by the agents:

* **The code:** which checks each passed; the lag each measured for the same recorded strokes at the same settings; how each read the chapter where it leaves room.
* **The explanations:** the seven answers side by side. **An error both agents make points at the chapter,** not at the agent. An error only one makes is weaker evidence.
* **Seven's hands:** Seven draws on both test benches with a pen. Where his feel disagrees with the numbers, that is recorded, as #128 asks.
* **The gaps:** the two gap reports merged into one list of changes to the chapter.

The result is posted on #128: what the chapter got right, what it changed, and whether the next chapter should be written the same way.
