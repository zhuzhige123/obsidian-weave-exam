<script lang="ts">
  import { Notice, Setting } from "obsidian";
  import type WeaveExamPlugin from "../../main";
  import { openQBankToMdMigrationModal } from "../../modals/QBankToMdMigrationModal";
  import { currentLanguage, tr } from "../../utils/i18n";
  import { writeSystemClipboardText } from "../../utils/system-clipboard";
  import {
    LANGUAGE_OPTION_NATIVE_LABELS,
    PLUGIN_UI_LANGUAGE_OPTIONS,
    type PluginUiLanguagePreference,
  } from "../../utils/i18n/plugin-ui-language";
  import ObsidianDropdown from "../ui/ObsidianDropdown.svelte";
  import { EXAM_PARSE_PREVIEW_EXAMPLE_MARKDOWN } from "./constants/exam-parse-preview-example";

  interface Props {
    plugin: WeaveExamPlugin;
  }

  let { plugin }: Props = $props();

  let revision = $state(0);
  let migrateHost = $state<HTMLElement | null>(null);
  let outputFolderHost = $state<HTMLElement | null>(null);
  let copyBusy = $state(false);
  let uiLanguageDraft = $state<PluginUiLanguagePreference>(
    (plugin.settings.interfaceLanguage as PluginUiLanguagePreference) || "auto"
  );

  let t = $derived($tr);
  let lang = $derived($currentLanguage);

  let languageOptions = $derived(
    PLUGIN_UI_LANGUAGE_OPTIONS.map((option) => ({
      id: option,
      label:
        option === "auto"
          ? t("examSettings.prefs.language.followObsidian")
          : LANGUAGE_OPTION_NATIVE_LABELS[option],
    }))
  );

  async function persist(): Promise<void> {
    await plugin.saveSettings();
    revision += 1;
  }

  async function commitUiLanguage(nextValue: PluginUiLanguagePreference): Promise<void> {
    uiLanguageDraft = nextValue;
    plugin.settings.interfaceLanguage = nextValue;
    plugin.applyInterfaceLanguage();
    await persist();
  }

  async function copyParsePreviewExample(): Promise<void> {
    if (copyBusy) return;
    copyBusy = true;
    try {
      const ok = await writeSystemClipboardText(EXAM_PARSE_PREVIEW_EXAMPLE_MARKDOWN);
      new Notice(
        ok ? t("examSettings.parsePreview.copied") : t("examSettings.parsePreview.copyFailed")
      );
    } finally {
      copyBusy = false;
    }
  }

  $effect(() => {
    const el = migrateHost;
    if (!el) return;
    revision;
    lang;
    const translate = t;
    el.replaceChildren();
    new Setting(el)
      .setName(translate("examSettings.examData.migrate.name"))
      .setDesc(translate("examSettings.examData.migrate.desc"))
      .addButton((button) => {
        button
          .setButtonText(translate("examSettings.examData.migrate.open"))
          .setCta()
          .onClick(() => {
            openQBankToMdMigrationModal(plugin);
          });
      });
  });

  $effect(() => {
    const el = outputFolderHost;
    if (!el) return;
    revision;
    lang;
    const translate = t;
    el.replaceChildren();
    new Setting(el)
      .setName(translate("examSettings.examData.outputFolder.name"))
      .setDesc(translate("examSettings.examData.outputFolder.desc"))
      .addText((text) => {
        text
          .setPlaceholder("weave/exam")
          .setValue(plugin.settings.examMdOutputFolder || "weave/exam")
          .onChange((value) => {
            plugin.settings.examMdOutputFolder = value.trim() || "weave/exam";
            void persist();
          });
      });
  });
</script>

<section class="settings-group">
  <div class="group-header">
    <h4 class="group-title weave-with-accent-bar weave-accent-purple">
      {t("examSettings.prefs.title")}
    </h4>
  </div>
  <div class="group-content exam-language-settings-host">
    <div class="exam-language-row">
      <div class="exam-language-copy">
        <div class="exam-language-name">{t("examSettings.prefs.language.label")}</div>
      </div>
      <div class="exam-language-control">
        <ObsidianDropdown
          options={languageOptions}
          value={uiLanguageDraft}
          onchange={(value) => {
            void commitUiLanguage(value as PluginUiLanguagePreference);
          }}
        />
      </div>
    </div>
  </div>
</section>

<section class="settings-group">
  <div class="group-header">
    <h4 class="group-title weave-with-accent-bar weave-accent-blue">
      {t("examSettings.examData.title")}
    </h4>
    <p class="group-description">{t("examSettings.examData.description")}</p>
  </div>
  <div class="group-content exam-native-settings-host">
    <div bind:this={migrateHost}></div>
    <div bind:this={outputFolderHost}></div>
  </div>
</section>

<section class="settings-group exam-parse-preview-section" aria-label={t("examSettings.parsePreview.title")}>
  <div class="group-header">
    <h4 class="group-title weave-with-accent-bar weave-accent-cyan">
      {t("examSettings.parsePreview.title")}
    </h4>
    <p class="group-description">{t("examSettings.parsePreview.description")}</p>
  </div>
  <div class="group-content">
    <pre class="exam-parse-preview-code" tabindex="0">{EXAM_PARSE_PREVIEW_EXAMPLE_MARKDOWN}</pre>
    <div class="exam-parse-preview-actions">
      <button
        type="button"
        class="mod-cta"
        disabled={copyBusy}
        onclick={() => void copyParsePreviewExample()}
      >
        {copyBusy
          ? t("examSettings.parsePreview.copying")
          : t("examSettings.parsePreview.copy")}
      </button>
    </div>
  </div>
</section>

<style>
  .exam-language-settings-host {
    border-radius: var(--radius-l, 14px);
    background: var(--background-secondary);
    padding: 1.1rem 1.35rem;
  }

  .exam-language-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
  }

  .exam-language-copy {
    min-width: 0;
    flex: 1 1 8rem;
  }

  .exam-language-name {
    font-size: var(--font-ui-small, 0.875rem);
    font-weight: 600;
    color: var(--text-normal);
    line-height: 1.4;
  }

  .exam-language-control {
    flex: 0 0 auto;
    min-width: 11rem;
  }

  .exam-native-settings-host :global(.setting-item) {
    border: none;
    border-radius: var(--radius-l, 14px);
    background: var(--background-secondary);
    padding: 1.1rem 1.35rem;
    margin-bottom: 0.55rem;
  }

  .exam-native-settings-host :global(.setting-item:last-child) {
    margin-bottom: 0;
  }

  .exam-native-settings-host :global(.setting-item-name) {
    font-weight: 600;
  }

  .exam-native-settings-host :global(.setting-item-description) {
    color: var(--text-muted);
  }

  .exam-parse-preview-section {
    margin-top: var(--size-4-4, 1.25rem);
  }

  .exam-parse-preview-code {
    margin: 0;
    padding: 0.9rem 1rem;
    max-height: min(360px, 46vh);
    overflow: auto;
    border: 1px solid var(--background-modifier-border);
    border-radius: var(--radius-m, 8px);
    background: var(--background-primary);
    color: var(--text-normal);
    font-family: var(--font-monospace);
    font-size: var(--font-ui-smaller, 0.8125rem);
    line-height: 1.55;
    white-space: pre;
    tab-size: 2;
    user-select: text;
  }

  .exam-parse-preview-actions {
    display: flex;
    justify-content: flex-end;
    margin-top: 0.65rem;
  }
</style>
