/**
 * robots.txt (RFC 9309), for the scholarship finder. Pure. Our group (by product token) wins over "*";
 * the longest matching rule wins, Allow on a tie; "*" and "$" in paths are understood.
 */
export const BOT_TOKEN = 'JCCF-FUTA-ScholarshipBot';

type Rule = { allow: boolean; path: string };

function groupsOf(txt: string) {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      if (current) current.rules.push({ allow: key === 'allow', path: value });
      lastWasAgent = false;
    } else lastWasAgent = false;
  }
  return groups;
}

const toRegex = (path: string) => new RegExp(`^${path.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$').replace(/\$$/, '$')}`);

/** May our bot fetch `path` (with its query string)? */
export function robotsAllows(txt: string, path: string, token = BOT_TOKEN): boolean {
  const groups = groupsOf(txt);
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && token.toLowerCase().includes(a)));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
  let best: Rule | null = null;
  for (const r of rules) {
    if (!r.path) continue; // "Disallow:" with nothing allows everything
    if (!toRegex(r.path).test(path)) continue;
    const len = r.path.replace(/[*$]/g, '').length;
    const bestLen = best ? best.path.replace(/[*$]/g, '').length : -1;
    if (len > bestLen || (len === bestLen && r.allow && !best!.allow)) best = r;
  }
  return best ? best.allow : true;
}
