declare module 'three' {
  const THREE: any;
  export = THREE;
}
declare module 'three/addons/*' {
  export const GLTFLoader: any;
  const _default: any;
  export default _default;
}
declare module './textures.js' {
  export const VF_TEST_UNLOCK_ALL_SKINS: boolean;
  export const WEAPON_SKINS: any[];
  export const NANO_BANANA_TEXTURES: Record<string, string>;
}
declare module './optics.js' {
  export const WEAPON_DEFAULT_OPTICS: string[];
  export function getOpticMeta(id: string): any;
}
