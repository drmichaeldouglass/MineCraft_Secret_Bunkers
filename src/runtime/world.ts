import { BlockPermutation, BlockVolume, GameMode, MolangVariableMap, system, world, type Dimension, type Player } from "@minecraft/server";
import { clearance } from "../core/rules.js";
import { distance, inside, NS, type Facility, type Vec } from "../core/types.js";
import { facilities } from "./store.js";
export const dim = (f: Facility): Dimension => world.getDimension(f.dimension);
export function getClearance(player: Player): number {
  const c=player.getComponent("minecraft:inventory")?.container,items:string[]=[];
  if(c)for(let i=0;i<c.size;i++){const item=c.getItem(i);if(item)items.push(item.typeId);}
  return clearance(items,player.getGameMode()===GameMode.Creative);
}
export function findFacility(player: Player): Facility | undefined {
  return [...facilities.values()].find(f => f.dimension===player.dimension.id && inside(player.location,f.bounds,6));
}
export function nearby(f: Facility): boolean {
  return world.getAllPlayers().some(p => p.dimension.id===f.dimension && inside(p.location,f.bounds,48));
}
export function loaded(d:Dimension,p:Vec): boolean {try{return d.getBlock(p)!==undefined;}catch{return false;}}
export function set(d:Dimension,p:Vec,id:string,states?:Record<string,boolean|number|string>):void {
  const b=d.getBlock(p);if(!b)throw Error(`Chunk not loaded at ${p.x}, ${p.z}`);
  b.setPermutation(BlockPermutation.resolve(id.includes(":")?id:NS+id,states));
}
export function fill(d:Dimension,a:Vec,b:Vec,id:string,states?:Record<string,boolean|number|string>):void {
  d.fillBlocks(new BlockVolume(a,b),BlockPermutation.resolve(id.includes(":")?id:NS+id,states));
}
export function sound(f:Facility,id:string,pos:Vec=f.origin,volume=0.5):void {
  for(const p of world.getAllPlayers())if(p.dimension.id===f.dimension && inside(p.location,f.bounds,20)) {
    try{p.playSound(NS+id,{location:distance(p.location,pos)<24?pos:p.location,volume});}catch{/* Player left. */}
  }
}
export function tell(player:Player,message:string):void {player.sendMessage(`§b[Secret Facilities]§r ${message}`);}
export function report(error:unknown,player?:Player):void {
  console.warn(`[Secret Facilities] ${error}`);
  if(player?.isValid)tell(player,`§c${String(error).replace(/^Error: /,"")}`);
}
export const delay=(ticks:number):Promise<void> => new Promise(resolve=>system.runTimeout(resolve,ticks));
export function shake(player:Player,seconds:number,intensity:number):void {
  try{player.runCommand(`camerashake add @s ${intensity.toFixed(2)} ${seconds.toFixed(2)} positional`);}catch{/* Commands unavailable. */}
}
export function fade(player:Player,inTime:number,hold:number,outTime:number):void {
  try{player.camera.fade({fadeColor:{red:0,green:0,blue:0},fadeTime:{fadeInTime:inTime,holdTime:hold,fadeOutTime:outTime}});}catch{/* Camera unavailable. */}
}
export function lineClear(d:Dimension,a:Vec,b:Vec):boolean {
  const length=distance(a,b);
  if(length<0.05)return true;
  try{return !d.getBlockFromRay(a,{x:(b.x-a.x)/length,y:(b.y-a.y)/length,z:(b.z-a.z)/length},
    {maxDistance:length,includeLiquidBlocks:false,includePassableBlocks:false});}catch{return false;}
}
/** A tripwire beam: one emitter draws a thin, glowing red line from emitter to receiver. */
export function tripwire(d:Dimension,a:Vec,b:Vec):void {
  const span={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},vars=new MolangVariableMap();
  vars.setVector3("variable.span",span);vars.setFloat("variable.length",Math.hypot(span.x,span.y,span.z));
  try{d.spawnParticle(NS+"laser_beam",a,vars);}catch{/* Unloaded. */}
}
/** A turret shot: one emitter draws the whole beam as a dense, glowing, full-bright core and halo
 *  from muzzle to target, instead of a dotted trail of separate particles. */
export function turretBeam(d:Dimension,a:Vec,b:Vec):void {
  const span={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},vars=new MolangVariableMap();
  vars.setVector3("variable.span",span);vars.setFloat("variable.length",Math.hypot(span.x,span.y,span.z));
  try{d.spawnParticle(NS+"turret_beam",a,vars);d.spawnParticle(NS+"laser_impact",b);}catch{/* Unloaded. */}
}

/** Owner and named permissions override cards. Explicit revocation survives a switch back to public access. */
export function access(player:Player,f:Facility):number {
  if(!f.owner)return getClearance(player);
  if(player.id===f.owner)return 5;
  const entry=f.members?.find(m=>m.id===player.id);
  if(entry)return entry.level;
  return f.privateAccess?0:getClearance(player);
}
export function powered(f:Facility):boolean {
  return !f.power||(!f.power.isolated&&!f.power.fault)||f.power.reserve>0;
}
