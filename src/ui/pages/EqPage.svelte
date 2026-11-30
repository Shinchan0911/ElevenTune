<script lang="ts">
  import { app } from '../app.svelte';
  import { presets as lib } from '../presets.svelte';
  import { t } from '../../i18n/index.svelte';
  import { realFreqRange } from '../../drivers/freqFactor';
  import { featureVisible, type Band, type FilterType } from '../../drivers/types';
  import EqGraph from '../components/EqGraph.svelte';
  import FreqFactorLabel from '../components/FreqFactorLabel.svelte';
  import FirmwareBanner from '../components/FirmwareBanner.svelte';
  import NoReplyCard from '../components/NoReplyCard.svelte';
  import Icon from '../components/Icon.svelte';
  import NowPlaying from '../components/NowPlaying.svelte';

  const caps = $derived(app.driver?.capabilities ?? null);
  const eq = $derived(app.eq);
  const factor = $derived(app.deviceSettings.freqFactor);
  const freqRange = $derived(caps ? realFreqRange(caps.peq.freq.min, caps.peq.freq.max, factor) : { min: 20, max: 20000 });
  const types = $derived(caps ? caps.peq.filterTypes.filter((ft) => featureVisible(ft.feature, app.experimental)).map((ft) => ft.type) : []);
  const slots = $derived(caps?.presets.list ?? []);
  const current = $derived(slots.find((p) => p.id === eq?.presetId) ?? null);
  const editable = $derived(app.eqEditable);
  const canWrite = $derived(!app.readOnly && app.canWriteEq && !!eq);
  let selected = $state<number | null>(null);

  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  const round = (v: number, step: number) => Math.round(v / step) * step;
  const num = (e: Event) => parseFloat((e.currentTarget as HTMLInputElement).value.replace(',', '.'));
  const fmt1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1);

  function commit(i: number, patch: Partial<Band>) {
    if (!eq || !caps) return;
    const b = { ...eq.bands[i], ...patch };
    b.freq = Math.round(clamp(Number.isFinite(b.freq) ? b.freq : eq.bands[i].freq, freqRange.min, freqRange.max));
    b.gain = round(clamp(Number.isFinite(b.gain) ? b.gain : eq.bands[i].gain, caps.peq.gain.min, caps.peq.gain.max), 0.1);
    b.q = round(clamp(Number.isFinite(b.q) ? b.q : eq.bands[i].q, caps.peq.q.min, caps.peq.q.max), 0.01);
    app.updateBand(i, b);
  }

  function commitPregain(v: number) {
    if (!caps || !Number.isFinite(v)) return;
    app.setPregain(round(clamp(v, caps.pregain.min, caps.pregain.max), 0.1));
  }

  /** Preset của tôi để chọn nhanh (preset đang chọn đứng đầu). */
  const quick = $derived.by(() => {
    const l = lib.list.slice(0, 8);
    const a = lib.list.find((p) => p.id === lib.activeId);
    return a && !l.includes(a) ? [a, ...l.slice(0, 7)] : l;
  });

  const TYPE_LABEL: Record<FilterType, string> = { PK: 'Peak', LS: 'Low shelf', HS: 'High shelf', LP: 'Low pass', HP: 'High pass' };
</script>

