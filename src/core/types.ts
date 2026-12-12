export type Vec = { x: number; y: number; z: number };
export type SecurityState = "NORMAL" | "ALERT" | "LOCKDOWN" | "SELF_DESTRUCT" | "DESTROYED";
export type DefenceMode = "OFFLINE" | "STANDBY" | "ACTIVE" | "ALERT_ONLY" | "LOCKDOWN_ONLY";
export interface Bounds { min: Vec; max: Vec }
export interface Door {
  id: string; min: Vec; max: Vec; clearance: number; open: boolean;
  kind: "blast" | "security" | "shutter"; readers: Vec[];
}
export interface Floor { name: string; y: number; clearance: number; destination: Vec; panel: Vec }
export interface Laser { a: Vec; b: Vec; response: "ALERT" | "LOCKDOWN" }
export interface Turret { id: string; pos: Vec; zone: string; enabled: boolean; damaged: boolean }
/** A placed template. Bunker modules name a template in bunker/; others give their folder and their size. */
export interface Module { template: string; pos: Vec; floor: number; role: string; size?: Vec }
export type FacilityType = "bunker" | "estate";
/** Surface structures a secret tunnel can come up in. rock_face is the door dug into the back of
 *  the bunker's own mountain; the others stand on their own at a remote site. */
export type ExitKind = "rock_face" | "utility_shed" | "forest_cabin" | "well" | "hidden_hatch" | "mine_headframe";
export type Heading = "south" | "east" | "west";
/** One carved section of tunnel: a rock lining around an open interior. */
export interface Passage { lining: Bounds; interior: Bounds }
export interface Exit {
  kind: ExitKind; heading?: Heading;
  /** Top of the escape ladder: its column, and y is the surface level the exit stands on. */
  ladder: Vec;
  /** Ladder facing_direction, away from the wall it hangs on. */
  facing: number;
  /** Natural surface block the exit site is levelled with. */
  ground: string;
  passages: Passage[];
  /** Ceiling lamps along the tunnel. */
  lamps: Vec[];
}
export type Design = "standard" | "ocean" | "alpine" | "research";
export interface Facility {
  design?: Design;
  links?: Vec[];
  sea?: number;
  owner?: string;
  members?: {id:string;name:string;level:number}[];
  privateAccess?: boolean;
  power?: {isolated:boolean;reserve:number;fault:boolean};
  ambience?: boolean;
  snapshot?: {tiles:Bounds[];captured:number;restoring?:boolean};

  schema: 1; id: string; type: FacilityType; dimension: string; seed: number;
  origin: Vec; bounds: Bounds; state: SecurityState; phase: "building" | "ready" | "failed";
  buildStep: number; doors: Door[]; floors: Floor[]; lasers: Laser[];
  lights: Vec[]; turrets: Turret[]; modules: Module[];
  zones: Record<string, DefenceMode>; lasersEnabled: boolean;
  consoles: { pos: Vec; kind: "security" | "defence" | "destruct"; zone: string }[];
  countdown?: number; destructionStep?: number;
  /** Demolition charges: vanilla TNT sealed in the rock just outside the walls. Absent for older facilities. */
  charges?: Vec[];
  /** Natural surface block the site is levelled with. Absent for facilities built before levelling. */
  ground?: string;
  /** The secret escape tunnel's exit. Absent for facilities built with the original hut behind the mountain. */
  exit?: Exit;
  /** Blocks still to change to bring a facility built by an earlier version up to date, set as their
   *  chunks load. A change with 'only' is made only if that block is still there. */
  retrofit?: { pos: Vec; block: string; only?: string }[];
  /** Armour stands in the bunker's armoury and the suits dealt to them. Absent for estates and for
   *  bunkers built before the armoury. */
  armoury?: { pos: Vec; yaw: number; material: "gold" | "diamond" | "netherite"; trim: number }[];
}
export const NS = "secretfacilities:";
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const distance = (a: Vec, b: Vec): number => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z);
export const key = (v: Vec): string => `${v.x},${v.y},${v.z}`;
export const inside = (v: Vec, b: Bounds, margin = 0): boolean =>
  v.x >= b.min.x-margin && v.x <= b.max.x+margin &&
  v.y >= b.min.y-margin && v.y <= b.max.y+margin &&
  v.z >= b.min.z-margin && v.z <= b.max.z+margin;
export const intersects = (a: Bounds, b: Bounds, gap = 0): boolean =>
  a.min.x <= b.max.x+gap && a.max.x+gap >= b.min.x &&
  a.min.y <= b.max.y+gap && a.max.y+gap >= b.min.y &&
  a.min.z <= b.max.z+gap && a.max.z+gap >= b.min.z;
