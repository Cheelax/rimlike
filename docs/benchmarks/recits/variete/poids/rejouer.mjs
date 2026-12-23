// Instrumentation dans l'archive de travail uniquement, jamais dans le moteur livré.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { resolve } from "node:path";
const cwd = resolve("target/poids");
const src = p => cwd + "/crates/" + p;
const read = p => execFileSync("git",["show","37d4259:crates/"+p],{encoding:"utf8"}).replaceAll("\r","");
const write = (p,s) => writeFileSync(src(p),s);
const book = read("sim/src/stories.rs");
assert(book.includes("*weight *= 5;"));
const recits = read("sim-cli/src/campaign/recits.rs");
assert(recits.includes("(30, 3, 12)"));
write("sim-cli/src/campaign/recits.rs",recits
  .replace("[(1, 8, 32), (30, 3, 12)]","[(1, 8, 160)]")
  .replace("let mut s = Sim::new_scaled(seed, 48, 48, biome, k);",`
    if biome != Biome::Desert && seed > 32 {continue}
    let mut s = Sim::new_scaled(seed, 48, 48, biome, k);
    let trace = biome == Biome::Desert && matches!(seed,10|19|31);
    println!("@run,{biome:?},{seed}");
    let mut samples=Vec::new();
    let mut previous=Vec::new();
    let mut stock=[0;3];
    let mut status=[0;4];`)
  .replace("if tick % PLAN_INTERVAL == 0 {\n                        let mut commands",`
    if trace || tick % PLAN_INTERVAL == 0 {
        let mut free=[0;ItemKind::COUNT];
        let mut all=[0;ItemKind::COUNT];
        for item in s.items() {
            all[item.kind as usize]+=item.count;
            if item.reserved_by.is_none(){free[item.kind as usize]+=item.count;}
        }
        stock=[food_days_tenths(&s.stored_totals(),1),food_days_tenths(&free,1),food_days_tenths(&all,1)];
        let pawns=s.pawns().iter().filter(|p|p.is_colonist() && p.is_alive());
        let raid=s.raid_status();
        status=[raid[1],s.map().fire_count() as u32,pawns.clone().filter(|p|p.is_downed()).count() as u32,pawns.clone().filter(|p|p.is_starving()).count() as u32];
        if trace {
            previous.clear();
            previous.extend(pawns.map(|p|(p.id,p.hp,p.hunger,p.blood,p.bleed_rate(),p.job.code())));
        }
    }
    if tick % PLAN_INTERVAL == 0 {
        samples.push(format!("{}:{}:{}",stock[0],stock[1],status[3]));
        let mut commands`)
  .replace("let branch = (e.arg >> 8) & 255;",`
    let branch = (e.arg >> 8) & 255;
    if trace && matches!(e.kind as u8,1|2|5|8..=10|19|21..=25|36|37|41|51..=53){
        let (_,hp,hunger,blood,bleed,job)=if matches!(e.kind as u8,2|8..=10){
            previous.iter().find(|p|p.0==e.arg).copied().unwrap_or_default()
        }else{Default::default()};
        println!("@event,{tick},{:?},{},{},{},{},{},{},{},{},{hp},{hunger},{blood},{bleed},{job}",e.kind,e.arg,stock[0],stock[1],stock[2],status[0],status[1],status[2],status[3]);
    }`)
  .replace("let stock = s.stored_totals();\n                println!",`
    println!("@samples,{}",samples.join("-"));
    let stock = s.stored_totals();
    println!`));

// Premier passage de PV positifs à zéro. Propager la ligne de l'appelant
// pour distinguer la perte de sang des coups et de la faim.
write("sim/src/health.rs",read("sim/src/health.rs")
  .replace(/(pub fn (?:recompute_hp|add_injury|starve_torso|chill_torso)|fn wear_torso)\(/g,"#[track_caller] $1(")
  .replace("let lethal = self.blood", "let alive=self.hp>0; let lethal = self.blood")
  .replace("max.saturating_sub(self.total_severity().min(max))\n        };",`max.saturating_sub(self.total_severity().min(max))
        };
        if alive && self.hp==0 && self.is_colonist(){
            let loc=std::panic::Location::caller();
            println!("@fatal,{},{},{},{},{}",self.id,std::path::Path::new(loc.file()).file_name().unwrap().to_str().unwrap(),loc.line(),self.blood,self.total_severity());
        }`));
write("sim/src/combat.rs",read("sim/src/combat.rs")
  .replaceAll("self.pawns[k].add_injury(part, damage,",`if self.pawns[k].is_colonist(){
    println!("@hit,{},{},{:?},{},{damage}",self.tick,self.pawns[k].id,self.pawns[i].faction,self.pawns[i].id);
}
self.pawns[k].add_injury(part, damage,`));

// Essais croisés. 15 signifie ×1 sauf au premier écart (×5), 51 l'inverse.
// Les trois ticks sont disjoints et chaque partie ne tire qu'à l'un d'eux.
const cross=process.argv.includes("--croiser");
if(cross) write("sim-cli/src/campaign/recits.rs",readFileSync(src("sim-cli/src/campaign/recits.rs"),"utf8")
  .replace("if biome != Biome::Desert && seed > 32","if biome != Biome::Desert || !matches!(seed,10|19|31)"));
for(const weight of cross ? [15,51] : [1,3,5]){
  const base=cross ? Math.floor(weight/10) : weight;
  let source=book.replace("*weight *= 5;","*weight *= "+base+";");
  if(cross) source=source.replace("favor_new(&mut weights, self.tail.past_pages);",`
    if matches!(self.tick,68751|77862|91800) {
        println!("@swap,{}", self.tick);
        for (i,w) in weights.iter_mut().enumerate(){
            if self.tail.past_pages & (1<<i)==0 { *w *= ${weight%10}; }
        }
    } else {favor_new(&mut weights, self.tail.past_pages);}`);
  write("sim/src/stories.rs",source);
  const env = {...process.env,CARGO_BUILD_JOBS:"1"};
  delete env.CARNET_DIR;
  execFileSync("cargo",["build","--release","-p","sim-cli"],{cwd,env,stdio:"inherit"});
  const lines=execFileSync(resolve(cwd,"target/release/rimlike-sim.exe"),["carnet"],{cwd,env,encoding:"utf8",maxBuffer:16e6}).trim().split(/\r?\n/);
  const out=[], events=[];
  let seed, biome, samples;
  for(const line of lines){
    const [tag,...args]=line.split(",");
    if(tag==="@run") [biome,seed]=args;
    else if(tag==="@samples") samples=args[0];
    else if(tag.startsWith("@")) {
      if(biome==="Desert" && ["10","19","31"].includes(seed)) events.push(seed+","+line.slice(1));
    } else if(tag==="biome") out.push(line+",samples");
    else {
      assert.equal(samples.split("-").length,192);
      out.push(line+","+samples);
    }
  }
  assert.equal(out.length,cross ? 4 : 193);
  if(cross) assert.deepEqual(events.filter(e=>e.includes(",swap,")),["10,swap,68751","19,swap,77862","31,swap,91800"]);
  for(const [name,rows] of [["parties",out],["trace",events]]) writeFileSync(resolve(cwd,name+weight+".csv"),rows.join("\n")+"\n");
  console.log("Série terminée",weight);
}
