import data from "./layout.json";

// 정자·책상·실외 소품의 자리. Blender 스크립트(art/scripts/params.py)가 정하고
// 60_export.py가 layout.json으로 내보낸다. 값을 바꿀 때는 params.py를 고치고 다시 내보낸다.
// 모든 좌표는 three 월드 좌표(미터)다.

type Vec2 = [number, number];
type Vec3 = [number, number, number];

export type ClearZone =
  | { type: "rect"; center: Vec2; rotY: number; hx: number; hz: number }
  | { type: "circle"; center: Vec2; r: number };

interface Layout {
  pavilion: {
    center: Vec2;
    rotY: number;
    deck: { hx: number; hz: number; top: number };
    roof: { hx: number; hz: number; ridgeY: number; eaveY: number };
  };
  mac: { position: Vec3; rotY: number };
  lamps: { pendant: Vec3; desk: Vec3 };
  clear: ClearZone[];
}

export const LAYOUT = data as unknown as Layout;

const { center, rotY, roof } = LAYOUT.pavilion;
const cos = Math.cos(rotY);
const sin = Math.sin(rotY);

/** 월드 (x, z) -> 정자 로컬 (x, z). 정자는 y축으로 rotY 돌아 있다 */
export function toPavilion(x: number, z: number): Vec2 {
  const dx = x - center[0];
  const dz = z - center[1];
  return [dx * cos - dz * sin, dx * sin + dz * cos];
}

function rectDistance(lx: number, lz: number, hx: number, hz: number) {
  const qx = Math.abs(lx) - hx;
  const qz = Math.abs(lz) - hz;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
  return outside + Math.min(Math.max(qx, qz), 0);
}

/**
 * 잔디를 비우는 자리(데크, 계단, 디딤돌, 소품)까지의 거리. 안쪽이면 음수.
 * 잔디는 0보다 작으면 심지 않고, 가까우면 낮게 깎는다.
 */
export function clearDistance(x: number, z: number) {
  let d = Infinity;
  for (const c of LAYOUT.clear) {
    if (c.type === "circle") {
      d = Math.min(d, Math.hypot(x - c.center[0], z - c.center[1]) - c.r);
    } else {
      const dx = x - c.center[0];
      const dz = z - c.center[1];
      const cs = Math.cos(c.rotY);
      const sn = Math.sin(c.rotY);
      d = Math.min(d, rectDistance(dx * cs - dz * sn, dx * sn + dz * cs, c.hx, c.hz));
    }
  }
  return d;
}

/** 정자 지붕 밑인가 (margin만큼 넓게 본다) */
export function underRoof(x: number, z: number, margin = 0) {
  const [lx, lz] = toPavilion(x, z);
  return Math.abs(lx) < roof.hx + margin && Math.abs(lz) < roof.hz + margin;
}

/** (x, y, z)가 지붕 겉면보다 아래이고 지붕 범위 안인가. 빗방울이 지붕에 닿았는지 볼 때 쓴다 */
export function belowRoof(x: number, y: number, z: number) {
  const [lx, lz] = toPavilion(x, z);
  if (Math.abs(lx) > roof.hx || Math.abs(lz) > roof.hz) return false;
  const top = roof.ridgeY - ((roof.ridgeY - roof.eaveY) * Math.abs(lx)) / roof.hx;
  return y < top;
}
