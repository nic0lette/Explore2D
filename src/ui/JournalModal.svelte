<script lang="ts">
  import { ISLAND_DEFS } from '../core/islands.ts';
  import { JOURNAL_ENTRIES, STORY_QUESTS } from '../data/story.ts';
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';
  import ModalShell from './ModalShell.svelte';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const data = $derived(controller.ui.journalData);

  let activeTab = $state<'quests' | 'mystery' | 'field_notes'>('quests');

  const discoveredSet = $derived(new Set(data.discoveredEntries));
  const readSet = $derived(new Set(data.readEntries));

  const questRows = $derived(
    STORY_QUESTS.filter((q) => Boolean(data.quests[q.id])).map((q) => {
      const state = data.quests[q.id];
      const status = state.status;
      const stepIndex = state.stepIndex;
      return {
        def: q,
        status,
        title: i18n.tKey(q.titleKey),
        summary: i18n.tKey(q.summaryKey),
        completedAtDay: state.completedAtDay,
        steps: q.steps.map((s, idx) => ({
          id: s.id,
          text: i18n.tKey(s.textKey),
          done: status === 'completed' || idx < stepIndex,
          current: status === 'active' && idx === stepIndex
        }))
      };
    })
  );

  function mapEntry(e: (typeof JOURNAL_ENTRIES)[number]) {
    const discovered = discoveredSet.has(e.id);
    const read = readSet.has(e.id);
    const islandShort = e.islandId
      ? i18n.tKey(ISLAND_DEFS[e.islandId]?.shortNameKey || 'island.fallbackShort')
      : '';
    return {
      def: e,
      discovered,
      unread: discovered && !read,
      title: discovered ? i18n.tKey(e.titleKey) : i18n.t('journal.undiscoveredTitle'),
      subtitle: discovered
        ? i18n.tKey(e.subtitleKey)
        : islandShort
          ? i18n.t('journal.hintOnIsland', { island: islandShort })
          : i18n.t('journal.hintExplore'),
      body: discovered ? i18n.tKey(e.bodyKey) : ''
    };
  }

  const mysteryEntries = $derived(JOURNAL_ENTRIES.filter((e) => e.category === 'mystery').map(mapEntry));
  const fieldEntries = $derived(JOURNAL_ENTRIES.filter((e) => e.category === 'field_notes').map(mapEntry));
  const unreadMystery = $derived(mysteryEntries.filter((e) => e.unread).length);
  const unreadField = $derived(fieldEntries.filter((e) => e.unread).length);
  const unreadTotal = $derived(unreadMystery + unreadField);
  const visibleEntries = $derived(activeTab === 'mystery' ? mysteryEntries : fieldEntries);
</script>

