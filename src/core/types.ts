/**
 * Shared TypeScript types for Explore2D core simulation, input, audio, and rendering.
 * Uses only erasable TypeScript syntax so Node.js runs core/input modules natively.
 */

export type BiomeId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export type FloraTheme = 'temperate' | 'hot' | 'cold' | 'bog';

export interface BiomeDef {
  readonly id: BiomeId;
  readonly key: string;
  readonly nameKey: string;
  readonly passableBase: boolean;
  readonly requiredGear?: GearId;
  readonly buildable: boolean;
  readonly bridgeable: boolean;
  readonly coldMult: number;
  readonly hotDayColdMult?: number;
  readonly heatEnergyMult?: number;
  readonly energyDrainMult?: number;
  readonly warmthRegen?: number;
  readonly speedMult?: number;
  readonly mapColor: string;
  readonly palette: readonly [string, string, string];
  readonly floraTheme: FloraTheme;
}

export type ResourceId =
  | 'wood'
  | 'stone'
  | 'berry'
  | 'fiber'
  | 'moss'
  | 'crystal'
  | 'amber_shard'
  | 'echo_crystal'
  | 'gale_feather'
  | 'sunstone';

export type StructureType = 'hearth' | 'campfire' | 'bridge' | 'waystone' | 'wind_chime';

export type GearId =
  | 'lantern'
  | 'cloak'
  | 'wall_gloves'
  | 'spring_boots'
  | 'glider'
  | 'resonance_charm';

export type WeatherType = 'calm' | 'sunbeam' | 'breeze' | 'fireflies' | 'starfall';

export type IslandId = 'hearth_isle' | 'amber_atoll' | 'rime_crag';

export type ClimateType = 'temperate' | 'hot' | 'cold';

export type GameMode = 'cozy' | 'explorer';

export type SaveSlotId = 'slot-1' | 'slot-2' | 'slot-3';

export type StoryFlagValue = boolean | number | string;

export type QuestStatus = 'active' | 'completed';

export interface StoryQuestState {
  id: string;
  status: QuestStatus;
  stepIndex: number;
  completedAtDay?: number;
}

export interface StoryState {
  flags: Record<string, StoryFlagValue>;
  quests: Record<string, StoryQuestState>;
  discoveredEntries: string[];
  readEntries: string[];
  seenDialogues: string[];
}

export type NpcRole = 'keeper' | 'archivist' | 'stargazer';

export type LorePoiKind = 'tablet' | 'lantern_post' | 'cairn';

export type JournalCategory = 'mystery' | 'field_notes';

export interface WorldNpc {
  id: string;
  role: NpcRole;
  nameKey: string;
  titleKey: string;
  tx: number;
  ty: number;
  islandId: IslandId;
  accent: string;
  cloakColor: string;
  dialogueId: string;
}

export interface LorePoi {
  id: string;
  kind: LorePoiKind;
  titleKey: string;
  entryId: string;
  dialogueId: string;
  tx: number;
  ty: number;
  islandId: IslandId;
  accent: string;
}

export interface StoryCondition {
  flag?: string;
  flagEquals?: StoryFlagValue;
  notFlag?: string;
  hasGear?: GearId;
  minHearthLevel?: number;
  hasSunstone?: boolean;
  unlockedIsland?: IslandId;
  minClearedDungeons?: number;
  minShrinesSolved?: number;
  hasEntry?: string;
  questStatus?: { id: string; status: QuestStatus };
}

export interface StoryEffect {
  setFlag?: { key: string; value: StoryFlagValue };
  unlockEntry?: string;
  startQuest?: string;
  advanceQuest?: { id: string; stepIndex: number };
  completeQuest?: string;
  grantResource?: ResourceCost;
}

export interface DialogueChoice {
  id: string;
  labelKey: string;
  nextNodeId: string | null;
  condition?: StoryCondition;
  effects?: readonly StoryEffect[];
}

export interface DialogueNode {
  id: string;
  speakerKey: string;
  speakerTitleKey?: string;
  textKey: string;
  nextNodeId?: string | null;
  effects?: readonly StoryEffect[];
  choices?: readonly DialogueChoice[];
}

