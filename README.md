# Weave Exam

[中文](#简介) · [English](README.en.md)

## 简介

**Weave Exam** 是一款面向 Obsidian 的独立考试 / 测验插件（Markdown 文档测验）。

它从 Weave 系列主插件 **Weave Review** 拆分而来，用于解析笔记、练习测验，并把掌握度统计写回知识库。本插件可单独安装；需要记忆牌组与调度时，再按需组合 Weave Review。

插件 id：`weave-exam`

---

## 能做什么

- 解析当前笔记或选区并开始测验
- 在笔记中保留掌握度统计（`<!-- weave-test-stats: ... -->`）
- 管理 Markdown 考试来源（文件夹 / 文件），并从卡片管理启动考试
- 将旧版 Weave `.qbank` 迁移为多题 Markdown 笔记

记忆卡片仍由 **Weave Review** 负责；Exam 不维护独立卡片库。

---

## 高级解锁

拆分后，**整个 Exam 插件为高级能力**：设置页可打开以便激活；学习 / 测验 / 迁移等入口在解锁前锁定。

可通过以下方式解锁：

1. **全家桶激活码**（`weave-premium`）
2. 已安装并激活带全家桶权益的 **Weave Review** 的**继承授权**（默认开启，可在设置中关闭）

仅阅读器码 **不能** 解锁 Exam。

在 **设置 → Weave Exam** 中激活，或从锁定功能的激活门打开。  
购买：[obsidian-weave.xyz/#pricing](https://obsidian-weave.xyz/#pricing)

---

## 安装

### 从 Release 安装

1. 打开 [Releases](https://github.com/zhuzhige123/obsidian-weave-exam/releases)，下载最新版本附件
2. 在知识库中创建目录：
   ```text
   .obsidian/plugins/weave-exam/
   ```
3. 将同一次 Release 中的 `main.js`、`manifest.json`、`styles.css` 放入该目录
4. 在 **设置 → 社区插件** 中启用 **Weave Exam**

推荐搭配：**Weave Review**（调度、牌组、Official API 桥接）。

---

## 隐私

激活可能联系许可证服务。详见插件设置与官网系列隐私说明。

---

## 开发

```bash
npm install
npm run build
```

产物在 `dist/`：`main.js`、`manifest.json`、`styles.css`。
