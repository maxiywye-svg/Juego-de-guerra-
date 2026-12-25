import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { WeaponMeshRig } from './types.js';

// ============================================================================
// VANGUARD FIELD V7.2 — Blender 4.0 GLB Weapon Rig Loader (TypeScript)
// Maps material slots onto live PBR WeaponSystem mats so Nano Banana skins work.
// ============================================================================

const _loader = new GLTFLoader();
const _rigCache = new Map<number, any>();
const _loadingMap = new Map<number, Promise<any | null>>();

function _resolveSlotMaterial(name: string, liveMats: Record<string, any>): any {
  const n = (name || '').toLowerCase();
  if (n.includes('polymer')) return liveMats.polymer || liveMats.olive;
  if (n.includes('gunmetal')) return liveMats.gunmetal || liveMats.bolt;
  if (n.includes('darkmetal') || n.includes('dark_metal')) return liveMats.darkMetal || liveMats.steelDark;
  if (n.includes('rubber')) return liveMats.rubber || liveMats.grip;
  if (n.includes('brass')) return liveMats.brass;
  if (n.includes('accent')) return liveMats.accent;
  if (n.includes('emissive')) return liveMats.emissive || liveMats.fiberRed;
  if (n.includes('receiver')) return liveMats.receiver || liveMats.steel;
  return liveMats.receiver || liveMats.steel;
}

export function loadBlenderWeaponRig(idx: number, liveMats: Record<string, any>): Promise<WeaponMeshRig | null> {
  const safeIdx = Math.max(0, Math.min(8, Math.floor(idx)));

  const buildFromProto = (proto: any): WeaponMeshRig => {
    const clone = proto.clone(true);
    let mag: any = null;
    let bolt: any = null;
    let pump: any = null;
    let opticMount: any = null;
    let muzzlePos: any = null;
    let ejectPos: any = null;
    let handL: any = null;
    let handR: any = null;

    clone.traverse((obj: any) => {
      const n = obj.name || '';
      if (obj.isMesh) {
        const matName = (obj.material && obj.material.name) ? obj.material.name : n;
        const targetMat = _resolveSlotMaterial(matName, liveMats);
        if (targetMat) obj.material = targetMat;
        obj.castShadow = false;
        obj.receiveShadow = false;
        if (n.startsWith('part_mag')) mag = obj;
        else if (n.startsWith('part_bolt')) bolt = obj;
        else if (n.startsWith('part_pump')) pump = obj;
      } else {
        if (n.startsWith('part_mag') && !mag) mag = obj;
        else if (n.startsWith('part_bolt') && !bolt) bolt = obj;
        else if (n.startsWith('part_pump') && !pump) pump = obj;
        else if (n === 'mount_optic') opticMount = obj;
        else if (n === 'loc_muzzle') muzzlePos = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
        else if (n === 'loc_eject') ejectPos = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
        else if (n === 'loc_hand_l') handL = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
        else if (n === 'loc_hand_r') handR = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
      }
    });

    if (!opticMount) {
      opticMount = new THREE.Group();
      opticMount.name = 'mount_optic';
      opticMount.position.set(0, 0.068, 0.02);
      clone.add(opticMount);
    }

    return { root: clone, mag, bolt, pump, opticMount, muzzlePos, ejectPos, handL, handR };
  };

  if (_rigCache.has(safeIdx)) {
    return Promise.resolve(buildFromProto(_rigCache.get(safeIdx)));
  }

  if (_loadingMap.has(safeIdx)) {
    return _loadingMap.get(safeIdx)!.then((proto) => (proto ? buildFromProto(proto) : null));
  }

  const url = `./assets/weapons/weapon_${safeIdx}.glb`;
  const p = new Promise<any | null>((resolve) => {
    _loader.load(
      url,
      (gltf: any) => {
        const sceneRoot = gltf && gltf.scene ? gltf.scene : null;
        if (sceneRoot) _rigCache.set(safeIdx, sceneRoot);
        resolve(sceneRoot);
      },
      undefined,
      () => resolve(null)
    );
  });
  _loadingMap.set(safeIdx, p);
  return p.then((proto) => (proto ? buildFromProto(proto) : null));
}