export interface DialogueScript {
  id: string;
  entryNodes: ReadonlyArray<{ nodeId: string; condition?: StoryCondition }>;
  nodes: Record<string, DialogueNode>;
}

export interface ActiveDialogueSession {
  dialogueId: string;
  nodeId: string;
  sourceKind: 'npc' | 'lore';
  sourceId: string;
  accent: string;
}

export interface JournalEntryDef {
  id: string;
  category: JournalCategory;
  titleKey: string;
  subtitleKey: string;
  bodyKey: string;
  islandId?: IslandId;
  order: number;
}

export interface QuestDef {
  id: string;
  titleKey: string;
  summaryKey: string;
  steps: ReadonlyArray<{ id: string; textKey: string }>;
  order: number;
}

export type SceneKind = 'overworld' | 'dungeon';

export type DayPhase = 'day' | 'dusk' | 'night';

export type TierNumber = 1 | 2 | 3 | 4;

export type ResourceCost = Partial<Record<ResourceId, number>>;

export type Inventory = Record<ResourceId, number>;

export type GearState = Record<GearId, boolean>;

export interface ResourceMeta {
  labelKey: string;
  color: string;
  shortKey: string;
}

export interface Recipe {
  id: string;
  kind: 'structure' | 'consumable' | 'gear';
  structureType?: StructureType;
  nameKey: string;
  descKey: string;
  cost: ResourceCost;
  requiresNearFire?: boolean;
  repeatable: boolean;
  icon: string;
}

export interface HearthTierDef {
  level: number;
  nameKey: string;
  aura: number;
  regenMult: number;
  cost: ResourceCost | null;
  sunstoneAltCost?: ResourceCost;
  descKey: string;
}

export interface NextHearthUpgrade extends HearthTierDef {
  cost: ResourceCost;
  affordable: boolean;
}

export interface TierInfo {
  nameKey: string;
  reward: ResourceId;
  rewardCount: number;
  requiredGear: readonly GearId[];
  recommendedKey: string;
  accent: string;
}

export interface IslandDef {
  id: IslandId;
  nameKey: string;
  shortNameKey: string;
  climate: ClimateType;
  climateKey: string;
  size: number;
  accent: string;
  taglineKey: string;
  unlockHintKey: string;
}

export interface WorldNode {
  id: string;
  type: ResourceId;
  tx: number;
  ty: number;
  amount: number;
  depleted: boolean;
  regrowTimer: number;
  variant: number;
}

export interface Structure {
  id: string;
  type: StructureType;
  tx: number;
  ty: number;
  placedAt: number;
  chimeCd?: number;
}

export interface DungeonEntrance {
  id: string;
  tier: TierNumber;
  nameKey: string;
  nameParams?: { dirKey?: string; numeral?: string };
  tx: number;
  ty: number;
  biome: BiomeId;
}

export interface ShrineStone {
  tx: number;
  ty: number;
  lit: boolean;
}

export interface ChimeShrine {
  id: string;
  biome: BiomeId;
  tier: TierNumber;
  tx: number;
  ty: number;
  stones: ShrineStone[];
  solved: boolean;
  activeTimer: number;
  maxTimer: number;
  reward: ResourceCost;
}

export interface OverworldWisp {
  id: string;
  kind: 'guide' | 'ember';
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  vx: number;
  vy: number;
  phase: number;
  respawnTimer: number;
  guideTarget: { x: number; y: number } | null;
  guideTimer: number;
  temp: boolean;
}

export interface DroppedSatchel {
  id: string;
  tx: number;
  ty: number;
  items: ResourceCost;
}

export interface Portal {
  id: string;
  tx: number;
  ty: number;
  targetIslandId: IslandId;
  repaired: boolean;
  isArrival: boolean;
  labelKey: string;
  cost: ResourceCost | null;
}

export interface IsleCenter {
  x: number;
  y: number;
  ang: number;
}

