<div align="center">

# 🧾 Receipts

**Your AI sounds sure. Make it show the receipts.**

One command checks every claim in an AI answer and shows you what is wrong.

[![tests](https://github.com/pm-alexandre/receipts/actions/workflows/test.yml/badge.svg)](https://github.com/pm-alexandre/receipts/actions/workflows/test.yml)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Français](README.fr.md)

<img src="assets/demo.gif" alt="An AI answer is highlighted claim by claim: two proven, two wrong, one without proof, one with a source that does not exist" width="900">

</div>

## Use it

Your AI answers something. You type:

```
/receipts
```

You get the same answer, highlighted:

- 🟢 **Proven.** The source, and the exact passage.
- 🔴 **Wrong, or the source does not exist.** With the correction when there is one.
- 🟡 **No proof found.** Don't repeat it as a fact.

Click a source and your browser jumps to the passage on the page, in browsers that support text links.

It also works on text from ChatGPT, Gemini or anywhere else: `/receipts` followed by the text.

## Install

**Claude Code**

```
/plugin marketplace add pm-alexandre/receipts
/plugin install receipts@receipts
```

As a plugin, the command may appear as `/receipts:receipts`.

**Codex, Cursor and other agents that support skills**

```
npx skills add pm-alexandre/receipts
```

You need [Node.js](https://nodejs.org) 18 or later, and an agent that can search the web. There is no extra API key and nothing else to install.

## Why not just ask "are you sure?"

Because you get another opinion from the same AI. Here, a small program has the last word:

1. Your AI lists the claims and looks for evidence.
2. For each claim, it must give a page and an exact quote.
3. The program opens the page itself and looks for that quote, word for word.
4. **No quote found, no green and no red.** The claim turns yellow, whatever the AI thinks.

It also opens every link in the answer, so invented references show up.

## What it can't do

- **A real quote can be misread.** The program proves that the passage exists. Your AI decides that it settles the claim. The passage is always shown, so you can judge.
- **Sources can be wrong too.** Open the page when it matters: health, law, money.
- **Some pages can't be read**: PDFs, paywalls, sites that block robots or need JavaScript. Those claims stay yellow unless another source is found.
- Text without colour was not checked.

## Privacy

The report is a file on your computer. The program has no server and no tracking: it only opens the pages cited. The search itself is done by your AI agent, under its own terms.

## Try the example

The answer in the demo was written on purpose with popular myths and a fake reference. The checks are real:

```
git clone https://github.com/pm-alexandre/receipts
cd receipts
npm run example
```

## Contribute

Did it get a claim wrong? [Open an issue](https://github.com/pm-alexandre/receipts/issues) with the claim and the source. Those reports are the most useful ones.

MIT license.
