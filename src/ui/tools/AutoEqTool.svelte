<script lang="ts">
  /**
   * AutoEQ: chọn tai nghe (kho AutoEq hoặc file CSV) + mục tiêu → 5 band PEQ, chỉnh tiếp bằng tay.
   * Bên trái: tai nghe, mục tiêu, thông số; bên phải: đồ thị; dưới: 5 band.
   * Tối ưu chạy trong máy; chỉ tải danh sách/số đo từ GitHub của AutoEq khi bạn tìm tai nghe.
   */
  import { app } from '../app.svelte';
  import { presets } from '../presets.svelte';
  import { i18n, t } from '../../i18n/index.svelte';
  import { autoEq, bandsResponse, parseFrCsv, type AutoEqResult, type FrPoint } from '../../dsp/autoeq';
  import { DB_TARGETS, loadMeasurement, loadTarget, type DbEntry, type Form } from '../../dsp/autoeqDb';
  import { peakGain } from '../../dsp/response';
  import { realFreqRange } from '../../drivers/freqFactor';
  import type { Band, FilterType } from '../../drivers/types';
  import { newId } from '../../presets/model';
  import Icon from '../components/Icon.svelte';
  import DbPicker from '../components/DbPicker.svelte';

  let { onclose }: { onclose: () => void } = $props();

  // ---------------------------------------------------------------- tai nghe & mục tiêu
  let meas = $state.raw<{ name: string; pts: FrPoint[]; by?: string; form?: Form } | null>(null);
  let customTarget = $state.raw<{ name: string; pts: FrPoint[] } | null>(null);
  /** id trong DB_TARGETS | 'flat' | 'custom' | 'hp' (tai nghe khác làm mục tiêu). */
  let target = $state<string>('Harman in-ear 2019');
  let hpTarget = $state.raw<{ name: string; pts: FrPoint[] } | null>(null);
  let targetPts = $state.raw<FrPoint[] | null>(null);
  let loading = $state<'meas' | null>(null);
  let netError = $state<string | null>(null);
  let measInput: HTMLInputElement | undefined = $state();
  let targetInput: HTMLInputElement | undefined = $state();

  const POPULAR = ['Harman in-ear 2019', 'Harman over-ear 2018', 'Diffuse field 5128', 'oratory1990 in-ear', 'oratory1990 optimum hifi over-ear', 'AutoEq in-ear'];
  const popular = DB_TARGETS.filter((x) => POPULAR.includes(x.id)).sort((a, b) => POPULAR.indexOf(a.id) - POPULAR.indexOf(b.id));
  const others = DB_TARGETS.filter((x) => !POPULAR.includes(x.id)).sort((a, b) => a.file.localeCompare(b.file));
  /** Đường phẳng 0 dB (dùng cho cả tai nghe và mục tiêu). */
  const FLAT_PTS: FrPoint[] = [
    { f: 20, db: 0 },
    { f: 20000, db: 0 },
  ];

  /** Mục chuẩn ở đầu ô "Chọn tai nghe". */
  const hpItems = $derived([{ id: 'flat', label: t('autoeq.t.flat') }]);
  /** Mục chuẩn ở đầu ô "Chọn mục tiêu": Phẳng, phổ biến, rồi tất cả đường của AutoEq. */
  const targetItems = $derived([
    { id: 'flat', label: t('autoeq.t.flat') },
    ...popular.map((x) => ({ id: x.id, label: x.file })),
    ...others.map((x) => ({ id: x.id, label: x.file })),
    ...(customTarget ? [{ id: 'custom', label: customTarget.name }] : []),
  ]);
  const targetLabel = $derived(
    target === 'hp' ? (hpTarget?.name ?? null) : target === 'custom' ? (customTarget?.name ?? null) : target === 'flat' ? t('autoeq.t.flat') : (DB_TARGETS.find((x) => x.id === target)?.file ?? null),
  );

  function chooseHpItem(id: string) {
    if (id === 'flat') meas = { name: t('autoeq.t.flat'), pts: FLAT_PTS };
  }

  async function pick(e: DbEntry) {
    loading = 'meas';
    netError = null;
    try {
      const pts = await loadMeasurement(e);
      meas = { name: e.name, pts, by: e.rig ? `${e.source} · ${e.rig}` : e.source, form: e.form };
      if (DB_TARGETS.some((x) => x.id === target)) target = DB_TARGETS.find((x) => x.forms.includes(e.form))?.id ?? target;
    } catch (err) {
      netError = (err as Error).message;
    } finally {
      loading = null;
    }
  }

  async function pickTarget(e: DbEntry) {
    loading = 'meas';
    netError = null;
    try {
      hpTarget = { name: `${e.name} (${e.source})`, pts: await loadMeasurement(e) };
      target = 'hp';
    } catch (err) {
      netError = (err as Error).message;
    } finally {
      loading = null;
    }
  }

  async function readFile(e: Event): Promise<{ name: string; pts: FrPoint[] } | null> {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return null;
    if (f.size > 2 * 1024 * 1024) {
      app.reportError(new Error(t('autoeq.tooBig', { name: f.name })));
      return null;
    }
    try {
      return { name: f.name.replace(/\.(csv|txt)$/i, ''), pts: parseFrCsv(await f.text()) };
    } catch (err) {
      app.reportError(new Error(`${f.name}: ${(err as Error).message}`));
      return null;
    }
  }

  $effect(() => {
    const id = target;
    const tg = DB_TARGETS.find((x) => x.id === id);
    targetPts = null;
    if (!tg) return;
    loadTarget(tg)
      .then((pts) => {
        if (target === id) targetPts = pts;
      })
      .catch((err) => (netError = (err as Error).message));
  });

  // ---------------------------------------------------------------- thông số
  const DEFAULTS = {
    bass: 0,
    bassFreq: 105,
    bassQ: 0.7,
    maxGain: 6,
    treble: 0,
    trebleFreq: 10000,
    trebleQ: 0.7,
    tilt: 0,
    smoothing: 0.08,
    trebleSmoothing: 2,
    trebleMult: 1,
    maxSlope: 18,
    transLo: 6000,
    transHi: 8000,
  };
  let p = $state({ ...DEFAULTS });

  type Field = { key: keyof typeof DEFAULTS; label: string; unit: string; step: number; min: number; max: number; help: string };
  const fields = $derived<Field[]>([
    { key: 'bass', label: t('aeq.bass'), unit: 'dB', step: 0.5, min: -12, max: 12, help: t('aeq.bassHelp') },
    { key: 'bassFreq', label: t('aeq.bassFreq'), unit: 'Hz', step: 1, min: 20, max: 500, help: t('aeq.freqHelp') },
    { key: 'bassQ', label: t('aeq.bassQ'), unit: '', step: 0.05, min: 0.3, max: 2, help: t('aeq.qHelp') },
    { key: 'maxGain', label: t('aeq.maxGain'), unit: 'dB', step: 0.5, min: 0, max: 12, help: t('aeq.maxGainHelp') },
    { key: 'treble', label: t('aeq.treble'), unit: 'dB', step: 0.5, min: -12, max: 12, help: t('aeq.trebleHelp') },
    { key: 'trebleFreq', label: t('aeq.trebleFreq'), unit: 'Hz', step: 100, min: 2000, max: 16000, help: t('aeq.freqHelp') },
    { key: 'trebleQ', label: t('aeq.trebleQ'), unit: '', step: 0.05, min: 0.3, max: 2, help: t('aeq.qHelp') },
    { key: 'tilt', label: t('aeq.tilt'), unit: 'dB/oct', step: 0.1, min: -2, max: 2, help: t('aeq.tiltHelp') },
    { key: 'smoothing', label: t('aeq.smoothing'), unit: 'oct', step: 0.01, min: 0.01, max: 1, help: t('aeq.smoothingHelp') },
    { key: 'trebleSmoothing', label: t('aeq.trebleSmoothing'), unit: 'oct', step: 0.1, min: 0.01, max: 4, help: t('aeq.trebleSmoothingHelp') },
    { key: 'trebleMult', label: t('aeq.trebleMult'), unit: '', step: 0.05, min: 0, max: 2, help: t('aeq.trebleMultHelp') },
    { key: 'maxSlope', label: t('aeq.maxSlope'), unit: 'dB/oct', step: 1, min: 1, max: 60, help: t('aeq.maxSlopeHelp') },
  ]);

  function setField(f: Field, raw: string) {
    const v = Number(raw.replace(',', '.'));
    if (!Number.isFinite(v)) return;
    p[f.key] = Math.min(f.max, Math.max(f.min, v));
  }

  function setTrans(which: 'lo' | 'hi', v: number) {
    if (!Number.isFinite(v)) return;
    const c = Math.round(Math.min(16000, Math.max(1000, v)) / 100) * 100;
    if (which === 'lo') p.transLo = Math.min(c, p.transHi);
    else p.transHi = Math.max(c, p.transLo);
  }

  // ---------------------------------------------------------------- tính
  const caps = $derived(app.driver?.capabilities.peq ?? null);
  const fs = $derived(caps?.designSampleRate ?? 192000);
  const freqLim = $derived(caps ? realFreqRange(caps.freq.min, caps.freq.max, app.deviceSettings.freqFactor) : { min: 20, max: 20000 });
  const gainLim = $derived(caps?.gain ?? { min: -12, max: 12, step: 0.1 });
  const qLim = $derived(caps?.q ?? { min: 0.1, max: 10, step: 0.01 });

  let result = $state.raw<AutoEqResult | null>(null);
  let bands = $state<Band[]>([]);
  let saved = $state(false);
  let live = $state(false);
  let timer: ReturnType<typeof setTimeout> | null = null;

  function compute() {
    const m = meas;
    const tg = target === 'custom' ? customTarget?.pts : target === 'flat' ? 'flat' : target === 'hp' ? hpTarget?.pts : targetPts;
    if (!m || !tg) {
      result = null;
      return;
    }
    try {
      const r = autoEq(
        m.pts,
        tg,
        { bass: p.bass, bassFreq: p.bassFreq, bassQ: p.bassQ, treble: p.treble, trebleFreq: p.trebleFreq, trebleQ: p.trebleQ, tilt: p.tilt },
        {
          maxBoost: p.maxGain,
          fs,
          limits: caps ? { freq: freqLim, gain: caps.gain, q: caps.q } : undefined,
          smoothing: p.smoothing,
          trebleSmoothing: p.trebleSmoothing,
          transition: [p.transLo, p.transHi],
          trebleGainMult: p.trebleMult,
          maxSlope: p.maxSlope,
        },
      );
      result = r;
      bands = r.bands.map((b) => ({ ...b }));
      saved = false;
    } catch (err) {
      app.reportError(err);
    }
  }

  // Tự tính lại khi đổi tai nghe / mục tiêu / thông số (giãn 150 ms).
  $effect(() => {
    void meas;
    void target;
    void targetPts;
    void customTarget;
    void hpTarget;
    void JSON.stringify(p);
    if (timer) clearTimeout(timer);
    timer = setTimeout(compute, 150);
  });

  const pregain = $derived(Math.floor(-Math.max(0, peakGain(bands, fs)) * 10 + 1e-6) / 10);
  const eqCurve = $derived(result ? bandsResponse(bands, result.freqs, fs) : []);
  const equalized = $derived(result ? result.measured.map((v, i) => v + eqCurve[i]) : []);
  const errAfter = $derived.by(() => {
    if (!result) return 0;
    let s = 0;
    let n = 0;
    result.freqs.forEach((f, i) => {
      if (f < 20 || f > 10000) return;
      s += (equalized[i] - result!.target[i]) ** 2;
      n++;
    });
    return n ? Math.sqrt(s / n) : 0;
  });
  const deviceCurve = $derived(result && app.eq?.eqEnabled ? bandsResponse(app.eq.bands, result.freqs, fs) : null);

  // Nghe trực tiếp: mỗi lần band đổi → ghi RAM (giãn 120 ms).
  let liveTimer: ReturnType<typeof setTimeout> | null = null;
  $effect(() => {
    const snap = JSON.stringify(bands);
    const pg = pregain;
    if (!live || !bands.length) return;
    if (liveTimer) clearTimeout(liveTimer);
    liveTimer = setTimeout(() => void presets.apply({ pregain: pg, bands: JSON.parse(snap) as Band[] }, { stay: true }), 120);
  });

  function setBand(i: number, patch: Partial<Band>) {
    const b = { ...bands[i], ...patch };
    b.freq = Math.round(Math.min(freqLim.max, Math.max(freqLim.min, Number.isFinite(b.freq) ? b.freq : bands[i].freq)));
    b.gain = Math.round(Math.min(gainLim.max, Math.max(gainLim.min, Number.isFinite(b.gain) ? b.gain : bands[i].gain)) * 10) / 10;
    b.q = Math.round(Math.min(qLim.max, Math.max(qLim.min, Number.isFinite(b.q) ? b.q : bands[i].q)) * 100) / 100;
    bands[i] = b;
    saved = false;
  }

  function apply() {
    if (bands.length) void presets.apply({ pregain, bands: $state.snapshot(bands) as Band[] });
  }

  async function save() {
    if (!bands.length || !meas) return;
    const now = Date.now();
    const tname = target === 'hp' ? (hpTarget?.name ?? '') : target === 'custom' ? (customTarget?.name ?? 'custom') : target === 'flat' ? t('autoeq.t.flat') : (DB_TARGETS.find((x) => x.id === target)?.file ?? target);
    try {
      await presets.put({
        id: newId(),
        name: `${meas.name} (AutoEQ)`,
        description: `${t('autoeq.target')}: ${tname}${meas.by ? ` · ${t('autoeq.measBy', { by: meas.by })}` : ''}`,
        pregain,
        bands: $state.snapshot(bands) as Band[],
        createdAt: now,
        updatedAt: now,
        source: `autoeq:${meas.name}`,
      });
      saved = true;
    } catch (err) {
      app.reportError(err);
    }
  }

  function reset() {
    p = { ...DEFAULTS };
  }

  // ---------------------------------------------------------------- đồ thị
  // Đồ thị vẽ theo đúng kích thước khung (không co giãn) → chữ trên trục luôn rõ.
  let gw = $state(800);
  const W = $derived(Math.max(240, gw - 44));
  const H = 340;
  const X_TICKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  const xOf = (f: number) => (Math.log10(f / 20) / 3) * W;
  const yRange = $derived.by(() => {
    let lo = -12;
    let hi = 24;
    if (result) {
      for (const arr of [result.raw, result.target, equalized]) for (const v of arr) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    }
    return { lo: Math.floor(lo / 6) * 6, hi: Math.ceil(hi / 6) * 6 };
  });
  const yOf = (v: number) => ((yRange.hi - v) / (yRange.hi - yRange.lo)) * H;
  const yTicks = $derived(Array.from({ length: Math.round((yRange.hi - yRange.lo) / 6) + 1 }, (_, i) => yRange.hi - i * 6));
  function path(vals: number[] | null): string {
    if (!vals || !result) return '';
    return vals.map((v, i) => `${i ? 'L' : 'M'}${xOf(result!.freqs[i]).toFixed(1)},${yOf(v).toFixed(1)}`).join('');
  }
  const fmtTick = (f: number) => (f >= 1000 ? `${f / 1000}k` : `${f}`);

  const TYPES: { t: FilterType; l: string }[] = [
    { t: 'PK', l: 'P' },
    { t: 'LS', l: 'LS' },
    { t: 'HS', l: 'HS' },
  ];
  const num = (e: Event) => Number((e.currentTarget as HTMLInputElement).value.replace(',', '.'));
