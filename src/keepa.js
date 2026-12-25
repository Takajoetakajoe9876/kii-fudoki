import * as THREE from '../lib/three.module.min.js';
// 葉や髪の縁は、覆い率のために半端な透明度を書き出す。画面の透明度は水面の印に使うので、そこだけは元の値を残す
export const KEEP_A = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
