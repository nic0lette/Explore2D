/**
 * Data-driven story registry for island companions, discoverable lore POIs,
 * mystery journal entries, quest arcs, and branching dialogue scripts.
 */

import { RESOURCE } from '../core/constants.ts';
import type {
  DialogueScript,
  IslandId,
  JournalEntryDef,
  LorePoiKind,
  NpcRole,
  QuestDef
} from '../core/types.ts';

export interface NpcSpec {
  readonly id: string;
  readonly role: NpcRole;
  readonly nameKey: string;
  readonly titleKey: string;
  readonly islandId: IslandId;
  readonly accent: string;
  readonly cloakColor: string;
  readonly dialogueId: string;
  readonly minDist: number;
  readonly maxDist: number;
  readonly metFlag: string;
  readonly celebratedFlag: string;
}

export interface StoryEventTrigger {
  readonly eventType: 'enter_dungeon' | 'shrine_complete' | 'portal_repaired' | 'island_travel' | 'relic';
  readonly targetIslandId?: IslandId;
  readonly islandId?: IslandId;
  readonly reward?: string;
  readonly unlockEntry?: string;
  readonly advanceQuest?: { readonly id: string; readonly stepIndex: number };
  readonly completeQuest?: string;
  readonly includePos?: boolean;
}

export const STORY_EVENT_TRIGGERS: readonly StoryEventTrigger[] = [
  {
    eventType: 'enter_dungeon',
    unlockEntry: 'entry-drifting-caverns',
    advanceQuest: { id: 'quest-echoes', stepIndex: 1 }
  },
  {
    eventType: 'shrine_complete',
    unlockEntry: 'entry-chime-shrines',
    includePos: true
  },
  {
    eventType: 'portal_repaired',
    unlockEntry: 'entry-sea-chart',
    includePos: true
  },
  {
    eventType: 'portal_repaired',
    targetIslandId: 'amber_atoll',
    advanceQuest: { id: 'quest-echoes', stepIndex: 2 }
  },
  {
    eventType: 'island_travel',
    islandId: 'amber_atoll',
    unlockEntry: 'entry-sea-chart'
  },
  {
    eventType: 'island_travel',
    islandId: 'rime_crag',
    unlockEntry: 'entry-glacial-springs'
  },
  {
    eventType: 'relic',
    reward: RESOURCE.SUNSTONE,
    unlockEntry: 'entry-sunstone-awakened',
    includePos: true
  },
  {
    eventType: 'relic',
    reward: RESOURCE.SUNSTONE,
    completeQuest: 'quest-echoes'
  },
  {
    eventType: 'relic',
    reward: RESOURCE.SUNSTONE,
    completeQuest: 'quest-skyward-beacon'
  }
];

export interface LorePoiSpec {
  readonly id: string;
  readonly kind: LorePoiKind;
  readonly titleKey: string;
  readonly entryId: string;
  readonly dialogueId: string;
  readonly islandId: IslandId;
  readonly accent: string;
  readonly minDist: number;
  readonly maxDist: number;
}

export const NPC_SPECS: readonly NpcSpec[] = [
  {
    id: 'npc-rowan',
    role: 'keeper',
    nameKey: 'story.npc.rowan.name',
    titleKey: 'story.npc.rowan.title',
    islandId: 'hearth_isle',
    accent: '#f5ba52',
    cloakColor: '#8d5b3e',
    dialogueId: 'dlg-rowan',
    minDist: 3.0,
    maxDist: 4.8,
    metFlag: 'met_rowan',
    celebratedFlag: 'rowan_celebrated_sunstone'
  },
  {
    id: 'npc-talia',
    role: 'archivist',
    nameKey: 'story.npc.talia.name',
    titleKey: 'story.npc.talia.title',
    islandId: 'amber_atoll',
    accent: '#f0a83f',
    cloakColor: '#b35c44',
    dialogueId: 'dlg-talia',
    minDist: 3.0,
    maxDist: 5.2,
    metFlag: 'met_talia',
    celebratedFlag: 'talia_celebrated_sunstone'
  },
  {
    id: 'npc-soren',
    role: 'stargazer',
    nameKey: 'story.npc.soren.name',
    titleKey: 'story.npc.soren.title',
    islandId: 'rime_crag',
    accent: '#86c8ff',
    cloakColor: '#48688c',
    dialogueId: 'dlg-soren',
    minDist: 3.0,
    maxDist: 5.2,
    metFlag: 'met_soren',
    celebratedFlag: 'soren_celebrated_sunstone'
  }
];