</script>

<div class="aeq">
  <div class="top">
    <!-- trái: tai nghe, mục tiêu, thông số -->
    <section class="card left">
      <label class="lbl" for="aeq-hp">{t('aeq.selectHp')}</label>
      <div class="pickrow">
        <DbPicker
          id="aeq-hp"
          value={meas?.name ?? null}
          placeholder={t('aeq.hpPh')}
          items={hpItems}
          itemsTitle={t('aeq.std')}
          currentItem={meas?.pts === FLAT_PTS ? 'flat' : null}
          onitem={chooseHpItem}
          onpick={pick}
          onerror={(m) => (netError = m)}
        />
        <button class="btn icon" onclick={() => measInput?.click()} title={t('autoeq.measurementHelp')} aria-label={t('autoeq.open')}><Icon name="upload" size={16} /></button>
        <input bind:this={measInput} type="file" accept=".csv,.txt,text/plain,text/csv" hidden onchange={async (e) => (meas = (await readFile(e)) ?? meas)} />
      </div>
      {#if meas?.by}<span class="faint small">{t('autoeq.measBy', { by: meas.by })}</span>{/if}

      <label class="lbl" for="aeq-tg">{t('aeq.selectTarget')}</label>
      <div class="pickrow">
        <DbPicker
          id="aeq-tg"
          value={targetLabel}
          placeholder={t('aeq.tgPh')}
          items={targetItems}
          itemsTitle={t('aeq.tgStd')}
          currentItem={target === 'hp' ? null : target}
          onitem={(id) => (target = id)}
          onpick={pickTarget}
          onerror={(m) => (netError = m)}
        />
        <button class="btn icon" onclick={() => targetInput?.click()} title={t('autoeq.t.custom')} aria-label={t('autoeq.t.custom')}><Icon name="upload" size={16} /></button>
        <input bind:this={targetInput} type="file" accept=".csv,.txt,text/plain,text/csv" hidden onchange={async (e) => { const r = await readFile(e); if (r) { customTarget = r; target = 'custom'; } }} />
      </div>
      {#if loading === 'meas'}<span class="faint small">{t('autoeq.loadingMeas')}</span>{/if}
      {#if netError}<span class="err small">{netError}</span>{/if}
      {#if target === 'hp'}<span class="faint small">{t('aeq.tgHpNote')}</span>{/if}

      <div class="actions">
        <button class="btn outline" disabled={!meas} onclick={compute}><Icon name="wand" size={16} />{t('aeq.run')}</button>
        <button class="btn outline" disabled={!bands.length || saved} onclick={save}>{saved ? t('taste.saved') : t('aeq.save')}</button>
        <button class="btn outline" onclick={reset}>{t('aeq.reset')}</button>
      </div>

      <div class="params">
        {#each fields as f (f.key)}
          <div class="param">
            <div class="pbox">
              <input class="pin" type="number" step={f.step} min={f.min} max={f.max} value={p[f.key]} onchange={(e) => setField(f, (e.currentTarget as HTMLInputElement).value)} aria-label={f.label} />
              {#if f.unit}<span class="unit">{f.unit}</span>{/if}
            </div>
            <span class="plabel" title={f.help}>{f.label} <span class="info">ⓘ</span></span>
          </div>
        {/each}
      </div>

      <div class="trans">
        <input class="pin tbox" type="number" step="100" value={p.transLo} onchange={(e) => setTrans('lo', num(e))} aria-label={t('aeq.transition')} />
        <div class="dual">
          <div class="rail"><span style="left:{((p.transLo - 1000) / 15000) * 100}%;right:{100 - ((p.transHi - 1000) / 15000) * 100}%"></span></div>
          <input type="range" min="1000" max="16000" step="100" value={p.transLo} oninput={(e) => setTrans('lo', num(e))} aria-label="{t('aeq.transition')} min" />
          <input type="range" min="1000" max="16000" step="100" value={p.transHi} oninput={(e) => setTrans('hi', num(e))} aria-label="{t('aeq.transition')} max" />
        </div>
        <input class="pin tbox" type="number" step="100" value={p.transHi} onchange={(e) => setTrans('hi', num(e))} aria-label={t('aeq.transition')} />
      </div>
      <span class="plabel" title={t('aeq.transitionHelp')}>{t('aeq.transition')} (Hz) <span class="info">ⓘ</span></span>
    </section>

    <!-- phải: đồ thị -->
    <section class="card right">
      <div class="ghead">
        <span class="dim small">{result ? t('autoeq.error', { a: result.errorBefore.toFixed(1), b: errAfter.toFixed(1) }) : t('aeq.empty')}</span>
        <span class="grow"></span>
        <label class="row livel" title={t('aeq.liveHelp')}>
          <span class="toggle"><input type="checkbox" bind:checked={live} disabled={!presets.canApply} /><span></span></span>
          <span class="small">{t('aeq.live')}</span>
        </label>
        <button class="btn primary small" disabled={!bands.length || !presets.canApply} onclick={apply}>{t('pre.apply')}</button>
      </div>
      <div class="gwrap" bind:clientWidth={gw}>
        <svg class="chart" width={W + 44} height={H + 30} viewBox="-34 -8 {W + 44} {H + 30}" aria-hidden="true">
          {#each yTicks as v (v)}
            <line x1="0" x2={W} y1={yOf(v)} y2={yOf(v)} class="grid" />
            <text x="-8" y={yOf(v) + 4} class="tick" text-anchor="end">{v}</text>
          {/each}
          {#each X_TICKS as f (f)}
            <line x1={xOf(f)} x2={xOf(f)} y1="0" y2={H} class="grid" />
            <text x={xOf(f)} y={H + 18} class="tick" text-anchor="middle">{fmtTick(f)}</text>
          {/each}
          {#if result}
            <path d={path(result.raw)} class="c raw" />
            <path d={path(result.target)} class="c tgt" />
            <path d={path(eqCurve)} class="c eqc" />
            <path d={path(equalized)} class="c eqd" />
            {#if deviceCurve}<path d={path(deviceCurve)} class="c dev" />{/if}
          {/if}
        </svg>
        <div class="legend">
          <span><i class="raw"></i>{t('aeq.lRaw')}</span>
          <span><i class="tgt"></i>{t('autoeq.lTarget')}</span>
          <span><i class="eqc"></i>{t('aeq.lEq')}</span>
          <span><i class="eqd"></i>{t('autoeq.lResult')}</span>
          <span><i class="dev"></i>{t('aeq.lDevice')}</span>
        </div>
      </div>
    </section>
  </div>

  <!-- dưới: 5 band -->
  <section class="card bands" class:off={!bands.length}>
    <div class="bandgrid">
      {#each bands as b, i (i)}
        <div class="band">
          <div class="bhead">
            <span class="bnum">{i + 1}</span>
          </div>
          <div class="bmid">
            <div class="vs">
              <input class="vslider" type="range" min={gainLim.min} max={gainLim.max} step="0.1" value={b.gain} oninput={(e) => setBand(i, { gain: num(e) })} aria-label="Gain {i + 1}" />
              <div class="scale"><span>+12</span><span>+6</span><span>0</span><span>-6</span><span>-12</span></div>
            </div>
            <div class="types">
              {#each TYPES as ty (ty.t)}
                <button class="tbtn" class:on={b.type === ty.t} onclick={() => setBand(i, { type: ty.t })}>{ty.l}</button>
              {/each}
            </div>
          </div>
          <div class="bnums">
            <label><span>Gain</span><input class="pin" type="number" step="0.1" value={b.gain} onchange={(e) => setBand(i, { gain: num(e) })} /></label>
            <label><span>Freq</span><input class="pin" type="number" step="1" value={b.freq} onchange={(e) => setBand(i, { freq: num(e) })} /></label>
            <label><span>Q</span><input class="pin" type="number" step="0.01" value={b.q} onchange={(e) => setBand(i, { q: num(e) })} /></label>
          </div>
        </div>
      {:else}
        <p class="faint small pad">{t('aeq.bandsEmpty')}</p>
      {/each}
    </div>
    {#if bands.length}
      <div class="row foot">
        <span class="dim small">Pregain {pregain.toFixed(1)} dB</span>
        <span class="grow"></span>
        <button class="btn ghost small" onclick={onclose}>{t('tool.close')}</button>
      </div>
    {/if}
  </section>
  <p class="faint small">{t('autoeq.credit')}</p>
</div>

<style>
  .aeq {
    display: grid;
    gap: 14px;
  }
  .top {
    display: grid;
    grid-template-columns: minmax(380px, 520px) minmax(0, 1fr);
    gap: 14px;
  }
  @media (max-width: 1100px) {
    .top {
      grid-template-columns: 1fr;
    }
  }
  .left {
    display: grid;
    gap: 8px;
    align-content: start;
  }
  .lbl {
    font-size: 12.5px;
    color: var(--text-dim);
  }
  .pickrow {
    display: flex;
    gap: 8px;
  }
  .pad {
    padding: 8px 10px;
  }
  .err {
    color: var(--danger);
  }
  .actions {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    margin: 8px 0 4px;
  }
  .btn.outline {
    justify-content: center;
    height: 42px;
    border-color: var(--accent);
    color: var(--accent);
    background: transparent;
  }
  .btn.outline:hover:not(:disabled) {
    background: var(--accent-soft);
  }
  .params {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 10px 10px;
  }
  .param {
    display: grid;
    gap: 4px;
    justify-items: center;
  }
  .pbox {
    display: flex;
    align-items: center;
    width: 100%;
    height: 34px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--bg);
    padding-right: 8px;
  }
  .pin {
    width: 100%;
    min-width: 0;
    height: 32px;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 13.5px;
    text-align: center;
  }
  .pin:focus {
    outline: none;
  }
  .pbox:focus-within {
    border-color: var(--accent);
  }
  .unit {
    font-size: 12px;
    color: var(--text-faint);
    white-space: nowrap;
  }
  .plabel {
    font-size: 12px;
    color: var(--text-dim);
    text-align: center;
    cursor: help;
  }
  .info {
    font-size: 10px;
    color: var(--text-faint);
  }
  .trans {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 6px;
  }
  .tbox {
    width: 80px;
    flex: none;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }
  .dual {
    position: relative;
    flex: 1;
    height: 24px;
  }
  .rail {
    position: absolute;
    left: 0;
    right: 0;
    top: 10px;
    height: 4px;
    border-radius: 2px;
    background: var(--line);
  }
  .rail span {
    position: absolute;
    top: 0;
    bottom: 0;
    background: var(--accent);
    border-radius: 2px;
  }
  .dual input {
    position: absolute;
    inset: 0;
    width: 100%;
    margin: 0;
    background: none;
    pointer-events: none;
    appearance: none;
  }
  .dual input::-webkit-slider-runnable-track {
    background: none;
  }
  .dual input::-webkit-slider-thumb {
    pointer-events: auto;
    appearance: none;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #fff;
    border: 3px solid var(--accent);
    margin-top: 0;
    cursor: pointer;
  }
  .right {
    display: grid;
    grid-template-rows: auto 1fr;
    gap: 8px;
    min-width: 0;
  }
  .ghead {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .livel {
    gap: 8px;
    cursor: pointer;
  }
  .gwrap {
    display: grid;
    gap: 10px;
    min-width: 0;
    align-content: start;
  }
  .chart {
    display: block;
  }
  .grid {
    stroke: var(--line);
    stroke-dasharray: 4 4;
    vector-effect: non-scaling-stroke;
  }
  .tick {
    fill: var(--text-faint);
    font-size: 12px;
  }
  .c {
    fill: none;
    stroke-width: 1.8;
    vector-effect: non-scaling-stroke;
  }
  .legend {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px 18px;
    font-size: 12px;
    color: var(--text-dim);
    white-space: nowrap;
  }
  .legend i {
    display: inline-block;
    width: 22px;
    height: 2px;
    margin-right: 6px;
    vertical-align: middle;
  }
  .raw {
    stroke: #6b8cff;
    background: #6b8cff;
  }
  .tgt {
    stroke: #b5b84a;
    background: #b5b84a;
    stroke-dasharray: 6 4;
  }
  .eqc {
    stroke: #9a7cff;
    background: #9a7cff;
  }
  .eqd {
    stroke: #ff9f43;
    background: #ff9f43;
    stroke-width: 2.2;
  }
  .dev {
    stroke: var(--accent);
    background: var(--accent);
    stroke-dasharray: 2 3;
  }
  .bands.off {
    padding: 8px 16px;
  }
  .bandgrid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 14px;
  }
  .band {
    display: grid;
    gap: 10px;
    padding: 10px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--bg-elev);
  }
  .bnum {
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 24px;
    border: 1px solid var(--line);
    border-radius: 6px;
    font-size: 12.5px;
    font-weight: 600;
  }
  .bmid {
    display: flex;
    gap: 14px;
    align-items: stretch;
    justify-content: center;
  }
  .vs {
    display: flex;
    gap: 6px;
    height: 170px;
  }
  .vslider {
    writing-mode: vertical-lr;
    direction: rtl;
    width: 22px;
    height: 100%;
    accent-color: var(--accent);
  }
  .scale {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    font-size: 11px;
    color: var(--text-faint);
  }
  .types {
    display: grid;
    align-content: center;
    gap: 6px;
  }
  .tbtn {
    width: 34px;
    height: 24px;
    border: 1px solid var(--line);
    border-radius: 5px;
    background: var(--bg);
    color: var(--text-dim);
    font-size: 11px;
    font-weight: 600;
  }
  .tbtn.on {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-ink);
  }
  .bnums {
    display: grid;
    gap: 6px;
  }
  .bnums label {
    display: grid;
    grid-template-columns: 38px 1fr;
    align-items: center;
    font-size: 12px;
    color: var(--text-faint);
  }
  .bnums .pin {
    height: 30px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--bg);
  }
  .foot {
    margin-top: 10px;
  }
</style>
