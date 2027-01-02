export type NavSection = 'devices' | 'control' | 'logs' | 'setup' | 'api';

export interface AppConfig {
  sdkRoot: string;
  avdHome: string;
  apiPort: number;
  apiToken: string;
  apiEnabled: boolean;
  defaultRamMb: number;
  defaultApiLevel: number;
}

export interface PathValidation {
  path: string;
  valid: boolean;
  hasSpaces: boolean;
  hasNonAscii: boolean;
  warnings: string[];
}

export interface ToolStatus {
  name: string;
  installed: boolean;
  path: string;
  version: string | null;
}

export interface DriveInfo {
  letter: string;
  root: string;
  label: string;
  freeGb: number;
  totalGb: number | null;
  isSystem: boolean;
  recommended: boolean;
}

export interface EnvironmentReport {
  platform: string;
  sdkPathCheck: PathValidation;
  avdPathCheck: PathValidation;
  virtualizationOk: boolean | null;
  virtualizationNote: string;
  diskFreeGb: number | null;
  drives: DriveInfo[];
  recommendedRoot: string;
  tools: ToolStatus[];
  installedImages: string[];
  sdkRoot?: string;
  avdHome?: string;
  whpxEnabled?: boolean;
  hasAdb?: boolean;
  hasEmulator?: boolean;
  platforms?: string[];
  buildTools?: string[];
  gradlePath?: string | null;
  blockers?: string[];
}

export interface DeviceInfo {
  serial: string;
  state: string;
  kind: 'emulator' | 'physical' | string;
  model: string | null;
  androidVersion: string | null;
  avdName?: string | null;
  abi?: string | null;
}

export interface LogEntry {
  raw: string;
  level: 'E' | 'W' | 'I' | 'D' | 'V' | string;
  isCrash: boolean;
}

export type BackendMode = 'tauri' | 'http' | 'disconnected';

export interface HttpConnection {
  baseUrl: string;
  token: string;
}

export interface SdkPreset {
  id: 'phone' | 'emulator' | 'full';
  title: string;
  sizeLabel: string;
  ramLabel: string;
  summary: string;
  packages: string[];
}

export interface InstallProgress {
  step: string;
  percent: number;
  message: string;
}

export interface ScrcpyStatus {
  installed: boolean;
  path: string;
  version: string | null;
}
