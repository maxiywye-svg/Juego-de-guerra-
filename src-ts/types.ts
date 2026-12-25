export interface SolidBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  isRamp?: boolean;
  isRoof?: boolean;
}

export interface ClampRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface BodyProxy {
  position: Vec3Like;
  velocity?: Vec3Like;
  previousPosition?: Vec3Like;
}

export interface WasmPhysicsExports {
  memory: WebAssembly.Memory;
  get_box_buf_ptr: () => number;
  get_out_buf_ptr: () => number;
  get_max_boxes: () => number;
  set_box_count: (n: number) => void;
  resolve_solid_collisions: (
    px: number,
    py: number,
    pz: number,
    vx: number,
    vz: number,
    radius: number,
    halfHeight: number,
    stepHeight: number,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    useBounds: number
  ) => number;
  ray_solid_boxes_dist: (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number
  ) => number;
  ray_walk_width_clear: (
    ox: number,
    gy: number,
    oz: number,
    tx: number,
    tz: number,
    shoulderHalf: number
  ) => number;
}

export interface GameSettings {
  readonly graphics: string;
  readonly fov: number;
  readonly volume: number;
  readonly sound: boolean;
  readonly showFps: boolean;
  readonly invertY: boolean;
  readonly aimAssist: string;
  readonly autoFps: boolean;
  readonly crosshair: string;
  readonly sensitivity: number;
  readonly adsFire: boolean;
}

export interface WeaponMeshRig {
  root: any;
  mag: any | null;
  bolt: any | null;
  pump: any | null;
  opticMount: any | null;
  muzzlePos: Vec3Like | null;
  ejectPos: Vec3Like | null;
  handL: Vec3Like | null;
  handR: Vec3Like | null;
}
