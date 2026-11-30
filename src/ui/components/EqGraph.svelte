<script lang="ts">
  /**
   * Đồ thị đáp tần log 20 Hz–20 kHz.
   * - Kéo điểm: ngang = tần số, dọc = gain (LP/HP: chỉ tần số).
   * - Lăn chuột trên điểm: Q. Nhấp đúp: gain về 0.
   * - Bàn phím (khi điểm được focus): ←/→ tần số, ↑/↓ gain, PgUp/PgDn Q; giữ Shift = bước lớn.
   * Chỉ tính toán & gọi `onchange`; không biết gì về byte lệnh.
   */
  import { untrack } from 'svelte';
  import type { Band, Range } from '../../drivers/types';
  import { reducedMotion } from '../motion';
  import { bandResponse, logFreqs, totalResponse } from '../../dsp/response';
  import { t } from '../../i18n/index.svelte';

  interface Props {
    bands: Band[];
    pregain: number;
    fs: number;
    editable: boolean;
    freqRange: { min: number; max: number };
    gainRange: Range;
    qRange: Range;
    selected: number | null;
    onselect: (i: number | null) => void;
    onchange: (i: number, band: Band) => void;
  }
  let { bands, pregain, fs, editable, freqRange, gainRange, qRange, selected, onselect, onchange }: Props = $props();

  const H = 300;
  const PAD = { l: 38, r: 12, t: 12, b: 26 };
  const DB_MIN = -15;
  const DB_MAX = 15;
  const F_MIN = 20;
  const F_MAX = 20000;
  const COLORS = ['#4fd1c5', '#f2c14e', '#a78bfa', '#f2706b', '#5fd38d'];

  let width = $state(800);
  let svg: SVGSVGElement | undefined = $state();
  let dragging = $state<number | null>(null);
  let hovered = $state<number | null>(null);

  /**
   * Bộ band đang VẼ. Đổi cả bộ (preset, hoàn tác, A/B, khay…) → chuyển mượt ~220 ms từ dạng cũ sang dạng mới.
   * Kéo điểm / sửa 1 band → vẽ ngay, không trễ.
   */
  let shown = $state.raw<Band[]>(untrack(() => bands.map((b) => ({ ...b }))));
  let raf = 0;
  $effect(() => {
    const target = bands.map((b) => ({ ...b }));
    const from = untrack(() => shown);
    cancelAnimationFrame(raf);
    const diff = (a: Band | undefined, b: Band) => !a || a.type !== b.type || a.freq !== b.freq || a.gain !== b.gain || a.q !== b.q || a.enabled !== b.enabled;
    const changed = target.filter((b, i) => diff(from[i], b)).length;
    if (changed <= 1 || from.length !== target.length || untrack(() => dragging) !== null || reducedMotion() || document.hidden) {
      shown = target;
      return;
    }
    const t0 = performance.now();
    const D = 220;
    const lerpLog = (a: number, b: number, e: number) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * e);
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / D);
      const e = 1 - Math.pow(1 - k, 3);
      shown = target.map((b, i) => {
        const a = from[i];
        return { ...b, gain: a.gain + (b.gain - a.gain) * e, freq: lerpLog(a.freq, b.freq, e), q: lerpLog(a.q, b.q, e) };
      });
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  });

  $effect(() => {
    if (!svg) return;
    const ro = new ResizeObserver((entries) => {
      width = Math.max(200, Math.round(entries[0].contentRect.width));
    });
    ro.observe(svg);
    return () => ro.disconnect();
  });

  const plotW = $derived(width - PAD.l - PAD.r);
  const plotH = H - PAD.t - PAD.b;
  const lmin = Math.log10(F_MIN);
  const lspan = Math.log10(F_MAX) - lmin;
  const x = (f: number) => PAD.l + ((Math.log10(Math.min(F_MAX, Math.max(F_MIN, f))) - lmin) / lspan) * plotW;
  const y = (db: number) => PAD.t + ((DB_MAX - Math.min(DB_MAX, Math.max(DB_MIN, db))) / (DB_MAX - DB_MIN)) * plotH;
  const fAt = (px: number) => Math.pow(10, lmin + ((px - PAD.l) / plotW) * lspan);
  const dbAt = (py: number) => DB_MAX - ((py - PAD.t) / plotH) * (DB_MAX - DB_MIN);

  const freqs = $derived(logFreqs(Math.max(160, Math.round(plotW / 2))));
  const total = $derived(totalResponse(shown, fs, freqs));
  const withPregain = $derived(total.map((v) => v + pregain));
  const peak = $derived(Math.max(...withPregain));
  const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(freqs[i]).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const selCurve = $derived(selected !== null && shown[selected] ? bandResponse(shown[selected], fs, freqs) : null);

  const gridF = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  const gridDb = [-12, -6, 0, 6, 12];
  const fLabel = (f: number) => (f >= 1000 ? `${f / 1000}k` : `${f}`);
  const fmtF = (f: number) => (f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 1 : 2)} kHz` : `${Math.round(f)} Hz`);
  const isPass = (b: Band) => b.type === 'LP' || b.type === 'HP';
  /** dB có dấu, tránh "-0.0". */
  const fmtDb = (v: number) => {
    const r = Math.round(v * 10) / 10;
    return `${r > 0 ? '+' : ''}${(r === 0 ? 0 : r).toFixed(1)}`;
  };
  const handleY = (b: Band) => y(isPass(b) ? 0 : b.gain);

  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const r2 = (v: number) => Math.round(v * 100) / 100;

  function emit(i: number, patch: Partial<Band>) {
    const b = { ...bands[i], ...patch };
    b.freq = Math.round(clamp(b.freq, freqRange.min, freqRange.max));
    b.gain = r1(clamp(b.gain, gainRange.min, gainRange.max));
    b.q = r2(clamp(b.q, qRange.min, qRange.max));
    if (b.freq === bands[i].freq && b.gain === bands[i].gain && b.q === bands[i].q && b.enabled === bands[i].enabled) return;
    onchange(i, b);
  }

  function toLocal(e: PointerEvent): { px: number; py: number } {
    const r = svg!.getBoundingClientRect();
    return { px: ((e.clientX - r.left) / r.width) * width, py: ((e.clientY - r.top) / r.height) * H };
  }

  function down(i: number, e: PointerEvent) {
    onselect(i);
    if (!editable) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    dragging = i;
    e.preventDefault();
  }

  function move(i: number, e: PointerEvent) {
    if (dragging !== i) return;
    const { px, py } = toLocal(e);
    const patch: Partial<Band> = { freq: fAt(px), enabled: true };
    if (!isPass(bands[i])) patch.gain = dbAt(py);
    emit(i, patch);
  }

  function up(e: PointerEvent) {
    if (dragging !== null) (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
    dragging = null;
  }

  function key(i: number, e: KeyboardEvent) {
    if (!editable) return;
    const b = bands[i];
    const big = e.shiftKey;
    const fStep = big ? 1.12 : 1.02;
    let patch: Partial<Band> | null = null;
    switch (e.key) {
      case 'ArrowLeft':
        patch = { freq: b.freq / fStep };
        break;
      case 'ArrowRight':
        patch = { freq: b.freq * fStep };
        break;
      case 'ArrowUp':
        if (!isPass(b)) patch = { gain: b.gain + (big ? 1 : 0.1) };
        break;
      case 'ArrowDown':
        if (!isPass(b)) patch = { gain: b.gain - (big ? 1 : 0.1) };
        break;
      case 'PageUp':
        patch = { q: b.q * (big ? 1.25 : 1.05) };
        break;
      case 'PageDown':
        patch = { q: b.q / (big ? 1.25 : 1.05) };
        break;
      case '0':
        if (!isPass(b)) patch = { gain: 0 };
        break;
    }
    if (patch) {
      e.preventDefault();
      emit(i, patch);
    }
  }

  // Lăn chuột trên một điểm = đổi Q. Gắn listener không-passive để chặn cuộn trang CHỈ khi đang trỏ vào điểm.
  $effect(() => {
    if (!svg) return;
    const el = svg;
    const onWheel = (e: WheelEvent) => {
      if (hovered === null || !editable) return;
      e.preventDefault();
      const b = bands[hovered];
      const f = e.deltaY < 0 ? 1.08 : 1 / 1.08;
      emit(hovered, { q: b.q * f });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const sel = $derived(selected !== null ? bands[selected] : null);
</script>

<div class="wrap">
  <svg
    bind:this={svg}
    viewBox="0 0 {width} {H}"
    height={H}
    role="application"
    aria-label={t('graph.label')}
    onpointerdown={(e) => {
      if (e.target === svg) onselect(null);
    }}
  >
    <!-- lưới -->
    {#each gridF as f (f)}
      <line x1={x(f)} x2={x(f)} y1={PAD.t} y2={PAD.t + plotH} class="grid" />
      <text x={x(f)} y={H - 8} class="lbl" text-anchor="middle">{fLabel(f)}</text>
    {/each}
    {#each gridDb as g (g)}
      <line x1={PAD.l} x2={PAD.l + plotW} y1={y(g)} y2={y(g)} class={g === 0 ? 'zero' : 'grid'} />
      <text x={PAD.l - 6} y={y(g) + 4} class="lbl" text-anchor="end">{g > 0 ? `+${g}` : g}</text>
    {/each}

    <!-- vùng có thể méo (tổng > 0 dB) -->
    {#if peak > 0.05}
      <rect x={PAD.l} y={PAD.t} width={plotW} height={y(0) - PAD.t} class="clipzone" />
    {/if}

    <!-- đường band đang chọn -->
    {#if selCurve && selected !== null}
      <path d={path(selCurve)} class="selcurve" style="stroke:{COLORS[selected % COLORS.length]}" />
    {/if}

    <!-- tổng có pregain (nét đứt) và đường EQ -->
    {#if Math.abs(pregain) > 0.05}
      <path d={path(withPregain)} class="pre" />
    {/if}
    <path d={path(total)} class="curve" />

    <!-- điểm điều khiển -->
    {#each shown as b, i (i)}
      <g
        class="handle"
        class:sel={selected === i}
        class:off={!b.enabled}
        class:locked={!editable}
        role="slider"
        tabindex="0"
        aria-label={t('graph.band', { n: i + 1 })}
        aria-valuetext={`${fmtF(b.freq)}, ${b.gain.toFixed(1)} dB, Q ${b.q.toFixed(2)}`}
        aria-valuenow={b.gain}
        aria-valuemin={gainRange.min}
        aria-valuemax={gainRange.max}
        onpointerdown={(e) => down(i, e)}
        onpointermove={(e) => move(i, e)}
        onpointerup={up}
        onpointercancel={up}
        onpointerenter={() => (hovered = i)}
        onpointerleave={() => (hovered = hovered === i ? null : hovered)}
        ondblclick={() => editable && !isPass(b) && emit(i, { gain: 0 })}
        onkeydown={(e) => key(i, e)}
        onfocus={() => onselect(i)}
      >
        <circle cx={x(b.freq)} cy={handleY(b)} r="16" class="hit" />
        <circle cx={x(b.freq)} cy={handleY(b)} r={selected === i ? 9 : 7} style="fill:{COLORS[i % COLORS.length]}" class="dot" />
        <text x={x(b.freq)} y={handleY(b) + 3.5} text-anchor="middle" class="num">{i + 1}</text>
      </g>
    {/each}
  </svg>

  <div class="readout">
    {#if sel && selected !== null}
      <span class="chip" style="border-color:{COLORS[selected % COLORS.length]}">
        {t('graph.band', { n: selected + 1 })} · {sel.type} · {fmtF(sel.freq)} · {fmtDb(sel.gain)} dB · Q {sel.q.toFixed(2)}
      </span>
    {:else}
      <span class="dim">{editable ? t('graph.hint') : t('graph.hintLocked')}</span>
    {/if}
    <span class="peak" class:warn={peak > 0.05}>
      {t('graph.peak')}: {fmtDb(peak)} dB{#if peak > 0.05}&nbsp;· {t('graph.clip')}{/if}
    </span>
  </div>
</div>

<style>
  .wrap {
    display: grid;
    gap: 8px;
  }
  svg {
    width: 100%;
    display: block;
    touch-action: none;
    user-select: none;
    background: var(--bg-elev);
    border-radius: var(--radius-sm);
  }
  .grid {
    stroke: var(--line-soft);
    stroke-width: 1;
  }
  .zero {
    stroke: var(--line);
    stroke-width: 1.5;
  }
  .lbl {
    fill: var(--text-faint);
    font-size: 11px;
    font-family: var(--mono);
  }
  .clipzone {
    fill: rgba(242, 112, 107, 0.05);
  }
  .curve {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2.5;
    stroke-linejoin: round;
  }
  .pre {
    fill: none;
    stroke: var(--text-dim);
    stroke-width: 1.2;
    stroke-dasharray: 4 4;
  }
  .selcurve {
    fill: none;
    stroke-width: 1.5;
    opacity: 0.55;
  }
  .handle {
    cursor: grab;
    outline: none;
  }
  .handle.locked {
    cursor: pointer;
  }
  .handle:active {
    cursor: grabbing;
  }
  .hit {
    fill: transparent;
  }
  .dot {
    stroke: var(--bg);
    stroke-width: 2;
    transition: r 0.1s;
  }
  .handle.off .dot {
    opacity: 0.35;
  }
  .handle.sel .dot,
  .handle:focus-visible .dot {
    stroke: var(--text);
  }
  .num {
    font-size: 9px;
    font-weight: 700;
    fill: #0b0e13;
    pointer-events: none;
  }
  .readout {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    font-size: 13px;
    min-height: 26px;
    align-items: center;
  }
  .chip {
    font-family: var(--mono);
    font-size: 12px;
    padding: 3px 10px;
    border-radius: 999px;
    border: 1px solid;
  }
  .peak {
    font-family: var(--mono);
    font-size: 12px;
    color: var(--text-dim);
  }
  .peak.warn {
    color: var(--danger);
  }
</style>
