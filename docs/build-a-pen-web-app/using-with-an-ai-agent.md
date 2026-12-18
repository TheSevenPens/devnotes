---
description: For the person, not the agent. How to hand this guide to an AI coding agent, what to tell it, how to set up its workspace, and what you still have to do yourself.
---

# Using this guide with an AI agent

This page is for **you, the person**. The rest of the guide is written so that an AI coding agent can follow it. This page explains how to hand it over: what to give the agent, what to tell it, what it will ask you for, and the parts only you can do.

An **AI coding agent** here means a program that reads instructions, writes code, and runs commands on a computer for you: for example Claude Code, OpenAI Codex, or Gemini in Google's Antigravity. They differ in details, but the steps below apply to all of them.

## Why this needs any explaining

An agent will happily build a pen app without the guide. The result usually looks right and is subtly wrong: lines slightly blurred, strokes that start a little late, pressure that ignores the barrel button, a test suite that passes without testing anything. Those are exactly the mistakes this guide exists to prevent, and the agent will not know to avoid them unless you make it use the guide, in order, and check its work.

Agents also know a lot already. That is useful, and it is also a trap: an agent tends to trust what it already knows over what a page tells it. Tell it plainly that the guide comes first.

## Before you start

1. **Decide what you want built**, in a few sentences. Who will use it, what it must do, what it must not do. See [Write a short brief](#write-a-short-brief).
2. **Make an empty folder or repository for the app.** Give it a name that does not resemble an existing app, so the agent is not tempted to go looking for code to copy.
3. **Open that folder in the agent's tool**, so that the agent works inside it.
4. **Make sure the agent can read the guide.** A link to the guide's web pages is usually enough: [docs.sevenpens.com/devnotes/build-a-pen-web-app](https://docs.sevenpens.com/devnotes/building-a-painting-app/build-a-pen-web-app). If it cannot open web pages, clone the [devnotes repository](https://github.com/TheSevenPens/devnotes) and point it at `docs/build-a-pen-web-app/`.
5. **Have Chrome installed.** The guide targets Chrome. The agent will usually want Node.js to run its checks, but any language that can make web requests and open a WebSocket (Python, .NET and others) can drive Chrome through the DevTools Protocol; on a machine without Node, Gemini wrote its tests in .NET.
6. **Give the agent access to GitHub**, if it is to push code or post its reports to an issue. Agent tools often cannot do either out of the box. The simplest way is GitHub's command-line tool, `gh`: install it (on Windows, `winget install --id GitHub.cli`), open a new terminal so the system finds it, and run `gh auth login` and then `gh auth setup-git` once. The second makes `git push` use the same login; without it, a `git` that came with another tool (such as GitHub Desktop) may still refuse with "Password authentication is not supported". The login is for your user account, so any folder will do. Without this, Gemini in Antigravity wrote its first report to a file on disk and asked how to post it.

## Write a short brief

Agents do far better with a brief than with a one-line request. Write it like a product brief: **what** the app must do and how you will judge it, not **how** to build it. The guide covers the how. A good brief has:

* **Purpose:** who uses the app and why.
* **What it must do:** the features, each in a sentence or two. Describe what a person sees and does, not the code.
* **Out of scope:** what not to build. Agents like adding features.
* **What to read:** this guide, and which pages matter most for this app.
* **How it will be judged:** its own automated checks, the [evaluation checklist](checklist.md), and your test with a real pen.
* **What to hand back:** the app, a short README, and reports as it goes.

A worked example is [devnotes issue #61](https://github.com/TheSevenPens/devnotes/issues/61), the brief given to Gemini to build a pen tester. You can put a brief in a GitHub issue and give the agent the link, or paste it in directly.

## What to tell the agent

Whatever you put in the brief, say these things explicitly. Agents skip what is only implied.

* **Read the guide's start page first, then build in stages, layer by layer, and get each stage working before the next.** Pen data first, then a surface to draw on, then strokes, then everything else. An agent that builds everything at once produces a tangle you cannot debug.
* **Start from the guide, not from what you already know.** When the guide is missing something or seems wrong, say so, then continue.
* **Do not copy the reference apps.** The guide's folder has working examples. They are there to learn from. If the agent copies them, you learn nothing about whether it understood.
* **Report after each stage**: what was built, what was checked and how, and anything the guide got wrong or left out.
* **Check speed at every layer from Layer 3 on**, at a high display scale (2× to 3×), against the [performance budget](performance.md), and record the results before starting the next layer. An app can pass every correctness check and still feel sluggish.
* **Give it a spec,** not just a goal. The [stage specs](specs/README.md) pin down the screens, every control, what is left out, the repository layout and how stages build on each other, so the agent's time goes into the pen work rather than into designing a UI.
* **For Part 2, start from its reading list.** [Part 2](painter/README.md) begins with a table of which Part 1 pages each painter page builds on, and what to check before moving on. Each Part 2 page then starts with what to read alongside it, including pages outside the guide (*Painting app UI*, *Pressure curves*). An agent reads what its path links to, so give it the page with the box, not only the chapter.
* **Stop before calling it done**, and ask you to test it with a real pen.

## Do a dry run first

Before the agent starts the real work, have it do one small thing of every kind it will need later. Every permission prompt and missing login then turns up in the first few minutes, while you are watching, instead of halfway through a stage. Ask it to:

* **post a short test comment** on the issue that holds the brief (if it reports there);
* **push a test commit** to the app's repository;
* **install its tools** (for example `npm install`) and **start a local web server**;
* **open Chrome** the way its tests will, and load a page;
* **send one pen stroke** in the way it plans to test (see below).

Approve each prompt as it comes, and fix whatever fails. Then tell it to start.

## What the agent will ask you for

Agent tools ask before doing things that could affect your computer. Expect requests like these, and say yes to the ones that only touch the project:

* **Reading files outside the project folder.** For example, Antigravity asked to read the repository's `.git/config` file, which holds its settings such as where it was cloned from. Harmless.
* **Running commands:** installing packages (`npm install`), starting a local web server, running tests, launching Chrome.
* **Opening web pages**, to read the guide.
* **Posting to GitHub**, such as a comment on the issue with the brief. With Antigravity this came up the first time it posted.

**"Always allow" may not cover the next one.** In Antigravity, "always allow" on a command applied only to that exact command line. Each comment's text is part of the command, so it asked again for every comment. Other tools may behave differently. If yours does this, ask the agent to write each comment to a file first and post it with one fixed command, so a single approval covers them all. With GitHub's tool that is `gh issue comment <number> --body-file <file>`.

Most tools let you approve one request at a time or allow a kind of request from then on. Approving each one is safest the first time. Once you trust what it is doing, allowing them saves a lot of waiting.

## Testing without you, and with you

The agent can test most things itself. It needs no pen for these:

* **Script-made events and recorded strokes**, as the guide's layers describe.
* **Trusted pen input sent into Chrome**, through Chrome's DevTools Protocol. See [Testing with real input](testing-with-real-input.md).
* **Pen input injected into Windows**, on a Windows machine. See the same page.
* **Real strokes from [Stroke Corpus](https://github.com/TheSevenPens/StrokeCorpus)**, recordings of a real pen, replayed as input.

An agent's tools for clicking in a browser send **mouse** input, not pen input, so they cannot test the pen. They are fine for looking at the page.

**Only you can do the last step:** draw with a real pen and tablet, following the [real-pen acceptance test](6-live-input.md#real-pen-acceptance-test-required). Every time so far, a real pen has found something the automated checks missed. Tell the agent what you saw; it can turn each problem into a check before fixing it.

## Afterwards

Read the agent's reports on the guide. Where it says the guide was wrong, unclear or missing something, that is useful for the next person. Report it as an issue in the [devnotes repository](https://github.com/TheSevenPens/devnotes/issues).
