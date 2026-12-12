import test from "node:test";
import assert from "node:assert/strict";
import { blocks,blockAt,commands,dimension,entities,finishBuild,particles,playerAt,players,properties,reset,snapshots,system,tasks,terrain,world } from "./mock-server.mjs";
import { answers } from "./mock-ui.mjs";
import { deployment,interact,debug } from "../behavior_pack/scripts/runtime/menus.js";
import { facilities,load,save } from "../behavior_pack/scripts/runtime/store.js";
import { configureDesign,generator } from "../behavior_pack/scripts/runtime/design.js";
import { tickSystems,repair } from "../behavior_pack/scripts/runtime/operations.js";
import { tickDoors,tickLasers } from "../behavior_pack/scripts/runtime/security.js";
import { access,powered } from "../behavior_pack/scripts/runtime/world.js";
import { planBunker } from "../behavior_pack/scripts/generation/planner.js";
import { build,pause } from "../behavior_pack/scripts/runtime/generation.js";
import { prepareSnapshot,rollback } from "../behavior_pack/scripts/runtime/terrain.js";
const ns="secretfacilities:",at=(x,y,z)=>blockAt(x,y,z).typeId;
const run=()=>{for(const work of [...tasks.values()])work();};
function setup(){
  reset();facilities.clear();answers.length=0;
  const p=playerAt({x:13,y:81,z:-10});players.push(p);return p;
}
function simple(p){
  const f=planBunker({x:0,y:80,z:0},3,12,false,"demo",{kind:"rock_face"});
  f.owner=p.id;f.power={isolated:false,reserve:120,fault:false};f.ground="minecraft:stone";
  configureDesign(f,"standard",true);
  return f;
}
async function deploy(p,selection=0){
  answers.push({selection},{formValues:[0,true,0,"123",true,false,false]},{selection:1});
  await deployment(p);const f=[...facilities.values()][0];
  assert.ok(f.snapshot);const tiles=f.snapshot.tiles;
  finishBuild();assert.equal(f.phase,"ready");assert.equal(snapshots.size,0);
  // All written blocks must have been covered, even remote exit margins and surface decoration.
  for(const k of blocks.keys()){
    const [x,y,z]=k.split(",").map(Number);
    if(!tiles.some(({min:a,max:b})=>x>=a.x&&x<=b.x&&y>=a.y&&y<=b.y&&z>=a.z&&z<=b.z))assert.fail("Unprotected "+k);
  }
  return f;
}
test("preview cancels without touching the world",async()=>{
  const p=setup();
  answers.push({selection:0},{formValues:[0,false,6,"15",true,true,true]},{selection:0});
  await deployment(p);
  assert.ok(particles.filter(q=>q.id===ns+"site_marker").length>100);
  assert.equal(blocks.size+snapshots.size+facilities.size+tasks.size,0);
  assert.equal(commands.filter(c=>c.startsWith("tickingarea remove")).length,2);
});
test("paused deployment restores the original site across a reload, preserving unrelated blocks",async()=>{
  const p=setup(),f=simple(p);prepareSnapshot(f);
  blocks.set("13,80,13",{typeId:"minecraft:diamond_block"});blocks.set("100,80,100",{typeId:"minecraft:gold_block"});
  const original=[...blocks];build(f,p);
  while(f.snapshot.captured<f.snapshot.tiles.length)run();
  assert.deepEqual([...blocks],original);
  for(let i=0;i<110;i++)run();
  assert.ok(blocks.size>10000);pause(f);run();
  assert.equal(f.phase,"failed");assert.equal(tasks.size,0);
  facilities.clear();load();const restored=facilities.get(f.id);
  await assert.rejects(rollback(restored,{...p,id:"other"}),/owner/);
  answers.push({selection:4},{selection:1});await deployment(p);
  assert.deepEqual(new Map(blocks),new Map(original));
  assert.equal(snapshots.size+entities.length+facilities.size,0);
  load();assert.equal(facilities.size,0);
});
test("an interrupted restoration can retry but cannot resume construction",async()=>{
  const p=setup(),f=simple(p);prepareSnapshot(f);build(f,p);
  while(f.buildStep<2)run();pause(f);run();
  const place=world.structureManager.place;
  world.structureManager.place=()=>{throw Error("unloaded");};
  try{await assert.rejects(rollback(f,p),/unloaded/);}finally{world.structureManager.place=place;}
  facilities.clear();load();const restored=facilities.get(f.id);
  assert.throws(()=>build(restored,p),/resume/);
  await rollback(restored,p);assert.equal(blocks.size,0);
});
test("ocean stations require water and have two dock ladders, dry lobby and sealed rear exit",async()=>{
  const p=setup();answers.push({selection:3},{formValues:[0,true,0,"12"]});
  await assert.rejects(deployment(p),/ocean/);
  terrain.height=()=>55;terrain.water=()=>80;
  const f=await deploy(p,3);assert.equal(f.design,"ocean");
  for(const [x,z] of [[13,-3],[12,34]]){
    for(let y=69;y<=81;y++)assert.equal(at(x,y,z),"minecraft:ladder");
    assert.equal(at(x+1,69,z),"minecraft:air");assert.equal(at(x+1,81,z),ns+"steel_plate");
  }
  assert.equal(at(13,69,13),"minecraft:air");assert.equal(at(13,69,36),ns+"security_glass");
  assert.equal(at(13,78,13),"minecraft:water");
});
test("summit ladder reaches the lookout and a seed creates repeatable linked suites",async()=>{
  const p=setup(),f=await deploy(p,4);
  assert.equal(f.design,"alpine");assert.equal(at(10,103,12),"minecraft:ladder");
  assert.equal(at(10,104,12),"minecraft:air");assert.equal(at(6,105,12),ns+"security_glass");
  const copy=planBunker(f.origin,3,123,true);configureDesign(copy,"alpine",true);
  assert.deepEqual(copy.links,f.links);assert.ok(f.links.length>=3);
  for(const {x,y,z} of f.links)for(let i=-4;i<=5;i++)assert.equal(at(x+i,y,z),"minecraft:air");
});
test("research station connects its west annex and specialist rooms",async()=>{
  const f=await deploy(setup(),5);
  assert.equal(f.modules.filter(m=>m.floor===2&&m.role==="laboratory").length,2);
  for(let x=5;x<=10;x++)assert.equal(at(x,81,13),"minecraft:air");
  assert.equal(at(0,82,9),ns+"blast_resistant_glass");
});
test("estate construction, lift gate motion and landing",async()=>{
  const p=setup(),f=await deploy(p,1);
  assert.equal(f.type,"estate");
  const [src,dst]=f.floors;p.location={...src.destination};
  const timeout=system.runTimeout;let closed=false;
  system.runTimeout=(work,n)=>{
    for(let i=0;i<n;i++)tickDoors();
    closed ||= dimension.getBlock({x:13,y:81,z:f.origin.z+11}).permutation.getState(ns+"open")===false;
    return timeout(work,n);
  };
  try{answers.push({selection:1});await interact(p,src.panel);}finally{system.runTimeout=timeout;}
  assert.ok(closed);assert.deepEqual(p.location,dst.destination);
  for(let i=0;i<30;i++)tickDoors();
  assert.ok(f.doors.filter(d=>d.id.startsWith("lift_")).every(d=>d.open));
});
test("owner permissions persist, override cards and prevent scanner bypass",async()=>{
  const p=setup(),f=simple(p);f.phase="ready";facilities.set(f.id,f);f.privateAccess=true;
  const other={...p,id:"guest",name:"Visitor"};players.push(other);
  p.location=f.consoles[0].pos;other.location=p.location;
  assert.equal(access(other,f),0);assert.equal(access(p,f),5);
  await assert.rejects(debug(other),/owner/);
  for(const level of [3,0]){
    answers.push({selection:6},{selection:1},{selection:level});await interact(p,p.location);
    assert.equal(access(other,f),level);
  }
  f.privateAccess=false;save(f);facilities.clear();load();assert.equal(access(other,facilities.get(f.id)),0);
});
test("blackout stops grids, repairs restore service and protected blocks survive",async()=>{
  const p=setup(),f=simple(p);build(f,p);finishBuild();
  const g=generator(f),k=[g.x,g.y,g.z].join(",");
  blocks.set(k,{typeId:"minecraft:air"});
  for(let i=0;i<119;i++)tickSystems();assert.ok(powered(f));
  tickSystems();assert.equal(powered(f),false);
  const a=f.lasers[0].a;p.location={...a};f.members=[{id:"guest",name:"G",level:0}];p.id="guest";
  tickLasers();assert.equal(f.state,"NORMAL");
  p.id=f.owner;blocks.set(k,{typeId:"minecraft:diamond_block"});assert.equal(repair(p,f),0);
  blocks.set(k,{typeId:"minecraft:air"});assert.equal(repair(p,f),1);
  tickSystems();assert.equal(f.power.reserve,3);assert.ok(powered(f));
});
test("live view resets after access is revoked mid-session",async()=>{
  const p=setup(),f=simple(p);f.phase="ready";facilities.set(f.id,f);
  p.location=f.consoles[0].pos;const props=new Map(),calls=[];
  p.getDynamicProperty=k=>props.get(k);p.setDynamicProperty=(k,v)=>props.set(k,v);
  p.camera={setCamera(id){calls.push(id);f.owner="another";f.privateAccess=true;},clear(){calls.push("clear");}};
  answers.push({selection:4},{selection:0});await assert.rejects(interact(p,p.location),/keycard/);
  assert.deepEqual(calls,["minecraft:free","clear"]);assert.ok(!props.get(ns+"viewing"));
});
