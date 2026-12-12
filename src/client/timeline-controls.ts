// 일기장 타임라인의 필터(전체/첫 순간)와 정렬(최신순/과거순).

/**
 * 챕터별 기록의 "첫 순간 여부"로 무엇을 보일지 정한다.
 * 기록이 하나도 안 보이는 챕터는 숨기고, 첫 순간이 하나도 없으면 안내 문구를 보인다.
 */
export function filterTimeline(milestonesByChapter: boolean[][], onlyMilestones: boolean) {
  const entries = milestonesByChapter.map((chapter) => chapter.map((isMilestone) => !onlyMilestones || isMilestone));
  const chapters = entries.map((chapter) => chapter.some(Boolean));
  return { entries, chapters, showEmptyMilestones: onlyMilestones && !chapters.some(Boolean) };
}

export function initTimelineControls() {
  const timeline = document.querySelector<HTMLElement>('[data-timeline]')!;
  const chapters = [...timeline.querySelectorAll<HTMLElement>('[data-chapter]')];
  const noMilestones = timeline.querySelector<HTMLElement>('[data-no-milestones]');

  // 필터: 전체 / 첫 순간
  const filterButtons = document.querySelectorAll<HTMLButtonElement>('[data-filter]');
  filterButtons.forEach((btn) =>
    btn.addEventListener('click', () => {
      const onlyMilestones = btn.dataset.filter === 'milestone';
      filterButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      const entriesByChapter = chapters.map((chapter) => [...chapter.querySelectorAll<HTMLElement>('[data-entry]')]);
      const visibility = filterTimeline(
        entriesByChapter.map((entries) => entries.map((entry) => entry.dataset.milestone === 'true')),
        onlyMilestones,
      );
      chapters.forEach((chapter, index) => {
        entriesByChapter[index].forEach((entry, position) => { entry.hidden = !visibility.entries[index][position]; });
        chapter.hidden = !visibility.chapters[index];
        const month = chapter.id.replace('chapter-', '');
        const link = document.querySelector<HTMLElement>(`[data-chapter-link="${month}"]`);
        if (link) link.hidden = !visibility.chapters[index];
      });
      if (noMilestones) noMilestones.hidden = !visibility.showEmptyMilestones;
    }),
  );
  const allFilter = document.querySelector<HTMLButtonElement>('[data-filter="all"]');
  document.querySelectorAll('[data-anniversary-link]').forEach((link) => {
    link.addEventListener('click', () => {
      if (allFilter?.getAttribute('aria-pressed') === 'false') allFilter.click();
    });
  });

  // 정렬: 최신순 · 과거순 (챕터와 챕터 안 기록을 모두 뒤집는다)
  const sortButtons = document.querySelectorAll<HTMLButtonElement>('[data-sort]');
  const chapterNav = document.querySelector('[data-chapter-link]')?.parentElement;
  const reverseChildren = (el: Element | null | undefined) => {
    if (el) [...el.children].reverse().forEach((child) => el.appendChild(child));
  };
  sortButtons.forEach((btn) =>
    btn.addEventListener('click', () => {
      if (btn.getAttribute('aria-pressed') === 'true') return;
      [...timeline.querySelectorAll('[data-chapter]')].reverse().forEach((chapter) => timeline.appendChild(chapter));
      timeline.querySelectorAll('[data-chapter-entries]').forEach(reverseChildren);
      reverseChildren(chapterNav);
      sortButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    }),
  );
}