export const NPC_SPEC_BY_ID: Record<string, NpcSpec> = Object.fromEntries(NPC_SPECS.map((n) => [n.id, n]));

export const LORE_POI_SPECS: readonly LorePoiSpec[] = [
  {
    id: 'poi-hearth-tablet',
    kind: 'tablet',
    titleKey: 'story.poi.hearth_tablet.title',
    entryId: 'entry-old-hearth',
    dialogueId: 'dlg-poi-hearth-tablet',
    islandId: 'hearth_isle',
    accent: '#cfa8ff',
    minDist: 7.0,
    maxDist: 15.0
  },
  {
    id: 'poi-hearth-cairn',
    kind: 'cairn',
    titleKey: 'story.poi.hearth_cairn.title',
    entryId: 'entry-drifting-caverns',
    dialogueId: 'dlg-poi-hearth-cairn',
    islandId: 'hearth_isle',
    accent: '#7bf5e4',
    minDist: 15.0,
    maxDist: 25.0
  },
  {
    id: 'poi-amber-stele',
    kind: 'tablet',
    titleKey: 'story.poi.amber_stele.title',
    entryId: 'entry-amber-tides',
    dialogueId: 'dlg-poi-amber-stele',
    islandId: 'amber_atoll',
    accent: '#f5ba52',
    minDist: 10.0,
    maxDist: 26.0
  },
  {
    id: 'poi-amber-lantern',
    kind: 'lantern_post',
    titleKey: 'story.poi.amber_lantern.title',
    entryId: 'entry-portal-smiths',
    dialogueId: 'dlg-poi-amber-lantern',
    islandId: 'amber_atoll',
    accent: '#ffcf70',
    minDist: 18.0,
    maxDist: 38.0
  },
  {
    id: 'poi-rime-tablet',
    kind: 'tablet',
    titleKey: 'story.poi.rime_tablet.title',
    entryId: 'entry-rime-vigil',
    dialogueId: 'dlg-poi-rime-tablet',
    islandId: 'rime_crag',
    accent: '#86c8ff',
    minDist: 10.0,
    maxDist: 28.0
  }
];

export const JOURNAL_ENTRIES: readonly JournalEntryDef[] = [
  {
    id: 'entry-sleeping-lanterns',
    category: 'mystery',
    titleKey: 'story.entry.sleeping_lanterns.title',
    subtitleKey: 'story.entry.sleeping_lanterns.subtitle',
    bodyKey: 'story.entry.sleeping_lanterns.body',
    islandId: 'hearth_isle',
    order: 1
  },
  {
    id: 'entry-old-hearth',
    category: 'mystery',
    titleKey: 'story.entry.old_hearth.title',
    subtitleKey: 'story.entry.old_hearth.subtitle',
    bodyKey: 'story.entry.old_hearth.body',
    islandId: 'hearth_isle',
    order: 2
  },
  {
    id: 'entry-amber-tides',
    category: 'mystery',
    titleKey: 'story.entry.amber_tides.title',
    subtitleKey: 'story.entry.amber_tides.subtitle',
    bodyKey: 'story.entry.amber_tides.body',
    islandId: 'amber_atoll',
    order: 3
  },
  {
    id: 'entry-portal-smiths',
    category: 'mystery',
    titleKey: 'story.entry.portal_smiths.title',
    subtitleKey: 'story.entry.portal_smiths.subtitle',
    bodyKey: 'story.entry.portal_smiths.body',
    islandId: 'amber_atoll',
    order: 4
  },
  {
    id: 'entry-rime-vigil',
    category: 'mystery',
    titleKey: 'story.entry.rime_vigil.title',
    subtitleKey: 'story.entry.rime_vigil.subtitle',
    bodyKey: 'story.entry.rime_vigil.body',
    islandId: 'rime_crag',
    order: 5
  },
  {
    id: 'entry-sunstone-awakened',
    category: 'mystery',
    titleKey: 'story.entry.sunstone_awakened.title',
    subtitleKey: 'story.entry.sunstone_awakened.subtitle',
    bodyKey: 'story.entry.sunstone_awakened.body',
    order: 6
  },
  {
    id: 'entry-drifting-caverns',
    category: 'field_notes',
    titleKey: 'story.entry.drifting_caverns.title',
    subtitleKey: 'story.entry.drifting_caverns.subtitle',
    bodyKey: 'story.entry.drifting_caverns.body',
    islandId: 'hearth_isle',
    order: 7
  },
  {
    id: 'entry-chime-shrines',
    category: 'field_notes',
    titleKey: 'story.entry.chime_shrines.title',
    subtitleKey: 'story.entry.chime_shrines.subtitle',
    bodyKey: 'story.entry.chime_shrines.body',
    order: 8
  },
  {
    id: 'entry-sea-chart',
    category: 'field_notes',
    titleKey: 'story.entry.sea_chart.title',
    subtitleKey: 'story.entry.sea_chart.subtitle',
    bodyKey: 'story.entry.sea_chart.body',
    islandId: 'amber_atoll',
    order: 9
  },
  {
    id: 'entry-glacial-springs',
    category: 'field_notes',
    titleKey: 'story.entry.glacial_springs.title',
    subtitleKey: 'story.entry.glacial_springs.subtitle',
    bodyKey: 'story.entry.glacial_springs.body',
    islandId: 'rime_crag',
    order: 10
  }
];

