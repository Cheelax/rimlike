import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

const weights = [1,3,5];
const file = name => new URL(name,import.meta.url);
function parse(path) {
  const [header,...rows] = readFileSync(path,"utf8").trim().split(/\r?\n/);
  const keys=header.split(",");
  return rows.map(line=>{
    const values=line.split(",");
    assert.equal(values.length,keys.length);
    return Object.fromEntries(keys.map((k,i)=>[k,values[i]]));
  });
}
const sum = a => a.reduce((x,y)=>x+y,0);
const mean = a => sum(a)/a.length;
const count = (a,fn) => a.filter(fn).length;
function metrics(row,weight,n) {
  const ids=row.pages.split("-").slice(0,n).map(Number);
  const points=row.checkpoints.split("-").slice(0,n).map(p=>p.split(":").map(Number));
  const [tick,,raids,fires,down,deaths,crises,alive,food10,wood,stone,value]=points.at(-1);
  const state=n ? {raids,fires,down,deaths,crises,alive,food10,wood,stone,value}
    : Object.fromEntries(["raids","fires","down","deaths","crises","alive","food10","wood","stone","value"].map(k=>[k,+row[k]]));
  const draws=ids.filter(id=>[3,6,28,29,30].includes(id)||(id>=9 && id<=19));
  const sequels=ids.filter(id=>[1,2,4,5,7,8].includes(id));
  const returns=sum(points.map(p=>p[1]));
  const samples=row.samples.split("-").slice(0,n ? Math.floor(tick/600)+1 : 192).map(s=>s.split(":").map(Number));
  assert.equal(points.length,ids.length);
  assert.equal(samples.length,n ? Math.floor(tick/600)+1 : 192);
  assert.equal(ids.length,draws.length+sequels.length+count(ids,id=>[0,20,21].includes(id)));
  assert(!ids.some((id,i)=>id!==21 && ids.slice(Math.max(0,i-5),i).includes(id)));
  return {biome:row.biome,seed:+row.seed,weight,mode:n?"pages":"duree",ticks:n?tick+1:115200,
    pages:ids.length,distinct:new Set(ids).size,draws:draws.length,duplicates:draws.length-new Set(draws).size,
    sequels:sequels.length,repeated:sequels.length-new Set(sequels).size,offers:count(ids,id=>id===21)-returns,returns,
    ...state,observations:samples.length,storedSum:sum(samples.map(s=>s[0])),freeSum:sum(samples.map(s=>s[1])),
    hungry:count(samples,s=>s[2]>0),empty:count(samples,s=>s[1]===0),ids:ids.join("-")};
}

if(process.argv.includes("--import")) {
  assert(process.argv.includes("--croiser"), "Importer aussi les six rejeux croisés");
  const sets=weights.map(w=>parse("target/poids/parties"+w+".csv"));
  for(const rows of sets) assert.equal(rows.length,192);
  for(const [w,name] of [[1,"avant"],[5,"apres"]]){
    for(const old of parse(file("../"+name+".csv")).filter(r=>r.k==="1")){
      const r=sets[weights.indexOf(w)].find(x=>x.biome===old.biome && x.seed===old.seed);
      for(const field of Object.keys(old)) {
        if(field==="ms" || (w===1 && field==="hash")) continue;
        const normalize=v=>field==="checkpoints"?v.split("-").map(p=>p.split(":").slice(0,-1).join(":")):v;
        assert.deepEqual(normalize(r[field]),normalize(old[field]));
      }
    }
  }
  const collected=[];
  sets[0].forEach((row,i)=>{
    const triple=sets.map(rows=>rows[i]);
    assert(triple.every(r=>r.biome===row.biome && r.seed===row.seed && r.k==="1" && r.days==="8"));
    for(const n of [undefined,Math.min(...triple.map(r=>+r.opened))])
      triple.forEach((r,j)=>collected.push(metrics(r,weights[j],n)));
  });
  writeFileSync(file("parties.csv"),[Object.keys(collected[0]),...collected.map(Object.values)].map(r=>r.join(",")).join("\n")+"\n");
  const codes=[...weights,15,51];
  {
    const swaps=[];
    for(const code of [15,51]){
      for(const row of parse("target/poids/parties"+code+".csv")){
        const idx=+row.seed-1;
        const orig=sets[0][idx].pages.split("-");
        const other=sets[2][idx].pages.split("-");
        const first=orig.findIndex((id,i)=>id!==other[i]);
        assert(first>=0);
        const pages=row.pages.split("-");
        assert.deepEqual(pages.slice(0,first),orig.slice(0,first));
        assert.equal(pages[first],code===15 ? other[first] : orig[first]);
        swaps.push([code,row.seed,first+1,pages[first],row.alive,row.deaths,row.food10,row.pages,row.hash]);
      }
    }
    writeFileSync(file("croisements.csv"),["code,seed,first,id,alive,deaths,food10,pages,hash",...swaps.map(s=>s.join(","))].join("\n")+"\n");
  }
  const trace=["code,seed,type,tick,kind,arg,stored,free,all,hostiles,fire,down,hungry,hp,hunger,blood,bleed,job,faction,attacker,damage,source,line,severity"];
  for(const w of codes){
    const events=readFileSync("target/poids/trace"+w+".csv","utf8").trim().split(/\r?\n/).map(l=>l.split(","));
    let fatalities=0;
    events.forEach(([seed,type,...p],i)=>{
      const row=Array(24).fill("");
      Object.assign(row,[w,seed,type]);
      if(type==="event") {
        assert.equal(p.length,15);
        row.splice(3,15,...p);
        if(!["ColonistDied","ColonistDowned","ColonistRescued","ColonistTended"].includes(p[1])) row.fill("",13,18);
      } else if(type==="hit") {
        [row[3],row[5],row[18],row[19],row[20]]=p;
      } else if(type==="fatal") {
        [row[5],row[21],row[22],row[15],row[23]]=p;
        const death=events.slice(i+1).find(e=>e[0]===seed && e[3]==="ColonistDied" && e[4]===p[0]);
        assert(death);
        row[3]=death[2];
        fatalities++;
      } else {
        assert.equal(type,"swap");
        row[3]=p[0];
      }
      trace.push(row.join(","));
    });
    assert.equal(fatalities,count(events,e=>e[3]==="ColonistDied"));
  }
  writeFileSync(file("traces.csv"),trace.join("\n")+"\n");
}