export interface WorldState {
  seed: string;
  seedNum: number;
  size: number;
  islandId: IslandId;
  islandNameKey: string;
  climate: ClimateType;
  portals: Portal[];
  tiles: Uint8Array;
  tileVar: Uint8Array;
  discovered: Uint8Array;
  spawn: { tx: number; ty: number };
  entrances: DungeonEntrance[];
  structures: Structure[];
  nodes: WorldNode[];
  nodeAt: Map<number, WorldNode>;
  depletedNodes: Set<WorldNode>;
  dirtyMapTiles: number[];
  mapFullDirty: boolean;
  shrines: ChimeShrine[];
  wisps: OverworldWisp[];
  bridgeTiles: Set<number>;
  droppedSatchels: DroppedSatchel[];
  isleCenters: IsleCenter[];
  npcs: WorldNpc[];
  lorePois: LorePoi[];
}

export interface ReachabilityReport {
  allEntrancesReachable: boolean;
  allShrinesReachable: boolean;
  allPortalsReachable: boolean;
  entranceChecks: Array<{ id: string; tier: TierNumber; reachable: boolean }>;
  shrineChecks: Array<{ id: string; tier: TierNumber; reachable: boolean }>;
  portalChecks: Array<{ id: string; targetIslandId: IslandId; reachable: boolean }>;
  starterCounts: { wood: number; stone: number; berry: number; fiber: number; moss: number };
}

export interface BfsScratch {
  visited?: Uint8Array;
  queueX?: Int16Array;
  queueY?: Int16Array;
}

export interface DriftIsland {
  x: number;
  y: number;
  r: number;
}

export interface DriftCurrent {
  id: string;
  gateId?: string;
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
}

export interface DriftSpore {
  id: string;
  x: number;
  y: number;
  r: number;
  pulse: number;
  luminous: boolean;
}

export interface DriftChime {
  id: string;
  x: number;
  y: number;
  resource: ResourceId;
  amount: number;
  collected: boolean;
  magnetTimer: number;
}

export interface DriftHoop {
  id: string;
  x: number;
  baseX: number;
  y: number;
  r: number;
  tx: number;
  ty: number;
  angle: number;
  triggered: boolean;
  flash: number;
  cooldown: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
}

export interface DriftBud {
  id: string;
  x: number;
  y: number;
  r: number;
  bloomed: boolean;
  bloomAnim: number;
  updraftTimer: number;
  bumpCd: number;
}

export interface DriftCache {
  id: string;
  x: number;
  y: number;
  r: number;
  opened: boolean;
  resource: ResourceId;
  amount: number;
  bonusResource: ResourceId;
  bonusAmount: number;
  openAnim: number;
}

export interface DriftWisp {
  id: string;
  baseX: number;
  x: number;
  y: number;
  r: number;
  amp: number;
  freq: number;
  phase: number;
  pulse: number;
  bounceCd: number;
}

export interface DriftCrossGust {
  id: string;
  y: number;
  h: number;
  dir: number;
  period: number;
  phase: number;
  strength: number;
}

export interface MistFlare {
  x: number;
  y: number;
  r: number;
  life: number;
  maxLife: number;
}

export interface DriftGate {
  id: string;
  y: number;
  bellX: number;
  bellY: number;
  bellR: number;
  open: boolean;
  alpha: number;
}

export interface HarmonyBell {
  x: number;
  y: number;
  r: number;
  rung: boolean;
  anim: number;
}

export interface PulseWave {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
}

export interface TrailPoint {
  x: number;
  y: number;
  life: number;
}

export interface DriftPlayer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  trail: TrailPoint[];
  chimeCombo: number;
  chimeComboTimer: number;
  flowCombo: number;
  flowTimer: number;
  peakCombo: number;
  surgeActive: boolean;
  surgeTime: number;
  lastMilestone: number;
  pulseCooldown: number;
  pulseMaxCd: number;
  pulseWave: PulseWave | null;
  pulseResets: number;
  wallKickCd: number;
  elapsed: number;
  motesCollected: number;
  totalMotes: number;
  cachesOpened: number;
  nearPortal: boolean;
  sway: number;
  squash: number;
  shake: number;
}