<div id="journal-modal">
  <ModalShell ariaLabel={i18n.t('journal.aria')} onClose={() => controller.closeAllModals()}>
    {#snippet header()}
      <h2>{i18n.t('journal.title')}</h2>
      <div class="header-actions">
        {#if unreadTotal > 0}
          <button
            id="btn-journal-mark-read"
            class="chip-btn"
            type="button"
            onclick={() => controller.markAllJournalRead()}
          >
            {i18n.t('journal.markAllRead')}
          </button>
        {/if}
        <button
          id="btn-close-journal"
          class="icon-btn small"
          type="button"
          aria-label={i18n.t('common.close')}
          onclick={() => controller.closeAllModals()}
        >×</button>
      </div>
    {/snippet}

    <div class="journal-tabs" role="tablist" aria-label={i18n.t('journal.aria')}>
      <button
        id="tab-quests"
        type="button"
        role="tab"
        aria-selected={activeTab === 'quests'}
        aria-controls="panel-journal-content"
        class={['tab-btn', { active: activeTab === 'quests' }]}
        onclick={() => { activeTab = 'quests'; }}
      >
        {i18n.t('journal.tab.quests')}
      </button>
      <button
        id="tab-mystery"
        type="button"
        role="tab"
        aria-selected={activeTab === 'mystery'}
        aria-controls="panel-journal-content"
        class={['tab-btn', { active: activeTab === 'mystery' }]}
        onclick={() => { activeTab = 'mystery'; }}
      >
        {i18n.t('journal.tab.mystery')}
        {#if unreadMystery > 0}
          <span class="tab-badge">{i18n.formatNumber(unreadMystery)}</span>
        {/if}
      </button>
      <button
        id="tab-field-notes"
        type="button"
        role="tab"
        aria-selected={activeTab === 'field_notes'}
        aria-controls="panel-journal-content"
        class={['tab-btn', { active: activeTab === 'field_notes' }]}
        onclick={() => { activeTab = 'field_notes'; }}
      >
        {i18n.t('journal.tab.fieldNotes')}
        {#if unreadField > 0}
          <span class="tab-badge">{i18n.formatNumber(unreadField)}</span>
        {/if}
      </button>
    </div>

    <div
      id="panel-journal-content"
      class="journal-list"
      role="tabpanel"
      aria-labelledby={activeTab === 'quests' ? 'tab-quests' : activeTab === 'mystery' ? 'tab-mystery' : 'tab-field-notes'}
    >
      {#if activeTab === 'quests'}
        {#if questRows.length === 0}
          <p class="journal-empty">{i18n.t('journal.noQuests')}</p>
        {:else}
          {#each questRows as q (q.def.id)}
            <article class={['journal-card quest-card', { completed: q.status === 'completed' }]}>
              <div class="card-top">
                <h3 class="card-title">{q.title}</h3>
                <span class={['status-tag', { done: q.status === 'completed' }]}>
                  {q.status === 'completed'
                    ? i18n.t('journal.questCompleted')
                    : i18n.t('journal.questActive')}
                </span>
              </div>
              <p class="card-subtitle">{q.summary}</p>
              <ul class="quest-steps">
                {#each q.steps as st (st.id)}
                  <li class={['quest-step', { done: st.done, current: st.current }]}>
                    <span class="step-bullet" aria-hidden="true">{st.done ? '✓' : '·'}</span>
                    <span>{st.text}</span>
                  </li>
                {/each}
              </ul>
            </article>
          {/each}
        {/if}
      {:else}
        {#each visibleEntries as entry (entry.def.id)}
          {#if entry.discovered}
            <article class={['journal-card entry-card', { unread: entry.unread }]}>
              <div class="card-top">
                <h3 class="card-title">{entry.title}</h3>
                {#if entry.unread}
                  <button
                    type="button"
                    class="unread-badge-btn"
                    onclick={() => controller.markJournalEntryRead(entry.def.id)}
                  >
                    {i18n.t('journal.unreadBadge')}
                  </button>
                {/if}
              </div>
              <p class="card-subtitle">{entry.subtitle}</p>
              <p class="card-body">{entry.body}</p>
            </article>
          {:else}
            <article class="journal-card locked-card">
              <h3 class="card-title">{entry.title}</h3>
              <p class="card-subtitle">{entry.subtitle}</p>
            </article>
          {/if}
        {/each}
      {/if}
    </div>
  </ModalShell>
</div>

<style>
  .header-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .journal-tabs {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .tab-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 40px;
    padding: 8px 6px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.06);
    color: var(--text-muted);
    font-family: var(--font-sans);
    font-size: 12px;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tab-btn.active {
    background: rgba(240, 168, 63, 0.2);
    border-color: rgba(240, 168, 63, 0.72);
    color: #ffe8b0;
  }

  .tab-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    padding-inline: 5px;
    border-radius: 99px;
    background: rgba(207, 168, 255, 0.28);
    color: #f2e6ff;
    font-size: 10px;
    font-weight: 800;
  }

  .journal-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-right: 2px;
    min-height: 160px;
  }

  .journal-empty {
    margin: 18px 8px;
    text-align: center;
    font-size: 13px;
    line-height: 1.45;
    color: var(--text-muted);
  }

  .journal-card {
    width: 100%;
    padding: 11px 12px;
    border-radius: 14px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.055);
    text-align: start;
    color: var(--text-main);
    font-family: var(--font-sans);
  }

  .entry-card.unread {
    border-color: rgba(207, 168, 255, 0.65);
    background: rgba(207, 168, 255, 0.1);
  }

  .quest-card.completed {
    border-color: rgba(73, 212, 194, 0.45);
    background: rgba(73, 212, 194, 0.08);
  }

  .locked-card {
    opacity: 0.72;
    border-style: dashed;
  }

  .card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 3px;
  }

  .card-title {
    margin: 0;
    font-size: 14px;
    font-weight: 800;
    color: #fff6e2;
  }

  .card-subtitle {
    margin: 0;
    font-size: 11px;
    font-weight: 700;
    color: #f6c46a;
    line-height: 1.3;
  }

  .card-body {
    margin: 6px 0 0;
    font-size: 12px;
    line-height: 1.48;
    color: #e4dccb;
  }

  .status-tag, .unread-badge-btn {
    font-size: 10px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 3px 8px;
    border-radius: 99px;
    flex-shrink: 0;
  }

  .status-tag {
    background: rgba(240, 168, 63, 0.22);
    color: #ffe299;
  }

  .status-tag.done {
    background: rgba(73, 212, 194, 0.22);
    color: #9bf7e9;
  }

  .unread-badge-btn {
    border: 1px solid rgba(207, 168, 255, 0.5);
    background: rgba(207, 168, 255, 0.28);
    color: #f2e6ff;
    cursor: pointer;
  }

  .quest-steps {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .quest-step {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    font-size: 12px;
    color: var(--text-muted);
    line-height: 1.35;
  }

  .quest-step.current {
    color: var(--text-main);
    font-weight: 700;
  }

  .quest-step.done {
    opacity: 0.72;
    text-decoration: line-through;
  }

  .step-bullet {
    color: var(--teal);
    font-weight: 800;
    min-width: 12px;
    text-align: center;
  }
</style>
