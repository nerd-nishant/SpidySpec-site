export interface CompactSpec {
  cpu?: string;
  gpu?: string;
  ram?: number;
  sto?: number;
  os?: string;
}

export interface FullSpecBlock {
  os?: string;
  cpu?: string;
  gpu?: string;
  ram?: string;
  ramGB?: number;
  storage?: string;
  storageGB?: number;
  directX?: string;
  notes?: string;
  ssdRecommended?: boolean;
}

export interface GameIndexItem {
  id: string;
  t: string; // title
  y: number | null; // release year
  g: string[]; // genres
  c: string | null; // cover image
  s: string[]; // sources ("Steam Store", "FreeToGame")
  aid: number | null; // Steam App ID if detected
  sh: number; // shard id
  min: CompactSpec | null;
  rec: CompactSpec | null;
}

export interface GameDetail {
  id: string;
  title: string;
  year: number | null;
  postDate: string | null;
  earlyAccess: boolean;
  genres: string[];
  sources: string[];
  coverImage: string | null;
  screenshots: string[];
  description: string;
  steamAppId: number | null;
  officialUrl?: string | null;
  requirements: {
    minimum?: FullSpecBlock;
    recommended?: FullSpecBlock;
  };
}

export interface CatalogStats {
  sources: Record<string, { rawPosts?: number; games?: number; added?: number; status: string }>;
  excludedNonGame: number;
  excludedInvalidTitle: number;
  steamEnrichedCount?: number;
  canonicalGames: number;
  gamesWithMinSpecs: number;
  gamesWithRecSpecs: number;
  shardCount: number;
  shardSize: number;
  genres: Record<string, number>;
  generatedAt: string;
  sanitizationAuditPassed: boolean;
  auditViolations: Array<{ file: string; hits: string[] }>;
}

export type OsOption = 'Windows 11' | 'Windows 10' | 'Windows 8.1' | 'Windows 7' | 'Linux / SteamOS';

export interface UserRigProfile {
  id: string;
  name: string;
  cpuId: string;
  gpuId: string;
  detectedCpuName?: string;
  detectedGpuName?: string;
  windowsReport?: {
    importedAt: number;
    logicalCores: number | null;
    totalStorageGB: number | null;
  };
  ramGB: number;
  storageFreeGB: number;
  hasSSD: boolean;
  os: OsOption;
}

export type ComponentStatus = 'PASS_REC' | 'PASS_MIN' | 'CLOSE' | 'FAIL' | 'UNKNOWN';
export type OverallVerdict = 'OPTIMAL' | 'PLAYABLE' | 'BORDERLINE' | 'BELOW_SPEC' | 'NO_SPECS';

export interface ComponentCheck {
  axis: 'cpu' | 'gpu' | 'ram' | 'storage' | 'os';
  label: string;
  userValue: string;
  minValue: string;
  recValue: string;
  status: ComponentStatus;
  recStatus?: ComponentStatus;
  userPercent: number; // 0..100 for 5-axis Spider-Web Radar
  minPercent: number;
  recPercent: number;
  reason?: string;
}

export interface CompatibilityReport {
  verdict: OverallVerdict;
  headline: string;
  estimatedFpsHint: string;
  bottleneck: string | null;
  components: Record<'cpu' | 'gpu' | 'ram' | 'storage' | 'os', ComponentCheck>;
}

export type GlitchMode = 'full' | 'reduced' | 'clean';
