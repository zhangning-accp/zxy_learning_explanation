const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const html=fs.readFileSync('数学小课堂/15-角的比例与平分线.html','utf8'),js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(js);const code=js.slice(js.indexOf('function geometry'),js.indexOf('function diagram'));const ctx={};vm.createContext(ctx);vm.runInContext(code,ctx);
for(let u=12;u<=35;u++){const g=ctx.geometry(u);assert.equal(g.AOB/g.BOC,1.5);assert.equal(g.DOE,g.COE-g.COD);assert.equal(g.DOE,g.AOB/2);assert.equal(g.DOE,3*g.BOE);assert.equal(g.AOC,10*g.BOE);assert(g.AOC<180);}
assert.equal(ctx.geometry(32).DOE,48);assert.equal(ctx.geometry(32).AOC,160);assert.equal(ctx.geometry(24).DOE,36);assert.equal(ctx.geometry(24).AOC,120);console.log('PASS: geometry, all slider values, original and transfer answers, script syntax');
