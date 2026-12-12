import { BlockPermutation, BlockVolume, GameMode, MolangVariableMap, system, world } from "@minecraft/server";
import { clearance } from "../core/rules.js";
import { distance, inside, NS } from "../core/types.js";
import { facilities } from "./store.js";
export const dim = (f) => world.getDimension(f.dimension);
export function getClearance(player) {
    const c = player.getComponent("minecraft:inventory")?.container, items = [];
    if (c)
        for (let i = 0; i < c.size; i++) {
            const item = c.getItem(i);
            if (item)
                items.push(item.typeId);
        }
    return clearance(items, player.getGameMode() === GameMode.Creative);
}
export function findFacility(player) {
    return [...facilities.values()].find(f => f.dimension === player.dimension.id && inside(player.location, f.bounds, 6));
}
export function nearby(f) {
    return world.getAllPlayers().some(p => p.dimension.id === f.dimension && inside(p.location, f.bounds, 48));
}
export function loaded(d, p) { try {
    return d.getBlock(p) !== undefined;
}
catch {
    return false;
} }
export function set(d, p, id, states) {
    const b = d.getBlock(p);
    if (!b)
        throw Error(`Chunk not loaded at ${p.x}, ${p.z}`);
    b.setPermutation(BlockPermutation.resolve(id.includes(":") ? id : NS + id, states));
}
export function fill(d, a, b, id, states) {
    d.fillBlocks(new BlockVolume(a, b), BlockPermutation.resolve(id.includes(":") ? id : NS + id, states));
}
export function sound(f, id, pos = f.origin, volume = 0.5) {
    for (const p of world.getAllPlayers())
        if (p.dimension.id === f.dimension && inside(p.location, f.bounds, 20)) {
            try {
                p.playSound(NS + id, { location: distance(p.location, pos) < 24 ? pos : p.location, volume });
            }
            catch { /* Player left. */ }
        }
}
export function tell(player, message) { player.sendMessage(`§b[Secret Facilities]§r ${message}`); }
export function report(error, player) {
    console.warn(`[Secret Facilities] ${error}`);
    if (player?.isValid)
        tell(player, `§c${String(error).replace(/^Error: /, "")}`);
}
export const delay = (ticks) => new Promise(resolve => system.runTimeout(resolve, ticks));
export function shake(player, seconds, intensity) {
    try {
        player.runCommand(`camerashake add @s ${intensity.toFixed(2)} ${seconds.toFixed(2)} positional`);
    }
    catch { /* Commands unavailable. */ }
}
export function fade(player, inTime, hold, outTime) {
    try {
        player.camera.fade({ fadeColor: { red: 0, green: 0, blue: 0 }, fadeTime: { fadeInTime: inTime, holdTime: hold, fadeOutTime: outTime } });
    }
    catch { /* Camera unavailable. */ }
}
export function lineClear(d, a, b) {
    const length = distance(a, b);
    if (length < 0.05)
        return true;
    try {
        return !d.getBlockFromRay(a, { x: (b.x - a.x) / length, y: (b.y - a.y) / length, z: (b.z - a.z) / length }, { maxDistance: length, includeLiquidBlocks: false, includePassableBlocks: false });
    }
    catch {
        return false;
    }
}
/** A tripwire beam: one emitter draws a thin, glowing red line from emitter to receiver. */
export function tripwire(d, a, b) {
    const span = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, vars = new MolangVariableMap();
    vars.setVector3("variable.span", span);
    vars.setFloat("variable.length", Math.hypot(span.x, span.y, span.z));
    try {
        d.spawnParticle(NS + "laser_beam", a, vars);
    }
    catch { /* Unloaded. */ }
}
/** A turret shot: one emitter draws the whole beam as a dense, glowing, full-bright core and halo
 *  from muzzle to target, instead of a dotted trail of separate particles. */
export function turretBeam(d, a, b) {
    const span = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, vars = new MolangVariableMap();
    vars.setVector3("variable.span", span);
    vars.setFloat("variable.length", Math.hypot(span.x, span.y, span.z));
    try {
        d.spawnParticle(NS + "turret_beam", a, vars);
        d.spawnParticle(NS + "laser_impact", b);
    }
    catch { /* Unloaded. */ }
}
/** Owner and named permissions override cards. Explicit revocation survives a switch back to public access. */
export function access(player, f) {
    if (!f.owner)
        return getClearance(player);
    if (player.id === f.owner)
        return 5;
    const entry = f.members?.find(m => m.id === player.id);
    if (entry)
        return entry.level;
    return f.privateAccess ? 0 : getClearance(player);
}
export function powered(f) {
    return !f.power || (!f.power.isolated && !f.power.fault) || f.power.reserve > 0;
}
