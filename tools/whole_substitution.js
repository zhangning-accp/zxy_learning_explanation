function renderWholeSubstitution({scene,slider,live,$}) {
  scene('<p><b>把已知的一整块认出来。</b>已知 <strong>U＝4m²−3n＝2</strong>。拖动倍数，观察目标式中的两项怎样一起改变。</p>'+slider('整体的倍数 k',-3,4,2)+'<div id="wholeTarget"></div><button id="wholeReplace">把整块 U 换成 2</button><div id="wholeResult" role="status"></div><details><summary>为什么不用先求 m 和 n？</summary><p>条件只确定了 4m²−3n 的值，并没有分别确定 m、n。求目标式只需要这个整体。</p><p>例如 (m,n)=(1,⅔) 或 (2,14/3)，都有 4m²−3n=2，目标 8m²−6n＋2024 也都等于 2028。</p><p>但不能随意把单独的 m 或 n 换成 2；能替换的是整个 4m²−3n。</p></details>');
  let multiple=2;
  live(k=>{
    multiple=k;
    const expression=k===0?'0':`${4*k}m²${-3*k<0?'−':'＋'}${Math.abs(3*k)}n`;
    $('#wholeTarget').innerHTML=`<div class="formula">目标式：${expression}＋2024<br>＝(${k})×<strong style="color:#2456b5">(4m²−3n)</strong>＋2024<br>＝(${k})×<strong style="color:#2456b5">U</strong>＋2024</div><p>${k===2?'这就是原题：两项的系数都同时变成 2 倍。':k===0?'倍数为 0，两项同时消失，只剩 2024。':'无论倍数正负，都必须作用于括号内的每一项。'}先在纸上算出结果，再点按钮进行整体代换。</p>`;
    $('#wholeResult').innerHTML='';
  });
  $('#wholeReplace').onclick=()=>{
    $('#wholeResult').innerHTML=`<div class="formula">U＝2，所以<br>(${multiple})×U＋2024<br>＝(${multiple})×2＋2024<br>＝${multiple*2+2024}</div><p>只替换这一整块，没有求出或猜测 m、n 各自的值。</p>`;
  };
}
