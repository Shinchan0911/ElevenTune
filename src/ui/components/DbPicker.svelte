<script lang="ts">
  /**
   * Ô chọn trong kho AutoEq (dùng chung cho "Chọn tai nghe" và "Chọn mục tiêu"):
   * bấm vào → mục chuẩn (Phẳng, Harman…) rồi cả kho tai nghe xếp theo tên, cuộn tới đâu vẽ thêm tới đó; gõ để lọc.
   */
  import { i18n, t } from '../../i18n/index.svelte';
  import { loadIndex, searchEntries, type DbEntry } from '../../dsp/autoeqDb';

  interface Item {
    id: string;
    label: string;
  }
  interface Props {
    id: string;
    /** Tên đang chọn (hiện trong ô); null → chữ gợi ý. */
    value: string | null;
    placeholder: string;
    /** Mục chuẩn ở đầu danh sách. */
    items: Item[];
    itemsTitle: string;
    currentItem?: string | null;
    onitem: (id: string) => void;
    onpick: (e: DbEntry) => void;
    onerror: (msg: string) => void;
  }
  let { id, value, placeholder, items, itemsTitle, currentItem = null, onitem, onpick, onerror }: Props = $props();

  const PAGE = 60;
  let index = $state.raw<DbEntry[] | null>(null);
  let loading = $state(false);
  let open = $state(false);
  let query = $state('');
  let count = $state(PAGE);

  const sorted = $derived(index ? [...index].sort((a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source)) : []);
  const all = $derived(index ? (query.trim() ? searchEntries(index, query, Infinity) : sorted) : []);
  const shown = $derived(all.slice(0, count));
  const itemHits = $derived.by(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? items.filter((x) => words.every((w) => x.label.toLowerCase().includes(w))) : items;
  });

  $effect(() => {
    void query;
    count = PAGE;
  });

  async function show() {
    open = true;
    if (index || loading) return;
    loading = true;
    try {
      index = await loadIndex();
    } catch (err) {
      onerror((err as Error).message);
    } finally {
      loading = false;
    }
  }

  function more(e: Event) {
    const el = e.currentTarget as HTMLElement;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 200 && count < all.length) count += PAGE;
  }

  function chooseItem(itemId: string) {
    open = false;
    query = '';
    onitem(itemId);
  }

  function choose(e: DbEntry) {
    open = false;
    query = '';
    onpick(e);
  }
</script>

<div class="combo">
  <input
    {id}
    class="field"
    class:chosen={!!value}
    type="search"
    autocomplete="off"
    placeholder={value ?? placeholder}
    bind:value={query}
    onfocus={show}
    oninput={show}
    onblur={() => setTimeout(() => (open = false), 150)}
  />
  {#if open}
    <ul class="hits" onscroll={more}>
      {#if itemHits.length > 0}<li class="grp">{itemsTitle}</li>{/if}
      {#each itemHits as it (it.id)}
        <li>
          <button class:cur={currentItem === it.id} onmousedown={(e) => e.preventDefault()} onclick={() => chooseItem(it.id)}>
            <span class="hn">{it.label}</span>
          </button>
        </li>
      {/each}
      {#if loading}<li class="faint small pad">{t('autoeq.loadingDb')}</li>{/if}
      {#if index && all.length > 0}<li class="grp">{t('aeq.hpCount', { n: all.length.toLocaleString(i18n.locale) })}</li>{/if}
      {#each shown as h (h.path)}
        <li>
          <button onmousedown={(e) => e.preventDefault()} onclick={() => choose(h)}>
            <span class="hn">{h.name}</span>
            <span class="hs">{h.source}{h.rig ? ` · ${h.rig}` : ''}</span>
            <span class="badge">{t(`autoeq.form.${h.form}`)}</span>
          </button>
        </li>
      {/each}
      {#if index && all.length === 0 && itemHits.length === 0}<li class="faint small pad">{t('autoeq.noHit')}</li>{/if}
    </ul>
  {/if}
</div>

<style>
  .combo {
    position: relative;
    flex: 1;
    min-width: 0;
  }
  .combo .field {
    width: 100%;
  }
  .field.chosen::placeholder {
    color: var(--text);
    opacity: 1;
  }
  .hits {
    position: absolute;
    z-index: 20;
    left: 0;
    right: 0;
    top: calc(100% + 4px);
    list-style: none;
    margin: 0;
    padding: 4px;
    max-height: 360px;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--bg-elev);
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.45);
    animation: drop 0.12s ease-out;
  }
  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
  .hits button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 7px 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--text);
    text-align: left;
  }
  .hits button:hover {
    background: var(--bg-hover);
  }
  .hits button.cur {
    color: var(--accent);
  }
  .hn {
    font-weight: 500;
  }
  .hs {
    flex: 1;
    color: var(--text-faint);
    font-size: 12px;
  }
  .grp {
    padding: 8px 10px 4px;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-faint);
  }
  .pad {
    padding: 8px 10px;
  }
</style>
