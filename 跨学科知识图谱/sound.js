import { el } from "./dom.js";

// 一首六拍的原创短句。音高用相对第一个音的半音数表示，长度用拍数表示。
const phrase = [[0,.5], [4,.5], [7,1], [9,.5], [5,.5], [4,1], [2,.5], [0,1.5]];
const beats = phrase.reduce((sum, [, n]) => sum + n, 0);
const modes = {
  tone: { b: "小提琴", key: "K329", prompt: "同样八个音，哪一遍像一颗颗落下的雨点？听听每个音的开头和结尾。" },
  pitch: { b: "高八度", key: "K322", prompt: "B 爬上了一层楼，还是原来那首吗？每个音的基频都翻了一倍，拍子没变。" },
  quiet: { b: "轻一点", key: "K324", prompt: "B 像在悄悄说话。音块还留在原来的高度，你能跟着两遍哼出同一串音吗？" },
  slow: { b: "慢一点", key: "K327", prompt: "跟着敲六拍。A 用 2.4 秒，B 用 4.8 秒。好像被按了慢放，音怎么没变低？" }
};

// 用不同的谐波配比与起音、衰减模拟琴键和弓弦。所有音符按音频时钟排好，
// 画面只读取播放进度，手机滚动或掉帧不会改变拍速。
function playPhrase(ctx, output, voice, start, notes) {
  const bowed = voice === "tone";
  const partials = bowed ? [0,1,.68,.49,.35,.44,.18,.16,.11,.06,.09,.04] : [0,1,.38,.17,.09,.05,.025];
  const wave = ctx.createPeriodicWave(new Float32Array(partials.length), Float32Array.from(partials));
  const beat = voice === "slow" ? .8 : .4;
  let t = start;
  for (const [pitch, length] of notes) {
    const duration = beat * length;
    const oscillator = ctx.createOscillator();
    const envelope = ctx.createGain();
    oscillator.setPeriodicWave(wave);
    oscillator.frequency.value = 261.626 * 2 ** (pitch / 12) * (voice === "pitch" ? 2 : 1);
    const gain = envelope.gain;
    const level = bowed ? .19 : voice === "quiet" ? .058 : .24;
    gain.setValueAtTime(0, t);
    gain.linearRampToValueAtTime(level, t + (bowed ? .065 : .005));
    gain.exponentialRampToValueAtTime(level * (bowed ? .9 : .19), t + duration * .84);
    gain.linearRampToValueAtTime(0, t + duration);
    oscillator.connect(envelope).connect(output);
    oscillator.start(t);
    oscillator.stop(t + duration);
    t += duration;
  }
  return { voice, start, beat, end: t };
}

