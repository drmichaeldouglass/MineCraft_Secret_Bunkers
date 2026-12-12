import { GameMode, system, world } from "@minecraft/server";
import { add, inside, NS } from "../core/types.js";
import { standTag } from "../generation/armoury.js";
import { dim, loaded, tell } from "./world.js";
import { save, unregister } from "./store.js";
/** Save only work volumes. Overlap is safe because all tiles precede the first block write. */
export function prepareSnapshot(f) {
    const tiles = [], o = f.origin;
    function box(a, b) {
        if (a.y < -64 || b.y > 319)
            throw Error("Choose a site farther from the world height limit.");
        for (let x = a.x; x <= b.x; x += 24)
            for (let z = a.z; z <= b.z; z += 24)
                for (let y = a.y; y <= b.y; y += 32)
                    tiles.push({ min: { x, y, z }, max: { x: Math.min(x + 23, b.x), y: Math.min(y + 31, b.y), z: Math.min(z + 23, b.z) } });
    }
    const estate = f.type === "estate";
    const p = (x, y, z) => add(o, { x, y, z });
    box(estate ? p(-26, -12, -32) : p(-12, -12, -12), estate ? p(52, 26, 52) : p(38, Math.max(29, (f.sea ?? o.y) - o.y + 5), 42));
    box(p(-2, f.bounds.min.y - o.y, -2), p(28, -1, 28));
    const exit = f.exit;
    if (exit && exit.kind !== "rock_face") {
        for (const part of exit.passages)
            box(add(part.lining.min, { x: -1, y: -1, z: -1 }), add(part.lining.max, { x: 1, y: 1, z: 1 }));
        const l = exit.ladder;
        box({ x: l.x - 4, y: Math.min(l.y - 12, o.y - 9), z: l.z - 4 }, add(l, { x: 4, y: 12, z: 4 }));
    }
    for (const b of tiles)
        for (const axis of ["x", "y", "z"]) {
            f.bounds.min[axis] = Math.min(f.bounds.min[axis], b.min[axis]);
            f.bounds.max[axis] = Math.max(f.bounds.max[axis], b.max[axis]);
        }
    f.snapshot = { tiles, captured: 0 };
}
const tileName = (f, i) => NS + "undo_" + f.id + "_" + i;
function requireLoaded(f, b) {
    for (let x = b.min.x; x <= b.max.x + 15; x += 16)
        for (let z = b.min.z; z <= b.max.z + 15; z += 16)
            if (!loaded(dim(f), { x: Math.min(x, b.max.x), y: b.min.y, z: Math.min(z, b.max.z) }))
                throw Error("Site unloaded. Move closer and retry.");
}
export function capture(f) {
    const s = f.snapshot;
    if (!s || s.captured === s.tiles.length)
        return false;
    const tile = s.tiles[s.captured], id = tileName(f, s.captured);
    requireLoaded(f, tile);
    // World persistence is the default for createFromWorld. Never duplicate living entities.
    if (!world.structureManager.get(id))
        world.structureManager.createFromWorld(id, dim(f), tile.min, tile.max, { includeEntities: false, includeBlocks: true });
    s.captured++;
    if (s.captured === s.tiles.length)
        save(f);
    return true;
}
export function discardSnapshot(f) {
    if (!f.snapshot)
        return;
    for (let i = 0; i < f.snapshot.tiles.length; i++) {
        const id = tileName(f, i);
        try {
            if (world.structureManager.get(id))
                world.structureManager.delete(id);
        }
        catch (error) {
            console.warn("Snapshot cleanup " + id + ": " + error);
        }
    }
    delete f.snapshot;
}
function emptySite(f) {
    if (world.getAllPlayers().some(p => p.dimension.id === f.dimension && inside(p.location, f.bounds, 1)))
        throw Error("Move everyone clear of the reserved volume before restoring.");
}
export async function rollback(f, p) {
    const s = f.snapshot;
    if (!s || f.phase !== "failed" || !p.isValid || p.id !== f.owner || p.getGameMode() !== GameMode.Creative || p.dimension.id !== f.dimension)
        throw Error("Only the Creative owner can restore an unfinished site.");
    if (s.captured === s.tiles.length) {
        for (const [i, b] of s.tiles.entries()) {
            requireLoaded(f, b);
            if (!world.structureManager.get(tileName(f, i)))
                throw Error("Missing backup tile. Restoration stopped.");
        }
        // The owner starts inside the site. Move them clear in Creative before replacing blocks.
        if (inside(p.location, f.bounds, 1)) {
            // Move horizontally clear so a player who is not flying cannot fall back into the next tile.
            const x = f.origin.x + 13, z = f.bounds.min.z - 4;
            const ground = dim(f).getTopmostBlock({ x, z });
            if (!ground || ground.location.y > 317 || !p.tryTeleport({ x: x + 0.5, y: ground.location.y + 1, z: z + 0.5 }, { checkForBlocks: true }))
                throw Error("Stand just outside the reserved footprint before restoring.");
        }
        emptySite(f);
        s.restoring = true;
        save(f);
        for (const [i, b] of s.tiles.entries()) {
            emptySite(f);
            requireLoaded(f, b);
            world.structureManager.place(tileName(f, i), dim(f), b.min, { includeEntities: false });
            await new Promise(resolve => system.runTimeout(resolve, 1));
        }
        const tags = [...f.turrets.map(t => "sf:" + f.id + ":" + t.id), ...(f.armoury ?? []).map((_, i) => standTag(f.id, i))];
        for (const tag of tags)
            for (const entity of dim(f).getEntities({ tags: [tag] }))
                entity.remove();
    }
    unregister(f);
    discardSnapshot(f);
    if (p.isValid)
        tell(p, "Construction cancelled. Original terrain restored.");
}
