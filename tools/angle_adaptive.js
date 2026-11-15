(() => {
  const panel = document.querySelector('#adaptivePanel');
  const status = document.querySelector('#adaptiveStatus');
  const start = document.querySelector('#adaptiveStart');
  const review = document.querySelector('#adaptiveReview');
  const guided = document.querySelector('#guidedAngleLesson');
  const openGuided = document.querySelector('#openGuided');
  const key = 'math-angle-adaptive-v1';

  // Each question has an independent answer and reason, with a separate later check.
  const paths = [
    {
      title: '找准平分线所分的角',
      lessonStep: 0,
      prompt: '先指出大角的两条边，再找夹在中间的射线。沿这条射线分出的两个小角相等。',
      practice: ['∠MON＝54°。OP在OM、ON之间，并平分∠MON。∠MOP是多少？', '27°', ['54°', '108°'], 'OP把54°平均分成两个角。', ['OP让每个角保持54°。', '从OM到OP要经过两个54°。']],
      probe: ['题目给出OD平分∠BOC。它能直接说明哪两个角相等？', '∠BOD和∠DOC', ['∠DOE和∠EOB', '∠AOE和∠DOC'], 'OB、OC是两条外边，OD是分界线。', ['OD与OE都经过O，所以两边的角相等。', '图中有两条平分线，它们分出的所有角都相等。']],
      check: ['射线OS在OR、OT之间并平分∠ROT。若∠SOT＝31°，∠ROT是多少？', '62°', ['31°', '15.5°'], '∠ROT由两个31°的小角拼成。', ['平分后的角等于整个角。', '应把已知的小角再平分一次。']],
      later: ['∠XQZ＝74°。QY平分∠XQZ。∠YQZ是多少？', '37°', ['74°', '148°'], '整个角被QY分成大小相等的两半。', ['整个角的度数就是每个小角的度数。', '应把整个角的度数乘以2。']]
    },
    {
      title: '把比例换成等份',
      lessonStep: 1,
      prompt: '把两个角按比看成大小相同的小份。整个角的度数要除以总份数，才能得到每份的大小。',
      probe: ['∠AOB∶∠BOC＝3∶2，OB在∠AOC内部。如果把∠AOB看成3份，∠AOC有几份？', '5份', ['3份', '1份'], '相邻的两块共3＋2份，每份同样大。', ['∠AOC只包含∠AOB那3份。', '整个角应取两小角相差的份数。']],
      practice: ['相邻两角的比为4∶3，合起来是84°。每一份是多少度？', '12°', ['21°', '7°'], '总角度对应7份，计算84÷7。', ['84°只对应4份。', '4＋3得到的7就是每份的度数。']],
      check: ['一个96°的角被分成3∶5的两个小角，较小的角是多少度？', '36°', ['12°', '60°'], '96°对应8份，较小的角占3份。', ['求出一份就得到了较小的角。', '较小的角占5份。']],
      later: ['两个角的和为98°，比为2∶5。较小的角是多少度？', '28°', ['14°', '70°'], '98°对应7份，较小的角占2份。', ['较小角就是一份。', '较小角占5份。']]
    },
    {
      title: '根据射线位置选择加减',
      lessonStep: 2,
      prompt: '先沿着边走一遍。相邻两块拼成整个角时相加，从大角里取出剩余的一块时相减。',
      probe: ['从OA向OB先经过OE。用∠AOB和∠AOE表示∠BOE，应选哪一个式子？', '∠AOB−∠AOE', ['∠AOB＋∠AOE', '∠AOE−∠AOB'], '∠AOB包含∠AOE和∠EOB，去掉前一块就得到后一块。', ['都从OA出发的两个角可以直接合并。', '∠AOE是包含∠AOB的大角。']],
      practice: ['按OA、OB、OC的顺序，∠AOC＝86°，∠AOB＝52°。∠BOC是多少？', '34°', ['138°', '52°'], '∠AOC由∠AOB和∠BOC拼成，应算86°−52°。', ['两个已知角是相邻的两块，应相加。', 'OB一定平分∠AOC。']],
      check: ['从OE向OD先经过OB。若∠EOB＝14°、∠BOD＝25°，∠EOD是多少？', '39°', ['11°', '25°'], 'OB把∠EOD分成相邻的14°和25°，应相加。', ['∠BOD包含∠EOB，所以应相减。', '只取两块中较大的那块。']],
      later: ['依次有OP、OQ、OR三条射线。∠POR＝91°，∠QOR＝37°。∠POQ是多少？', '54°', ['128°', '37°'], '去掉整角里的∠QOR，留下∠POQ。', ['两个已知角是相邻的角，应相加。', 'OQ一定平分∠POR。']]
    }
  ];

  const baseQueue = phase => paths.map((_, index) => ({ index, phase }));
  function readState() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      const validTask = task => Number.isInteger(task?.index) && paths[task.index]
        && ['probe', 'practice', 'check', 'later'].includes(task.phase);
      if (saved && Array.isArray(saved.attempts) && saved.attempts.every(validTask)
        && Array.isArray(saved.queue) && saved.queue.every(validTask)) return saved;
    } catch {}
    return null;
  }
  let session = readState();
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(session));
    } catch {
      status.textContent = '当前浏览器无法保存进度。本次仍可继续练习。';
    }
  }

  function choices(correct, other, rotation) {
    const options = [...other];
    options.splice(rotation % 3, 0, correct);
    return options;
  }

  function currentQuestion() {
    const task = session.queue[0];
    const path = paths[task.index];
    const [question, answer, alternatives, reason, otherReasons] = path[task.phase];
    return { task, path, question, answer, alternatives, reason, otherReasons };
  }

  function showGuided(show) {
    guided.hidden = !show;
    openGuided.setAttribute('aria-expanded', show);
    openGuided.textContent = show ? '收起完整讲解' : '查看完整讲解';
  }

  function begin() {
    session = { queue: baseQueue('probe'), attempts: [], answer: null, hint: false, viewedGuide: false, feedback: '' };
    showGuided(false);
    save();
    render();
  }

  function nextTask() {
    session.feedback = '';
    session.answer = null;
    session.hint = false;
    session.viewedGuide = !guided.hidden;
    // Plan the next round only after all three initial observations are in.
    if (session.queue.length === 0 && !session.attempts.some(attempt => attempt.phase !== 'probe')) {
      session.queue = session.attempts.flatMap(attempt => {
        const needsPractice = !attempt.supported || attempt.helped;
        const check = { index: attempt.index, phase: 'check' };
        return needsPractice ? [{ index: attempt.index, phase: 'practice' }, check] : [check];
      });
    }
    save();
    render();
  }

  function record(choice) {
    const { task, path, answer, reason } = currentQuestion();
    const correctAnswer = session.answer === answer;
    const correctReason = choice === reason;
    const unsure = session.answer === '还没想好' || choice === '理由还不确定';
    const helped = session.hint || session.viewedGuide;
    const supported = correctAnswer && correctReason;
    session.attempts.push({ ...task, answer: session.answer, reason: choice, helped, supported, unsure });
    session.queue.shift();
    if (task.phase === 'probe') {
      session.feedback = supported && !helped
        ? '答案和理由一致。接下来用另一道题确认。'
        : unsure ? '这一步的证据还不够。等三个问题答完，会安排一道小练习。'
        : correctAnswer ? '答案对了，理由还需要确认。等三个问题答完，再练这一处。'
        : '已记录这一步的作答，等三个问题答完再一起看。';
    } else if (supported) {
      session.feedback = (helped || task.phase === 'practice' ? '这一步做对了。' : '这次独立答对，理由也成立。') + ' ' + reason;
    } else {
      session.feedback = (correctAnswer ? '答案相符，理由还需确认。' : '回到这条关系再看一遍。') + ' ' + path.prompt + ' 这道题可用的理由是：' + reason;
    }
    save();
    render();
  }

  function button(text, callback, parent = panel) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = text;
    element.onclick = callback;
    parent.append(element);
    return element;
  }

  function renderSummary() {
    const checked = session.attempts.filter(attempt => attempt.phase === 'check' || attempt.phase === 'later');
    const latest = paths.map((_, index) => checked.filter(attempt => attempt.index === index).at(-1));
    const list = document.createElement('ul');
    for (const [index, path] of paths.entries()) {
      const attempt = latest[index];
      const first = session.attempts.find(item => item.index === index && item.phase === 'probe');
      if (!first) continue;
      const result = !attempt || attempt.unsure ? '证据不足，建议继续观察' : attempt.supported && !attempt.helped
        ? '本次独立复查通过' : attempt.supported ? '提示后通过，可再独立试一次' : '这一关系需要再练';
      const row = document.createElement('li');
      const title = document.createElement('b');
      title.textContent = `${path.title} · ${result}`;
      row.append(title, document.createElement('br'), `首次选择：${first.answer}`, document.createElement('br'), `理由：${first.reason}`);
      if (attempt) row.append(document.createElement('br'), `最近一次：${attempt.answer}。理由：${attempt.reason}${attempt.helped ? '（用过帮助）' : ''}`);
      list.append(row);
    }
    const helpedCount = session.attempts.filter(attempt => attempt.helped).length;
    panel.innerHTML = `<h3>本课学习记录</h3><p>已作答 ${session.attempts.length} 次，其中 ${helpedCount} 次用过提示或讲解。</p>`;
    panel.append(list);
    const complete = !session.queue.length && !session.feedback;
    if (complete && !checked.some(attempt => attempt.phase === 'later')) {
      button('下次用新题复查', () => {
        session.queue = baseQueue('later');
        showGuided(false);
        save();
        render();
      });
    }
    if (!complete) button('继续当前学习', render);
    if (complete) button('重新做一次起步题', begin);
  }

  function render() {
    start.textContent = session ? '继续学习' : '开始学习';
    review.hidden = !session?.attempts.length;
    if (!session) return;
    panel.hidden = false;
    if (session.feedback) {
      panel.innerHTML = '<p class="feedback" role="status"></p>';
      panel.querySelector('.feedback').textContent = session.feedback;
      button('继续', nextTask).className = 'primary';
      return;
    }
    if (!session.queue.length) {
      renderSummary();
      return;
    }
    const { task, path, question, answer, alternatives, reason, otherReasons } = currentQuestion();
    const heading = { probe: '起步看看', practice: '补练一步', check: '换题复查', later: '再次独立复查' }[task.phase];
    // Show the diagram on the initial geometry questions without revealing the reason.
    const figure = task.phase === 'probe' && task.index !== 1 ? `<div class="adaptive-diagram">${diagram(32, 'BOE')}</div>` : '';
    const priorProbe = session.attempts.find(item => item.index === task.index && item.phase === 'probe');
    const explanation = task.phase === 'practice'
      ? `<p>刚才这一步还需要确认。${path.prompt}</p>`
      : task.phase === 'check' && priorProbe?.supported && !priorProbe.helped
        ? '<p>刚才的答案和理由一致，直接试一道新题。</p>' : '';
    panel.innerHTML = `<h3>${heading} · ${path.title}</h3>${explanation}${figure}<p><b>${question}</b></p><div class="answer"></div>`;
    const options = panel.querySelector('.answer');
    if (session.answer === null) {
      function chooseAnswer(choice) {
        session.answer = choice;
        save();
        render();
      }
      const rotation = ({ probe: [0, 2, 1], practice: [1, 0, 2], check: [2, 1, 0], later: [1, 2, 0] })[task.phase][task.index];
      for (const choice of [...choices(answer, alternatives, rotation), '还没想好']) button(choice, () => chooseAnswer(choice), options);
    } else {
      const label = document.createElement('p');
      label.textContent = `已选：${session.answer}。先自己说一遍理由，再选与你思路最接近的一项。`;
      options.append(label);
      const rotation = ({ probe: [2, 0, 1], practice: [0, 2, 1], check: [1, 0, 2], later: [2, 1, 0] })[task.phase][task.index];
      for (const choice of [...choices(reason, otherReasons, rotation), '理由还不确定']) button(choice, () => record(choice), options);
    }
    if (session.hint) {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = path.prompt;
      panel.append(hint);
    } else {
      button('拆开提示', () => {
        session.hint = true;
        save();
        render();
      });
    }
    if (task.phase === 'practice') button('回看对应讲解', () => {
      session.viewedGuide = true;
      save();
      showGuided(true);
      document.querySelector(`[data-step="${path.lessonStep}"]`).click();
      guided.scrollIntoView();
    });
  }

  start.onclick = () => {
    if (!session) begin();
    else render();
  };
  review.onclick = () => { panel.hidden = false; renderSummary(); };
  openGuided.onclick = () => {
    if (guided.hidden && session?.queue.length && !session.feedback) {
      session.viewedGuide = true;
      save();
    }
    showGuided(guided.hidden);
  };
  if (session) {
    start.textContent = '继续学习';
    review.hidden = !session.attempts.length;
  }
})();
