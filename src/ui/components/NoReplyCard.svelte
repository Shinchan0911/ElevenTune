<script lang="ts">
  /**
   * Dongle JA11 đã kết nối nhưng không trả lời lệnh (dongle bị đơ — hay gặp khi mic bật với tai nghe có mic).
   * Cách thoát (người dùng kiểm chứng, 2026-11-30): rút dongle, chờ ~5 giây để xả điện, cắm lại → app tự kết nối.
   * Không gửi lệnh ghi nào trong trạng thái này.
   */
  import { app } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';
</script>

{#if app.noReply}
  <section class="card warn" role="alert">
    <h2>⚠ {t('noreply.title')}</h2>
    <p>{t('noreply.unknown')}</p>
    <ol>
      <li>{t('noreply.step1')}</li>
      <li>{t('noreply.step2')}</li>
      <li>{t('noreply.step3')}</li>
    </ol>
    <div class="actions">
    </div>
  </section>
{/if}

<style>
  .warn {
    border-color: rgba(242, 193, 78, 0.4);
    background: rgba(242, 193, 78, 0.06);
    display: grid;
    gap: 10px;
  }
  h2 {
    font-size: 16px;
    color: var(--warn);
  }
  p {
    margin: 0;
    font-size: 14px;
  }
  ol {
    margin: 0;
    padding-left: 20px;
    font-size: 14px;
    display: grid;
    gap: 4px;
  }
  .actions {
    display: flex;
    gap: 8px;
  }
</style>
