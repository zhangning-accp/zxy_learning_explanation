const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
// Exercise the proof renderer and its callbacks without a browser dependency.
const elements = new Map();
let proofButtons = [];
function element(id) {
  if (!elements.has(id)) elements.set(id, {
    value:'', hidden:false,
    set innerHTML(html) {
      this.html=html;
      if(id==='ringProof') proofButtons=[...html.matchAll(/data-proof-step="(\d+)"/g)].map(m=>({dataset:{proofStep:m[1]}}));
    },
    get innerHTML(){return this.html||'';},
    setAttribute(name,value){this[name]=value;}
  });
  return elements.get(id);
}
const context=vm.createContext({document:{querySelectorAll:()=>proofButtons}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../tools/pattern_growth.js'),'utf8'),context);
context.renderPatternLesson({scene:html=>element('scene').innerHTML=html,slider:()=>'', $:id=>element(id.slice(1))});
assert.match(element('ringProof').innerHTML,/中心的 1 个黑格是起点/);
assert.match(element('ringProof').innerHTML,/边长 3 格/);
element('proofNext').onclick();
assert.match(element('ringProof').innerHTML,/小圈的一条边：3 格/);
assert.match(element('ringProof').innerHTML,/大圈的一条边：5 格/);
assert.match(element('ringProof').innerHTML,/多一白一黑/);
element('proofNext').onclick();
assert.match(element('ringProof').innerHTML,/小圈：4×2−4＝4/);
assert.match(element('ringProof').innerHTML,/大圈：4×3−4＝8/);
element('range').oninput({target:{value:'8'}});
assert.match(element('ringProof').innerHTML,/小圈：4×7−4＝24/);
assert.match(element('ringProof').innerHTML,/大圈：4×8−4＝28/);
element('rowsMode').onclick(); assert.equal(element('ringProof').hidden,true);
element('growthMode').onclick(); assert.equal(element('ringProof').hidden,false);
proofButtons[0].onclick();assert.match(element('ringProof').innerHTML,/1＋13＋1＝15/);
// Independently count actual boundary cells to check the geometric claims.
for(let n=3;n<=100;n++){
  const a=2*n-3,b=2*n-1;
  const blacks=s=>Array.from({length:s},(_,i)=>i).filter(i=>i%2===0).length;
  const ring=s=>{let total=0;for(let r=0;r<s;r++)for(let c=0;c<s;c++)if((r===0||c===0||r===s-1||c===s-1)&&(r+c)%2===0)total++;return total;};
  assert.equal(b-a,2); assert.equal(blacks(b)-blacks(a),1);
  assert.equal(ring(a),4*blacks(a)-4);assert.equal(ring(b),4*blacks(b)-4);
  assert.equal(ring(b)-ring(a),4);
}
console.log('PASS: three proof stages, initial-center exception, changing n, switching counting modes, and independently counted ring differences through n=100.');
