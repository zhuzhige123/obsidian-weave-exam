/**
 * Markdown sample shown in basic settings «试题解析预览示例».
 * Keep in sync with prototypes/exam-parse-preview-example.md when the review draft changes.
 */
export const EXAM_PARSE_PREVIEW_EXAMPLE_MARKDOWN = `---
weave-doc-quiz: true
---

# 试题解析示例（可删）

下面三道题演示 Weave Exam 常见写法。每题用独占一行的 \`<->\` 包裹；选择题用 \`---div---\` 分隔解析。

<->

光合作用主要发生在植物细胞的哪个结构？（B）

A. 线粒体
B. 叶绿体
C. 核糖体
D. 高尔基体

---div---

叶绿体是光合作用的场所。题干末尾的（B）标明正确答案；也可用单独一行 \`Answer: B\`。

<->

#input
TCP 的全称是 ==Transmission Control Protocol==。

---div---

挖空默认高亮揭示；加上 \`#input\`（或 frontmatter \`we_cloze_mode: input\`）后，考试中改为填写答案。也支持 Anki 写法：\`{{c1::答案}}\`。

<->

请用一句话说明「全家桶激活码」与 Weave Exam 的关系。

---div---

Weave Exam 从主插件 Weave Review 拆分而来，需激活后使用；仅全家桶激活码可解锁。若已安装并激活带全家桶权益的 Weave Review，将自动继承授权。

<->
`;
