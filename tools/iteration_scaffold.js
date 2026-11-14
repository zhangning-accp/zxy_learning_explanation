function iterationNext(a){return a%2===0?a/2:3*a+1;}
function iterationTerms(count){const terms=[10];while(terms.length<count)terms.push(iterationNext(terms[terms.length-1]));return terms;}
function iterationSummary(count){const remaining=count-4,groups=Math.floor(remaining/3),remainder=remaining%3,tail=[4,2,1].slice(0,remainder);return {remaining,groups,remainder,tail,total:39+7*groups+tail.reduce((a,b)=>a+b,0)};}
function renderIterationScene({step,scene,slider,live,$}){
  const tokens=values=>'<div class="tiles">'+values.map(v=>`<span class="tile">${v}</span>`).join('')+'</div>';
  if(step===0){
    scene('<p><b>规则机器：输入一个数，只算一次。</b></p>'+slider('输入 a',1,16,8)+'<div id="ruleOutput" role="status"></div><p>换一个输入试试：5 和 8 为什么走不同的分支？</p>');
    live(a=>{$('#ruleOutput').innerHTML=`<div class="tiles"><div class="tile" style="${a%2?'border:2px solid #2456b5':''}">a 为奇数<br>f(a)=3a+1<br>乘 3，再加 1</div><div class="tile" style="${a%2?'':'border:2px solid #2456b5'}">a 为偶数<br>f(a)=a/2<br>除以 2</div></div><div class="formula">输入 ${a} → ${a%2?'奇数':'偶数'}分支<br>${a}${a%2?'×3＋1':'÷2'}＝${iterationNext(a)}<br>输出：f(${a})＝${iterationNext(a)}</div>`;});return;
  }
  if(step===1||step===2){
    let count=1;
    scene('<p><b>从 a₁＝10 开始，一次只算下一项。</b>看清当前输入，再点按钮。</p><div id="sequenceTrace"></div><div class="actions"><button id="traceNext" class="primary">按规则算下一项 →</button><button id="traceReset">回到起点 10</button></div><p id="traceReason" role="status"></p>');
    function draw(){const terms=iterationTerms(count),current=terms[count-1],previous=terms[count-2];$('#sequenceTrace').innerHTML=tokens(terms.map((a,i)=>`第 ${i+1} 项：${a}`))+`<div class="formula">当前输入：${current}<br>应走${current%2?'奇数：乘 3 加 1':'偶数：除以 2'}分支</div>`;$('#traceReason').textContent=count===1?'还没有做运算。10 是题目给定的起点，不是算出来的第 2 项。':`刚才用第 ${count-1} 项 ${previous} 作输入：${previous}${previous%2?'×3＋1':'÷2'}＝${current}，得到第 ${count} 项。${count>=8?'注意：第 5 项是 4，第 8 项又是 4。下一小步再解释这意味着什么。':''}`;$('#traceNext').disabled=count===11;}
    $('#traceNext').onclick=()=>{if(count<11)count++;draw();};$('#traceReset').onclick=()=>{count=1;draw();};draw();return;
  }
  if(step===3){
    scene(`<p><b>同一个输入＋同一套规则＝同一个输出。</b></p><svg viewBox="0 0 360 235" style="max-width:460px;margin:auto" role="img" aria-label="闭合循环：4 除以 2 得 2，2 除以 2 得 1，1 乘 3 加 1 又得 4"><defs><marker id="loopArrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7" fill="#2456b5"/></marker></defs><g fill="none" stroke="#2456b5" stroke-width="2" marker-end="url(#loopArrow)"><path d="M71 55H142"/><path d="M210 55H283"/><path d="M315 85V176H45V85"/></g><g fill="#dce9fc" stroke="#8ca8d4"><circle cx="45" cy="55" r="28"/><circle cx="177" cy="55" r="28"/><circle cx="315" cy="55" r="28"/></g><g fill="#142540" text-anchor="middle"><text x="45" y="64" font-size="28">4</text><text x="177" y="64" font-size="28">2</text><text x="315" y="64" font-size="28">1</text><text x="108" y="36" font-size="20">÷2</text><text x="247" y="36" font-size="20">÷2</text><text x="180" y="163" font-size="20">×3＋1</text><text x="180" y="215" font-size="18">又回到 4，同样的路再走一遍</text></g></svg><p>第 1～4 项：10、5、16、8（循环之前）。</p>${tokens(['第 5 项：4','第 6 项：2','第 7 项：1'])}${tokens(['第 8 项：4','第 9 项：2','第 10 项：1'])}<p>每 3 项重复一组，所以周期长度是 3。这只说明本题从 10 出发的序列，不需要猜测所有起点是否都会如此。</p>`);return;
  }
  function groupHTML(count,showTerms){
    const s=iterationSummary(count);
    let groups='';if(showTerms)for(let g=0;g<s.groups;g++)groups+=`<div class="tile">第 ${5+g*3}～${7+g*3} 项<br><b>4＋2＋1＝7</b></div>`;
    return `<p>① 前段：第 1～4 项，10＋5＋16＋8＝<b>39</b>。</p><p>② 剩下 ${count}−4＝${s.remaining} 项，${s.remaining}＝3×${s.groups}＋${s.remainder}。</p>${showTerms?'<div class="tiles">'+groups+'</div>':''}<p>③ 完整组有 ${s.groups} 组，每组和为 7。</p><p>④ 余下 ${s.remainder} 项：<b>${s.tail.length?s.tail.join('、'):'没有余项'}</b>${s.tail.length?'（从下一组的 4 开始取）':''}。</p><div class="formula">总和＝39＋${s.groups}×7＋${s.tail.reduce((a,b)=>a+b,0)}＝${s.total}</div>`;
  }
  if(step===4){scene('<p><b>先试 10 项，再试 11、12 项。</b>重点观察最后剩下的项。</p>'+slider('求前多少项的和',4,16,10)+'<div id="groupOutput"></div>');live(count=>{$('#groupOutput').innerHTML=groupHTML(count,true);});return;}
  scene('<p><b>原题的起点是 10，要求前 2015 项的和。</b>也可以输入刚才练过的小项数，比较方法是否一样。</p><form id="sumForm"><div class="controls"><label for="sumCount">项数（4～10000）</label><input id="sumCount" type="number" min="4" max="10000" step="1" value="2015" style="width:130px"><button class="primary">分成三部分</button></div></form><p id="sumError" role="status"></p><div id="sumOutput"></div>');
  $('#sumForm').onsubmit=e=>{e.preventDefault();const count=Number($('#sumCount').value);if(!Number.isInteger(count)||count<4||count>10000){$('#sumError').textContent='请填 4 到 10000 之间的整数。';$('#sumOutput').innerHTML='';return;}$('#sumError').textContent='';$('#sumOutput').innerHTML=groupHTML(count,false);};
}
