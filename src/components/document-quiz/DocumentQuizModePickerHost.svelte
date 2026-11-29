<script lang="ts">
  import { onMount } from 'svelte';
  import type WeavePlugin from '../../main';
  import type { QuestionBankModeConfig, TestMode } from '../../types/question-bank-types';
  import { promptQuestionBankModeConfig } from '../../utils/question-bank/question-bank-entry-flow';

  interface Props {
    plugin: WeavePlugin;
    bankName: string;
    totalQuestions: number;
    onSelect: (mode: TestMode, config?: QuestionBankModeConfig | undefined) => void;
    onCancel: () => void;
  }

  let { plugin, bankName, totalQuestions, onSelect, onCancel }: Props = $props();

  let opened = $state(false);

  onMount(() => {
    if (opened) {
      return;
    }
    opened = true;

    void (async () => {
      const result = await promptQuestionBankModeConfig(plugin, bankName, totalQuestions);
      if (result) {
        onSelect(result.mode, result.config);
      } else {
        onCancel();
      }
    })();
  });
</script>
