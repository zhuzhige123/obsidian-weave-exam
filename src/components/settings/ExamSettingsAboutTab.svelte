<script lang="ts">
  import { Menu } from "obsidian";
  import type WeaveExamPlugin from "../../main";
  import { ACTIVATION_HELP_TEXT } from "./constants/activation-constants";
  import {
    WEAVE_DISCORD_CHANNEL_URL,
    WEAVE_OTHER_GROUPS_DOCS_URL,
    WEAVE_QQ_PUBLIC_GROUP_URL,
    WEAVE_QQ_SERIES_MEMBER_GROUP_URL,
    WEAVE_WEBSITE_PRICING_URL,
    WEAVE_WEBSITE_TUTORIALS_URL,
    WEAVE_WEBSITE_URL,
  } from "../../config/plugin-runtime";
  import { openObsidianWebUrl } from "../../services/obsidian/obsidian-open-web-url";
  import { attachMenuApp } from "../../utils/obsidian-menu";

  interface Props {
    plugin: WeaveExamPlugin;
  }

  interface InfoRow {
    label: string;
    value: string;
    multiline?: boolean;
  }

  let { plugin }: Props = $props();

  let displayName = $derived(plugin.manifest?.name || "Weave Exam");
  let displayVersion = $derived(
    plugin.manifest?.version ? `v${plugin.manifest.version}` : "-"
  );

  let pluginInfoRows = $derived<InfoRow[]>([
    { label: "插件名", value: displayName },
    { label: "版本号", value: displayVersion },
    { label: "所属系列", value: "Obsidian Weave 插件系列" },
    { label: "支持平台", value: "Obsidian 全平台" },
    { label: "开发者", value: "rabbit（zhuzhige）" },
    {
      label: "许可模式",
      value:
        "拆分后的高级插件，需激活后使用；仅全家桶激活码可解锁。若已安装并激活 Weave Review（全家桶权益），将自动继承授权。",
      multiline: true,
    },
    {
      label: "产品简介",
      value:
        "Weave Exam 从 Weave 插件系列主插件 Weave Review 拆分而来，专注考试 / 刷题：题面保存在库内 Markdown，侧栏启动器选择试卷范围并开考；可与 Weave Review 授权与记忆库联动。",
      multiline: true,
    },
  ]);

  let capabilityRows = $derived<InfoRow[]>([
    {
      label: "题目真源",
      value: "Markdown 笔记（<-> 分题、---div--- 分隔题干与解析）",
      multiline: true,
    },
    {
      label: "题型支持",
      value: "选择题、挖空题、问答；支持标签与 Obsidian 双链溯源",
      multiline: true,
    },
    {
      label: "数据迁移",
      value: "支持将旧 .qbank 题组迁移为 Markdown（不自动删除旧文件）",
      multiline: true,
    },
    {
      label: "系列互通",
      value: "可继承 Weave Review 授权；开考与刷题入口由本插件独立提供",
      multiline: true,
    },
  ]);

  const featureItems = [
    "侧栏「md文件试题源」：在卡片管理中浏览/选题；命令「解析并开始考试」可直接开考",
    "文档测验：解析当前笔记试题并进入考试会话",
    "成绩写回：作答统计保存在题后 HTML 注释",
    ".qbank → Markdown 手动迁移面板",
  ];

  type ContactLinkItem = { kind: "link"; label: string; href: string };
  type ContactMenuItem = { kind: "menu"; label: string };
  type ContactItem = ContactLinkItem | ContactMenuItem;

  const contactItems: ContactItem[] = [
    { kind: "link", label: "官网", href: WEAVE_WEBSITE_URL },
    { kind: "link", label: "教程", href: WEAVE_WEBSITE_TUTORIALS_URL },
    { kind: "menu", label: "社区交流" },
    {
      kind: "link",
      label: "联系作者",
      href: `mailto:${ACTIVATION_HELP_TEXT.CONTACT_INFO.email}?subject=${encodeURIComponent("Weave Exam 反馈")}`,
    },
  ];

  function showCommunityMenu(event: MouseEvent): void {
    const menu = attachMenuApp(new Menu(), plugin.app);
    menu.addItem((item) => {
      item
        .setTitle("官网定价")
        .setIcon("globe")
        .onClick(() => {
          void openObsidianWebUrl(plugin.app, WEAVE_WEBSITE_PRICING_URL);
        });
    });
    menu.addItem((item) => {
      item
        .setTitle("QQ 公开交流群")
        .setIcon("message-circle")
        .onClick(() => {
          void openObsidianWebUrl(plugin.app, WEAVE_QQ_PUBLIC_GROUP_URL);
        });
    });
    menu.addItem((item) => {
      item
        .setTitle("全家桶会员 QQ 群")
        .setIcon("users")
        .onClick(() => {
          void openObsidianWebUrl(plugin.app, WEAVE_QQ_SERIES_MEMBER_GROUP_URL);
        });
    });
    menu.addItem((item) => {
      item
        .setTitle("Discord")
        .setIcon("messages-square")
        .onClick(() => {
          void openObsidianWebUrl(plugin.app, WEAVE_DISCORD_CHANNEL_URL);
        });
    });
    menu.addItem((item) => {
      item
        .setTitle("其它交流群说明")
        .setIcon("file-text")
        .onClick(() => {
          void openObsidianWebUrl(plugin.app, WEAVE_OTHER_GROUPS_DOCS_URL);
        });
    });
    menu.showAtMouseEvent(event);
  }