export interface DriftCave {
  style: 'drift';
  id: string;
  worldSeed: string;
  entranceId: string;
  tier: TierNumber;
  nameKey: string;
  reward: ResourceId;
  rewardCount: number;
  width: number;
  height: number;
  spawn: { x: number; y: number };
  portalPos: { x: number; y: number };
  relicPos: { x: number; y: number };
  relicCollected: boolean;
  isMasteryRun: boolean;
  islands: DriftIsland[];
  currents: DriftCurrent[];
  spores: DriftSpore[];
  chimes: DriftChime[];
  hoops: DriftHoop[];
  buds: DriftBud[];
  caches: DriftCache[];
  wisps: DriftWisp[];
  crossGusts: DriftCrossGust[];
  mistFlares: MistFlare[];
  harmonyBell: HarmonyBell | null;
  gates: DriftGate[];
  darkBands: Array<{ y0: number; y1: number }>;
  pathPoints: Array<{ x: number; y: number }>;
  simTime: number;
  chimeSeq: number;
  player: DriftPlayer;
}

export interface AutoInteractState {
  key: string;
  progress: number;
  x: number;
  y: number;
  kind: 'node' | 'satchel' | 'entrance';
}

export interface AutoExitLock {
  entranceId: string;
  x: number;
  y: number;
}

export interface PlayerState {
  x: number;
  y: number;
  lastTx: number;
  lastTy: number;
  faceX: number;
  faceY: number;
  moving: boolean;
  gliding: boolean;
  climbing: boolean;
  nearFire: boolean;
  walkPhase: number;
  autoInteract: AutoInteractState | null;
  autoExitLock?: AutoExitLock | null;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  hopActive: boolean;
  hopFromX: number;
  hopFromY: number;
  hopToX: number;
  hopToY: number;
  hopProgress: number;
  pingTimer: number;
  pingRadius: number;
  pingX: number;
  pingY: number;
  forageStreak: number;
  forageTimer: number;
  streakGatherCount: number;
  squash: number;
}

export type Interactable =
  | { kind: 'satchel'; target: DroppedSatchel; x: number; y: number; dist: number }
  | { kind: 'npc'; target: WorldNpc; x: number; y: number; dist: number }
  | { kind: 'lore'; target: LorePoi; x: number; y: number; dist: number; discovered: boolean }
  | { kind: 'entrance'; target: DungeonEntrance; x: number; y: number; dist: number; cleared: boolean }
  | { kind: 'node'; target: WorldNode; x: number; y: number; dist: number }
  | { kind: 'portal_travel'; target: Portal; x: number; y: number; dist: number }
  | { kind: 'portal_repair'; target: Portal; x: number; y: number; dist: number; affordable: boolean }
  | { kind: 'waystone'; target: Structure; x: number; y: number; dist: number }
  | { kind: 'hearth_warp'; target: Structure; x: number; y: number; dist: number }
  | { kind: 'hearth_upgrade'; target: Structure; x: number; y: number; dist: number }
  | { kind: 'roast'; target: Structure; x: number; y: number; dist: number };

export interface StarfallShard {
  id: string;
  tx: number;
  ty: number;
  x: number;
  y: number;
  fallProgress: number;
  collected: boolean;
}

export interface SunbeamPatch {
  x: number;
  y: number;
  r: number;
}

export interface WeatherState {
  type: WeatherType;
  timer: number;
  windX: number;
  windY: number;
  starfalls: StarfallShard[];
  sunbeams: SunbeamPatch[];
}

export interface BuffState {
  hearthBlessing: number;
  tailwind: number;
  flowElixir: number;
}

export interface CaveMasteryRecord {
  stars: number;
  bestCombo: number;
  bestMotes: number;
  totalMotes: number;
  bestTime: number;
  bonusClaimed: boolean;
}

export interface GameStats {
  gathered: number;
  crafted: number;
  structuresBuilt: number;
  dungeonsCleared: number;
  rescues: number;
  wispsCaught: number;
  shrinesSolved: number;
  starfallsCollected: number;
  maxForageStreak: number;
  dashes: number;
}

