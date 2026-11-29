# Changelog

Weave Exam 的用户向版本更新说明。安装或升级后可在 [Releases](https://github.com/zhuzhige123/obsidian-weave-exam/releases) 查看对应版本详情。

## [1.0.1] - 2026-11-29

# Weave Exam 1.0.1

## 优化

- 优化：对齐 Obsidian 社区审核规范（命令名、DOM/CSS 用法、类型收窄）

## 修复

- 修复：移动端浮层安全区改为 CSS 类，避免静态内联样式审核问题
- 修复：将 `@codemirror/state` / `@codemirror/view` 列入正式依赖，满足审核依赖检查

---

# Weave Exam 1.0.1

## Improved

- Improved: Align with Obsidian community review rules (command names, DOM/CSS usage, safer type narrowing)

## Fixed

- Fixed: Mobile overlay safe-area styling now uses CSS classes instead of static inline styles
- Fixed: List `@codemirror/state` and `@codemirror/view` as runtime dependencies for review compliance

## [1.0.0] - 2026-11-29

# Weave Exam 1.0.0

## 新增

- 新增：独立考试插件；从当前笔记或选区解析试题并开始测验
- 新增：掌握度统计写回笔记（`<!-- weave-test-stats: ... -->`）
- 新增：管理 Markdown 试题来源（文件夹 / 文件）并开始考试
- 新增：将旧版 Weave `.qbank` 迁移为规范多题 Markdown

## 调整

- 调整：考试能力从 Weave Review 拆出；本插件整体为高级功能，可用全家桶激活码或继承已激活全家桶的 Weave Review 授权

---

# Weave Exam 1.0.0

## Added

- Added: Standalone exam plugin; parse the current note or selection and start a quiz
- Added: Mastery stats written back into the note (`<!-- weave-test-stats: ... -->`)
- Added: Manage Markdown exam sources (folders / files) and start exams
- Added: Migrate legacy Weave `.qbank` files into standards-compliant multi-question Markdown

## Changed

- Changed: Exam capability split out of Weave Review; the whole plugin is premium and unlocks with a suite code or inherited suite entitlement from an activated Weave Review
