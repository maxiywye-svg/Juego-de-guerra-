import { VF_TEST_UNLOCK_ALL_SKINS, WEAPON_SKINS } from './textures.js';
import { WEAPON_DEFAULT_OPTICS, getOpticMeta } from './optics.js';
import { VF_ARMORY_KEY, vfEl } from './utils.js';
export class ArmoryManager {
    game;
    coins;
    equippedSkin;
    equippedGrenade;
    grenadeSkin;
    unlockedSkins;
    equippedOptics;
    constructor(game) {
        this.game = game;
        this.coins = 200;
        this.equippedSkin = 'default';
        this.equippedGrenade = 'frag';
        this.grenadeSkin = 'default';
        this.unlockedSkins = new Set(['default']);
        this.equippedOptics = (typeof WEAPON_DEFAULT_OPTICS !== 'undefined') ? WEAPON_DEFAULT_OPTICS.slice() : [];
        this._load();
        if (typeof WEAPON_SKINS !== 'undefined') {
            for (const s of WEAPON_SKINS) {
                if (s && (s.id === 'default' || s.testFree === true || (typeof VF_TEST_UNLOCK_ALL_SKINS !== 'undefined' && VF_TEST_UNLOCK_ALL_SKINS))) {
                    this.unlockedSkins.add(s.id);
                }
            }
        }
    }
    _load() {
        try {
            const raw = localStorage.getItem(VF_ARMORY_KEY);
            if (!raw)
                return;
            const d = JSON.parse(raw);
            if (d && typeof d === 'object') {
                if (Number.isFinite(d.coins) && d.coins >= 0)
                    this.coins = Math.floor(d.coins);
                if (typeof d.equippedSkin === 'string' && d.equippedSkin)
                    this.equippedSkin = d.equippedSkin;
                if (d.equippedGrenade === 'frag' || d.equippedGrenade === 'smoke' || d.equippedGrenade === 'molotov') {
                    this.equippedGrenade = d.equippedGrenade;
                }
                if (d.grenadeSkin === 'default' || d.grenadeSkin === 'navidad') {
                    this.grenadeSkin = d.grenadeSkin;
                }
                if (Array.isArray(d.unlockedSkins)) {
                    for (const id of d.unlockedSkins) {
                        if (typeof id === 'string')
                            this.unlockedSkins.add(id);
                    }
                }
                if (Array.isArray(d.equippedOptics) && d.equippedOptics.length >= 9) {
                    this.equippedOptics = d.equippedOptics.map((id, i) => (typeof id === 'string' && id)
                        ? id
                        : ((typeof WEAPON_DEFAULT_OPTICS !== 'undefined' && WEAPON_DEFAULT_OPTICS[i]) || 'exps3'));
                }
            }
        }
        catch { /* ignore */ }
    }
    _save() {
        try {
            localStorage.setItem(VF_ARMORY_KEY, JSON.stringify({
                coins: this.coins,
                equippedSkin: this.equippedSkin,
                equippedGrenade: this.equippedGrenade,
                grenadeSkin: this.grenadeSkin,
                unlockedSkins: Array.from(this.unlockedSkins),
                equippedOptics: this.equippedOptics
            }));
        }
        catch { /* ignore */ }
    }
    equipGrenade(type) {
        const safe = (type === 'smoke' || type === 'molotov') ? type : 'frag';
        this.equippedGrenade = safe;
        this._save();
        this.syncUI();
        if (this.game && this.game.ui && this.game.ui._syncGrenadeSelectors) {
            this.game.ui._syncGrenadeSelectors();
        }
        return safe;
    }
    equipGrenadeSkin(skinId) {
        const safe = skinId === 'navidad' ? 'navidad' : 'default';
        this.grenadeSkin = safe;
        this._save();
        this.syncUI();
        if (this.game && this.game.ui && this.game.ui._syncGrenadeSelectors) {
            this.game.ui._syncGrenadeSelectors();
        }
        return safe;
    }
    getOpticId(weaponIdx) {
        return this.equippedOptics[weaponIdx] || (typeof WEAPON_DEFAULT_OPTICS !== 'undefined' ? WEAPON_DEFAULT_OPTICS[weaponIdx] : 'exps3');
    }
    equipOptic(weaponIdx, opticId) {
        const safeIdx = Math.max(0, Math.min(8, Math.floor(Number(weaponIdx) || 0)));
        const meta = (typeof getOpticMeta === 'function') ? getOpticMeta(opticId) : { id: opticId, name: opticId };
        this.equippedOptics[safeIdx] = meta.id;
        this._save();
        if (this.game && this.game.weapons && typeof this.game.weapons.setWeaponOptic === 'function') {
            this.game.weapons.setWeaponOptic(safeIdx, meta.id);
        }
        return meta;
    }
    getCatalog() {
        return (typeof WEAPON_SKINS !== 'undefined') ? WEAPON_SKINS : [];
    }
    getSkinMeta(id) {
        const cat = this.getCatalog();
        return cat.find((s) => s.id === id) || cat[0] || { id: 'default', name: 'Estándar Militar', price: 0, texKey: null };
    }
    getSkinIndex() {
        const cat = this.getCatalog();
        const idx = cat.findIndex((s) => s.id === this.equippedSkin);
        return idx >= 0 ? idx : 0;
    }
    isUnlocked(id) {
        if (id === 'default')
            return true;
        const meta = this.getSkinMeta(id);
        if (meta && meta.testFree === true)
            return true;
        if (typeof VF_TEST_UNLOCK_ALL_SKINS !== 'undefined' && VF_TEST_UNLOCK_ALL_SKINS)
            return true;
        return this.unlockedSkins.has(id);
    }
    addCoins(amount) {
        const n = Math.max(0, Math.floor(Number(amount) || 0));
        if (!n)
            return this.coins;
        this.coins += n;
        this._save();
        this.syncUI();
        return this.coins;
    }
    buySkin(id) {
        const skin = this.getSkinMeta(id);
        if (!skin || this.isUnlocked(skin.id))
            return true;
        if (this.coins < skin.price)
            return false;
        this.coins -= skin.price;
        this.unlockedSkins.add(skin.id);
        this._save();
        this.syncUI();
        return true;
    }
    equipSkin(id) {
        const skin = this.getSkinMeta(id);
        if (!skin)
            return false;
        if (!this.isUnlocked(skin.id)) {
            if (!this.buySkin(skin.id))
                return false;
        }
        this.equippedSkin = skin.id;
        this._save();
        if (this.game && this.game.weapons && typeof this.game.weapons.applySkin === 'function') {
            this.game.weapons.applySkin(skin.id);
        }
        this.syncUI();
        const sk = vfEl('skins-screen');
        if (sk && !sk.hidden && this.game && this.game.ui && this.game.ui._renderArmorySkins) {
            this.game.ui._renderArmorySkins();
        }
        return true;
    }
    syncUI() {
        const setTxt = (id, v) => {
            const el = vfEl(id);
            if (el)
                el.textContent = String(v);
        };
        setTxt('menu-coins-val', this.coins);
        setTxt('armory-coins-val', this.coins);
        setTxt('hud-coins-val', this.coins);
        const chip = vfEl('menu-skin-chip');
        if (chip)
            chip.textContent = 'SKIN: ' + this.getSkinMeta(this.equippedSkin).name;
        const gType = vfEl('hud-grenade-type');
        if (gType) {
            gType.textContent = this.equippedGrenade === 'smoke'
                ? 'HUMO'
                : (this.equippedGrenade === 'molotov' ? 'MOLOTOV' : (this.grenadeSkin === 'navidad' ? 'FRAG NAV' : 'FRAG'));
        }
        const gBtn = vfEl('btn-touch-grenade');
        if (gBtn) {
            gBtn.classList.toggle('is-smoke', this.equippedGrenade === 'smoke');
            gBtn.classList.toggle('is-molotov', this.equippedGrenade === 'molotov');
            gBtn.classList.toggle('is-xmas', this.equippedGrenade === 'frag' && this.grenadeSkin === 'navidad');
        }
    }
}
