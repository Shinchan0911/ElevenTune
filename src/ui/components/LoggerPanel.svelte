<script lang="ts">
  /**
   * HID Logger (chế độ nhà phát triển): ghi lại mọi gói HID app gửi/nhận, giải mã lệnh JA11,
   * đo độ trễ TX→RX, tìm kiếm, xem chi tiết từng byte, xuất JSON/TXT/Markdown.
   * Chỉ đọc/hiển thị — không gửi lệnh nào.
   */
  import { tick } from 'svelte';
  import { app } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';
  import { describeFiioEntry } from '../../drivers/fiioJa11/describe';
  import { captureFileName, fmtTime, formatMarkdown, formatText, parseCapture, toCapture, toHex, type FrameSummary, type LogEntry } from '../../devtools/hidLog';
  import { downloadText } from '../download';

  const MAX_ROWS = 2000;
  const KEY_H = 'eleventune.loggerHeight';

  let view = $state<'live' | 'file'>('live');
  let showTx = $state(true);
  let showRx = $state(true);
  let showMarks = $state(true);
  let onlyUnknown = $state(false);
  let query = $state('');
  let timeMode = $state<'abs' | 'delta'>('abs');
  let markText = $state('');
  let follow = $state(true);
  let selected = $state<LogEntry | null>(null);
  let copied = $state(false);
  let height = $state(loadHeight());
  let scroller: HTMLDivElement | undefined = $state();
  let fileInput: HTMLInputElement | undefined = $state();

  function loadHeight(): number {
    const v = Number(localStorage.getItem(KEY_H));
    return Number.isFinite(v) && v >= 180 ? v : Math.round(window.innerHeight * 0.42);
  }

  /** Giải mã một lần cho mỗi bản ghi (bản ghi không đổi sau khi tạo). */
  const descCache = new WeakMap<LogEntry, FrameSummary | null>();
  function desc(e: LogEntry): FrameSummary | null {
    if (e.dir === 'mark') return null;
    let s = descCache.get(e);
    if (s === undefined) {
      s = describeFiioEntry(e);
      descCache.set(e, s);
    }
    return s;
  }

  const source = $derived(view === 'file' && app.importedLog ? app.importedLog.entries : app.liveLog);

  interface Row {
    e: LogEntry;
    s: FrameSummary | null;
    i: number;
    /** TX: thời gian tới RX kế tiếp (ms). */
    rtt?: number;
    /** Thời gian từ bản ghi hiển thị trước đó (ms). */
    dt: number;
  }

  const rows = $derived.by(() => {
    const q = query.trim().toLowerCase();
    const out: Row[] = [];
    let prevT = 0;
    for (let i = 0; i < source.length; i++) {
      const e = source[i];
      if (e.dir === 'tx' && !showTx) continue;
      if (e.dir === 'rx' && !showRx) continue;
      if (e.dir === 'mark' && !showMarks) continue;
      const s = desc(e);
      if (onlyUnknown && e.dir !== 'mark' && (!s || s.status === 'known')) continue;
      if (q) {
        const hay = e.dir === 'mark' ? (e.label ?? '') : `${toHex(e.data ?? [])} ${s?.kind ?? ''} ${s?.name ?? ''} ${s?.detail ?? ''}`;
        if (!hay.toLowerCase().includes(q)) continue;
      }
      let rtt: number | undefined;
      if (e.dir === 'tx') {
        for (let j = i + 1; j < source.length && j < i + 8; j++) {
          if (source[j].dir === 'rx') {
            rtt = source[j].t - e.t;
            break;
          }
          if (source[j].dir === 'tx') break;
        }
      }
      out.push({ e, s, i, rtt, dt: out.length ? e.t - prevT : 0 });
      prevT = e.t;
    }
    return out;
  });
  const visible = $derived(rows.length > MAX_ROWS ? rows.slice(-MAX_ROWS) : rows);

  const stats = $derived.by(() => {
    let tx = 0;
    let rx = 0;
    let unknown = 0;
    let rttSum = 0;
    let rttN = 0;
    let rttMax = 0;
    for (const r of rows) {
      if (r.e.dir === 'tx') tx++;
      else if (r.e.dir === 'rx') rx++;
      if (r.s && r.s.status !== 'known') unknown++;
      if (r.rtt !== undefined) {
        rttSum += r.rtt;
        rttN++;
        rttMax = Math.max(rttMax, r.rtt);
      }
    }
    return { tx, rx, unknown, avg: rttN ? rttSum / rttN : 0, max: rttMax };
  });

  $effect(() => {
    void visible.length;
    if (follow && scroller) tick().then(() => scroller && (scroller.scrollTop = scroller.scrollHeight));
  });

  function onScroll() {
    if (!scroller) return;
    follow = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 24;
  }

  function addMark() {
    if (!markText.trim()) return;
    app.addMark(markText);
    markText = '';
  }

  function startResize(e: PointerEvent) {
    const startY = e.clientY;
    const startH = height;
    const move = (ev: PointerEvent) => (height = Math.max(180, Math.min(window.innerHeight - 80, startH + startY - ev.clientY)));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      try {
        localStorage.setItem(KEY_H, String(Math.round(height)));
      } catch {
        /* bỏ qua */
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function meta(): { device: string; source: string } {
    const d = view === 'file' ? app.importedLog?.device : app.captureDevice;
    return {
      device: d ? `${d.productName} ${d.vendorId.toString(16)}:${d.productId.toString(16)}` : '—',
      source: view === 'file' ? `file ${app.importedLog?.name} (${app.importedLog?.source})` : 'ElevenTune (live)',
    };
  }

  function exportJson() {
    const device = view === 'file' ? (app.importedLog?.device ?? null) : app.captureDevice;
    const cap = toCapture(rows.map((r) => r.e), view === 'file' ? (app.importedLog?.source ?? 'import') : 'eleventune', device);
    downloadText(captureFileName('eleventune-capture', 'json'), JSON.stringify(cap, null, 1), 'application/json');
  }
  function exportTxt() {
    const m = meta();
    downloadText(captureFileName('eleventune-hidlog', 'txt'), formatText(rows.map((r) => r.e), describeFiioEntry, [`Device: ${m.device}`, `Source: ${m.source}`]));
  }
  function exportMd() {
    const m = meta();
    downloadText(
      captureFileName('eleventune-hidlog', 'md'),
      formatMarkdown(rows.map((r) => r.e), describeFiioEntry, 'HID log', [`Device: ${m.device}`, `Source: ${m.source}`, `Date: ${new Date().toISOString().slice(0, 10)}`]),
      'text/markdown;charset=utf-8',
    );
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      setTimeout(() => (copied = false), 1200);
    } catch (err) {
      app.reportError(err);
    }
  }

  async function onImport(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const parsed = parseCapture(await file.text());
      app.importedLog = { name: file.name, ...parsed };
      view = 'file';
      selected = null;
    } catch (err) {
      app.reportError(new Error(`${file.name}: ${(err as Error).message}`));
    }
  }

  const fmtMs = (ms: number) => (ms < 1000 ? `${ms.toFixed(1)} ms` : `${(ms / 1000).toFixed(2)} s`);
  const sel = $derived(selected && selected.dir !== 'mark' ? { e: selected, s: desc(selected), bytes: selected.data ?? [] } : null);
