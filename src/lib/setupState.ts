import type { DeviceInfo, EnvironmentReport } from './types';

export type SetupStepId = 1 | 2 | 3 | 4 | 'done';

export interface SetupStatus {
  hasCmdline: boolean;
  hasEmulator: boolean;
  hasImages: boolean;
  hasEmulatorAndImage: boolean;
  hasAvd: boolean;
  hasDevice: boolean;
  canCreateAvd: boolean;
  installedApiLevels: number[];
  completedCount: number;
  currentStep: SetupStepId;
  needsSetup: boolean;
}

export function extractApiLevels(installedImages: string[] | undefined | null): number[] {
  if (!installedImages?.length) return [];
  const levels = new Set<number>();
  for (const img of installedImages) {
    const m = img.match(/android-(\d+)/i);
    if (m) levels.add(Number(m[1]));
  }
  return Array.from(levels).sort((a, b) => a - b);
}

export function computeSetupStatus(
  environment: EnvironmentReport | null,
  avds: string[],
  devices: DeviceInfo[],
): SetupStatus {
  const tools = environment?.tools ?? [];
  const hasSdkManager = tools.some((t) => t.name.includes('sdkmanager') && t.installed);
  const hasAvdManager = tools.some((t) => t.name.includes('avdmanager') && t.installed);
  const hasCmdline = hasSdkManager && hasAvdManager;
  const hasEmulator = tools.some((t) => t.name === 'emulator' && t.installed);
  const installedApiLevels = extractApiLevels(environment?.installedImages);
  const hasImages = installedApiLevels.length > 0;
  const hasEmulatorAndImage = hasEmulator && hasImages;
  const hasAvd = avds.length > 0;
  const hasDevice = devices.length > 0;
  const canCreateAvd = hasCmdline && hasImages;

  let completedCount = 0;
  if (hasCmdline) completedCount += 1;
  if (hasEmulatorAndImage) completedCount += 1;
  if (hasAvd) completedCount += 1;
  if (hasDevice) completedCount += 1;

  let currentStep: SetupStepId = 'done';
  if (!hasDevice) {
    if (!hasCmdline) currentStep = 1;
    else if (!hasEmulatorAndImage) currentStep = 2;
    else if (!hasAvd) currentStep = 3;
    else currentStep = 4;
  }

  return {
    hasCmdline,
    hasEmulator,
    hasImages,
    hasEmulatorAndImage,
    hasAvd,
    hasDevice,
    canCreateAvd,
    installedApiLevels,
    completedCount,
    currentStep,
    needsSetup: !hasDevice,
  };
}

export function humanizeError(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw ?? '').trim();
  const lower = text.toLowerCase();

  if (lower.includes('package path is not valid') || lower.includes('valid system image paths are: null')) {
    return 'Образ Android ещё не скачан. Выполните шаг 2 — «Установить эмулятор и Android 14», затем создайте виртуальный телефон.';
  }
  if (lower.includes('avdmanager не найден') || lower.includes('sdkmanager не найден')) {
    return 'Инструменты Google (cmdline-tools) ещё не скачаны. Выполните шаг 1 — «Скачать cmdline-tools».';
  }
  if (lower.includes('не удалось запустить emulator')) {
    return 'Эмулятор Android ещё не установлен. Выполните шаг 2 в разделе «Компоненты SDK».';
  }
  if (lower.includes('contains invalid characters') || lower.includes('allowed characters are')) {
    return 'Имя устройства может содержать только латиницу, цифры, точку, _ и - (например: Pixel_API34).';
  }
  return text;
}