export function setupSound(network, questionChoices) {
  const section = document.querySelector(".sound");
  const $ = selector => section.querySelector(selector);
  const roll = $(".sound-roll");
  const now = $("#sound-now");
  const status = $(".sound-status");
  const idle = status.textContent;
  const pair = $("#sound-pair");
  const reset = $("#sound-reset");
  const tabs = section.querySelectorAll(".sound-modes button");
  const a = $("#sound-a"), b = $("#sound-b");
  let mode = "tone", ctx, active;
  const scale = [0, 2, 4, 5, 7, 9];
  const notes = phrase.map(note => [...note]);
  let offset = 0;
  const blocks = notes.map(([pitch, length], i) => {
    const bar = el("button");
    bar.type = "button";
    const face = el("span");
    bar.append(face);
    const pos = offset;
    bar.style.left = 100 * pos / beats + "%";
    bar.style.width = 100 * length / beats + "%";
    function tune(value) {
      notes[i][0] = value;
      face.textContent = scale.indexOf(value) + 1;
      bar.style.setProperty("--pitch", value);
      bar.setAttribute("aria-label", "第 " + (i + 1) + " 个音，简谱 " + face.textContent + "，点一下换音");
    }
    tune(pitch);
    bar.addEventListener("click", () => {
      tune(scale[(scale.indexOf(notes[i][0]) + 1) % scale.length]);
      reset.hidden = notes.every(([p], j) => p === phrase[j][0]);
      play(bar, notes[i][0]);
    });
    offset += length;
    roll.append(bar);
    return { bar, pos, tune };
  });
  const cursor = el("i");
  roll.append(cursor);
  $(".sound-art").href = "#explore/K339";

  function display(voice, position = 0) {
    const label = voice ? modes[voice].b : "钢琴";
    if (roll.dataset.voice !== voice) {
      roll.dataset.voice = voice;
      now.lastChild.textContent = label + " · " + (voice === "slow" ? "75" : "150") + " 拍/分";
    }
    for (const { bar, pos } of blocks) bar.classList.toggle("sounded", position > pos);
    cursor.style.left = 100 * position / beats + "%";
  }

  function stop() {
    if (!active) return;
    cancelAnimationFrame(active.frame);
    clearTimeout(active.timeout);
    if (active.output) {
      const output = active.output;
      output.gain.setTargetAtTime(0, ctx.currentTime, .004);
      setTimeout(() => output.disconnect(), 30);
    }
    active = null;
    cursor.hidden = true;
    pair.textContent = "连着听 A、B";
    a.classList.remove("playing");
    b.classList.remove("playing");
    status.textContent = idle;
    display(roll.dataset.voice);
  }

  async function play(button, singlePitch) {
    const same = active?.button === button;
    stop();
    if (same && singlePitch === undefined) return;
    const session = { button };
    active = session;
    try {
      ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      await ctx.resume();
      if (session !== active) return;
      const output = session.output = ctx.createGain();
      output.connect(ctx.destination);
      const start = ctx.currentTime + .04;
      if (singlePitch !== undefined) {
        display("");
        button.classList.add("sounded");
        playPhrase(ctx, output, "", start, [[singlePitch, .7]]);
        session.timeout = setTimeout(stop, 350);
        return;
      }
      const first = playPhrase(ctx, output, button === b ? mode : "", start, notes);
      const last = button === pair ? playPhrase(ctx, output, mode, first.end + .35, notes) : first;
      pair.textContent = button === pair ? "停止播放" : "连着听 A、B";
      status.textContent = "音块越高，音越高。越长，占的拍数越多。";
      function tick() {
        const time = ctx.currentTime;
        if (time >= last.end) return stop();
        const clip = time < last.start ? first : last;
        const playing = time >= clip.start && time < clip.end;
        a.classList.toggle("playing", playing && !clip.voice);
        b.classList.toggle("playing", playing && !!clip.voice);
        cursor.hidden = !playing;
        display(clip.voice, Math.min(beats, Math.max(0, (time - clip.start) / clip.beat)));
        session.frame = requestAnimationFrame(tick);
      }
      tick();
    } catch {
      if (session !== active) return;
      stop();
      status.textContent = "声音没能播出来。可以换个浏览器听，或点下面的学科继续逛。";
    }
  }

  function choose(tab) {
    stop();
    mode = tab.dataset.mode;
    const { b: label, key, prompt } = modes[mode];
    roll.classList.toggle("octaves", mode === "pitch");
    for (const item of tabs) item.setAttribute("aria-pressed", String(item === tab));
    $("#sound-b span").textContent = label;
    const edge = network.edges.get(key);
    $("#sound-clue").replaceChildren(el("p", prompt), questionChoices(edge, prompt, "b"));
    cursor.hidden = true;
    display("");
  }
  for (const button of [a, b, pair]) button.addEventListener("click", () => play(button));
  reset.addEventListener("click", () => {
    stop();
    blocks.forEach(({ tune }, i) => tune(phrase[i][0]));
    display("");
    reset.hidden = true;
    a.focus({ preventScroll: true });
  });
  for (const tab of tabs) tab.addEventListener("click", () => choose(tab));
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  window.addEventListener("pagehide", stop);
  choose(tabs[0]);
  return visible => {
    section.hidden = !visible;
    if (!visible) stop();
  };
}
