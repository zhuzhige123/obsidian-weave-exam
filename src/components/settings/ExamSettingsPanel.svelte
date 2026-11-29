<script lang="ts">
  import TabNavigation from "../ui/TabNavigation.svelte";
  import type WeaveExamPlugin from "../../main";
  import { tr } from "../../utils/i18n";
  import ExamSettingsBasicTab from "./ExamSettingsBasicTab.svelte";
  import ExamLicenseSettingsPanel from "./ExamLicenseSettingsPanel.svelte";
  import ExamSettingsAboutTab from "./ExamSettingsAboutTab.svelte";

  type ExamSettingsTabId = "basic" | "license" | "about";

  interface Props {
    plugin: WeaveExamPlugin;
  }

  let { plugin }: Props = $props();
  let activeTab = $state<ExamSettingsTabId>("basic");
  let t = $derived($tr);

  let tabs = $derived<Array<{ id: ExamSettingsTabId; label: string; icon: string }>>([
    { id: "basic", label: t("examSettings.tabs.basic"), icon: "" },
    { id: "license", label: t("examSettings.tabs.license"), icon: "" },
    { id: "about", label: t("examSettings.tabs.about"), icon: "" },
  ]);
</script>

<div class="weave-settings settings-section exam-settings-root">
  <div class="exam-settings-tabs">
    <TabNavigation
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={(tabId) => {
        activeTab = tabId as ExamSettingsTabId;
      }}
      useObsidianIcons={false}
      variant="plain"
    />
  </div>

  <div class="exam-settings-tab-panel">
    {#if activeTab === "basic"}
      <ExamSettingsBasicTab {plugin} />
    {/if}

    {#if activeTab === "license"}
      <ExamLicenseSettingsPanel {plugin} />
    {/if}

    {#if activeTab === "about"}
      <ExamSettingsAboutTab {plugin} />
    {/if}
  </div>
</div>

<style>
  .exam-settings-root {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 0 0 1.5rem;
    min-width: 0;
  }

  .exam-settings-tabs {
    min-width: 0;
  }

  .exam-settings-tabs :global(.tab-navigation) {
    background: transparent;
    border: none;
    border-radius: 0;
    padding: 0;
    gap: 0.35rem;
    overflow-x: auto;
  }

  .exam-settings-tab-panel {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    min-width: 0;
  }
</style>
