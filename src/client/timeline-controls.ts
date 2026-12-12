import { anniversaryLinkBase, filterTimeline, readTimelineQuery, withTimelineQuery, type TimelineQuery } from '../shared/timeline';

export function initTimelineControls() {
  const timeline = document.querySelector<HTMLElement>('[data-timeline]');
  if (!timeline) return;

  const chapterNav = document.querySelector('[data-chapter-nav]');
  const chapterLinks = new Map([...document.querySelectorAll<HTMLElement>('[data-chapter-link]')]
    .map((link) => [link.dataset.chapterLink, link]));
  const chapters = [...timeline.querySelectorAll<HTMLElement>('[data-chapter]')].map((section) => ({
    section,
    link: chapterLinks.get(section.dataset.chapter),
    entries: [...section.querySelectorAll<HTMLElement>('[data-entry]')],
  }));
  const milestones = chapters.map(({ entries }) => entries.map((entry) => entry.dataset.milestone === 'true'));
  const noMilestones = timeline.querySelector<HTMLElement>('[data-no-milestones]');
  const filterButtons = document.querySelectorAll<HTMLButtonElement>('[data-filter]');
  const sortButtons = document.querySelectorAll<HTMLButtonElement>('[data-sort]');
  const anniversaryLinks = document.querySelectorAll<HTMLAnchorElement>('[data-anniversary-link]');
  let current = readTimelineQuery(new URL(window.location.href).searchParams);

  function updateFilter(filter: TimelineQuery['filter']) {
    const visibility = filterTimeline(milestones, filter === 'milestone');
    chapters.forEach(({ section, link, entries }, index) => {
      entries.forEach((entry, position) => { entry.hidden = !visibility.entries[index][position]; });
      section.hidden = !visibility.chapters[index];
      if (link) link.hidden = section.hidden;
    });
    if (noMilestones) noMilestones.hidden = !visibility.showEmptyMilestones;
    filterButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.filter === filter)));
  }

  function reverseChildren(container: Element) {
    [...container.children].reverse().forEach((child) => container.appendChild(child));
  }

  const updateSort = (sort: TimelineQuery['sort']) => {
    [...timeline.querySelectorAll('[data-chapter]')].reverse().forEach((chapter) => timeline.appendChild(chapter));
    timeline.querySelectorAll('[data-chapter-entries]').forEach(reverseChildren);
    if (chapterNav) reverseChildren(chapterNav);
    sortButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.sort === sort)));
  };

  function applyQuery(next: TimelineQuery) {
    if (next.filter !== current.filter) updateFilter(next.filter);
    if (next.sort !== current.sort) updateSort(next.sort);
    current = next;

    const url = withTimelineQuery(new URL(window.location.href), next);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);

    const anniversaryBase = anniversaryLinkBase(url, next);
    anniversaryLinks.forEach((link) => { link.href = `${anniversaryBase}${link.hash}`; });
  }

  filterButtons.forEach((button) => button.addEventListener('click', () => {
    applyQuery({ ...current, filter: button.dataset.filter === 'milestone' ? 'milestone' : 'all' });
  }));
  sortButtons.forEach((button) => button.addEventListener('click', () => {
    applyQuery({ ...current, sort: button.dataset.sort === 'asc' ? 'asc' : 'desc' });
  }));
  anniversaryLinks.forEach((link) => link.addEventListener('click', (event) => {
    if (current.filter === 'all' || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const hash = link.hash;
    applyQuery({ ...current, filter: 'all' });
    if (window.location.hash === hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.location.hash = hash;
  }));

  window.addEventListener('popstate', () => applyQuery(readTimelineQuery(new URL(window.location.href).searchParams)));
  applyQuery(current);
}
