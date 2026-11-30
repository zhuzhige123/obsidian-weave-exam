# Weave Exam

**Languages:** [English](#weave-exam) · [简体中文](#中文说明) · [繁體中文](README.zh-TW.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Русский](README.ru.md) · [العربية](README.ar.md)

Standalone Obsidian plugin for **Markdown-native exams** (document quiz).  
**Split from the Weave series main plugin Weave Review**; now a separate **premium** plugin that **requires unlock** before use.

Plugin id: `weave-exam`

Install folder (Obsidian-normal): `main.js`, `manifest.json`, `styles.css`, `data.json`.  
Local UI / session / quiz index state lives in `data.json` — no `state/` or `cache/` subfolders.

---

## What it does

- Parse the current note or selection and start a quiz
- Keep mastery stats in the note (`<!-- weave-test-stats: ... -->`)
- Manage Markdown exam sources (folders / files) and start exams from card management
- Migrate legacy Weave `.qbank` files into multi-question Markdown notes

Memory cards still belong to **Weave Review**. Exam does not own a separate card database.

---

## Premium unlock

**The whole Exam plugin is a premium capability** after the split. Settings remain open so you can activate; learning / quiz / migration / Official API study entry points are locked until unlocked.

You can unlock with:

1. **Suite activation code** (`weave-premium` / 全家桶)
2. **Inherited license** from an installed and activated **Weave Review** that has suite entitlement (default on; can be turned off in settings)

Reader-only codes do **not** unlock Exam.

Activate in **Settings → Weave Exam**, or from the activation gate when you open a locked feature.  
Purchase: [obsidian-weave.xyz/#pricing](https://obsidian-weave.xyz/#pricing)

---

## Install

Community Plugins / BRAT / local `main.js` + `manifest.json` + `styles.css`, same as other Weave series plugins.

Recommended companion: **Weave Review** (scheduling, decks, Official API bridges).

---

## Privacy

Activation may contact the license service. See plugin settings and series privacy notes on the website.

---

## 中文说明

Weave Exam **从 Weave 插件系列主插件 Weave Review 拆分而来**，是独立的高级插件，用于 Markdown 文档测验 / 考试。

- **整体需解锁后使用**（设置页可打开以完成激活）
- 仅 **全家桶激活码** 可解锁（阅读器码无效）
- 若已安装并激活带全家桶权益的 **Weave Review**，默认**自动继承**其授权
- 记忆卡片仍由 Weave Review 负责；本插件不维护独立卡片库

购买与条款见官网定价页：[obsidian-weave.xyz/#pricing](https://obsidian-weave.xyz/#pricing)
