<script lang="ts">
  import ExamLicenseSettingsBody from "./ExamLicenseSettingsBody.svelte";
  import type WeaveExamPlugin from "../../main";

  interface Props {
    plugin: WeaveExamPlugin;
  }

  let { plugin }: Props = $props();
</script>

<div class="exam-license-settings">
  <ExamLicenseSettingsBody {plugin} />
</div>

<style>
  .exam-license-settings {
    min-width: 0;
  }
</style>