<div class="page">
  <NoReplyCard />
  <FirmwareBanner />

  <header class="page-head">
    <h1>{t('nav.eq')}</h1>
    <label class="row power" title={eq?.eqEnabled ? t('eq.on') : t('eq.off')}>
      <span class="toggle">
        <input type="checkbox" checked={eq?.eqEnabled ?? false} disabled={!canWrite} onchange={(e) => app.setEqEnabled((e.currentTarget as HTMLInputElement).checked)} />
        <span></span>
      </span>
      <span class="dim">{eq?.eqEnabled ? t('eq.on') : t('eq.off')}</span>
    </label>
    <span class="grow"></span>
    <button class="btn ghost icon" disabled={!lib.canUndo} onclick={() => lib.undo()} title="{t('eq.undo')} (Ctrl+Z)"><Icon name="undo" /></button>
    <button class="btn ghost icon" disabled={!lib.canRedo} onclick={() => lib.redo()} title="{t('eq.redo')} (Ctrl+Y)"><Icon name="redo" /></button>
    <button class="btn small ab" disabled={!editable} onclick={() => lib.toggleAB()} title={t('eq.abHelp')}>
      <span class:on={lib.abActive === 'A'}>A</span><span class:on={lib.abActive === 'B'}>B</span>
    </button>
    <button class="btn small" disabled={!eq} onclick={() => (lib.saveDialogOpen = true)}><Icon name="plus" size={16} />{t('eq.saveAsPreset')}</button>
    <button class="btn small ghost" disabled={!eq} onclick={() => eq && (lib.shareTarget = { name: current?.name ?? 'EQ', pregain: eq.pregain, bands: eq.bands.map((b) => ({ ...b })) })} title={t('pre.share')}>
      <Icon name="share" size={16} />
    </button>
    <button class="btn primary" disabled={!canWrite || (eq?.eqEnabled && !current?.writable)} title={t('eq.saveHelp')} onclick={() => app.saveToDac()}>
      {#if app.eqDirty}<span class="dirty" title={t('eq.dirty')}></span>{/if}
      {t('eq.save')}
    </button>
  </header>

  <NowPlaying compact />

  {#if eq}
    <div class="bar">
      <div class="seg" role="radiogroup" aria-label={t('eq.dacPreset')}>
        {#each slots as p (p.id)}
          <button role="radio" aria-checked={eq.presetId === p.id} class:on={eq.presetId === p.id && eq.eqEnabled} disabled={!canWrite} onclick={() => app.selectPreset(p.id)}>
            {p.writable ? t('eq.custom') : p.name}
          </button>
        {/each}
      </div>
      <span class="sep"></span>
      <div class="chips" role="group" aria-label={t('eq.quick')}>
        {#each quick as p (p.id)}
          <button class="chip" class:on={lib.currentId === p.id} disabled={!lib.canApply} title={p.description} onclick={() => lib.apply(p, { stay: true })}>{p.name}</button>
        {:else}
          <button class="chip ghosty" onclick={() => (app.tab = 'presets')}>{t('eq.noPresets')}</button>
        {/each}
      </div>
    </div>
  {/if}

  {#if !eq}
    <section class="card empty">
      <p class="dim">{app.eqLoading ? t('eq.loading') : t('eq.noData')}</p>
      {#if !app.eqLoading && !app.noReply}<p class="faint small">{t('dev.autoRetry')}</p>{/if}
    </section>
  {:else if !eq.eqEnabled}
    <section class="card empty">
      <p class="dim">{t('eq.offNote')}</p>
    </section>
  {:else if caps}
    <section class="card graph">
      {#if current && !current.writable}
        <div class="notice stock">
          <span class="grow">{t('eq.stockNote', { name: current.name })}</span>
          <button class="btn small" disabled={!canWrite} onclick={() => app.copyToUser1(slots.find((p) => p.writable)?.id ?? 3)}>{t('eq.copyToUser')}</button>
        </div>
      {/if}
      <div class="gtop">
        <FreqFactorLabel />
      </div>
      <EqGraph
        bands={eq.bands}
        pregain={eq.pregain}
        fs={caps.peq.designSampleRate}
        {editable}
        {freqRange}
        gainRange={caps.peq.gain}
        qRange={caps.peq.q}
        {selected}
        onselect={(i) => (selected = i)}
        onchange={(i, b) => app.updateBand(i, b)}
      />

      <div class="pregain">
        <label for="pregain">{t('eq.pregain')}</label>
        <input id="pregain" class="grow" type="range" min={caps.pregain.min} max={caps.pregain.max} step={caps.pregain.step} value={eq.pregain} disabled={!editable} onchange={(e) => commitPregain(num(e))} />
        <input class="field num" type="number" min={caps.pregain.min} max={caps.pregain.max} step={caps.pregain.step} value={fmt1(eq.pregain)} disabled={!editable} onchange={(e) => commitPregain(num(e))} />
        <span class="dim">dB</span>
        <label class="row auto" title={t('eq.autoPregainHelp')}>
          <span class="toggle">
            <input type="checkbox" checked={app.autoPregain} onchange={(e) => app.setAutoPregain((e.currentTarget as HTMLInputElement).checked)} />
            <span></span>
          </span>
          <span class="dim">{t('eq.autoPregain')}</span>
        </label>
      </div>

      <div class="bands">
        {#each eq.bands as b, i (i)}
          <div class="band" class:muted={!b.enabled} class:sel={selected === i} role="group" aria-label="Band {i + 1}" onfocusin={() => (selected = i)}>
            <div class="bhead">
              <span class="idx">{i + 1}</span>
              <select class="field type" value={b.type} disabled={!editable} onchange={(e) => commit(i, { type: (e.currentTarget as HTMLSelectElement).value as FilterType })}>
                {#each types.includes(b.type) ? types : [...types, b.type] as ty (ty)}
                  <option value={ty}>{TYPE_LABEL[ty]}</option>
                {/each}
              </select>
              <span class="toggle sm" title={t('eq.colOn')}>
                <input type="checkbox" checked={b.enabled} disabled={!editable} onchange={(e) => commit(i, { enabled: (e.currentTarget as HTMLInputElement).checked })} />
                <span></span>
              </span>
            </div>
            <label class="kv"><span>Hz</span><input class="field" type="number" min={freqRange.min} max={freqRange.max} step="1" value={Math.round(b.freq)} disabled={!editable} onchange={(e) => commit(i, { freq: num(e) })} /></label>
            <label class="kv"><span>dB</span><input class="field" type="number" min={caps.peq.gain.min} max={caps.peq.gain.max} step="0.1" value={fmt1(b.gain)} disabled={!editable} onchange={(e) => commit(i, { gain: num(e) })} /></label>
            <label class="kv"><span>Q</span><input class="field" type="number" min={caps.peq.q.min} max={caps.peq.q.max} step="0.01" value={b.q.toFixed(2)} disabled={!editable} onchange={(e) => commit(i, { q: num(e) })} /></label>
          </div>
        {/each}
      </div>
    </section>
  {/if}

  {#if app.saveResult && !app.eqDirty}
    <p class="saved"><Icon name="check" size={14} /> {t('eq.saved', { time: app.saveResult.at.toLocaleTimeString() })}</p>
  {/if}
</div>

<style>
  .power {
    gap: 8px;
    cursor: pointer;
  }
  .dirty {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent-ink);
  }
  .ab {
    gap: 0;
    padding: 0 4px;
  }
  .ab span {
    padding: 0 7px;
    border-radius: 5px;
    color: var(--text-faint);
  }
  .ab span.on {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .sep {
    width: 1px;
    height: 24px;
    background: var(--line);
  }
  .chips {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .chip {
    height: 30px;
    padding: 0 12px;
    border-radius: 999px;
    border: 1px solid var(--line);
    background: transparent;
    color: var(--text-dim);
    font-size: 13px;
    transition: background-color 0.18s, border-color 0.18s, color 0.18s;
  }
  .chip:hover:not(:disabled) {
    color: var(--text);
    border-color: #344055;
  }
  .chip.on {
    color: var(--accent);
    border-color: rgba(79, 209, 197, 0.5);
    background: var(--accent-soft);
  }
  .chip.ghosty {
    border-style: dashed;
    color: var(--text-faint);
  }
  .chip:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .empty {
    display: grid;
    place-items: center;
    gap: 10px;
    min-height: 260px;
    text-align: center;
  }
  .graph {
    display: grid;
    gap: 14px;
  }
  .stock {
    align-items: center;
  }
  .gtop {
    display: flex;
    justify-content: flex-end;
    min-height: 0;
    margin-bottom: -10px;
  }
  .gtop:empty {
    display: none;
  }
  .pregain {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .pregain label:first-child {
    font-weight: 500;
    min-width: 64px;
  }
  .num {
    width: 74px;
  }
  .auto {
    margin-left: 8px;
    cursor: pointer;
  }
  .bands {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 8px;
  }
  .band {
    display: grid;
    gap: 6px;
    padding: 10px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--bg-elev);
  }
  .band.sel {
    border-color: rgba(79, 209, 197, 0.5);
  }
  .band.muted {
    opacity: 0.55;
  }
  .bhead {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .idx {
    font-weight: 600;
    color: var(--accent);
    width: 14px;
  }
  .type {
    flex: 1;
    height: 28px;
    padding: 0 4px;
    font-size: 12.5px;
  }
  .toggle.sm {
    width: 30px;
    height: 18px;
  }
  .toggle.sm span::after {
    width: 12px;
    height: 12px;
  }
  .toggle.sm input:checked + span::after {
    transform: translateX(12px);
  }
  .kv {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .kv span {
    width: 22px;
    font-size: 11.5px;
    color: var(--text-faint);
  }
  .kv .field {
    flex: 1;
    width: 100%;
    height: 28px;
    font-family: var(--mono);
    font-size: 12.5px;
  }
  .saved {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--ok);
    font-size: 12.5px;
  }
  @media (max-width: 980px) {
    .bands {
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    }
  }
</style>