export interface IslandDelta {
  size?: number;
  placedStructures?: Structure[];
  bridgeTiles?: number[];
  droppedSatchels?: DroppedSatchel[];
  discoveredB64?: string;
  discoveredArr?: number[];
}

export interface TransitionState {
  active: boolean;
  phase: 'idle' | 'out' | 'in';
  alpha: number;
  onMid: ((events: GameEvent[]) => void) | null;
}

export interface GameState {
  version: number;
  seed: string;
  currentIslandId: IslandId;
  unlockedIslands: Set<IslandId>;
  repairedPortals: Set<string>;
  islandDeltas: Partial<Record<IslandId, IslandDelta>>;
  mode: GameMode;
  caveStyle: 'drift';
  scene: SceneKind;
  elapsedSec: number;
  day: number;
  timeOfDay: number;
  warmth: number;
  energy: number;
  hasSunstone: boolean;
  victoryShown: boolean;
  hearthLevel: number;
  caveMastery: Record<string, CaveMasteryRecord>;
  solvedShrines: Set<string>;
  weather: WeatherState;
  buffs: BuffState;
  world: WorldState;
  player: PlayerState;
  inventory: Inventory;
  gear: GearState;
  clearedDungeons: Set<string>;
  activeDungeon: DriftCave | null;
  activeEntrance: DungeonEntrance | null;
  interactable: Interactable | null;
  placementMode: StructureType | null;
  stats: GameStats;
  transition: TransitionState;
  nextEntityId: number;
  story: StoryState;
  paused: boolean;
}

export interface InputSnapshot {
  moveX?: number;
  moveY?: number;
  jumpHeld?: boolean;
  jumpPressed?: boolean;
  jumpReleased?: boolean;
  pulseHeld?: boolean;
  pulsePressed?: boolean;
  actionPressed?: boolean;
}

export interface TouchConfig {
  overdriveEnabled: boolean;
  overdriveRadius: number;
  bounceEnabled: boolean;
  bounceWindowMs: number;
  bounceMaxDist: number;
}

export interface DashVisualState {
  ready: boolean;
  cdFrac: number;
  inCave: boolean;
  blocked: boolean;
}

export interface InputCallbacks {
  onCraft?: (() => void) | null;
  onMap?: (() => void) | null;
  onJournal?: (() => void) | null;
  onCancel?: (() => void) | null;
  onAnyInput?: (() => void) | null;
  onTap?: ((x: number, y: number) => void) | null;
}

export interface ParticleEmitOptions {
  count?: number;
  speed?: number;
  color?: string;
  size?: number;
  life?: number;
  gravity?: number;
  spread?: number;
  angle?: number;
  vyBias?: number;
  ring?: boolean;
  streak?: boolean;
}

export interface ParticleSystem {
  emit: (x: number, y: number, opts?: ParticleEmitOptions) => void;
  addCallout: (x: number, y: number, text: string, color?: string) => void;
  update: (dt: number) => void;
  render: (ctx: CanvasRenderingContext2D) => void;
  clear: () => void;
}

export interface AudioSystem {
  play: (eventType: string, meta?: { combo?: number; streak?: number; stoneIndex?: number }) => void;
  unlock: () => AudioContext | null;
  isMuted: () => boolean;
  setMuted: (val: boolean) => boolean;
  toggleMute: () => boolean;
}

export interface PlacementSpot {
  tx: number;
  ty: number;
  valid: boolean;
  biome: BiomeId;
}

export interface ActionResult {
  ok: boolean;
  action?: string;
  reason?: string;
  resource?: ResourceId;
  amount?: number;
  entrance?: DungeonEntrance;
  targetIslandId?: IslandId;
  structureType?: StructureType;
  gearId?: string;
  level?: number;
  nameKey?: string;
  tx?: number;
  ty?: number;
  structure?: Structure;
  spot?: PlacementSpot;
  missing?: ResourceCost;
}

