<script lang="ts">
  import type { App } from "obsidian";
  import { Menu } from "obsidian";
  import { onMount } from "svelte";
  import {
    LIFETIME_LICENSE_PAYPAL_IR_PURCHASE_URL,
    LIFETIME_LICENSE_PAYPAL_READER_PURCHASE_URL,
    LIFETIME_LICENSE_PURCHASE_URL,
    WEAVE_SERIES_PAYPAL_PURCHASE_URL,
  } from "../../../config/plugin-runtime";
  import { openObsidianWebUrl } from "../../../services/obsidian/obsidian-open-web-url";
  import { tr } from "../../../utils/i18n";
  import { ACTIVATION_HELP_TEXT } from "../constants/activation-constants";

  interface Props {
    app: App;
    /** Extra class on the trigger button (host layout hooks). */
    class?: string;
    /** Override visible label; defaults to purchase link copy. */
    label?: string;
  }

  let { app, class: className = "", label }: Props = $props();
  let t = $derived($tr);
  let resolvedLabel = $derived(label ?? t("about.license.purchaseLink"));

  const supportEmail = ACTIVATION_HELP_TEXT.CONTACT_INFO.email;

  let communityPromoOpen = $state(false);
  let communityPromoPopoverEl = $state<HTMLDivElement | null>(null);

  function attachMenuApp(menu: Menu): void {
    (menu as Menu & { app?: App }).app = app;
  }

  function openPurchaseUrl(url: string): void {
    const normalized = String(url || "").trim();
    if (!normalized) {
      return;
    }
    if (normalized.startsWith("mailto:")) {
      activeWindow.open(normalized);
      return;
    }
    void openObsidianWebUrl(app, normalized);
  }

  function openCommunityPromoPopover(): void {
    communityPromoOpen = true;
  }

  function closeCommunityPromoPopover(): void {
    communityPromoOpen = false;
  }

  function openDeveloperSupportEmail(subject: string): void {
    openPurchaseUrl(`mailto:${supportEmail}?subject=${encodeURIComponent(subject)}`);
  }

  function handleCommunityPromoPointerDown(event: MouseEvent): void {
    if (!communityPromoOpen || !communityPromoPopoverEl) {
      return;
    }
    const target = event.target;
    if (target instanceof Node && communityPromoPopoverEl.contains(target)) {
      return;
    }
    closeCommunityPromoPopover();
  }

  function handleCommunityPromoKeydown(event: KeyboardEvent): void {
    if (!communityPromoOpen) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeCommunityPromoPopover();
    }
  }

  function showPurchaseMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const menu = new Menu();
    attachMenuApp(menu);

    menu.addItem((item) => {
      item.setTitle(t("about.license.purchaseOptionMainland"));
      item.setIcon("store");
      item.onClick(() => {
        openPurchaseUrl(LIFETIME_LICENSE_PURCHASE_URL);
      });
    });

    menu.addItem((item) => {
      item.setTitle(t("about.license.purchaseOptionPaypal"));
      item.setIcon("globe");
      const subMenu = item.setSubmenu();
      attachMenuApp(subMenu);

      subMenu.addItem((subItem) => {
        subItem.setTitle(t("about.license.purchaseOptionPaypalReader"));
        subItem.setIcon("book-open");
        subItem.onClick(() => {
          openPurchaseUrl(LIFETIME_LICENSE_PAYPAL_READER_PURCHASE_URL);
        });
      });

      subMenu.addItem((subItem) => {
        subItem.setTitle(t("about.license.purchaseOptionPaypalIR"));
        subItem.setIcon("calendar");
        subItem.onClick(() => {
          openPurchaseUrl(LIFETIME_LICENSE_PAYPAL_IR_PURCHASE_URL);
        });
      });

      subMenu.addItem((subItem) => {
        subItem.setTitle(t("about.license.purchaseOptionPaypalSeries"));
        subItem.setIcon("layers");
        subItem.onClick(() => {
          openPurchaseUrl(WEAVE_SERIES_PAYPAL_PURCHASE_URL);
        });
      });
    });

    menu.addItem((item) => {
      item.setTitle(t("about.license.purchaseOptionCommunityPromo"));
      item.setIcon("megaphone");
      item.onClick(() => {
        activeWindow.setTimeout(() => {
          openCommunityPromoPopover();
        }, 0);
      });
    });

    menu.addSeparator();

    menu.addItem((item) => {
      item.setTitle(
        t("about.license.purchaseOptionEmailSupport", { email: supportEmail })
      );
      item.setIcon("mail");
      item.onClick(() => {
        openDeveloperSupportEmail("Weave Incremental Reading purchase support");
      });
    });

    menu.showAtMouseEvent(event);
  }

  $effect(() => {
    if (!communityPromoOpen || !communityPromoPopoverEl) {
      return;
    }
    queueMicrotask(() => {
      try {
        communityPromoPopoverEl?.focus({ preventScroll: true });
      } catch {
        communityPromoPopoverEl?.focus();
      }
    });
  });

  onMount(() => {
    activeDocument.addEventListener("mousedown", handleCommunityPromoPointerDown);
    activeDocument.addEventListener("keydown", handleCommunityPromoKeydown, true);
    return () => {
      activeDocument.removeEventListener("mousedown", handleCommunityPromoPointerDown);
      activeDocument.removeEventListener("keydown", handleCommunityPromoKeydown, true);
    };
  });
