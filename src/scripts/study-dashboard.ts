type Subject = { id: string; name: string; total: number; completed: number };
type StudyState = { days: Record<string, number>; subjects: Subject[]; exam: string };

const storageKey = 'rb:study:v1';
const empty = (): StudyState => ({days:{}, subjects:[], exam:''});
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const storageNotice = byId('study-storage');
const feedback = byId('study-feedback');
const form = byId<HTMLFormElement>('add-subject');
const subjectsList = byId<HTMLUListElement>('subject-list');
const examInput = byId<HTMLInputElement>('exam-date');
const nameInput = form.elements.namedItem('subject') as HTMLInputElement;
const totalInput = form.elements.namedItem('topics') as HTMLInputElement;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const inRange = (value: unknown, max: number) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max;

function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
function read(fallback: StudyState): StudyState {
  try {
    if (!storageNotice.hidden) return fallback;
    const raw = localStorage.getItem(storageKey);
    if (!raw) return empty();
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object') return empty();
    const subjects = Array.isArray(value.subjects) ? value.subjects.filter((subject: Subject) =>
      subject && typeof subject.id === 'string' && typeof subject.name === 'string' && subject.name.trim() &&
      inRange(subject.total, 9999) && subject.total > 0 && inRange(subject.completed, subject.total)) : [];
    const days = Object.fromEntries(Object.entries(value.days ?? {}).filter(([key, minutes]) => datePattern.test(key) && inRange(minutes, 1440))) as Record<string,number>;
    return {days, subjects, exam: typeof value.exam === 'string' && datePattern.test(value.exam) && Number.isFinite(Date.parse(value.exam)) && new Date(value.exam).toISOString().slice(0,10) === value.exam ? value.exam : ''};
  } catch (error) {
    if (error instanceof SyntaxError) return empty();
    storageNotice.hidden = false;
    return fallback;
  }
}
let state = read(empty());
function update(change: (next: StudyState) => void) {
  state = read(state);
  change(state);
  try { localStorage.setItem(storageKey, JSON.stringify(state)); }
  catch { storageNotice.hidden = false; }
  render();
}
function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} h` : '', rest || !hours ? `${rest} min` : ''].filter(Boolean).join(' ');
}
function renderSummary() {
  const today = new Date();
  const key = dateKey(today);
  const minutes = state.days[key] ?? 0;
  const firstDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
  const firstKey = dateKey(firstDay);
  const weekly = Object.entries(state.days).reduce((total, [date, count]) => total + (date >= firstKey && date <= key ? count : 0), 0);
  byId('study-time').textContent = duration(minutes);
  byId('week-time').textContent = `${duration(weekly)} over the last 7 days`;
  byId<HTMLButtonElement>('subtract-time').disabled = minutes === 0;
  byId<HTMLButtonElement>('add-time').disabled = minutes >= 1440;
  const totals = state.subjects.reduce((sum, row) => ({total: sum.total + row.total, completed: sum.completed + row.completed}), {total:0, completed:0});
  const percent = totals.total ? Math.round(100 * totals.completed / totals.total) : 0;
  byId('syllabus-percent').textContent = `${percent}%`;
  byId<HTMLProgressElement>('syllabus-progress').value = percent;
  byId('syllabus-caption').textContent = totals.total ? `${totals.completed} of ${totals.total} topics complete` : 'Add a subject to start tracking topics.';
  examInput.value = state.exam;
  const daysLeft = Math.round((Date.parse(state.exam) - Date.parse(key)) / 86400000);
  byId('exam-count').textContent = !state.exam ? 'Set a date' : daysLeft === 0 ? 'Today' : daysLeft < 0 ? 'Exam passed' : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}`;
}
function renderSubjects() {
  const focused = subjectsList.contains(document.activeElement) ? document.activeElement as HTMLButtonElement : null;
  const rows = state.subjects.map(subject => {
    const row = document.createElement('li');
    const text = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = subject.name;
    const count = document.createElement('small');
    count.textContent = `${subject.completed} of ${subject.total} topics complete`;
    text.append(name, count);
    const controls = document.createElement('div');
    controls.className = 'controls';
    for (const [action, label, accessible] of [['less', '−1', 'Mark one topic incomplete'], ['more', '+1', 'Complete one topic'], ['remove', 'Remove', 'Remove subject']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.dataset.action = action;
      button.dataset.subject = subject.id;
      button.className = action;
      button.ariaLabel = `${accessible} — ${subject.name}`;
      button.disabled = (action === 'less' && subject.completed === 0) || (action === 'more' && subject.completed === subject.total);
      controls.append(button);
    }
    row.append(text, controls);
    return row;
  });
  subjectsList.replaceChildren(...rows);
  if (focused) {
    const buttons = Array.from(subjectsList.querySelectorAll('button:not(:disabled)')) as HTMLButtonElement[];
    const same = buttons.find(el => el.dataset.subject === focused.dataset.subject && el.dataset.action === focused.dataset.action);
    (same ?? buttons.find(el => el.dataset.subject === focused.dataset.subject) ?? nameInput).focus();
  }
}
function render() { renderSummary(); renderSubjects(); }
for (const [id, delta] of [['add-time', 15], ['subtract-time', -15]] as const) {
  byId(id).addEventListener('click', () => {
    const key = dateKey(new Date());
    update(next => { next.days[key] = Math.max(0, Math.min(1440, (next.days[key] ?? 0) + delta)); });
    feedback.textContent = `Today’s study time is ${duration(state.days[key])}.`;
  });
}
examInput.addEventListener('change', () => {
  if (!examInput.reportValidity()) return;
  const date = examInput.value;
  update(next => { next.exam = date; });
  feedback.textContent = date ? 'Exam date saved.' : 'Exam date cleared.';
});
form.addEventListener('submit', event => {
  event.preventDefault();
  const name = nameInput.value.trim();
  const total = totalInput.valueAsNumber;
  if (!name) { nameInput.setCustomValidity('Enter a subject name.'); nameInput.reportValidity(); return; }
  if (!form.reportValidity()) return;
  update(next => { next.subjects.push({id:crypto.randomUUID(), name, total, completed:0}); });
  feedback.textContent = `${name} added with ${total} ${total === 1 ? 'topic' : 'topics'}.`;
  form.reset();
  nameInput.focus();
});
nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
subjectsList.addEventListener('click', event => {
  const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
  if (!button) return;
  const subject = state.subjects.find(row => row.id === button.dataset.subject);
  if (!subject) return;
  const action = button.dataset.action;
  if (action === 'remove' && !confirm(`Remove ${subject.name} and its topic progress?`)) return;
  update(next => {
    if (action === 'remove') {
      next.subjects = next.subjects.filter(row => row.id !== subject.id);
      feedback.textContent = `${subject.name} removed.`;
      return;
    }
    const current = next.subjects.find(row => row.id === subject.id);
    if (!current) return;
    current.completed = Math.min(current.total, Math.max(0, current.completed + (action === 'more' ? 1 : -1)));
    feedback.textContent = `${current.name}: ${current.completed} of ${current.total} topics complete.`;
  });
});
window.addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) { state = read(state); render(); }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) {state = read(state); render();} });
let displayDate = dateKey(new Date());
window.setInterval(() => {
  const now = dateKey(new Date());
  if (now !== displayDate) { displayDate = now; renderSummary(); }
}, 60000);
render();
byId('study-dashboard').hidden = false;
