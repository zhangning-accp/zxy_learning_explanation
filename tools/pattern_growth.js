// This experiment is embedded only in lesson 09.
function renderPatternLesson({scene,slider,$}) {
  let n=1, mode='growth', revealed=false, proofStep=0;
  scene(`<p><b>同一幅图，两种数法。</b>先看图形怎样一圈圈长大，再切换到按行计数。</p>
    <div class="actions"><button id="growthMode" aria-pressed="true">一圈圈累加</button><button id="rowsMode" aria-pressed="false">按行分组</button></div>
    <p id="patternInstruction"></p>${slider('图形序号 n',1,8,1)}
    <div class="actions"><button id="previousPattern">← 上一个图</button><button id="nextPattern">再长一圈 →</button></div>
    <div id="patternBoard"></div><div id="patternWork"></div>
    <section id="ringProof" style="border-top:2px solid #c3d1e5;margin-top:24px;padding-top:20px" aria-label="为什么每圈多四个黑格"></section>`);
  function drawProof(){
    const k=Math.max(3,n), oldSide=2*k-3, newSide=2*k-1;
    $('#ringProof').hidden=mode!=='growth';
    if(mode!=='growth')return;
    const frame=(content,label,height)=>`<svg viewBox="0 0 340 ${height}" style="max-width:460px;margin:auto" role="img" aria-label="${label}">${content}</svg>`;
    const text=(x,y,t)=>`<text x="${x}" y="${y}" text-anchor="middle" font-size="18" fill="#142540">${t}</text>`;
    let diagram='',explanation='';
    if(proofStep===0){
      diagram=frame(`<rect x="70" y="45" width="200" height="170" fill="#f7e6d2" stroke="#b76a25" stroke-width="2"/><rect x="100" y="75" width="140" height="110" fill="#d5e3fa" stroke="#2456b5" stroke-width="2"/>${text(170,125,'原来的正方形')}${text(170,153,'边长 '+oldSide+' 格')}${text(85,30,'＋1')}${text(255,30,'＋1')}<path d="M70 227v8h200v-8M100 65v-9h140v9" fill="none" stroke="#495d79" stroke-width="2"/>${text(170,262,'新边长：1＋'+oldSide+'＋1＝'+newSide)}`,'向外包一圈，左右各增加一列，上下各增加一行。示意图不按格子比例绘制。',280);
      explanation='<p>包一圈时，左边增加 <b>1 列</b>，右边也增加 <b>1 列</b>，所以横向边长增加 2 格；上、下各增加 1 行，纵向也增加 2 格。</p><p><b>四条边都比上一圈对应的边长 2 格。</b>这来自包一圈的结构，不是从几个数里猜的。</p><p class="small">示意图突出“左右各加 1、上下各加 1”，不按格子比例绘制。</p>';
    }else if(proofStep===1){
      const cell=Math.min(37,290/newSide),left=20;
      function strip(count,y,isNew){let out='';for(let c=0;c<count;c++)out+=`<rect x="${left+c*cell}" y="${y}" width="${cell}" height="${cell}" fill="${c%2?'white':'#142540'}" stroke="#617593"/>`;if(isNew)out+=`<rect x="${left+oldSide*cell-2}" y="${y-3}" width="${2*cell+4}" height="${cell+6}" rx="3" fill="none" stroke="#b76a25" stroke-width="3"/>`;return out;}
      diagram=frame(`${text(170,25,'小圈的一条边：'+oldSide+' 格')}${strip(oldSide,40,false)}${text(170,115,'大圈的一条边：'+newSide+' 格')}${strip(newSide,130,true)}${text(170,218,'橙框：多出一白一黑')}`,'将大小两圈各取一条边，左端对齐。较长边末尾多一白一黑，共两格。',240);
      explanation='<p>两条边都从黑格开始，黑白交替，并在黑格结束。把它们的左端对齐，相同长度的部分颜色一一对应。</p><p>大圈的边比小圈长 2 格。原来的末尾是黑格，按规则继续排，接下去必定是 <b>白、黑</b>。因此多出的 2 格恰好有 <b>1 个黑格</b>。</p><p><b>边无论多长，这个规则都成立。</b>上、下、左、右每条边都如此。</p><p class="small">这里是把两圈各自的一条边抽出来对齐比较，并不是把原图两端的格子直接搬到右侧。</p>';
    }else{
      function ring(x,s,label){const cell=120/s,y=42;let out=text(x+60,25,label);for(let r=0;r<s;r++)for(let c=0;c<s;c++)if(r===0||c===0||r===s-1||c===s-1)out+=`<rect x="${x+c*cell}" y="${y+r*cell}" width="${cell}" height="${cell}" fill="${(r+c)%2?'white':'#142540'}" stroke="#9eb5d7"/>`;for(const [r,c] of [[0,0],[0,s-1],[s-1,0],[s-1,s-1]])out+=`<rect x="${x+c*cell}" y="${y+r*cell}" width="${cell}" height="${cell}" fill="none" stroke="#b76a25" stroke-width="3"/>`;return out;}
      diagram=frame(`${ring(20,oldSide,'小圈')}${ring(200,newSide,'大圈')}${text(170,194,'橙框标出两圈各自的四个角')}`,'两圈的四个角均为黑格。每个角属于两条边，按四边相加时各重复一次。',215);
      explanation=`<p>四条边各多 1 个黑格，先按边相加，增加了 <b>4×1＝4</b> 个。但每个角同时属于两条边，例如左上角既属于上边，也属于左边。</p><p>大小两圈都各有四个黑色角；四边相加时，每个角都多算了一次。因此，<b>大小两圈都要减去 4</b>，比较两圈的差时，这两个修正相互抵消。</p><div class="formula">小圈：4×${k-1}−4＝${4*(k-2)}<br>大圈：4×${k}−4＝${4*(k-1)}<br>两圈相差：${4*(k-1)}−${4*(k-2)}＝4</div><p>一般地，若小圈每边有 b 个黑格，大圈每边就有 b＋1 个：<br><b>[4(b＋1)−4]−(4b−4)＝4。</b></p><p>所以逻辑是：<b>包一圈 → 边长增加 2 → 每边多 1 个黑格 → 四边多 4 个 → 两圈都减四角的重复数，差仍为 4。</b></p>`;
    }
    $('#ringProof').innerHTML=`<h2>为什么每一圈比上一圈多 4 个？</h2><p>${n<3?'中心的 1 个黑格是起点，不是完整的一圈。这里用第 2、3 个图的外圈作比较。':'现在比较第 '+(k-1)+'、'+k+' 个图各自最外面的一圈。'}</p><div class="actions" aria-label="推理步骤">${['① 边长为什么多 2','② 黑格为什么多 1','③ 四个角怎么办'].map((label,i)=>`<button data-proof-step="${i}" aria-pressed="${i===proofStep}">${label}</button>`).join('')}</div><div style="margin-top:18px">${diagram}${explanation}</div><div class="actions"><button id="proofPrevious" ${proofStep===0?'disabled':''}>← 上一层原因</button><button id="proofNext" class="primary" ${proofStep===2?'disabled':''}>继续推理 →</button></div><p class="small">这里比较的是两圈的黑格数，不是两幅完整图的黑格总数。外围的圈依次有 4、8、12……个黑格。</p>`;
    document.querySelectorAll('[data-proof-step]').forEach(button=>button.onclick=()=>{proofStep=Number(button.dataset.proofStep);drawProof();});
    $('#proofPrevious').onclick=()=>{proofStep--;drawProof();};$('#proofNext').onclick=()=>{proofStep++;drawProof();};
  }
  function draw(){
    drawProof();
    $('#range').value=n;$('#value').textContent=n;
    $('#previousPattern').disabled=n===1;$('#nextPattern').disabled=n===8;
    $('#growthMode').setAttribute('aria-pressed',String(mode==='growth'));
    $('#rowsMode').setAttribute('aria-pressed',String(mode==='rows'));
    $('#patternInstruction').textContent=mode==='growth'
      ? (n===1?'从中间的 1 个黑格出发。点“再长一圈”，看看新增了哪些格子。':'深蓝保留上一个图的黑格，橙色是这次新增的黑格。先只数橙色，再求总数。')
      : '深蓝与棕色分别表示两类行中的黑格，都是原题的黑格。先数一行，再数有几行。';
    const side=2*n-1, cell=Math.min(44,300/side), offset=(320-side*cell)/2;
    let cells='';
    for(let r=0;r<side;r++)for(let c=0;c<side;c++){
      const black=(r+c)%2===0, outer=n>1&&(r===0||c===0||r===side-1||c===side-1);
      const color=!black?'#fff':mode==='growth'?(outer?'#b76a25':'#142540'):(r%2?'#a76532':'#142540');
      cells+=`<rect x="${offset+c*cell}" y="${offset+r*cell}" width="${cell}" height="${cell}" fill="${color}" stroke="#c3d1e5"/>`;
    }
    if(mode==='growth'&&n>1)cells+=`<rect x="${offset+cell}" y="${offset+cell}" width="${(side-2)*cell}" height="${(side-2)*cell}" fill="none" stroke="#2456b5" stroke-width="3" stroke-dasharray="6 4"/>`;
    const total=n*n+(n-1)**2, added=n===1?1:4*(n-1), prev=n===1?0:(n-1)**2+(n-2)**2;
    $('#patternBoard').innerHTML=`<svg viewBox="0 0 320 320" style="max-width:350px;margin:auto" role="img" aria-label="第 ${n} 个棋盘，${side} 行 ${side} 列；${mode==='growth'?'橙色标出本次新增的黑格':'按行区分两类黑格'}">${cells}</svg>`;
    if(mode==='rows'){
      $('#patternWork').innerHTML=`<p>深蓝：${n} 行，每行 ${n} 个；棕色：${n-1} 行，每行 ${n-1} 个。</p><div class="formula">${n}²＋${n-1}²＝${total}</div><p>切回“一圈圈累加”，看看同一个总数怎样一步步得到。</p>`;
      return;
    }
    if(n===1){$('#patternWork').innerHTML='<div class="formula">第 1 个图：1</div><p>这 1 个黑格是起点。以后每一次增加，都保留在总数里。</p>';return;}
    $('#patternWork').innerHTML=`<p>虚线框里是上一个图，已有 <b>${prev}</b> 个黑格。这次新增多少个？</p>
      <form id="growthGuess"><div class="controls"><label for="addedGuess">新增黑格</label><input id="addedGuess" type="text" inputmode="numeric" autocomplete="off" style="width:95px;min-height:44px" aria-describedby="growthFeedback"><button type="submit" class="primary">检查我的想法</button></div></form>
      <p id="growthFeedback" class="feedback" role="status"></p>
      <div class="actions"><button id="growthHint">数不清，给我提示</button><button id="revealGrowth">看累加过程</button></div><p id="growthHintText" class="hint"></p>
      <div id="growthExplanation"></div>`;
    function explain(){
      revealed=true;
      const increments=Array.from({length:n-1},(_,i)=>4*(i+1));
      $('#growthExplanation').innerHTML=`<div class="formula">第 ${n} 个图：${prev}＋${added}＝${total}<br>从第 1 个图一路累加：<br>1＋${increments.join('＋')}＝${total}</div>
      <p><b>为什么这一圈是 ${added} 个？</b>最外圈每边有 ${n} 个黑格，四条边数了 ${4*n} 次；四个角各被重复数一次，所以要减去 4：${4*n}−4＝${added}。</p>
      <p>每圈新增的是 <b>4、8、12、16……</b>。原因是：边长每次增加 2，黑白交替使每条边多 1 个黑格；四条边共多 4 个，而两圈都减去相同的四角重复数。整幅图的总数并不是每次只加 4。<b>下面的三步配图会把这条推理完整拆开。</b></p>
      <details><summary>从第几个图，走到第 n 个图</summary><p>第 2 个图新增 4×1；第 3 个图新增 4×2；第 n 个图（n≥2）新增 4×(n−1)。第 1 个图是起点 1。</p><div class="formula">总数＝1＋4×[1＋2＋…＋(n−1)]<br>＝1＋2n(n−1)<br>＝n²＋(n−1)²</div><p>括号内为什么等于 n(n−1)÷2？把 1 到 n−1 正着写一行，再倒着写一行，每一列相加都是 n，共 n−1 列。这是原来总和的两倍，所以再除以 2。</p><p>例如第 5 个图：1＋4×(1＋2＋3＋4)＝41；按行分组也是 5²＋4²＝41。第 100 个图则为 1＋2×100×99＝19801。</p></details>
      <details><summary>小检查：第 5 个图比第 4 个图多几个黑格？</summary><p>先用纸笔写下答案，再展开核对。</p><details><summary>核对我的理由</summary><p>新增 4×(5−1)＝16 个；第 4 个图有 25 个，所以第 5 个图共有 25＋16＝41 个。16 是新增量，41 才是总数。</p></details></details>`;
    }
    $('#growthGuess').onsubmit=e=>{
      e.preventDefault();const raw=$('#addedGuess').value.trim().replace(/[０-９]/g,c=>String(c.charCodeAt(0)-65296));
      const feedback=$('#growthFeedback');feedback.className='feedback';
      if(!/^\d+$/.test(raw)){feedback.textContent='请填一个非负整数，表示你数到的新增黑格个数。';return;}
      const answer=Number(raw);
      if(answer===added){feedback.className='feedback good';feedback.textContent=`✓ 这一圈新增 ${added} 个。把它加在原有的 ${prev} 个后面。`;explain();}
      else if(answer===total){feedback.textContent='你填的是整幅图的总数。这里只数橙色的新黑格，先不数虚线框里的旧黑格。';}
      else if(answer===4*n){feedback.textContent='四条边直接相加时，四个角各数了两遍。每个角只保留一次，再试试。';}
      else if(answer===4&&n>2){feedback.textContent='每圈的新增量会比上一圈多 4，不是每一圈都只有 4 个。沿着橙色外圈再数一遍。';}
      else {feedback.textContent='只沿橙色外圈数，每个角只数一次。也可以先数一条边，再想四个角有没有重复。';}
    };
    $('#growthHint').onclick=()=>{$('#growthHintText').textContent=`每条边有 ${n} 个黑格。四条边相加后，每个角被数了两次，四个角需要各减去一次。`;};
    $('#revealGrowth').onclick=explain;
    if(revealed)explain();
  }
  function set(value){n=Math.max(1,Math.min(8,Number(value)));revealed=false;draw();}
  $('#range').oninput=e=>set(e.target.value);
  $('#previousPattern').onclick=()=>set(n-1);$('#nextPattern').onclick=()=>set(n+1);
  $('#growthMode').onclick=()=>{mode='growth';draw();};$('#rowsMode').onclick=()=>{mode='rows';draw();};
  draw();
}
