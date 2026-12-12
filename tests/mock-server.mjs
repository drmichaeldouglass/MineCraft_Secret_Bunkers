import fs from "node:fs";
const catalog=JSON.parse(fs.readFileSync(new URL("../tools/generated/template_voxels.json",import.meta.url),"utf8"));
const templates=new Map(catalog.map(t=>[`secretfacilities:${t.folder}/${t.name}`,t]));
const xyz=p=>`${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
export const blocks=new Map(),properties=new Map(),players=[],entities=[],tasks=new Map(),explosions=[],particles=[],sounds=[],commands=[];
// Terrain profile the site survey reads. Flat by default; tests override it to model slopes,
// standing water (the water surface y, or undefined for a dry column), the surface block, and
// trees: a four-block trunk under a leaf crown.
export const terrain={height:()=>80,water:()=>undefined,top:()=>"minecraft:grass_block",tree:()=>false};
const surface=(x,z)=>terrain.height(x,z);
/** The untouched world: the surface block on stone up to the terrain height, then any tree or water, then air. */
const natural=(x,y,z)=>{const h=surface(x,z),w=terrain.water(x,z),tree=terrain.tree(x,z);
  return {typeId:y<h?"minecraft:stone":y===h?terrain.top(x,z):tree&&y<=h+4?"minecraft:oak_log":tree&&y===h+5?"minecraft:oak_leaves":
    w!==undefined&&y<=w?"minecraft:water":"minecraft:air",states:{}};};
export const blockAt=(x,y,z)=>blocks.get(xyz({x,y,z}))??natural(x,y,z);
let serial=0;
export const GameMode={Creative:"Creative",Survival:"Survival",Spectator:"Spectator"};
export const EntityDamageCause={entityAttack:"entityAttack",entityExplosion:"entityExplosion"};
export class ItemStack{constructor(typeId){this.typeId=typeId;}}
export class BlockVolume{constructor(a,b){this.a=a;this.b=b;}}
export class MolangVariableMap{constructor(){this.values={};}setFloat(k,v){this.values[k]=v;}setVector3(k,v){this.values[k]={...v};}}
export class BlockPermutation{static resolve(typeId,states={}){return {typeId,states};}}
export const dimension={
  id:"minecraft:overworld",
  getBlock(p){
    const loc={x:Math.floor(p.x),y:Math.floor(p.y),z:Math.floor(p.z)},entry=blockAt(loc.x,loc.y,loc.z);
    return {location:loc,typeId:entry.typeId,isAir:entry.typeId==="minecraft:air",isLiquid:entry.typeId==="minecraft:water",
      permutation:{getState(name){return entry.states?.[name];},getAllStates(){return {...entry.states};}},
      setPermutation(value){blocks.set(xyz(p),value);}};
  },
  fillBlocks(volume,block,options){
    const permutation=typeof block==="string"?{typeId:block,states:{}}:block,only=options?.blockFilter?.includeTypes;
    for(let x=volume.a.x;x<=volume.b.x;x++)for(let y=volume.a.y;y<=volume.b.y;y++)for(let z=volume.a.z;z<=volume.b.z;z++)
      if(!only||only.includes(blockAt(x,y,z).typeId))blocks.set(xyz({x,y,z}),permutation);
  },
  getTopmostBlock({x,z}){const h=surface(x,z),w=terrain.water(x,z);
    if(terrain.tree(x,z))return this.getBlock({x,y:h+5,z});
    return w!==undefined&&w>h?{location:{x,y:w,z},typeId:"minecraft:water",isAir:false,isLiquid:true}:{location:{x,y:h,z},typeId:terrain.top(x,z),isAir:false,isLiquid:false};},
  getEntities(options={}){return entities.filter(e=>(!options.type||e.typeId===options.type)&&(!options.tags||options.tags.every(t=>e.tags.includes(t)))&&(!options.maxDistance||Math.hypot(e.location.x-options.location.x,e.location.y-options.location.y,e.location.z-options.location.z)<=options.maxDistance));},
  spawnEntity(typeId,location,options){const e={id:`e${serial++}`,typeId,location,dimension:this,tags:[],isValid:true,props:new Map(),properties:new Map(),spawnEvent:options?.spawnEvent,
    addTag(tag){this.tags.push(tag);},getDynamicProperty(k){return this.props.get(k);},setDynamicProperty(k,v){this.props.set(k,v);},
    getComponent(){return undefined;},setRotation(v){this.rotation=v;},applyDamage(value,options){this.damage=(this.damage??0)+value;this.hits=[...(this.hits??[]),options];},
    teleport(location,options){this.location={...location};if(options?.rotation)this.rotation=options.rotation;},
    getProperty(k){return this.properties.get(k);},setProperty(k,v){this.properties.set(k,v);},
    remove(){this.isValid=false;entities.splice(entities.indexOf(this),1);}};entities.push(e);return e;},
  spawnParticle(id,location,vars){particles.push({id,location,vars:vars?.values});},playSound(id,location,options){sounds.push({id,location,options});},spawnItem(){},getBlockFromRay(){return undefined;},
  createExplosion(location,radius,options){explosions.push({location,radius,options});return true;},
  runCommand(command){commands.push(command);return {successCount:1};},
};
const signal={subscribe(){}};
export const snapshots=new Map();
export const world={getDynamicPropertyIds(){return [...properties.keys()];},getDimension(){return dimension;},getAllPlayers(){return players;},getEntity(id){return entities.find(e=>e.id===id);},
  getDynamicProperty(k){return properties.get(k);},setDynamicProperty(k,v){properties.set(k,v);},
  afterEvents:{entityDie:signal,entityLoad:signal,worldLoad:signal},
  structureManager:{
    createFromWorld(id,d,a,b,options){
      if(options.includeEntities!==false||snapshots.has(id))throw Error("Invalid snapshot");
      const values=new Map();
      for(let x=a.x;x<=b.x;x++)for(let y=a.y;y<=b.y;y++)for(let z=a.z;z<=b.z;z++){
        const k=[x,y,z].join(",");values.set(k,blocks.get(k));
      }
      snapshots.set(id,{a,values});
    },
    get(id){return snapshots.get(id);},delete(id){return snapshots.delete(id);},
    place(id,d,pos){
    if(snapshots.has(id)){
      const {a,values}=snapshots.get(id);if(xyz(a)!==xyz(pos))throw Error("Wrong restore location");
      for(const [k,v] of values)if(v===undefined)blocks.delete(k);else blocks.set(k,v);
      return;
    }
    const t=templates.get(id);if(!t)throw Error(`Unknown template ${id}`);let i=0;
    for(let x=0;x<t.size[0];x++)for(let y=0;y<t.size[1];y++)for(let z=0;z<t.size[2];z++){
      // -1 is a structure void: the block already in the world stays.
      const index=t.indices[i++];if(index<0)continue;
      const [typeId,states]=t.palette[index];blocks.set(xyz({x:pos.x+x,y:pos.y+y,z:pos.z+z}),{typeId,states});
    }
  }},
};
export const system={currentTick:0,runInterval(work){const id=serial++;tasks.set(id,work);return id;},clearRun(id){tasks.delete(id);},
  runTimeout(work){queueMicrotask(work);return serial++;},run(work){work();},beforeEvents:{startup:signal},afterEvents:{scriptEventReceive:signal}};
export function playerAt(location){return {id:"player1",typeId:"minecraft:player",isValid:true,location,dimension,
  getGameMode(){return GameMode.Creative;},sendMessage(){},playSound(){},onScreenDisplay:{setActionBar(){}},
  tryTeleport(target){this.location={...target};return true;},runCommand(){return {successCount:1};},
  camera:{fade(){}},
  getComponent(){return {container:{size:1,getItem(){return {typeId:"secretfacilities:keycard_master"};}}};}};}
export function finishBuild(){for(let i=0;i<1500&&tasks.size;i++){for(const work of [...tasks.values()])work();system.currentTick+=2;}if(tasks.size)throw Error("Build did not finish");}
export function reset(){snapshots.clear();blocks.clear();properties.clear();players.length=0;entities.length=0;tasks.clear();explosions.length=0;particles.length=0;sounds.length=0;commands.length=0;system.currentTick=0;terrain.height=()=>80;terrain.water=()=>undefined;terrain.top=()=>"minecraft:grass_block";terrain.tree=()=>false;}
