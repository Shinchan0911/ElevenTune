<script lang="ts">
  /** Đường đáp tần thu nhỏ (danh sách preset, hộp thoại nhập). `compare` = đường gốc nét đứt. */
  import type { Band } from '../../drivers/types';
  import { logFreqs, totalResponse } from '../../dsp/response';

  let {
    bands,
    compare = null,
    fs = 192000,
    height = 48,
    range = 12,
  }: { bands: Band[]; compare?: Band[] | null; fs?: number; height?: number; range?: number } = $props();

  const W = 240;
  const freqs = logFreqs(90);
  const y = (db: number) => (height / 2) * (1 - Math.max(-range, Math.min(range, db)) / range);
  const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${((i / (freqs.length - 1)) * W).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const main = $derived(path(totalResponse(bands, fs, freqs)));
  const ref = $derived(compare ? path(totalResponse(compare, fs, freqs)) : null);
</script>

<svg viewBox="0 0 {W} {height}" preserveAspectRatio="none" style="height:{height}px" aria-hidden="true">
  <line x1="0" x2={W} y1={height / 2} y2={height / 2} class="zero" />
  {#if ref}<path d={ref} class="ref" />{/if}
  <path d={main} class="main" />
</svg>

<style>
  svg {
    width: 100%;
    display: block;
    background: var(--bg-elev);
    border-radius: 6px;
  }
  .zero {
    stroke: var(--line);
    stroke-width: 1;
    vector-effect: non-scaling-stroke;
  }
  .main {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.8;
    vector-effect: non-scaling-stroke;
  }
  .ref {
    fill: none;
    stroke: var(--warn);
    stroke-width: 1.2;
    stroke-dasharray: 3 3;
    vector-effect: non-scaling-stroke;
  }
</style>
