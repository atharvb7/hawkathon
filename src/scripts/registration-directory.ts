type Entry = { name: string; key: string };

const directory = new Map<string, Promise<Entry[]>>();
const fold = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');

function load(path: string) {
  let pending = directory.get(path);
  if (!pending) {
    pending = fetch(path).then(async (response) => {
      if (!response.ok) throw new Error('Directory unavailable');
      const names: string[] = await response.json();
      return names.map((name) => ({ name, key: fold(name) }));
    }).catch(() => {
      directory.delete(path);
      return [];
    });
    directory.set(path, pending);
  }
  return pending;
}

export function connectDirectory(input: HTMLInputElement, list: HTMLElement, kind: 'colleges' | 'cities') {
  let active = -1;
  let choices: string[] = [];
  let revision = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const close = () => {
    clearTimeout(timer);
    revision++;
    active = -1;
    choices = [];
    list.replaceChildren();
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };

  const choose = (choice: string) => {
    input.value = choice;
    close();
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const suggest = () => {
    close();
    const query = fold(input.value.trim());
    if (query.length < 2 || input.readOnly) return;
    const run = revision;
    timer = setTimeout(async () => {
      const group = /^[a-z]/.test(query) ? query[0] : 'other';
      const file = kind === 'colleges' ? `college-prefix/${group}.json` : `cities-${group}.json`;
      let entries = await load('/directory/' + file);
      if (revision !== run || input.readOnly || document.activeElement !== input) return;
      // Keep searches by an internal word available when there is no name prefix match.
      if (kind === 'colleges' && !entries.some((entry) => entry.key.startsWith(query))) {
        entries = await load('/directory/colleges.json');
      }
      if (revision !== run || input.readOnly || document.activeElement !== input) return;
      const exact: string[] = [];
      const prefix: string[] = [];
      const partial: string[] = [];
      for (const entry of entries) {
        if (entry.key === query) exact.push(entry.name);
        else if (entry.key.startsWith(query) && prefix.length < 8) prefix.push(entry.name);
        else if (kind === 'colleges' && entry.key.includes(query) && partial.length < 8) partial.push(entry.name);
      }
      choices = [...exact, ...prefix, ...partial].slice(0, 8);
      if (!choices.length) return;
      list.replaceChildren(...choices.map((choice, index) => {
        const item = document.createElement('div');
        item.id = `${list.id}-${index}`;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', 'false');
        item.textContent = choice;
        item.addEventListener('mousedown', (event) => event.preventDefault());
        item.addEventListener('click', () => choose(choice));
        return item;
      }));
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }, 150);
  };

  input.addEventListener('input', suggest);
  input.addEventListener('focus', suggest);
  input.addEventListener('blur', close);
  input.addEventListener('change', close);
  input.addEventListener('keydown', (event) => {
    if (!choices.length) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key === 'Enter' && active >= 0) { event.preventDefault(); choose(choices[active]); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    active = active === -1 && event.key === 'ArrowUp' ? choices.length - 1
      : (active + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length;
    const selected = list.children[active];
    for (const item of list.children) item.setAttribute('aria-selected', String(item === selected));
    input.setAttribute('aria-activedescendant', selected.id);
    selected.scrollIntoView({ block: 'nearest' });
  });
}
