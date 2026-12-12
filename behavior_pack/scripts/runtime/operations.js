import { GameMode, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { add, distance, inside, NS } from "../core/types.js";
import { generator } from "./design.js";
import { facilities, mark, save } from "./store.js";
import { access, delay, dim, loaded, nearby, powered, report, set, tell } from "./world.js";
const battery = 120;
export function powerLabel(f) {
    const p = f.power;
    return !p ? "Legacy supply" : (p.fault ? "Generator damaged" : p.isolated ? "Generator isolated" : "Mains online") +
        " • " + (powered(f) ? p.reserve + "s reserve" : "BLACKOUT");
}
export async function permissions(player, f, verify) {
    if (f.owner !== player.id)
        throw Error("Only the owner can change permissions.");
    const entries = new Map((f.members ?? []).map(m => [m.id, m]));
    for (const p of world.getAllPlayers())
        if (p.id !== f.owner && !entries.has(p.id))
            entries.set(p.id, { id: p.id, name: p.name, level: -1 });
    const list = [...entries.values()];
    const form = new ActionFormData().title("FACILITY ACCESS").body("Named access overrides cards. Revoking a player also blocks their cards. Emergency evacuation remains available.")
        .button(f.privateAccess ? "Allow unlisted players with cards" : "Restrict access to named players");
    for (const m of list)
        form.button(m.name + " • " + (m.level < 0 ? "cards" : m.level === 0 ? "revoked" : "level " + m.level));
    const answer = await form.show(player);
    if (answer.canceled || answer.selection === undefined)
        return;
    verify();
    if (answer.selection === 0)
        f.privateAccess = !f.privateAccess;
    else {
        const m = list[answer.selection - 1];
        if (!m)
            return;
        const grant = await new ActionFormData().title(m.name).body("Command access includes self-destruct. Only the owner can manage membership.")
            .button("Revoke access").button("1 • Green").button("2 • Blue").button("3 • Red").button("4 • Command").button("Remove override").show(player);
        if (grant.canceled || grant.selection === undefined)
            return;
        verify();
        const next = (f.members ?? []).filter(a => a.id !== m.id);
        if (grant.selection < 5)
            next.push({ ...m, level: grant.selection });
        if (next.length > 64)
            throw Error("Remove an existing override first (64 maximum).");
        f.members = next;
    }
    mark(f);
    save(f);
    tell(player, "Access settings saved.");
}
const cameraKey = NS + "viewing";
export function resetCamera(p) {
    if (p.getDynamicProperty(cameraKey)) {
        p.camera.clear();
        p.setDynamicProperty(cameraKey, undefined);
    }
}
export async function cameras(p, f, verify) {
    const estate = f.type === "estate";
    const views = [{ name: estate ? "Gate" : "Portal", location: add(f.origin, { x: 13.5, y: 4.5, z: estate ? -33.5 : f.design === "ocean" ? -1.5 : -5.5 }) },
        ...f.floors.map(l => ({ name: l.name, location: add(l.destination, { x: -2.2, y: 3.5, z: 2.2 }) }))];
    const form = new ActionFormData().title("LIVE CAMERAS").body("8 second live view. Your character stays at the console. Walk away to disconnect.");
    for (const view of views)
        form.button(view.name);
    const answer = await form.show(p);
    if (answer.canceled || answer.selection === undefined)
        return;
    verify();
    const view = views[answer.selection];
    if (!view)
        return;
    const start = { ...p.location };
    if (!powered(f) || !loaded(dim(f), view.location))
        throw Error("Camera offline or outside loaded chunks.");
    const facingLocation = answer.selection === 0 ? add(view.location, { x: 0, y: -2, z: 5 }) : f.floors[answer.selection - 1].destination;
    p.setDynamicProperty(cameraKey, true);
    try {
        p.camera.setCamera("minecraft:free", { location: view.location, facingLocation });
        for (let i = 0; i < 32; i++) {
            await delay(5);
            verify();
            if (!powered(f) || distance(start, p.location) > 1.5)
                break;
            p.onScreenDisplay.setActionBar("§bLIVE • " + view.name + " • " + Math.ceil((32 - i) / 4) + "s");
        }
    }
    finally {
        if (p.isValid)
            resetCamera(p);
    }
}
function consume(p) {
    if (p.getGameMode() === GameMode.Creative)
        return;
    const c = p.getComponent("minecraft:inventory")?.container;
    if (c)
        for (let i = 0; i < c.size; i++) {
            const item = c.getItem(i);
            if (item?.typeId !== "minecraft:redstone")
                continue;
            if (item.amount > 1) {
                item.amount--;
                c.setItem(i, item);
            }
            else
                c.setItem(i, undefined);
            return;
        }
    throw Error("Bring one redstone dust for the repair.");
}
function devices(f) {
    return [[generator(f), "generator_panel"], ...f.lights.map(v => [v, "emergency_light"]),
        ...f.floors.map(l => [l.panel, "elevator_panel"]),
        ...f.doors.flatMap(d => d.readers.map(v => [v, "keycard_reader"])),
        ...f.consoles.map(c => [c.pos, c.kind === "security" ? "security_console" : c.kind === "defence" ? "turret_control_console" : "self_destruct_console"])];
}
export function repair(p, f) {
    if (f.phase !== "ready" || f.state === "DESTROYED" || f.state === "SELF_DESTRUCT" || access(p, f) < 4)
        throw Error("Maintenance unavailable.");
    const d = dim(f);
    let count = 0;
    for (const [v, id] of devices(f)) {
        if (!loaded(d, v) || !d.getBlock(v)?.isAir)
            continue;
        if (world.getAllPlayers().some(q => q.dimension.id === f.dimension && Math.abs(q.location.x - v.x - 0.5) < 0.85 && Math.abs(q.location.z - v.z - 0.5) < 0.85 && q.location.y < v.y + 1 && q.location.y > v.y - 2))
            continue;
        if (!count)
            consume(p);
        set(d, v, id);
        count++;
    }
    if (f.power && loaded(d, generator(f)))
        f.power.fault = d.getBlock(generator(f))?.typeId !== NS + "generator_panel";
    mark(f);
    save(f);
    return count;
}
export async function maintenance(p, f, verify) {
    if (!f.power)
        return;
    const answer = await new ActionFormData().title("POWER & MAINTENANCE")
        .body(powerLabel(f) + "\nB1 generator panel beside the north passage. Backup lasts 120 seconds. A blackout stops lifts, cameras, grids and automated defences. Doors retain manual power.\nRepair missing panels, readers, consoles and alarm lamps in loaded chunks for one redstone dust. Occupied blocks are skipped.")
        .button(f.power.isolated ? "Reconnect mains" : "Isolate mains").button("Repair missing equipment").button(f.ambience === false ? "Enable ambience" : "Mute ambience").show(p);
    if (answer.canceled)
        return;
    verify();
    if (answer.selection === 1) {
        tell(p, "Repaired " + repair(p, f) + " blocks.");
        return;
    }
    if (answer.selection === 0)
        f.power.isolated = !f.power.isolated;
    if (answer.selection === 2)
        f.ambience = f.ambience === false;
    mark(f);
    save(f);
    tell(p, powerLabel(f));
}
let seconds = 0;
export function tickSystems() {
    seconds = (seconds + 1) % 180;
    for (const f of facilities.values()) {
        if (!f.power || f.phase !== "ready" || f.state === "DESTROYED" || !nearby(f))
            continue;
        try {
            const d = dim(f), g = generator(f), power = f.power, old = powerLabel(f);
            if (loaded(d, g))
                power.fault = d.getBlock(g)?.typeId !== NS + "generator_panel";
            const backup = power.fault || power.isolated;
            power.reserve = Math.min(battery, Math.max(0, power.reserve + (backup ? -1 : 3)));
            if (old !== powerLabel(f))
                mark(f);
            for (const p of world.getAllPlayers()) {
                if (p.dimension.id !== f.dimension || !inside(p.location, f.bounds))
                    continue;
                if (old !== powerLabel(f) && (power.reserve === 119 || power.reserve === 30 || !power.reserve || power.reserve === battery))
                    tell(p, powerLabel(f));
                if (f.ambience === false || f.state !== "NORMAL" || p.location.y > f.origin.y + 7 || !powered(f))
                    continue;
                if (seconds % 5 === 0)
                    p.playSound(NS + (distance(g, p.location) < 14 && !backup ? "machinery" : "ventilation"), { volume: 0.25 });
                if (seconds % 90 === 0)
                    p.onScreenDisplay.setActionBar(backup ? "§6Backup power • " + power.reserve + "s" : "§bFacility PA • " + (seconds % 180 ? "Keep lift entrances clear" : "Emergency exit on B1"));
            }
        }
        catch (error) {
            report(error);
        }
    }
}