</script>

<div class="weave-settings settings-section exam-about-section">
  <section class="settings-group info-block" aria-label="插件信息">
    <h4 class="group-title weave-with-accent-bar weave-accent-cyan info-block-title">插件信息</h4>
    <div class="info-rows">
      {#each pluginInfoRows as row (row.label)}
        <div class="info-row" class:info-row-multiline={row.multiline}>
          <div class="info-label">{row.label}</div>
          <div class="info-value">{row.value}</div>
        </div>
      {/each}
    </div>
  </section>

  <section class="settings-group info-block" aria-label="能力说明">
    <h4 class="group-title weave-with-accent-bar weave-accent-green info-block-title">能力说明</h4>
    <div class="info-rows">
      {#each capabilityRows as row (row.label)}
        <div class="info-row" class:info-row-multiline={row.multiline}>
          <div class="info-label">{row.label}</div>
          <div class="info-value">{row.value}</div>
        </div>
      {/each}
    </div>
  </section>

  <section class="settings-group info-block" aria-label="主要功能">
    <h4 class="group-title weave-with-accent-bar weave-accent-orange info-block-title">主要功能</h4>
    <ul class="feature-list">
      {#each featureItems as feature (feature)}
        <li class="feature-item">{feature}</li>
      {/each}
    </ul>
  </section>

  <section class="settings-group contacts-section" aria-label="联系与社区">
    <h4 class="group-title weave-with-accent-bar weave-accent-purple contacts-title">联系与社区</h4>
    <div class="contacts-links">
      {#each contactItems as item}
        {#if item.kind === "link"}
          <a
            class="contact-link"
            href={item.href}
            target={item.href.startsWith("http") ? "_blank" : undefined}
            rel={item.href.startsWith("http") ? "noopener noreferrer" : undefined}
          >
            {item.label}
          </a>
        {:else}
          <button type="button" class="clickable-icon contact-link" onclick={showCommunityMenu}>
            {item.label}
          </button>
        {/if}
      {/each}
    </div>
  </section>
</div>

<style>
  .exam-about-section {
    display: flex;
    flex-direction: column;
    gap: var(--size-4-4, 1.25rem);
    min-width: 0;
  }

  .info-block,
  .contacts-section {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: var(--size-2-3, 0.6rem);
  }

  .info-block-title,
  .contacts-title {
    margin: 0;
    font-size: var(--font-ui-medium, 0.95rem);
    font-weight: 600;
    line-height: 1.4;
  }

  .info-rows {
    display: flex;
    flex-direction: column;
  }

  .info-row {
    display: grid;
    grid-template-columns: minmax(7rem, 9.5rem) minmax(0, 1fr);
    gap: var(--size-4-3, 1rem);
    align-items: start;
    padding: 0.7rem 0;
    border-bottom: 1px solid var(--background-modifier-border);
  }

  .info-row:first-child {
    padding-top: 0;
  }

  .info-row:last-child {
    border-bottom: none;
    padding-bottom: 0;
  }

  .info-label {
    font-size: var(--font-ui-small, 0.875rem);
    color: var(--text-muted);
    line-height: 1.55;
  }

  .info-value {
    font-size: var(--font-ui-small, 0.875rem);
    color: var(--text-normal);
    font-weight: 500;
    line-height: 1.55;
    word-break: break-word;
  }

  .info-row-multiline .info-value {
    font-weight: 400;
    color: var(--text-muted);
  }

  .feature-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--size-2-2, 0.5rem);
  }

  .feature-item {
    position: relative;
    padding-left: 1rem;
    font-size: var(--font-ui-small, 0.875rem);
    line-height: 1.55;
    color: var(--text-normal);
  }

  .feature-item::before {
    content: "";
    position: absolute;
    left: 0;
    top: 0.55em;
    width: 0.35rem;
    height: 0.35rem;
    border-radius: 50%;
    background: var(--interactive-accent);
  }

  .contacts-links {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.25rem 0.75rem;
    width: 100%;
  }

  .contact-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 100%;
    padding: 0.4rem 0.45rem;
    border: none;
    border-radius: var(--radius-m, 8px);
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    cursor: pointer;
    text-decoration: none;
    text-align: center;
  }

  .contact-link:hover {
    color: var(--text-normal);
    background: var(--background-modifier-hover);
  }

  @media (max-width: 720px) {
    .info-row {
      grid-template-columns: 1fr;
      gap: 0.25rem;
    }

    .contacts-links {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
