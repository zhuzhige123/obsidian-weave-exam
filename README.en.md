# Weave Exam

[中文](README.md) · [English](#overview)

## Overview

**Weave Exam** is a standalone Obsidian plugin for **Markdown-native exams** (document quizzes).

It was split from the Weave series main plugin **Weave Review**. Use it to parse notes, run practice tests, and write mastery stats back into your vault. It installs on its own; combine with Weave Review when you need spaced-repetition decks and scheduling.

Plugin id: `weave-exam`

---

## Features

- Parse the current note or selection and start a quiz
- Keep mastery stats in the note (`<!-- weave-test-stats: ... -->`)
- Manage Markdown exam sources (folders / files) and start exams from card management
- Migrate legacy Weave `.qbank` files into multi-question Markdown notes

Memory cards still belong to **Weave Review**. Exam does not own a separate card database.

---

## Premium unlock

After the split, **the whole Exam plugin is a premium capability**. Settings stay open so you can activate; learning / quiz / migration entry points stay locked until unlocked.

Unlock with:

1. **Suite activation code** (`weave-premium`)
2. **Inherited license** from an installed and activated **Weave Review** that has suite entitlement (default on; can be turned off in settings)

Reader-only codes do **not** unlock Exam.

Activate in **Settings → Weave Exam**, or from the activation gate when you open a locked feature.  
Purchase: [obsidian-weave.xyz/#pricing](https://obsidian-weave.xyz/#pricing)

---

## Install

### From Releases

1. Open [Releases](https://github.com/zhuzhige123/obsidian-weave-exam/releases) and download the latest assets
2. Create this folder in your vault:
   ```text
   .obsidian/plugins/weave-exam/
   ```
3. Put `main.js`, `manifest.json`, and `styles.css` from the same Release into that folder
4. Enable **Weave Exam** under **Settings → Community plugins**

Recommended companion: **Weave Review** (scheduling, decks, Official API bridges).

---

## Privacy

Activation may contact the license service. See plugin settings and the series privacy notes on the website.

---

## Development

```bash
npm install
npm run build
```

Build output is under `dist/`: `main.js`, `manifest.json`, `styles.css`.
