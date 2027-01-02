<script lang="ts">
  import { fade, fly } from 'svelte/transition';
  import { RESOURCE_META } from '../core/constants.ts';
  import { RECIPES, canAfford } from '../core/recipes.ts';
  import type { GearId, ResourceId } from '../core/types.ts';
  import type { GameController } from '../app/gameController.ts';

  interface Props {
    controller: GameController;
  }

  let { controller }: Props = $props();
  const data = $derived(controller.ui.craftData);

  const recipeRows = $derived(
    RECIPES.map((r) => {
      const owned = r.kind === 'gear' && data.gear[r.id as GearId];
      const affordable = canAfford(data.inventory, r);
      const fireOk = !r.requiresNearFire || data.nearFire;
      const canClick = !owned && affordable && fireOk && (r.kind !== 'structure' || data.inOverworld);
      const costs = (Object.entries(r.cost) as Array<[ResourceId, number]>).map(([res, amt]) => {
        const have = data.inventory[res] || 0;
        return {
          label: `${have}/${amt} ${RESOURCE_META[res]?.label || res}`,
          short: have < amt && !owned
        };
      });
      return { recipe: r, owned, canClick, costs };
    })
  );

  const hearthCosts = $derived(
    data.nextHearth
      ? (Object.entries(data.nextHearth.cost) as Array<[ResourceId, number]>).map(([res, amt]) => {
          const have = data.inventory[res] || 0;
          return {
            label: `${have}/${amt} ${RESOURCE_META[res]?.label || res}`,
            short: have < amt
          };
        })
      : []
  );

  function handleBackdropClick(e: MouseEvent): void {
    if (e.target === e.currentTarget) controller.closeAllModals();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
<div
  id="craft-sheet"
  class="modal-backdrop"
  role="dialog"
  aria-modal="true"
  aria-label="Craft and Build"
  tabindex="-1"
  onclick={handleBackdropClick}
  transition:fade={{ duration: 150 }}
>
  <div class="sheet-panel" transition:fly={{ y: 28, duration: 180 }}>
    <div class="sheet-header">
      <h2>Craft &amp; Build</h2>
      <button id="btn-close-craft" class="icon-btn small" type="button" aria-label="Close" onclick={() => controller.closeAllModals()}>×</button>
    </div>

    <div id="craft-list" class="craft-list">
      {#if data.nextHearth}
        <div class="craft-item hearth-upgrade-card">
          <div class="craft-info">
            <div class="craft-name">Hearth Lv {data.nextHearth.level}: {data.nextHearth.name}</div>
            <div class="craft-desc">{data.hasHearthHere ? data.nextHearth.desc : `${data.nextHearth.desc} (Return to Hearth Isle)`}</div>
            <div class="craft-costs">
              {#each hearthCosts as pill (pill.label)}
                <span class={['cost-pill', { short: pill.short }]}>
                  {pill.label}
                </span>
              {/each}
            </div>
          </div>
          <button
            class="craft-btn"
            type="button"
            disabled={!data.hasHearthHere || !data.nextHearth.affordable || !data.inOverworld}
            onclick={() => controller.upgradeHearth()}
          >
            {data.hasHearthHere ? 'Upgrade' : 'Hearth Isle'}
          </button>
        </div>
      {/if}

      {#each recipeRows as row (row.recipe.id)}
        <div class={['craft-item', { owned: row.owned }]}>
          <div class="craft-info">
            <div class="craft-name">{row.recipe.name}</div>
            <div class="craft-desc">{row.recipe.requiresNearFire && !data.nearFire ? `${row.recipe.desc} (Stand near fire)` : row.recipe.desc}</div>
            <div class="craft-costs">
              {#each row.costs as pill (pill.label)}
                <span class={['cost-pill', { short: pill.short }]}>
                  {pill.label}
                </span>
              {/each}
            </div>
          </div>
          <button
            class="craft-btn"
            type="button"
            disabled={row.owned || (row.recipe.kind === 'structure' && !data.inOverworld) || !row.canClick}
            onclick={() => controller.craft(row.recipe.id)}
          >
            {#if row.owned}
              Owned
            {:else if row.recipe.kind === 'structure' && !data.inOverworld}
              Surface
            {:else if row.recipe.kind === 'structure'}
              Place
            {:else if row.recipe.kind === 'consumable'}
              Cook
            {:else}
              Craft
            {/if}
          </button>
        </div>
      {/each}
    </div>
  </div>
</div>

<style>
  .craft-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow-y: auto;
    touch-action: pan-y;
    -webkit-overflow-scrolling: touch;
    padding-right: 4px;
    scrollbar-width: thin;
    scrollbar-color: rgba(246, 239, 224, 0.25) transparent;
  }

  .craft-list::-webkit-scrollbar {
    width: 6px;
  }

  .craft-list::-webkit-scrollbar-track {
    background: transparent;
  }

  .craft-list::-webkit-scrollbar-thumb {
    background: rgba(246, 239, 224, 0.25);
    border-radius: 99px;
  }

  .craft-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.08);
  }

  .craft-item.owned {
    border-color: rgba(73, 212, 194, 0.35);
    background: rgba(73, 212, 194, 0.08);
  }

  .hearth-upgrade-card {
    border-color: rgba(255, 200, 92, 0.48);
    background: linear-gradient(135deg, rgba(245, 176, 66, 0.16), rgba(94, 242, 219, 0.08));
  }

  .craft-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .craft-name {
    font-size: 14px;
    font-weight: 800;
    color: var(--text-main);
  }

  .craft-desc {
    font-size: 11px;
    color: var(--text-muted);
    line-height: 1.3;
  }

  .craft-costs {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 4px;
  }

  .cost-pill {
    font-size: 10px;
    font-weight: 800;
    padding: 2px 7px;
    border-radius: 99px;
    background: rgba(255, 255, 255, 0.09);
    color: var(--text-main);
  }

  .cost-pill.short {
    color: #ff9c9c;
    background: rgba(229, 106, 106, 0.16);
  }

  .craft-btn {
    padding: 8px 13px;
    border-radius: 11px;
    border: none;
    font-family: "Nunito", sans-serif;
    font-size: 12px;
    font-weight: 800;
    background: var(--amber);
    color: #1f241c;
    cursor: pointer;
    white-space: nowrap;
  }

  .craft-btn:disabled {
    background: rgba(255, 255, 255, 0.12);
    color: var(--text-muted);
    cursor: default;
  }
</style>
