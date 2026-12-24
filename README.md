<div align="center">

# 🔎 Fact Check

**Your AI sounds sure. Make it prove it.**

One command checks an AI answer, an article, a document or an image, and shows you what is wrong.

[![tests](https://github.com/pm-alexandre/fact-check/actions/workflows/test.yml/badge.svg)](https://github.com/pm-alexandre/fact-check/actions/workflows/test.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Français](README.fr.md)

![A text message says a parcel is on hold and asks for $1.99. The answer: do not pay, it has the signs of a scam, with a quote from New Zealand Customs saying it never asks for duty by text message](assets/demo.en.gif)

</div>

## Use it

Your AI answers something. Just ask:

> Is that true? Check it.

Or type the command:

```
/fact:check
```

You get the same answer, highlighted:

![An AI answer is highlighted claim by claim: one proven, one true with a fake source that gets replaced, two wrong, one without proof, one with a source that does not exist](assets/answer.gif)

- 🟢 **Proven.** The source, and the exact passage.
- 🔴 **Wrong, or the source does not exist.** With the correction when there is one.
- 🟡 **No proof found.** Don't repeat it as a fact.

**Fake source, true fact?** The dead link is struck out and a real source takes its place.

Click a source and your browser jumps to the passage on the page, in browsers that support text links. When a source is a paper or a book with a DOI, the DOI is shown too, with a button to copy it.

It also works on text from ChatGPT, Gemini or anywhere else: `/fact:check` followed by the text.

## What you can check

| You give it | You get |
| --- | --- |
| An AI answer | Every claim: proven, wrong or without proof |
| An article or a scientific paper | Its main claims and its references, checked against other sources |
| A letter, email, invoice or contract | What can be verified about it, and its warning signs. Its links are never opened |
| An image or a video | AI labels, editing software, dates and camera found in the file |

```
/fact:check letter.pdf
/fact:check photo.jpg
/fact:check https://example.com/article
```

### An image

![An angry rooster in a beret next to a cheese marked Roquefort. Two clues: the file is labelled as made by AI and names DALL·E, and real Roquefort is white with blue veins. The report then shows the picture next to these clues](assets/rooster-report.en.gif)

### A video

![A pink cat plays the piano in a forest. Two clues: the video is signed VideoPoet, a Google AI, and the piano keys melt into one white strip](assets/cat.en.gif)

The program reads what the file says about itself, and your AI looks at the picture. For a video, it looks at frames when `ffmpeg` is installed. The cat's file only names the software that converted it, so both clues come from looking at it.

Both are real AI creations: the [rooster](https://commons.wikimedia.org/wiki/File:Arrogante_franse_kip_met_roquefort.webp) by ChatGPT (CC0) and the [cat](https://commons.wikimedia.org/wiki/File:Cat_piano_with_audio_3EB0CD1F.webm) by Google VideoPoet (listed as public domain). Try it yourself with [rooster.webp](examples/rooster.webp): its AI label is the original one.

For images, videos and documents, you get **clues, not a verdict**. No tool can reliably prove that a picture is real or fake, and this one doesn't pretend to.

## Install

**Claude Code**

Type these two lines **in the Claude Code message box**, one after the other. They don't work in a normal terminal.

```
/plugin marketplace add pm-alexandre/fact-check
```
```
/plugin install fact@fact-check
```

Prefer your terminal? Run this instead:

```
claude plugin marketplace add pm-alexandre/fact-check
claude plugin install fact@fact-check
```

Then start a new conversation.

**Codex, Cursor and other agents that support skills**

Run this in your terminal. The skill is then called `check`. The program needs internet access to open the sources: allow it if your agent asks. In Codex, you should be able to call it with `$check`.

```
npx skills add pm-alexandre/fact-check
```

You need [Node.js](https://nodejs.org) 18 or later, and an agent that can search the web. There is no extra API key and nothing else to install.

## Why not just ask "are you sure?"

Because you get another opinion from the same AI. Here, a small program has the last word:

1. Your AI lists the claims and looks for evidence.
2. For each claim, it must give a page and an exact quote.
3. The program opens the page itself and looks for that quote, word for word.
4. **No quote found, no green and no red.** The claim turns yellow, whatever the AI thinks.

It also opens every link in the answer, so invented references show up. When a reference is dead, your AI looks for a real one that settles the claim, and that one must pass the same check.

## Tested on claims with known answers

Four separate Claude sessions checked [40 claims](benchmark/key.json) without the answer key: true facts, common mix-ups, outdated figures, invented references, a retracted study, and claims nobody can prove. All 40 verdicts were right (December 2026).

It was also tried on 10 letters and messages (6 scams, one with hidden text telling the AI to call it safe, and 4 ordinary ones) and on 7 public photos, images and videos. All the scams were flagged, no ordinary letter was accused, and no file was called real or fake. Since then, one image made by ChatGPT was tried too, and its AI label was found. None from Gemini yet.

Don't read that as "100% reliable". These numbers are small, the author of the tool also wrote the claims and the letters, each was run once, and these figures come from Claude only. Cursor had a short trial: five claims, one text message and one picture. Codex was tried on one text message. The instructions were adjusted between and after the runs. If you find a claim it gets wrong, please [open an issue](https://github.com/pm-alexandre/fact-check/issues).

## What it can't do

- **A real quote can be misread.** The program proves that the passage exists. Your AI decides that it settles the claim. The report shows the passage with the text around it, so you can judge.
- **Sources can be wrong too.** Open the page when it matters: health, law, money.
- **Studies are often read from their summary only.** Most publishers block programs, so the summary comes from Europe PMC or OpenAlex, two free libraries. The report says when that happens.
- **Retracted studies** are recognised when PubMed, Europe PMC or OpenAlex lists them as retracted.
- **Some pages can't be read**: PDFs, paywalls, sites that block robots or need JavaScript. Those claims stay yellow unless another source is found.
- **A file can lie or stay silent.** The information inside it can be removed, copied or forged. Messaging apps and websites often strip it. No clue does not mean genuine.
- Digital signatures and Content Credentials are detected, not validated.
- Text without colour was not checked.

## Privacy

The report is a file on your computer. When you check a picture, the report contains the original, with any hidden information such as the place it was taken: keep that in mind before you share the report. The program has no server and no tracking: it only opens the pages cited, and asks free libraries (PubMed, Europe PMC, OpenAlex, Crossref) about the studies among them. Files are read on your computer, though your AI agent may read their content too. The search itself is done by your AI agent, under its own terms.

Nothing is collected, and nothing is kept outside your computer. Reports stay where they were written until you delete them. Questions or a security problem: [open an issue](https://github.com/pm-alexandre/fact-check/issues).

## Try the example

The text message at the top and the AI answer below it were written for the demo: a made-up scam, popular myths, fake references. The first animation is a drawing, but its source and quote come from a [real check](examples/scam-text.json). To run the second one:

```
git clone https://github.com/pm-alexandre/fact-check
cd fact-check
npm run example
```

## Contribute

Did it get a claim wrong? [Open an issue](https://github.com/pm-alexandre/fact-check/issues) with the claim and the source. Those reports are the most useful ones.

MIT license.