</script>

<section class="panel" style="height:{height}px" aria-label={t('log.title')}>
  <div class="grip" role="separator" aria-orientation="horizontal" onpointerdown={startResize}></div>
  <header>
    <div class="title">
      <strong>{t('log.title')}</strong>
      {#if view === 'live' && !app.logPaused}<span class="rec" title={t('log.recording')}></span>{/if}
      <div class="seg" role="tablist">
        <button role="tab" aria-selected={view === 'live'} class:on={view === 'live'} onclick={() => ((view = 'live'), (selected = null))}>
          {t('log.live')} <span class="count">{app.liveLog.length}</span>
        </button>
        <button role="tab" aria-selected={view === 'file'} class:on={view === 'file'} disabled={!app.importedLog} onclick={() => ((view = 'file'), (selected = null))} title={app.importedLog?.name}>
          {t('log.file')}{#if app.importedLog}&nbsp;<span class="count">{app.importedLog.entries.length}</span>{/if}
        </button>
      </div>
    </div>
    <div class="tools">
      {#if view === 'live'}
        <button class="btn small" onclick={() => (app.logPaused = !app.logPaused)}>{app.logPaused ? t('log.resume') : t('log.pause')}</button>
        <button class="btn small" onclick={() => ((selected = null), app.clearLiveLog())}>{t('log.clear')}</button>
      {/if}
      <button class="btn small" onclick={() => fileInput?.click()}>{t('log.import')}</button>
      <input bind:this={fileInput} type="file" accept=".json,application/json" hidden onchange={onImport} />
      <span class="sepv"></span>
      <button class="btn small" disabled={rows.length === 0} onclick={exportJson}>JSON</button>
      <button class="btn small" disabled={rows.length === 0} onclick={exportTxt}>TXT</button>
      <button class="btn small" disabled={rows.length === 0} onclick={exportMd}>MD</button>
      <button class="btn ghost small" onclick={() => (app.showLogger = false)} aria-label={t('log.close')}>✕</button>
    </div>
  </header>

  <div class="bar">
    <input class="search" type="search" placeholder={t('log.search')} bind:value={query} />
    {#if view === 'live'}
      <form class="mark" onsubmit={(e) => (e.preventDefault(), addMark())}>
        <input type="text" placeholder={t('log.markPlaceholder')} bind:value={markText} maxlength="120" />
        <button class="btn small" type="submit" disabled={!markText.trim() || app.logPaused}>{t('log.addMark')}</button>
      </form>
    {/if}
    <div class="filters">
      <label><input type="checkbox" bind:checked={showTx} /> TX</label>
      <label><input type="checkbox" bind:checked={showRx} /> RX</label>
      <label><input type="checkbox" bind:checked={showMarks} /> {t('log.marks')}</label>
      <label title={t('log.onlyUnknownHelp')}><input type="checkbox" bind:checked={onlyUnknown} /> {t('log.onlyUnknown')}</label>
      <div class="seg mini" role="radiogroup" aria-label={t('log.time')}>
        <button role="radio" aria-checked={timeMode === 'abs'} class:on={timeMode === 'abs'} onclick={() => (timeMode = 'abs')}>t</button>
        <button role="radio" aria-checked={timeMode === 'delta'} class:on={timeMode === 'delta'} onclick={() => (timeMode = 'delta')}>Δt</button>
      </div>
    </div>
  </div>

  <div class="body">
    <div class="table" bind:this={scroller} onscroll={onScroll}>
      {#if visible.length === 0}
        <p class="empty">{view === 'live' ? t('log.emptyLive') : t('log.emptyFile')}</p>
      {:else}
        {#if rows.length > MAX_ROWS}<p class="dim small trunc">{t('log.truncated', { n: MAX_ROWS, total: rows.length })}</p>{/if}
        {#each visible as r (r.i)}
          {#if r.e.dir === 'mark'}
            <div class="row mark-row">
              <span class="time">{timeMode === 'abs' ? fmtTime(r.e.t) : `+${fmtMs(r.dt)}`}</span>
              <span class="label">▸ {r.e.label}</span>
            </div>
          {:else}
            <button class="row" class:tx={r.e.dir === 'tx'} class:rx={r.e.dir === 'rx'} class:sel={selected === r.e} onclick={() => (selected = selected === r.e ? null : r.e)}>
              <span class="time">{timeMode === 'abs' ? fmtTime(r.e.t) : `+${fmtMs(r.dt)}`}</span>
              <span class="dir">{r.e.dir.toUpperCase()}</span>
              <span class="hex mono">{toHex(r.e.data ?? [])}</span>
              <span class="rtt mono" class:slow={(r.rtt ?? 0) > 100}>{r.rtt !== undefined ? fmtMs(r.rtt) : ''}</span>
              <span class="desc">
                {#if r.s}
                  <span class="kind">{r.s.kind}</span>
                  <span class:st-hint={r.s.status === 'hint'} class:st-unknown={r.s.status === 'unknown'} class:st-forbidden={r.s.status === 'forbidden'}>{r.s.name}</span>
                  {#if r.s.detail}<span class="detail">{r.s.detail}</span>{/if}
                {/if}
              </span>
            </button>
          {/if}
        {/each}
      {/if}
    </div>

    {#if sel}
      <aside class="detail-pane">
        <div class="dhead">
          <strong>{sel.e.dir.toUpperCase()} · report 0x{(sel.e.reportId ?? 0).toString(16).padStart(2, '0')}</strong>
          <button class="btn ghost small" onclick={() => (selected = null)} aria-label={t('log.close')}>✕</button>
        </div>
        {#if sel.s}
          <div class="dline"><span class="faint">{t('log.command')}</span><span>{sel.s.kind} {sel.s.name}</span></div>
          {#if sel.s.detail}<div class="dline"><span class="faint">{t('log.decoded')}</span><span>{sel.s.detail}</span></div>{/if}
          <div class="dline">
            <span class="faint">{t('log.status')}</span>
            <span class:st-hint={sel.s.status === 'hint'} class:st-unknown={sel.s.status === 'unknown'} class:st-forbidden={sel.s.status === 'forbidden'}>{t(`log.st.${sel.s.status}`)}</span>
          </div>
        {/if}
        <div class="dline"><span class="faint">{t('log.at')}</span><span class="mono">{fmtTime(sel.e.t)}</span></div>
        <div class="bytes">
          {#each sel.bytes as b, i (i)}
            <div class="byte"><span class="bi">{i}</span><span class="bh mono">{b.toString(16).padStart(2, '0')}</span><span class="bd">{b}</span></div>
          {/each}
        </div>
        <button class="btn small" onclick={() => copy(toHex(sel.bytes))}>{copied ? t('log.copied') : t('log.copyHex')}</button>
      </aside>
    {/if}
  </div>

  <footer>
    <span>TX <b>{stats.tx}</b></span>
    <span>RX <b>{stats.rx}</b></span>
    <span class:warnc={stats.unknown > 0}>{t('log.unknownCount')} <b>{stats.unknown}</b></span>
    <span>{t('log.latency')} <b>{stats.avg ? fmtMs(stats.avg) : '—'}</b> · max <b>{stats.max ? fmtMs(stats.max) : '—'}</b></span>
    {#if !follow}<button class="link" onclick={() => ((follow = true), scroller && (scroller.scrollTop = scroller.scrollHeight))}>{t('log.toEnd')} ↓</button>{/if}
  </footer>
</section>

<style>
  .panel {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    min-height: 180px;
    display: flex;
    flex-direction: column;
    background: #0d1118;
    border-top: 1px solid var(--line);
    box-shadow: 0 -12px 32px rgba(0, 0, 0, 0.45);
    z-index: 40;
  }
  .grip {
    position: absolute;
    top: -4px;
    left: 0;
    right: 0;
    height: 8px;
    cursor: ns-resize;
  }
  .grip:hover {
    background: rgba(79, 209, 197, 0.25);
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line-soft);
    flex-wrap: wrap;
  }
  .title {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .rec {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--danger);
    animation: blink 1.4s infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0.3;
    }
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }
  .seg button {
    height: 28px;
    padding: 0 10px;
    border: 0;
    background: none;
    color: var(--text-dim);
    font-size: 13px;
  }
  .seg.mini button {
    height: 24px;
    padding: 0 8px;
    font-size: 12px;
  }
  .seg button.on {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .seg button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .count {
    font-family: var(--mono);
    font-size: 11px;
    opacity: 0.8;
  }
  .tools {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    align-items: center;
  }
  .sepv {
    width: 1px;
    height: 20px;
    background: var(--line);
    margin: 0 2px;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 12px;
    border-bottom: 1px solid var(--line-soft);
    flex-wrap: wrap;
  }
  .search,
  .mark input {
    height: 30px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--text);
    font: inherit;
    font-size: 13px;
  }
  .search {
    width: 200px;
  }
  .mark {
    display: flex;
    gap: 6px;
    flex: 1 1 240px;
  }
  .mark input {
    flex: 1;
  }
  .filters {
    display: flex;
    gap: 12px;
    align-items: center;
    font-size: 13px;
    color: var(--text-dim);
    margin-left: auto;
  }
  .filters label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
  }
  .filters input {
    accent-color: var(--accent);
  }
  .body {
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .table {
    flex: 1;
    overflow: auto;
    font-size: 12.5px;
    padding: 4px 0 8px;
  }
  .row {
    display: grid;
    grid-template-columns: 84px 26px minmax(250px, auto) 64px 1fr;
    gap: 10px;
    align-items: baseline;
    width: 100%;
    padding: 3px 12px;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    white-space: nowrap;
  }
  .row:hover {
    background: var(--bg-hover);
  }
  .row.sel {
    background: var(--accent-soft);
  }
  .time {
    color: var(--text-faint);
    font-family: var(--mono);
    text-align: right;
  }
  .dir {
    font-weight: 600;
    font-size: 11px;
  }
  .tx .dir {
    color: #7aa7ff;
  }
  .rx .dir {
    color: var(--ok);
  }
  .hex {
    color: var(--text);
  }
  .rtt {
    color: var(--text-faint);
    font-size: 11.5px;
    text-align: right;
  }
  .rtt.slow {
    color: var(--warn);
  }
  .desc {
    display: flex;
    gap: 8px;
    color: var(--text-dim);
  }
  .kind {
    color: var(--text-faint);
    font-size: 11px;
  }
  .detail {
    color: var(--text);
  }
  .st-hint {
    color: var(--warn);
  }
  .st-unknown {
    color: #ff9f5a;
    font-weight: 600;
  }
  .st-forbidden {
    color: var(--danger);
    font-weight: 600;
  }
  .mark-row {
    grid-template-columns: 84px 1fr;
    background: rgba(79, 209, 197, 0.07);
    border-top: 1px solid rgba(79, 209, 197, 0.2);
  }
  .mark-row .label {
    color: var(--accent);
    font-weight: 500;
  }
  .detail-pane {
    width: 300px;
    flex: none;
    overflow: auto;
    border-left: 1px solid var(--line-soft);
    padding: 10px 12px;
    display: grid;
    gap: 8px;
    align-content: start;
    font-size: 13px;
  }
  .dhead {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .dline {
    display: grid;
    grid-template-columns: 80px 1fr;
    gap: 8px;
  }
  .bytes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(40px, 1fr));
    gap: 4px;
  }
  .byte {
    display: grid;
    text-align: center;
    padding: 3px 0;
    border: 1px solid var(--line-soft);
    border-radius: 6px;
    background: var(--bg);
  }
  .bi {
    font-size: 9.5px;
    color: var(--text-faint);
  }
  .bh {
    font-size: 13px;
  }
  .bd {
    font-size: 10px;
    color: var(--text-dim);
  }
  footer {
    display: flex;
    gap: 18px;
    align-items: center;
    padding: 5px 12px;
    border-top: 1px solid var(--line-soft);
    font-size: 12px;
    color: var(--text-faint);
  }
  footer b {
    color: var(--text-dim);
    font-weight: 600;
  }
  .warnc b {
    color: var(--warn);
  }
  .link {
    margin-left: auto;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: 12px;
  }
  .empty {
    margin: 24px;
    text-align: center;
    color: var(--text-faint);
    white-space: normal;
  }
  .trunc {
    margin: 4px 12px;
  }
  .small {
    font-size: 12px;
  }
</style>
