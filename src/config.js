// 世界の寸法と座標の定義。build/fetch_dem.py と同じ値にしておくこと。
export const LON0 = 134.95;          // 北西の角の経度
export const LAT_N = 34.63;          // 北西の角の緯度
export const SCALE = 10;             // 水平 1/10
export const VEX = 1.25;             // 高さは 1/10 にしたうえで 1.25 倍に強める
export const M_PER_DEG_LAT = 110950;
export const M_PER_DEG_LON = 111320 * Math.cos(34 * Math.PI / 180);
export const GW = 3072, GH = 2304;   // 標高格子の点数
export const CELL = 6;               // 格子の間隔（ゲーム内 m）
export const WORLD_W = (GW - 1) * CELL;
export const WORLD_D = (GH - 1) * CELL;
export const H_REAL_TO_GAME = VEX / SCALE;

export function ll2w(lon, lat) {
  return [(lon - LON0) * M_PER_DEG_LON / SCALE, (LAT_N - lat) * M_PER_DEG_LAT / SCALE];
}
export function w2ll(x, z) {
  return [LON0 + x * SCALE / M_PER_DEG_LON, LAT_N - z * SCALE / M_PER_DEG_LAT];
}

// 時間：実時間 1 秒 = ゲーム内 1 分（1 日 = 24 分）
export const GAME_MIN_PER_SEC = 1;
