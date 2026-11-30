<script lang="ts">
  /**
   * Exam 授权激活闸门：与主插件 / 系列插件同一套扁平单色 gate UI。
   */
  import { Platform, setIcon, type App } from "obsidian";
  import { tick } from "svelte";
  import {
    FREE_FEATURE_IDS,
    PREMIUM_FEATURES,
    resolveFeatureMetadata,
    toPremiumFeatureTranslationId,
  } from "../../services/premium/PremiumFeatureGuard";
  import EnhancedActivationForm from "../settings/components/EnhancedActivationForm.svelte";
  import LicensePurchaseLink from "../settings/components/LicensePurchaseLink.svelte";
  import { openLicensePurchaseCommunityPromoModal } from "../../modals/LicensePurchaseCommunityPromoModal";
  import { portalToBody } from "../../utils/dom-portal";
  import { injectMobileBoundsCSSVariables } from "../../utils/mobile-modal-bounds";
  import { i18n, tr } from "../../utils/i18n";
  import {
    formatMaskedActivationCode,
    normalizeSponsorNickname,
  } from "../../utils/sponsor-nickname";

  interface CatalogueRow {
    key: string;
    index: number;
    badge: "shared" | "plus";
    name: string;
    description?: string;
    featureId?: string;
    isIncludesAllBasic?: boolean;
  }

  type GatePanel = "activate" | "compare" | "thanks" | "success";

  interface Props {
    app: App;
    featureId: string;
    visible: boolean;
    onClose: () => void;
    embedded?: boolean;
  }

  let {
    app,
    featureId,
    visible = false,
    onClose,
    embedded = false,
  }: Props = $props();

  let t = $derived($tr);
  let promptRootEl: HTMLDivElement | undefined = $state(undefined);
  let panel = $state<GatePanel>("activate");
  let compareReturnPanel = $state<"activate" | "thanks" | "success">("activate");
  let thanksEmail = $state("");
  let thanksCodeTail = $state("");
  let thanksNickname = $state("");
  let thanksMaskedCode = $state("");

  const EXAM_PLUGIN_ID = "weave-exam";

  let plugin = $derived.by(() => {
    void visible;
    return app.plugins.getPlugin(EXAM_PLUGIN_ID) as
      | {
          saveSettings?: () => Promise<void> | void;
          persistLicenseSettings?: () => Promise<void>;
        }
      | null;
  });

  function resolveTranslation(key: string, fallback: string): string {
    return i18n.hasTranslation(key) ? i18n.t(key) : fallback;
  }

  const metadata = $derived.by(() => {
    const translationId = toPremiumFeatureTranslationId(featureId);
    const fallback = resolveFeatureMetadata(featureId);
    return {
      name: resolveTranslation(
        `premium.features.${translationId}.name`,
        fallback.name || resolveTranslation("ir.premium.activationPrompt.gate.heading", "激活授权")
      ),
      description: resolveTranslation(
        `premium.features.${translationId}.description`,
        fallback.description ||
          resolveTranslation(
            "ir.premium.activationPrompt.gate.subtitle",
            "输入激活码与绑定邮箱，解锁高级版"
          )
      ),
    };
  });

  const freeRows = $derived.by((): CatalogueRow[] => {
    void $tr;
    return [
      {
        key: "basic-inherit",
        index: 1,
        badge: "shared",
        name: resolveTranslation(
          "exam.premium.compare.inheritTitle",
          "可继承 Weave Review 授权"
        ),
        description: resolveTranslation(
          "exam.premium.compare.inheritDesc",
          "主插件已激活时，Exam 自动共享高级授权"
        ),
      },
      {
        key: "basic-settings",
        index: 2,
        badge: "shared",
        name: resolveTranslation(
          "exam.premium.compare.settingsTitle",
          "设置与授权页"
        ),
        description: resolveTranslation(
          "exam.premium.compare.settingsDesc",
          "可随时打开设置查看授权状态与购买入口"
        ),
      },
    ];
  });

  const premiumRows = $derived.by((): CatalogueRow[] => {
    void $tr;
    const includesAll: CatalogueRow = {
      key: "premium-includes",
      index: 1,
      badge: "shared",
      name: resolveTranslation(
        "ir.premium.activationPrompt.catalogue.includesAllBasic",
        "包含左侧基础能力"
      ),
      isIncludesAllBasic: true,
    };
    const features = [
      PREMIUM_FEATURES.DOCUMENT_QUIZ,
      PREMIUM_FEATURES.QUESTION_BANK,
      PREMIUM_FEATURES.OFFICIAL_API,
    ];
    const plusRows = features.map((id, i) => {
      const meta = resolveFeatureMetadata(id);
      return {
        key: `premium-${id}`,
        index: freeRows.length + 1 + i,
        badge: "plus" as const,
        name: meta.name,
        description: meta.description,
        featureId: id,
      };
    });
    return [includesAll, ...plusRows];
  });

  function icon(node: HTMLElement, name: string) {
    setIcon(node, name);
    return {
      update(newName: string) {
        node.replaceChildren();
        setIcon(node, newName);
      },
    };
  }

  function formatIndex(index: number): string {
    return String(index).padStart(2, "0");
  }

  function formatActivationCodeTail(code: string): string {
    const cleaned = String(code || "").replace(/[^A-Za-z0-9]/g, "");
    if (!cleaned) return "----";
    return cleaned.slice(-4).toUpperCase();
  }

  function isActiveFeature(row: CatalogueRow): boolean {
    return Boolean(row.featureId && row.featureId === featureId);
  }

  function handleOverlayClick(e: MouseEvent) {
    if (e.target === e.currentTarget) onClose();
  }

  function handleOverlayKeydown(e: KeyboardEvent) {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClose();
    }
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!visible || !promptRootEl) return;
    const target = event.target;
    if (!(target instanceof Node) || !promptRootEl.contains(target)) return;
    if (event.key === "Escape") {
      if (activeDocument.querySelector(".modal-container")) return;
      if (panel === "compare") {
        panel = compareReturnPanel;
        return;
      }
      onClose();
    }
  }

  function focusPrompt(): void {
    if (!visible || !promptRootEl) return;
    try {
      promptRootEl.focus({ preventScroll: true });
    } catch {
      promptRootEl.focus();
    }
  }

  async function persistLicenseSettings(): Promise<void> {
    if (plugin && typeof plugin.persistLicenseSettings === "function") {
      await plugin.persistLicenseSettings();
      return;
    }
    if (plugin && typeof plugin.saveSettings === "function") {
      await plugin.saveSettings();
    }
  }

  function handleActivationSuccess(licenseInfo?: {
    boundEmail?: string;
    activationCode?: string;
    sponsorNickname?: string;
  }): void {
    thanksEmail = String(licenseInfo?.boundEmail || "").trim();
    thanksCodeTail = formatActivationCodeTail(String(licenseInfo?.activationCode || ""));
    thanksMaskedCode = formatMaskedActivationCode(String(licenseInfo?.activationCode || ""));
    thanksNickname = normalizeSponsorNickname(licenseInfo?.sponsorNickname);
    if (thanksNickname) {
      compareReturnPanel = "success";
      panel = "success";
      return;
    }
    compareReturnPanel = "thanks";
    panel = "thanks";
  }

  function openCompareFrom(source: "activate" | "thanks" | "success"): void {
    compareReturnPanel = source;
    panel = "compare";
  }

  $effect(() => {
    const body = activeDocument?.body ?? null;
    if (!visible) {
      panel = "activate";
      compareReturnPanel = "activate";
      thanksEmail = "";
      thanksCodeTail = "";
      thanksNickname = "";
      thanksMaskedCode = "";
      body?.classList.remove("weave-activation-prompt-open");
      return;
    }
    body?.classList.add("weave-activation-prompt-open");
    if (Platform.isMobile) {
      injectMobileBoundsCSSVariables();
    }
    queueMicrotask(() => {
      focusPrompt();
    });
    return () => {
      body?.classList.remove("weave-activation-prompt-open");
    };
  });

  $effect(() => {
    if (!visible || panel !== "compare") return;
    void tick().then(() => {
      const active = promptRootEl?.querySelector(".catalogue-row.is-active");
      if (active instanceof HTMLElement) {
        active.scrollIntoView({ block: "nearest" });
      }
    });
  });