export const JOURNAL_ENTRY_BY_ID: Record<string, JournalEntryDef> = Object.fromEntries(
  JOURNAL_ENTRIES.map((e) => [e.id, e])
);

export const STORY_QUESTS: readonly QuestDef[] = [
  {
    id: 'quest-echoes',
    titleKey: 'story.quest.echoes.title',
    summaryKey: 'story.quest.echoes.summary',
    steps: [
      { id: 'delve', textKey: 'story.quest.echoes.step1' },
      { id: 'portal', textKey: 'story.quest.echoes.step2' },
      { id: 'rime', textKey: 'story.quest.echoes.step3' }
    ],
    order: 1
  },
  {
    id: 'quest-amber-archive',
    titleKey: 'story.quest.amber_archive.title',
    summaryKey: 'story.quest.amber_archive.summary',
    steps: [
      { id: 'meet', textKey: 'story.quest.amber_archive.step1' },
      { id: 'read', textKey: 'story.quest.amber_archive.step2' }
    ],
    order: 2
  },
  {
    id: 'quest-skyward-beacon',
    titleKey: 'story.quest.skyward_beacon.title',
    summaryKey: 'story.quest.skyward_beacon.summary',
    steps: [
      { id: 'meet', textKey: 'story.quest.skyward_beacon.step1' },
      { id: 'sunstone', textKey: 'story.quest.skyward_beacon.step2' }
    ],
    order: 3
  }
];

export const STORY_QUEST_BY_ID: Record<string, QuestDef> = Object.fromEntries(
  STORY_QUESTS.map((q) => [q.id, q])
);

