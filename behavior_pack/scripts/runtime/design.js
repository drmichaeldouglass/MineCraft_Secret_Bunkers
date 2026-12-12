import { random } from "../core/rules.js";
import { add } from "../core/types.js";
import { dim, fill, set } from "./world.js";
export const names = { standard: "Command bunker", ocean: "Pelagic station", alpine: "Summit complex", research: "Hidden laboratory" };
export function oceanSite(player) {
    const d = player.dimension, x = Math.floor(player.location.x) - 13, z = Math.floor(player.location.z) + 10;
    const top = d.getTopmostBlock({ x: x + 13, z });
    if (top?.typeId !== "minecraft:water")
        throw Error("Deploy over open ocean water.");
    const sea = top.location.y;
    for (const dx of [5, 13, 20, 29])
        for (const dz of [-5, 4, 12, 19, 34]) {
            const b = d.getBlock({ x: x + dx, y: sea - 11, z: z + dz });
            if (!b?.isLiquid || b.typeId !== "minecraft:water")
                throw Error("Choose an open ocean at least 12 blocks deep across the site.");
        }
    return { origin: { x, y: sea - 12, z }, ground: "minecraft:stone", cut: 0, fill: 0 };
}
export function configureDesign(f, design, expanded) {
    f.design = design;
    if (design === "ocean")
        f.sea = f.origin.y + 12;
    if (design !== "standard")
        f.floors[0].name = names[design] + " • Lobby";
    if (design === "research") {
        for (const [i, role] of ["laboratory", "medical", "laboratory", "farm"].entries()) {
            const m = f.modules.find(m => m.floor === 2 && m.pos.x === f.origin.x + (i % 2) * 18 && m.pos.z === f.origin.z + (i < 2 ? 0 : 18));
            m.role = role;
            m.template = role + (i < 2 ? "_north" : "_south");
        }
        f.floors[2].name = "B2 • Experimental sciences";
    }
    if (expanded) {
        const rng = random(f.seed ^ 0x7182);
        // Join adjacent rooms on the same clearance deck. Use the near aisle, away from the central furniture.
        f.links = [];
        for (const deck of f.floors.slice(1)) {
            const south = rng() < 0.5;
            for (const rear of rng() < 0.5 ? [south] : [south, !south])
                f.links.push({ x: f.origin.x + (rng() < 0.5 ? 8 : 17), y: deck.y + 1, z: f.origin.z + (rear ? 19 : 7) });
        }
    }
    for (const [i, floor] of f.floors.entries()) {
        const min = { x: f.origin.x + 12, y: floor.y + 1, z: f.origin.z + 11 };
        f.doors.push({ id: "lift_" + i, kind: "security", min, max: add(min, { x: 2, y: 2, z: 0 }), open: true, clearance: 0, readers: [] });
    }
}
export const generator = (f) => add(f.origin, { x: 10, y: -7, z: 9 });
export function additions(f) {
    if (!f.design)
        return [];
    const d = dim(f), p = (x, y, z) => add(f.origin, { x, y, z });
    const box = (a, b, id) => fill(d, p(a[0], a[1], a[2]), p(b[0], b[1], b[2]), id);
    const ops = [() => set(d, generator(f), "generator_panel")];
    for (const v of f.links ?? [])
        ops.push(() => {
            const offset = (x, y) => add(v, { x, y, z: 0 });
            fill(d, offset(-4, 0), offset(5, 2), "minecraft:air");
            fill(d, offset(-4, -1), offset(5, -1), "concrete_warning_stripe");
            fill(d, offset(0, 3), offset(1, 3), "industrial_light");
            // Open the shared partition into a double-width suite, retaining the far wall and outer piers.
            const dz = v.z - f.origin.z === 7 ? -1 : 1;
            const left = add(v, { x: 0, y: 0, z: dz * 5 }), right = add(v, { x: 1, y: 3, z: dz });
            fill(d, { ...left, z: Math.min(left.z, right.z) }, { ...right, z: Math.max(left.z, right.z) }, "minecraft:air");
            fill(d, add(left, { x: 0, y: 4, z: 0 }), add(left, { x: 1, y: 4, z: 0 }), "steel_plate");
        });
    if (f.design === "ocean") {
        // Pressure shell is installed before the dry modules. Two separate ladder trunks reach daylight.
        ops.push(() => {
            box([5, 2, 7], [6, 5, 14], "blast_resistant_glass");
            box([28, 2, 5], [29, 4, 14], "blast_resistant_glass");
            box([13, 1, 36], [14, 2, 36], "security_glass");
            for (const [x, z] of [[13, -3], [12, 34]]) {
                box([x - 1, 1, z - 1], [x + 1, 13, z + 1], "blast_resistant_glass");
                box([x - 2, 13, z - 2], [x + 2, 13, z + 2], "steel_plate");
                box([x, 1, z], [x, 13, z], "minecraft:air");
                fill(d, p(x, 1, z), p(x, 13, z), "minecraft:ladder", { facing_direction: 5 });
                box([x + 1, 1, z], [x + 1, 3, z], "minecraft:air");
                set(d, p(x - 2, 14, z), "floodlight");
            }
        });
    }
    if (f.design === "alpine") {
        // A lookout above the generated peak, reached from the west side of the entrance lobby.
        ops.push(() => {
            box([6, 23, 8], [16, 28, 18], "steel_plate");
            box([6, 24, 8], [16, 27, 18], "security_glass");
            box([7, 24, 9], [15, 27, 17], "minecraft:air");
            box([6, 29, 8], [16, 29, 18], "minecraft:snow");
            for (const x of [7, 15])
                for (const z of [9, 17])
                    set(d, p(x, 24, z), "industrial_light");
            box([9, 1, 12], [9, 24, 12], "steel_wall");
            box([10, 1, 12], [10, 24, 12], "minecraft:air");
            fill(d, p(10, 1, 12), p(10, 23, 12), "minecraft:ladder", { facing_direction: 5 });
            box([12, 24, 10], [14, 24, 10], "control_cabinet");
            box([12, 25, 10], [14, 25, 10], "facility_status_display");
        });
    }
    if (f.design === "research")
        ops.push(() => {
            // Disguised clean room in the rock west of the lobby.
            box([-2, 0, 7], [6, 6, 17], "light_reinforced_concrete");
            box([-1, 1, 8], [5, 5, 16], "minecraft:air");
            box([5, 1, 12], [10, 3, 14], "minecraft:air");
            for (const x of [0, 3])
                for (const z of [9, 15]) {
                    set(d, p(x, 1, z), "minecraft:sea_lantern");
                    box([x, 2, z], [x, 4, z], "blast_resistant_glass");
                    set(d, p(x, 5, z), "pipe_junction");
                }
            box([-1, 1, 11], [-1, 1, 13], "control_cabinet");
            box([-1, 2, 11], [-1, 3, 13], "facility_status_display");
            set(d, p(2, 1, 12), "minecraft:brewing_stand");
            set(d, p(2, 1, 13), "minecraft:crafting_table");
        });
    return ops;
}
