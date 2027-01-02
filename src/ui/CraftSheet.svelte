<script lang="ts">
  import { RESOURCE_META } from '../core/constants.ts';
  import { RECIPES, canAfford } from '../core/recipes.ts';
  import type { GearId, ResourceId } from '../core/types.ts';
  import type { GameController } from '../app/gameController.ts';
  import { i18n } from '../i18n/store.svelte.ts';
  import ModalShell from './ModalShell.svelte';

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
      const name = i18n.tKey(r.nameKey);
      const baseDesc = i18n.tKey(r.descKey);
      const desc = r.requiresNearFire && !data.nearFire
        ? i18n.t('craft.needFireSuffix', { desc: baseDesc })
        : baseDesc;
      const costs = (Object.entries(r.cost) as Array<[ResourceId, number]>).map(([res, amt]) => {
        const have = data.inventory[res] || 0;
        const meta = RESOURCE_META[res];
        return {
          res,
          label: i18n.t('craft.costPill', {
            have: i18n.formatNumber(have),
            need: i18n.formatNumber(amt),
            resource: meta ? i18n.tKey(meta.labelKey) : res
          }),
          short: have < amt && !owned
        };
      });
      return { recipe: r, name, desc, owned, canClick, costs };
    })
  );

  const hearthCosts = $derived(
    data.nextHearth
      ? (Object.entries(data.nextHearth.cost) as Array<[ResourceId, number]>).map(([res, amt]) => {
          const have = data.inventory[res] || 0;
          const meta = RESOURCE_META[res];
          return {
            res,
            label: i18n.t('craft.costPill', {
              have: i18n.formatNumber(have),
              need: i18n.formatNumber(amt),
              resource: meta ? i18n.tKey(meta.labelKey) : res
            }),
            short: have < amt
          };
        })
      : []
  );
</script>

<div id="craft-sheet">
  <ModalShell ariaLabel={i18n.t('craft.aria')} onClose={() => controller.closeAllModals()}>
    {#snippet header()}
      <h2>{i18n.t('craft.title')}</h2>
      <button
        id="btn-close-craft"
        class="icon-btn small"
        type="button"
        aria-label={i18n.t('common.close')}
        onclick={() => controller.closeAllModals()}
      >×</button>
    {/snippet}

    <div id="craft-list" class="craft-list">
      {#if data.nextHearth}
        <div class="craft-item hearth-upgrade-card">
          <div class="craft-info">
            <div class="craft-name">
              {i18n.t('craft.hearthHeading', {
                level: i18n.formatNumber(data.nextHearth.level),
                name: i18n.tKey(data.nextHearth.nameKey)
              })}
            </div>
            <div class="craft-desc">
              {data.hasHearthHere
                ? i18n.tKey(data.nextHearth.descKey)
                : i18n.t('craft.returnToHearthSuffix', { desc: i18n.tKey(data.nextHearth.descKey) })}
            </div>
            <div class="craft-costs">
              {#each hearthCosts as pill (pill.res)}
                <span class={['cost-pill', { short: pill.short }]}>{pill.label}</span>
              {/each}
            </div>
          </div>
          <button
            class="craft-btn"
            type="button"
            disabled={!data.hasHearthHere || !data.nextHearth.affordable || !data.inOverworld}
            onclick={() => controller.upgradeHearth()}
          >
            {data.hasHearthHere ? i18n.t('craft.btn.upgrade') : i18n.t('craft.hearthIsleBtn')}
          </button>
        </div>
      {/if}

      {#each recipeRows as row (row.recipe.id)}
        <div class={['craft-item', { owned: row.owned }]}>
          <div class="craft-info">
            <div class="craft-name">{row.name}</div>
            <div class="craft-desc">{row.desc}</div>
            <div class="craft-costs">
              {#each row.costs as pill (pill.res)}
                <span class={['cost-pill', { short: pill.short }]}>{pill.label}</span>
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
              {i18n.t('craft.btn.owned')}
            {:else if row.recipe.kind === 'structure' && !data.inOverworld}
              {i18n.t('craft.btn.surface')}
            {:else if row.recipe.kind === 'structure'}
              {i18n.t('craft.btn.place')}
            {:else if row.recipe.kind === 'consumable'}
              {i18n.t('craft.btn.cook')}
            {:else}
              {i18n.t('craft.btn.craft')}
            {/if}
          </button>
        </div>
      {/each}
    </div>
  </ModalShell>
</div>

<style>
  .craft-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-right: 2px;
  }

  .craft-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
  }

  .craft-item.owned {
    border-color: rgba(73, 212, 194, 0.35);
    background: rgba(73, 212, 194, 0.09);
  }

  .hearth-upgrade-card {
    border-color: rgba(255, 200, 92, 0.5);
    background: linear-gradient(135deg, rgba(245, 176, 66, 0.16), rgba(94, 242, 219, 0.08));
  }

  .craft-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }

  .craft-name {
    font-size: 14px;
    font-weight: 800;
    color: var(--text-main);
  }

  .craft-desc {
    font-size: 11px;
    color: var(--text-muted);
    line-height: 1.35;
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
    background: rgba(255, 255, 255, 0.1);
    color: var(--text-main);
  }

  .cost-pill.short {
    color: #ffb0b0;
    background: rgba(229, 106, 106, 0.2);
  }

  .craft-btn {
    min-height: 38px;
    padding: 8px 13px;
    border-radius: 11px;
    border: none;
    font-family: var(--font-sans);
    font-size: 12px;
    font-weight: 800;
    background: var(--amber);
    color: #1f241c;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .craft-btn:disabled {
    background: rgba(255, 255, 255, 0.12);
    color: var(--text-muted);
    cursor: default;
  }
</style>