export type GameEvent =
  | { type: 'auto_interact'; kind: 'node' | 'satchel' | 'entrance'; x: number; y: number }
  | { type: 'gather'; resource: ResourceId; amount: number; streak: number; fromDash: boolean; sunbeam: boolean; bonus: number; x: number; y: number }
  | { type: 'forage_bonus'; resource: ResourceId; amount: number; streak: number; x: number; y: number }
  | { type: 'dash'; x: number; y: number; dx: number; dy: number; pingR: number }
  | { type: 'brook_hop'; x: number; y: number; toX: number; toY: number }
  | { type: 'wind_chime'; x: number; y: number }
  | { type: 'wisp_catch'; kind: 'guide' | 'ember'; resource: ResourceId; amount: number; x: number; y: number }
  | { type: 'shrine_stone'; shrineId: string; stoneIndex: number; x: number; y: number }
  | { type: 'shrine_complete'; shrineId: string; reward: ResourceCost; x: number; y: number }
  | { type: 'starfall_pickup'; resource: ResourceId; amount: number; x: number; y: number }
  | { type: 'hearth_upgrade'; level: number; nameKey: string; x: number; y: number }
  | { type: 'weather_change'; weather: WeatherType }
  | { type: 'phase_change'; phase: DayPhase }
  | { type: 'new_day'; day: number }
  | { type: 'lantern_pulse'; x: number; y: number; r: number }
  | { type: 'hoop'; x: number; y: number; combo: number }
  | { type: 'bud_bloom'; x: number; y: number }
  | { type: 'star_cache'; resource: ResourceId; amount: number; bonusResource?: ResourceId; harmony?: boolean; x: number; y: number }
  | { type: 'surge_start'; combo: number; x: number; y: number }
  | { type: 'pickup_satchel'; items: ResourceCost; x: number; y: number }
  | { type: 'pickup'; resource: ResourceId; amount: number; x: number; y: number; bonus?: boolean }
  | { type: 'chime'; combo: number; flowCombo: number; resource: ResourceId; amount: number; x: number; y: number }
  | { type: 'spore_bounce'; x: number; y: number; wisp?: boolean }
  | { type: 'switch'; switchId: string; tx: number; ty: number; gateIds: string[]; x: number; y: number }
  | {
      type: 'relic';
      entranceId: string;
      tier: TierNumber;
      reward: ResourceId;
      rewardCount: number;
      isMasteryRun: boolean;
      stars: number;
      peakCombo: number;
      motesCollected: number;
      totalMotes: number;
      cachesOpened: number;
      totalCaches: number;
      isNewBest: boolean;
      masteryBonus: boolean;
      x: number;
      y: number;
    }
  | { type: 'gear_crafted'; gearId: string; nameKey: string; x: number; y: number }
  | { type: 'structure_placed'; structureType: StructureType; tx: number; ty: number; structure?: Structure }
  | { type: 'placement_start'; structureType: StructureType }
  | { type: 'rescue'; reason: string; x: number; y: number; dropped: ResourceCost }
  | { type: 'dungeon_rescue' }
  | { type: 'warp_home'; x: number; y: number; target?: string }
  | { type: 'enter_dungeon'; entrance: DungeonEntrance; dungeon: DriftCave; style: 'drift'; isMasteryRun: boolean }
  | { type: 'exit_dungeon'; entrance: DungeonEntrance | null }
  | { type: 'consume'; recipeId: string; nameKey: string; x: number; y: number }
  | { type: 'eat'; item: ResourceId; x: number; y: number }
  | { type: 'portal_repaired'; portal: Portal; targetIslandId: IslandId; x: number; y: number }
  | { type: 'portal_need_resources'; portal: Portal; missing: ResourceCost }
  | { type: 'island_travel'; fromIslandId: IslandId; islandId: IslandId; climate: ClimateType }
  | { type: 'open_dialogue'; dialogueId: string; sourceKind: 'npc' | 'lore'; sourceId: string; accent: string; x: number; y: number }
  | { type: 'journal_unlock'; entryId: string; titleKey: string; x?: number; y?: number }
  | { type: 'quest_update'; questId: string; titleKey: string; status: QuestStatus };

export interface CaveRenderInsets {
  top?: number;
  bottom?: number;
}
