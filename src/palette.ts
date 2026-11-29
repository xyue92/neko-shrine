// Shared low-poly art palette for 猫の神社.
// Keep all color decisions here so scenes stay consistent.

export const PALETTE = {
  sakura: 0xf7c8d0, // 樱花粉
  sakuraDeep: 0xef9fb0,
  vermilion: 0xd8452e, // 朱红 (torii)
  wood: 0xb08968, // 原木
  woodDark: 0x8a6a4f,
  sky: 0xbfe0f2, // 淡蓝天空
  skyHigh: 0xd8eefb,
  ground: 0x9fb06a, // 草地
  groundPath: 0xcdb79e, // 石板
  stone: 0xb9b4ab,
  ink: 0x3a2e2a,
} as const;

// Three blocky-character body colors the user can pick from later (M... ).
export const CHARACTER_COLORS = [0xe8927c, 0x7ca7e8, 0x9fd6a0] as const;

export type Hex = number;
