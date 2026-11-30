<script lang="ts" module>
  export type IconName = 'eq' | 'presets' | 'tools' | 'device' | 'ear' | 'settings' | 'play' | 'pause' | 'music' | 'wand' | 'ab' | 'search' | 'back' | 'save' | 'undo' | 'redo' | 'share' | 'plus' | 'upload' | 'download' | 'check' | 'x' | 'next' | 'prev' | 'github';
</script>

<script lang="ts">
  /** Icon nét mảnh (24×24, stroke = currentColor). */
  let { name, size = 18 }: { name: IconName; size?: number } = $props();
</script>

<svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if name === 'eq'}
    <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
  {:else if name === 'presets'}
    <path d="M4 5h16M4 12h16M4 19h10" />
  {:else if name === 'tools'}
    <path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.4 2.4-2.6-.6-.6-2.6z" />
  {:else if name === 'device'}
    <rect x="7" y="2" width="10" height="20" rx="3" /><path d="M12 18h.01M10 6h4" />
  {:else if name === 'ear'}
    <path d="M6 8.5a6 6 0 1 1 12 0c0 3.5-3 4.5-3 7.5a3.5 3.5 0 0 1-6.5 1.8" /><path d="M9 9a3 3 0 0 1 6 0c0 1.7-1.5 2-1.5 3.5" />
  {:else if name === 'settings'}
    <circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  {:else if name === 'play'}
    <path d="M7 4.5v15l12-7.5z" />
  {:else if name === 'pause'}
    <path d="M8 5v14M16 5v14" />
  {:else if name === 'github'}
    <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />
  {:else if name === 'next'}
    <path d="M6 5l9 7-9 7zM18 5v14" />
  {:else if name === 'prev'}
    <path d="M18 5l-9 7 9 7zM6 5v14" />
  {:else if name === 'music'}
    <path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" />
  {:else if name === 'wand'}
    <path d="M15 4V2M15 10V8M11 6h2M17 6h2M3 21l11-11M18.5 13.5l1 1M12.5 3.5l-1-1" />
  {:else if name === 'ab'}
    <path d="M3 19l4-14 4 14M4.5 14h5M14 5h4a3 3 0 0 1 0 6h-4zM14 11h5a3 3 0 0 1 0 6h-5z" transform="scale(.92) translate(1 1)" />
  {:else if name === 'search'}
    <circle cx="11" cy="11" r="7" /><path d="M21 21l-5-5" />
  {:else if name === 'back'}
    <path d="M15 18l-6-6 6-6" />
  {:else if name === 'save'}
    <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
  {:else if name === 'undo'}
    <path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" />
  {:else if name === 'redo'}
    <path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" />
  {:else if name === 'share'}
    <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" />
  {:else if name === 'plus'}
    <path d="M12 5v14M5 12h14" />
  {:else if name === 'upload'}
    <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
  {:else if name === 'download'}
    <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />
  {:else if name === 'check'}
    <path d="M5 12l5 5L20 7" />
  {:else if name === 'x'}
    <path d="M6 6l12 12M18 6L6 18" />
  {/if}
</svg>