</script>

{#if visible}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    class="activation-prompt-overlay"
    use:portalToBody
    onclick={handleOverlayClick}
    onkeydown={handleOverlayKeydown}
    role="dialog"
    aria-modal="true"
    tabindex="-1"
  >
    <!-- svelte-ignore a11y_no_noninteractive_tabindex a11y_no_static_element_interactions a11y_no_noninteractive_element_interactions -->
    <div
      class="activation-prompt weave-license-gate"
      class:embedded
      class:weave-license-gate--compare={panel === "compare"}
      class:weave-license-gate--thanks={panel === "thanks"}
      class:weave-license-gate--success={panel === "success"}
      bind:this={promptRootEl}
      tabindex="-1"
      role="document"
      onkeydown={handleKeydown}
    >
      <button
        type="button"
        class="clickable-icon weave-license-gate__close"
        onclick={onClose}
        aria-label={resolveTranslation("ir.premium.activationPrompt.close", "关闭")}
        title={resolveTranslation("ir.premium.activationPrompt.close", "关闭")}
      >
        <span use:icon={"x"}></span>
      </button>

      {#if panel === "activate"}
        <div class="weave-license-gate__brand">
          <p class="weave-license-gate__eyebrow">
            {resolveTranslation("ir.premium.activationPrompt.gate.brandTitle", "WEAVE EXAM")}
          </p>
          <h2 class="weave-license-gate__title">
            {resolveTranslation("ir.premium.activationPrompt.gate.heading", "激活授权")}
          </h2>
          <p class="weave-license-gate__subtitle">
            {metadata.description}
          </p>
        </div>

        {#if plugin}
          <EnhancedActivationForm
            {plugin}
            presentation="gate"
            standalone={false}
            showHeader={false}
            onSave={persistLicenseSettings}
            onActivationSuccess={handleActivationSuccess}
          />
        {:else}
          <p class="weave-license-gate__missing-plugin">
            {resolveTranslation(
              "ir.premium.activationPrompt.gate.pluginUnavailable",
              "未找到 Weave Exam 插件实例"
            )}
          </p>
        {/if}

        <div class="weave-license-gate__secondary">
          <button
            type="button"
            class="weave-license-gate__btn weave-license-gate__btn--ghost"
            onclick={() => openCompareFrom("activate")}
          >
            {resolveTranslation("ir.premium.activationPrompt.gate.featureCompare", "功能对比")}
          </button>
          <button
            type="button"
            class="weave-license-gate__btn weave-license-gate__btn--ghost"
            onclick={() => openLicensePurchaseCommunityPromoModal(app)}
          >
            {resolveTranslation(
              "ir.premium.activationPrompt.gate.shareRedeem",
              "分享兑换激活码"
            )}
          </button>
          <LicensePurchaseLink
            {app}
            class="weave-license-gate__buy-link"
            label={resolveTranslation("ir.premium.activationPrompt.gate.buyLicense", "购买激活码 →")}
          />
        </div>

        <p class="weave-license-gate__assurance">
          {resolveTranslation(
            "ir.premium.activationPrompt.gate.offlineAssurance",
            "在断网环境下支持离线激活 · 仅全家桶激活码可解锁 Exam"
          )}
        </p>
      {:else if panel === "thanks"}
        <div class="weave-license-gate__thanks">
          <p class="weave-license-gate__eyebrow">
            {resolveTranslation("ir.premium.activationPrompt.gate.brandTitle", "WEAVE EXAM")}
          </p>
          <div class="weave-license-gate__thanks-icon" aria-hidden="true">
            <span use:icon={"check"}></span>
          </div>
          <h2 class="weave-license-gate__title weave-license-gate__title--center">
            {resolveTranslation("ir.premium.activationPrompt.gate.thanksHeading", "激活成功")}
          </h2>
          <p class="weave-license-gate__subtitle weave-license-gate__subtitle--center">
            {resolveTranslation(
              "ir.premium.activationPrompt.gate.thanksSubtitle",
              "高级功能已解锁，可以开始使用"
            )}
          </p>
          {#if thanksEmail || thanksCodeTail}
            <p class="weave-license-gate__thanks-meta">
              {resolveTranslation("ir.premium.activationPrompt.gate.thanksMeta", "{email} · ****{tail}")
                .replace("{email}", thanksEmail || "—")
                .replace("{tail}", thanksCodeTail || "----")}
            </p>
          {/if}
          <button
            type="button"
            class="weave-license-gate__btn weave-license-gate__btn--primary"
            onclick={onClose}
          >
            {resolveTranslation("ir.premium.activationPrompt.gate.startUsing", "开始使用")}
          </button>
          <button
            type="button"
            class="weave-license-gate__text-link"
            onclick={() => openCompareFrom("thanks")}
          >
            {resolveTranslation("ir.premium.activationPrompt.gate.featureCompare", "功能对比")}
          </button>
        </div>
      {:else if panel === "success"}
        <div class="weave-license-gate__success">
          <p class="weave-license-gate__eyebrow">
            {resolveTranslation("ir.premium.activationPrompt.gate.brandTitle", "WEAVE EXAM")}
          </p>
          <div class="weave-license-gate__success-head">
            <div class="weave-license-gate__thanks-icon weave-license-gate__thanks-icon--inline" aria-hidden="true">
              <span use:icon={"check"}></span>
            </div>
            <div class="weave-license-gate__success-head-copy">
              <h2 class="weave-license-gate__title">
                {resolveTranslation("ir.premium.activationPrompt.gate.successHeading", "感谢支持")}
              </h2>
              <p class="weave-license-gate__subtitle">
                {resolveTranslation(
                  "ir.premium.activationPrompt.gate.successSubtitle",
                  "你的署名已记录，高级功能可用"
                )}
              </p>
            </div>
          </div>
          <div class="weave-license-gate__receipt">
            {#if thanksNickname}
              <div class="weave-license-gate__receipt-row">
                <span class="weave-license-gate__receipt-label">
                  {resolveTranslation("ir.premium.activationPrompt.gate.sponsorNicknameLabel", "赞助人昵称")}
                </span>
                <span class="weave-license-gate__receipt-value">{thanksNickname}</span>
              </div>
            {/if}
            {#if thanksMaskedCode}
              <div class="weave-license-gate__receipt-row">
                <span class="weave-license-gate__receipt-label">
                  {resolveTranslation("about.license.activation.activateLicense", "激活码")}
                </span>
                <span class="weave-license-gate__receipt-value weave-license-gate__receipt-mono"
                  >{thanksMaskedCode}</span
                >
              </div>
            {/if}
          </div>
          <div class="weave-license-gate__success-actions">
            <button
              type="button"
              class="weave-license-gate__btn weave-license-gate__btn--primary"
              onclick={onClose}
            >
              {resolveTranslation("ir.premium.activationPrompt.gate.startUsing", "开始使用")}
            </button>
          </div>
        </div>
      {:else}
        <div class="weave-license-gate__compare-head">
          <button
            type="button"
            class="weave-license-gate__back"
            onclick={() => (panel = compareReturnPanel)}
          >
            ← {resolveTranslation("ir.premium.activationPrompt.gate.back", "返回")}
          </button>
          <div class="weave-license-gate__compare-head-main">
            <h2 class="weave-license-gate__compare-title">
              {resolveTranslation("ir.premium.activationPrompt.gate.featureCompare", "功能对比")}
            </h2>
            <p class="weave-license-gate__compare-desc">
              {metadata.name}
              {#if !FREE_FEATURE_IDS.has(featureId)}
                · {resolveTranslation("exam.premium.compare.lockedHint", "需解锁")}
              {/if}
            </p>
          </div>
        </div>

        <div class="weave-license-gate__compare-grid">
          <section class="weave-license-gate__compare-col">
            <h3 class="weave-license-gate__compare-col-title">
              {resolveTranslation("exam.premium.compare.basic", "基础")}
            </h3>
            {#each freeRows as row}
              <div class="catalogue-row" class:is-active={isActiveFeature(row)}>
                <span class="catalogue-index">{formatIndex(row.index)}</span>
                <div class="catalogue-body">
                  <div class="catalogue-name">{row.name}</div>
                  {#if row.description}
                    <div class="catalogue-desc">{row.description}</div>
                  {/if}
                </div>
              </div>
            {/each}
          </section>
          <section class="weave-license-gate__compare-col weave-license-gate__compare-col--plus">
            <h3 class="weave-license-gate__compare-col-title">
              {resolveTranslation("exam.premium.compare.premium", "高级")}
            </h3>
            {#each premiumRows as row}
              <div
                class="catalogue-row"
                class:is-active={isActiveFeature(row)}
                class:is-includes={row.isIncludesAllBasic}
              >
                <span class="catalogue-index">{formatIndex(row.index)}</span>
                <div class="catalogue-body">
                  <div class="catalogue-name">{row.name}</div>
                  {#if row.description}
                    <div class="catalogue-desc">{row.description}</div>
                  {/if}
                </div>
              </div>
            {/each}
          </section>
        </div>
      {/if}
    </div>
  </div>
{/if}