export const DIALOGUES: Record<string, DialogueScript> = {
  'dlg-rowan': {
    id: 'dlg-rowan',
    entryNodes: [
      { nodeId: 'sunstone', condition: { hasSunstone: true } },
      { nodeId: 'portal_lit', condition: { unlockedIsland: 'amber_atoll' } },
      { nodeId: 'return', condition: { flag: 'met_rowan' } },
      { nodeId: 'intro' }
    ],
    nodes: {
      intro: {
        id: 'intro',
        speakerKey: 'story.npc.rowan.name',
        speakerTitleKey: 'story.npc.rowan.title',
        textKey: 'story.dlg.rowan.intro',
        effects: [
          { setFlag: { key: 'met_rowan', value: true } },
          { unlockEntry: 'entry-sleeping-lanterns' },
          { startQuest: 'quest-echoes' }
        ],
        choices: [
          {
            id: 'accept_supplies',
            labelKey: 'story.dlg.rowan.choice.supplies',
            nextNodeId: 'supplies',
            condition: { notFlag: 'rowan_gift_given' },
            effects: [
              { setFlag: { key: 'rowan_gift_given', value: true } },
              { grantResource: { [RESOURCE.WOOD]: 2, [RESOURCE.BERRY]: 2 } }
            ]
          },
          {
            id: 'ask_vaults',
            labelKey: 'story.dlg.rowan.choice.vaults',
            nextNodeId: 'about_vaults'
          },
          {
            id: 'bye',
            labelKey: 'story.dlg.common.bye',
            nextNodeId: null
          }
        ]
      },
      supplies: {
        id: 'supplies',
        speakerKey: 'story.npc.rowan.name',
        speakerTitleKey: 'story.npc.rowan.title',
        textKey: 'story.dlg.rowan.supplies',
        nextNodeId: null
      },
      return: {
        id: 'return',
        speakerKey: 'story.npc.rowan.name',
        speakerTitleKey: 'story.npc.rowan.title',
        textKey: 'story.dlg.rowan.return',
        choices: [
          {
            id: 'accept_supplies',
            labelKey: 'story.dlg.rowan.choice.supplies',
            nextNodeId: 'supplies',
            condition: { notFlag: 'rowan_gift_given' },
            effects: [
              { setFlag: { key: 'rowan_gift_given', value: true } },
              { grantResource: { [RESOURCE.WOOD]: 2, [RESOURCE.BERRY]: 2 } }
            ]
          },
          {
            id: 'ask_vaults',
            labelKey: 'story.dlg.rowan.choice.vaults',
            nextNodeId: 'about_vaults'
          },
          {
            id: 'ask_portals',
            labelKey: 'story.dlg.rowan.choice.portals',
            nextNodeId: 'about_portals'
          },
          {
            id: 'bye',
            labelKey: 'story.dlg.common.bye',
            nextNodeId: null
          }
        ]
      },
      portal_lit: {
        id: 'portal_lit',
        speakerKey: 'story.npc.rowan.name',
        speakerTitleKey: 'story.npc.rowan.title',
        textKey: 'story.dlg.rowan.portalLit',
        effects: [
          { setFlag: { key: 'met_rowan', value: true } },
          { unlockEntry: 'entry-sleeping-lanterns' },
          { startQuest: 'quest-echoes' }
        ],
        choices: [
          {
            id: 'accept_supplies',
            labelKey: 'story.dlg.rowan.choice.supplies',
            nextNodeId: 'supplies',
            condition: { notFlag: 'rowan_gift_given' },
            effects: [
              { setFlag: { key: 'rowan_gift_given', value: true } },
              { grantResource: { [RESOURCE.WOOD]: 2, [RESOURCE.BERRY]: 2 } }
            ]
          },
          {
            id: 'ask_amber',
            labelKey: 'story.dlg.rowan.choice.amber',
            nextNodeId: 'about_portals'
          },
          {
            id: 'ask_vaults',
            labelKey: 'story.dlg.rowan.choice.vaults',
            nextNodeId: 'about_vaults'
          },
          {
            id: 'bye',
            labelKey: 'story.dlg.common.bye',
            nextNodeId: null
          }
        ]
      },
      about_vaults: {
        id: 'about_vaults',
        speakerKey: 'story.npc.rowan.name',
        speakerTitleKey: 'story.npc.rowan.title',
        textKey: 'story.dlg.rowan.aboutVaults',
        nextNodeId: null
      },
      about_portals: {
        id: 'about_portals',
        speakerKey: 'story.npc.rowan.name',
        speakerTitleKey: 'story.npc.rowan.title',
        textKey: 'story.dlg.rowan.aboutPortals',
        nextNodeId: null
      },
      sunstone: {
        id: 'sunstone',
        speakerKey: 'story.npc.rowan.name',
        speakerTitleKey: 'story.npc.rowan.title',
        textKey: 'story.dlg.rowan.sunstone',
        effects: [
          { setFlag: { key: 'met_rowan', value: true } },
          { unlockEntry: 'entry-sleeping-lanterns' },
          { setFlag: { key: 'rowan_celebrated_sunstone', value: true } }
        ],
        nextNodeId: null
      }
    }
  },
  'dlg-talia': {
    id: 'dlg-talia',
    entryNodes: [
      { nodeId: 'sunstone', condition: { hasSunstone: true } },
      {
        nodeId: 'lore_found',
        condition: {
          hasAnyEntry: ['entry-amber-tides', 'entry-portal-smiths'],
          notFlag: 'talia_acknowledged_lore'
        }
      },
      { nodeId: 'return', condition: { flag: 'met_talia' } },
      { nodeId: 'intro' }
    ],
    nodes: {
      intro: {
        id: 'intro',
        speakerKey: 'story.npc.talia.name',
        speakerTitleKey: 'story.npc.talia.title',
        textKey: 'story.dlg.talia.intro',
        effects: [
          { setFlag: { key: 'met_talia', value: true } },
          { startQuest: 'quest-amber-archive' },
          { advanceQuest: { id: 'quest-amber-archive', stepIndex: 1 } }
        ],
        choices: [
          {
            id: 'ask_oases',
            labelKey: 'story.dlg.talia.choice.oases',
            nextNodeId: 'about_oases'
          },
          {
            id: 'bye',
            labelKey: 'story.dlg.common.bye',
            nextNodeId: null
          }
        ]
      },
      return: {
        id: 'return',
        speakerKey: 'story.npc.talia.name',
        speakerTitleKey: 'story.npc.talia.title',
        textKey: 'story.dlg.talia.return',
        choices: [
          {
            id: 'ask_oases',
            labelKey: 'story.dlg.talia.choice.oases',
            nextNodeId: 'about_oases'
          },
          {
            id: 'bye',
            labelKey: 'story.dlg.common.bye',
            nextNodeId: null
          }
        ]
      },
      about_oases: {
        id: 'about_oases',
        speakerKey: 'story.npc.talia.name',
        speakerTitleKey: 'story.npc.talia.title',
        textKey: 'story.dlg.talia.aboutOases',
        nextNodeId: null
      },
      lore_found: {
        id: 'lore_found',
        speakerKey: 'story.npc.talia.name',
        speakerTitleKey: 'story.npc.talia.title',
        textKey: 'story.dlg.talia.loreFound',
        effects: [
          { setFlag: { key: 'met_talia', value: true } },
          { setFlag: { key: 'talia_acknowledged_lore', value: true } },
          { completeQuest: 'quest-amber-archive' }
        ],
        choices: [
          {
            id: 'ask_oases',
            labelKey: 'story.dlg.talia.choice.oases',
            nextNodeId: 'about_oases'
          },
          {
            id: 'bye',
            labelKey: 'story.dlg.common.bye',
            nextNodeId: null
          }
        ]
      },
      sunstone: {
        id: 'sunstone',
        speakerKey: 'story.npc.talia.name',
        speakerTitleKey: 'story.npc.talia.title',
        textKey: 'story.dlg.talia.sunstone',
        effects: [
          { setFlag: { key: 'met_talia', value: true } },
          { setFlag: { key: 'talia_celebrated_sunstone', value: true } }
        ],
        nextNodeId: null
      }
    }
  },
  'dlg-soren': {
    id: 'dlg-soren',
    entryNodes: [
      { nodeId: 'sunstone', condition: { hasSunstone: true } },
      { nodeId: 'return', condition: { flag: 'met_soren' } },
      { nodeId: 'intro' }
    ],
    nodes: {
      intro: {
        id: 'intro',
        speakerKey: 'story.npc.soren.name',
        speakerTitleKey: 'story.npc.soren.title',
        textKey: 'story.dlg.soren.intro',
        effects: [
          { setFlag: { key: 'met_soren', value: true } },
          { unlockEntry: 'entry-glacial-springs' },
          { startQuest: 'quest-skyward-beacon' },
          { advanceQuest: { id: 'quest-skyward-beacon', stepIndex: 1 } }
        ],
        choices: [
          {
            id: 'ask_springs',
            labelKey: 'story.dlg.soren.choice.springs',
            nextNodeId: 'about_springs'
          },
          {
            id: 'bye',
            labelKey: 'story.dlg.common.bye',
            nextNodeId: null
          }
        ]
      },
      return: {
        id: 'return',
        speakerKey: 'story.npc.soren.name',
        speakerTitleKey: 'story.npc.soren.title',
        textKey: 'story.dlg.soren.return',
        choices: [
          {
            id: 'ask_springs',
            labelKey: 'story.dlg.soren.choice.springs',
            nextNodeId: 'about_springs'
          },
          {
            id: 'bye',
            labelKey: 'story.dlg.common.bye',
            nextNodeId: null
          }
        ]
      },
      about_springs: {
        id: 'about_springs',
        speakerKey: 'story.npc.soren.name',
        speakerTitleKey: 'story.npc.soren.title',
        textKey: 'story.dlg.soren.aboutSprings',
        nextNodeId: null
      },
      sunstone: {
        id: 'sunstone',
        speakerKey: 'story.npc.soren.name',
        speakerTitleKey: 'story.npc.soren.title',
        textKey: 'story.dlg.soren.sunstone',
        effects: [
          { setFlag: { key: 'met_soren', value: true } },
          { unlockEntry: 'entry-glacial-springs' },
          { setFlag: { key: 'soren_celebrated_sunstone', value: true } },
          { completeQuest: 'quest-skyward-beacon' }
        ],
        nextNodeId: null
      }
    }
  },
  'dlg-poi-hearth-tablet': {
    id: 'dlg-poi-hearth-tablet',
    entryNodes: [{ nodeId: 'read' }],
    nodes: {
      read: {
        id: 'read',
        speakerKey: 'story.poi.hearth_tablet.title',
        textKey: 'story.dlg.poi.hearthTablet',
        effects: [
          { setFlag: { key: 'poi_read_poi-hearth-tablet', value: true } },
          { unlockEntry: 'entry-old-hearth' }
        ],
        nextNodeId: null
      }
    }
  },
  'dlg-poi-hearth-cairn': {
    id: 'dlg-poi-hearth-cairn',
    entryNodes: [{ nodeId: 'read' }],
    nodes: {
      read: {
        id: 'read',
        speakerKey: 'story.poi.hearth_cairn.title',
        textKey: 'story.dlg.poi.hearthCairn',
        effects: [
          { setFlag: { key: 'poi_read_poi-hearth-cairn', value: true } },
          { unlockEntry: 'entry-drifting-caverns' }
        ],
        nextNodeId: null
      }
    }
  },
  'dlg-poi-amber-stele': {
    id: 'dlg-poi-amber-stele',
    entryNodes: [{ nodeId: 'read' }],
    nodes: {
      read: {
        id: 'read',
        speakerKey: 'story.poi.amber_stele.title',
        textKey: 'story.dlg.poi.amberStele',
        effects: [
          { setFlag: { key: 'poi_read_poi-amber-stele', value: true } },
          { unlockEntry: 'entry-amber-tides' },
          { completeQuest: 'quest-amber-archive' }
        ],
        nextNodeId: null
      }
    }
  },
  'dlg-poi-amber-lantern': {
    id: 'dlg-poi-amber-lantern',
    entryNodes: [{ nodeId: 'read' }],
    nodes: {
      read: {
        id: 'read',
        speakerKey: 'story.poi.amber_lantern.title',
        textKey: 'story.dlg.poi.amberLantern',
        effects: [
          { setFlag: { key: 'poi_read_poi-amber-lantern', value: true } },
          { unlockEntry: 'entry-portal-smiths' },
          { completeQuest: 'quest-amber-archive' }
        ],
        nextNodeId: null
      }
    }
  },
  'dlg-poi-rime-tablet': {
    id: 'dlg-poi-rime-tablet',
    entryNodes: [{ nodeId: 'read' }],
    nodes: {
      read: {
        id: 'read',
        speakerKey: 'story.poi.rime_tablet.title',
        textKey: 'story.dlg.poi.rimeTablet',
        effects: [
          { setFlag: { key: 'poi_read_poi-rime-tablet', value: true } },
          { unlockEntry: 'entry-rime-vigil' }
        ],
        nextNodeId: null
      }
    }
  }
};