const data=parse(file("parties.csv")).map(row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,["biome","mode","ids"].includes(k)?v:+v])));
assert.equal(data.length,1152);
const traces=parse(file("traces.csv"));
const swaps=parse(file("croisements.csv"));
assert.equal(swaps.length,6);
for(const code of [1,3,5,15,51]) for(const seed of [10,19,31]){
  const trial=code<10
    ? data.find(r=>r.biome==="Desert" && r.seed===seed && r.weight===code && r.mode==="duree")
    : swaps.find(r=>+r.seed===seed && +r.code===code);
  const events=traces.filter(e=>+e.code===code && +e.seed===seed);
  assert.equal(count(events,e=>e.type==="fatal"),+trial.deaths);
  assert.equal(count(events,e=>e.kind==="ColonistDied"),+trial.deaths);
  assert.equal(events.filter(e=>e.kind==="StoryOpened").map(e=>e.arg).join("-"),trial.ids??trial.pages);
}
const tables=[[],[],[]];
for(const [group,biome,start,size] of [["D32","Desert",1,32],["F32","TemperateForest",1,32],["D128","Desert",33,128]]) {
  for(const mode of ["duree","pages"]){
    const select=w=>data.filter(r=>r.mode===mode && r.biome===biome && r.seed>=start && r.seed<start+size && r.weight===w);
    const ref=select(1);
    for(const w of weights){
      const rows=select(w);
      assert.deepEqual(rows.map(r=>r.seed),Array.from({length:size},(_,i)=>start+i));
      if(mode==="pages") assert.deepEqual(rows.map(r=>r.pages),ref.map(r=>r.pages));
      const total=k=>sum(rows.map(r=>r[k]));
      const avg=k=>(total(k)/size).toFixed(2);
      const ratio=(k,factor=1)=>(factor*mean(rows.map(r=>r[k]/r.observations))).toFixed(2);
      const signs=xs=>[-1,0,1].map(s=>count(xs,x=>Math.sign(x)===s)).join("/");
      const delta=k=>rows.map((r,i)=>r[k]-ref[i][k]);
      const label=[group,mode==="pages"?"pages":"8 j",w];
      tables[0].push([...label,avg("distinct"),signs(delta("distinct")),total("duplicates")+"/"+total("draws"),
        total("sequels")+"/"+total("repeated"),total("offers")+"/"+total("returns"),total("pages"),(14400*total("pages")/total("ticks")).toFixed(2)]);
      tables[1].push([...label,avg("food10"),avg("wood"),avg("stone"),avg("value"),[total("raids"),total("fires"),total("crises"),total("down")].join("/"),
        [total("alive"),total("deaths"),count(rows,r=>!r.alive)].join("/"),ratio("storedSum"),ratio("freeSum"),ratio("empty",100),ratio("hungry",100)]);
      if(w>1 && mode==="duree"){
        const d=delta("food10").sort((a,b)=>a-b);
        const trim=Math.floor(size/10);
        tables[2].push([group,w,signs(d),mean(d).toFixed(2),mean(d.slice(size/2-1,size/2+1)),mean(d.slice(trim,-trim)).toFixed(2),
          d.slice(0,3).join("/"),mean(d.slice(3)).toFixed(2),signs(delta("storedSum")),signs(delta("deaths"))]);
      }
    }
  }
}
function table(header,rows) {
  console.log([header,header.map(()=>"---"),...rows].map(row=>"| "+row.join(" | ")+" |").join("\n")+"\n");
}
table(["Lot","Fin","×","Variété","−/=/+","Doublons/tirages","Suites/répétées","Offres/retours","Pages","Pages/j"],tables[0]);
table(["Lot","Fin","×","Vivres","Bois","Pierre","Valeur","R/F/C/T","V/D/P","Rangés","Libres","Vide %","Faim %"],tables[1]);
table(["Lot","×","Vivres −/=/+","Δ moyen","Médiane","Δ tronqué","3 pires Δ","Δ sans ces 3","Rangés −/=/+","Décès −/=/+"],tables[2]);
