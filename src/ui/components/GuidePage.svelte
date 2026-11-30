<script lang="ts">
  import { app } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';
</script>

<!-- Trang hướng dẫn tương thích. KHÔNG có link tải firmware hay công cụ flash. -->
<article class="card guide">
  <header>
    <h1>{t('guide.title')}</h1>
    <button class="btn small" onclick={() => (app.showGuide = false)}>{t('guide.close')}</button>
  </header>

  <section>
    <h2>{t('guide.needTitle')}</h2>
    <p>{t('guide.need')}</p>
  </section>

  <div class="two">
    <section class="box">
      <h3>{t('guide.genuineTitle')}</h3>
      <p>{t('guide.genuine')}</p>
    </section>
    <section class="box">
      <h3>{t('guide.otherTitle')}</h3>
      <p>{t('guide.other')}</p>
    </section>
  </div>

  <section class="risk">
    <h2>⚠ {t('guide.riskTitle')}</h2>
    <ul>
      <li>{t('guide.risk1')}</li>
      <li>{t('guide.risk2')}</li>
      <li>{t('guide.risk3')}</li>
      <li>{t('guide.risk4')}</li>
    </ul>
  </section>

  <section>
    <h2>{t('guide.oursTitle')}</h2>
    <p>{t('guide.ours')}</p>
  </section>

  <section>
    <h2>{t('guide.factorTitle')}</h2>
    <p>{t('guide.factor')}</p>
  </section>

  <p class="indep">{t('footer.independent')}</p>
</article>

<style>
  .guide {
    grid-template-columns: minmax(0, 1fr);
    width: 100%;
    max-width: 760px;
    padding: 28px;
    display: grid;
    gap: 20px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  h1 {
    font-size: 22px;
  }
  h2 {
    font-size: 16px;
    margin-bottom: 6px;
  }
  h3 {
    font-size: 15px;
    margin-bottom: 4px;
  }
  p,
  li {
    margin: 0;
    color: var(--text-dim);
    font-size: 14px;
  }
  .two {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 12px;
  }
  .box {
    padding: 14px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line-soft);
    background: var(--bg-elev);
  }
  .risk {
    padding: 14px 16px;
    border-radius: var(--radius-sm);
    border: 1px solid rgba(242, 112, 107, 0.35);
    background: rgba(242, 112, 107, 0.06);
  }
  .risk h2 {
    color: var(--danger);
  }
  ul {
    margin: 0;
    padding-left: 20px;
    display: grid;
    gap: 4px;
  }
  .indep {
    font-size: 12px;
    color: var(--text-faint);
  }
</style>
