// Preserve the continuous print report. Screen pages only change presentation.
export function bindReading(mock = false) {
  const pane = document.querySelector<HTMLElement>('.report-main')!;
  const layout = document.querySelector<HTMLElement>('.report-layout')!;
  const picker = document.querySelector<HTMLSelectElement>('#sheet')!;
  const prev = document.querySelector<HTMLButtonElement>('#sheet-prev')!;
  const next = document.querySelector<HTMLButtonElement>('#sheet-next')!;
  const small = matchMedia('(max-width:850px)');
  const tabs = document.querySelectorAll<HTMLButtonElement>('[data-report]');
  type Sheet = { name: string; sections: string; item?: Element };
  let pages: Sheet[] = [];
  function display(index: number) {
    const sheet = pages[index];
    picker.selectedIndex = index;
    prev.disabled = index === 0;
    next.disabled = index + 1 === pages.length;
    pane.querySelectorAll('.off-page').forEach((node) => node.classList.remove('off-page'));
    for (const node of pane.children) {
      node.classList.toggle('off-page', !node.matches(sheet.sections));
    }
    if (sheet.item) {
      for (const node of sheet.item.parentElement!.children)
        node.classList.toggle('off-page', node !== sheet.item);
    }
    pane.scrollTop = 0;
  }
  function populate() {
    const cards = [...pane.querySelectorAll('.coaching-summary-item:not([hidden])')];
    const transcript = pane.querySelector('#transcript:not([hidden])');
    const summary: Sheet[] = [{ name: '이번 연습', sections: '.report-header,#ai-summary' }];
    if (!small.matches) summary[0].sections += ',#answer-card,.coaching-summary-card,#transcript';
    else {
      if (mock) summary.unshift({ name: '모의면접 종합', sections: '#answer-card' });
      else if (pane.querySelector('#answer-card:not([hidden])')) summary.push({ name: pane.querySelector('#answer-card h2')!.textContent!, sections: '#answer-card' });
      cards.forEach((item, i) =>
        summary.push({ name: '코칭 ' + (i + 1), sections: '.coaching-summary-card', item }),
      );
      if (transcript) summary.push({ name: '음성 전사', sections: '#transcript' });
      // Evidence-backed cards already carry each practice suggestion; older reports list goals separately.
      if (!document.querySelector('#next-goals-list[hidden]') && !pane.querySelector('.coaching-summary-item[data-evidence]'))
        summary.push({ name: '다음 목표', sections: '.mobile-goals' });
    }
    const timeline = [
      { name: '발화 흐름', sections: '.chart-card' },
      { name: '실시간 코칭', sections: '.agent-history-card' },
    ];
    const metrics: Sheet[] = [{ name: '측정 개요', sections: '.axis-cards,.expert-metrics-card' }];
    for (const item of pane.querySelectorAll('.expert-metric-item')) {
      metrics.push({
        name: item.querySelector('span')!.textContent!,
        sections: '.expert-metrics-card',
        item,
      });
    }
    metrics.push({ name: '집중 항목', sections: '.focus-analysis-card' });
    pages =
      layout.dataset.panel === 'metrics' ? metrics : layout.dataset.panel === 'timeline' ? timeline : summary;
    picker.replaceChildren(...pages.map((p, i) => new Option(p.name + ' · ' + (i + 1) + '/' + pages.length)));
    display(0);
  }
  picker.onchange = () => display(picker.selectedIndex);
  prev.onclick = () => display(picker.selectedIndex - 1);
  next.onclick = () => display(picker.selectedIndex + 1);
  tabs.forEach((tab) => tab.addEventListener('click', populate));
  small.addEventListener('change', populate);
  populate();
}