</script>

<button
  type="button"
  class={["clickable-icon", "ir-license-purchase-link", className].filter(Boolean).join(" ")}
  onclick={showPurchaseMenu}
>
  {resolvedLabel}
</button>

{#if communityPromoOpen}
  <div class="ir-license-purchase-community-promo-overlay" role="presentation">
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      class="ir-license-purchase-community-promo-popover"
      bind:this={communityPromoPopoverEl}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ir-license-purchase-community-promo-title"
      tabindex="-1"
    >
      <div class="ir-license-purchase-community-promo-header">
        <h4
          id="ir-license-purchase-community-promo-title"
          class="ir-license-purchase-community-promo-title"
        >
          {t("about.license.purchaseCommunityPromoTitle")}
        </h4>
        <button
          type="button"
          class="clickable-icon ir-license-purchase-community-promo-close"
          aria-label={t("about.license.purchaseCommunityPromoClose")}
          title={t("about.license.purchaseCommunityPromoClose")}
          onclick={closeCommunityPromoPopover}
        >
          ×
        </button>
      </div>
      <p class="ir-license-purchase-community-promo-body">
        {t("about.license.purchaseCommunityPromoBody")}
      </p>
      <div class="ir-license-purchase-community-promo-actions">
        <button
          type="button"
          class="clickable-icon ir-license-purchase-community-promo-email"
          onclick={() =>
            openDeveloperSupportEmail("Weave community promotion activation code")
          }
        >
          {t("about.license.purchaseCommunityPromoEmail")}
        </button>
        <button
          type="button"
          class="clickable-icon ir-license-purchase-community-promo-dismiss"
          onclick={closeCommunityPromoPopover}
        >
          {t("about.license.purchaseCommunityPromoClose")}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  :global(button.clickable-icon.ir-license-purchase-link),
  :global(button.clickable-icon.ir-license-purchase-link:hover),
  :global(button.clickable-icon.ir-license-purchase-link:focus),
  :global(button.clickable-icon.ir-license-purchase-link:active) {
    appearance: none;
    -webkit-appearance: none;
    -moz-appearance: none;
    border: none;
    border-width: 0;
    border-color: transparent;
    box-shadow: none;
    outline: none;
    background: transparent;
    background-color: transparent;
  }

  :global(button.clickable-icon.ir-license-purchase-link) {
    flex-shrink: 0;
    margin: 0;
    padding: 0;
    width: auto;
    height: auto;
    min-width: 0;
    min-height: 0;
    font: inherit;
    font-size: var(--font-ui-smaller, 0.85rem);
    color: var(--text-accent);
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    transition: color 0.15s ease, opacity 0.15s ease;
  }

  :global(button.clickable-icon.ir-license-purchase-link:hover) {
    color: var(--text-accent-hover, var(--text-accent));
    opacity: 0.88;
  }

  :global(button.clickable-icon.ir-license-purchase-link:focus-visible) {
    outline: 2px solid var(--text-accent);
    outline-offset: 2px;
  }

  .ir-license-purchase-community-promo-overlay {
    position: fixed;
    inset: 0;
    z-index: calc(var(--layer-popover, 30) + 80);
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 72px 20px 20px;
    background: color-mix(in srgb, var(--background-primary) 28%, transparent);
    pointer-events: auto;
  }

  .ir-license-purchase-community-promo-popover {
    width: min(28rem, calc(100vw - 40px));
    max-height: min(70vh, 28rem);
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: var(--size-4-3, 0.75rem);
    padding: var(--size-4-4, 1rem);
    border-radius: var(--modal-radius, var(--radius-l, 12px));
    border: 1px solid var(--background-modifier-border);
    background: var(--background-primary);
    box-shadow: var(--shadow-l);
  }

  .ir-license-purchase-community-promo-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--size-4-2, 0.5rem);
  }

  .ir-license-purchase-community-promo-title {
    margin: 0;
    flex: 1 1 auto;
    min-width: 0;
    font-size: var(--font-ui-medium, 1rem);
    font-weight: 600;
    line-height: 1.4;
    color: var(--text-normal);
  }

  .ir-license-purchase-community-promo-body {
    margin: 0;
    font-size: var(--font-ui-small, 0.95rem);
    line-height: 1.65;
    color: var(--text-muted);
    white-space: pre-wrap;
  }

  .ir-license-purchase-community-promo-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--size-4-2, 0.5rem);
  }

  :global(button.clickable-icon.ir-license-purchase-community-promo-close),
  :global(button.clickable-icon.ir-license-purchase-community-promo-email),
  :global(button.clickable-icon.ir-license-purchase-community-promo-dismiss),
  :global(button.clickable-icon.ir-license-purchase-community-promo-close:hover),
  :global(button.clickable-icon.ir-license-purchase-community-promo-email:hover),
  :global(button.clickable-icon.ir-license-purchase-community-promo-dismiss:hover),
  :global(button.clickable-icon.ir-license-purchase-community-promo-close:focus),
  :global(button.clickable-icon.ir-license-purchase-community-promo-email:focus),
  :global(button.clickable-icon.ir-license-purchase-community-promo-dismiss:focus),
  :global(button.clickable-icon.ir-license-purchase-community-promo-close:active),
  :global(button.clickable-icon.ir-license-purchase-community-promo-email:active),
  :global(button.clickable-icon.ir-license-purchase-community-promo-dismiss:active) {
    appearance: none;
    -webkit-appearance: none;
    -moz-appearance: none;
    border: none;
    border-width: 0;
    border-color: transparent;
    box-shadow: none;
    outline: none;
    background: transparent;
    background-color: transparent;
  }

  :global(button.clickable-icon.ir-license-purchase-community-promo-close) {
    flex-shrink: 0;
    width: var(--icon-size, 1.25rem);
    height: var(--icon-size, 1.25rem);
    margin: 0;
    padding: 0;
    font-size: 1.1rem;
    line-height: 1;
    color: var(--text-muted);
    cursor: pointer;
  }

  :global(button.clickable-icon.ir-license-purchase-community-promo-email),
  :global(button.clickable-icon.ir-license-purchase-community-promo-dismiss) {
    width: auto;
    height: auto;
    min-width: 0;
    min-height: 0;
    margin: 0;
    padding: 0.2rem 0.45rem;
    font: inherit;
    font-size: var(--font-ui-small, 0.95rem);
    color: var(--text-accent);
    cursor: pointer;
  }

  :global(button.clickable-icon.ir-license-purchase-community-promo-dismiss) {
    color: var(--text-muted);
  }

  :global(button.clickable-icon.ir-license-purchase-community-promo-close:hover),
  :global(button.clickable-icon.ir-license-purchase-community-promo-email:hover),
  :global(button.clickable-icon.ir-license-purchase-community-promo-dismiss:hover) {
    background-color: var(--background-modifier-hover);
    border-radius: var(--clickable-icon-radius, var(--radius-s, 4px));
  }

  @media (max-width: 720px) {
    :global(button.clickable-icon.ir-license-purchase-link) {
      white-space: normal;
    }
  }
</style>
