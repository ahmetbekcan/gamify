import { asList, columnFor, columnsOf, docOf, isSpecial, templateOf } from './gdd.js';

const demote = md => md.replace(/^##\s/gm, '### ');

// A feature plus everything it depends on, directly or indirectly.
export function dependencies(game, slug) {
  const seen = new Set([slug]), out = [];
  const visit = s => {
    for (const d of asList(game.features.find(f => f.slug === s)?.data.depends_on)) {
      if (seen.has(d)) continue;
      seen.add(d);
      const f = game.features.find(x => x.slug === d);
      if (f) { out.push(f); visit(d); }
    }
  };
  visit(slug);
  return out;
}

function sectionText(game, s) {
  const { data, body } = docOf(game, s.id);
  const lines = [];
  if (s.id === 'overview') {
    if (data.pitch) lines.push(data.pitch);
    const facts = [['Genre', data.genre], ['Platform', data.platform]].filter(f => f[1]).map(f => `- ${f[0]}: ${f[1]}`);
    if (facts.length) lines.push(facts.join('\n'));
  }
  if (s.id === 'art-direction') {
    const palette = asList(data.palette);
    if (palette.length) lines.push('### Color palette\n\n' + palette.map(c => `- ${c.hex}${c.name ? `: ${c.name}` : ''}`).join('\n'));
    if (game.images.length) lines.push('### Reference images\n\n' + game.images.map(i => {
      const note = data.image_notes?.[i];
      return `- ${game.dir}/art/${i}${note ? `: ${note}` : ''}`;
    }).join('\n'));
  }
  if (body.trim()) lines.push(demote(body.trim()));
  return lines.join('\n\n');
}

const statusOf = (game, f) => columnFor(columnsOf(game), f.data.status).title.toLowerCase();
const featureText = (game, f) => {
  const meta = [`status: ${statusOf(game, f)}`, f.data.priority && `priority: ${f.data.priority}`].filter(Boolean).join(', ');
  return `(${meta})${f.body.trim() ? `\n\n${demote(f.body.trim())}` : ''}`;
};

// Which parts can be included, and which are on by default for this kind of prompt.
export function contextParts(game, slug) {
  const core = ['overview', 'core-loop', 'technical'];
  const sections = templateOf(game).filter(s => s.show !== false);
  const parts = sections.filter(s => !isSpecial(s.id))
    .map(s => ({ id: s.id, title: s.title, text: sectionText(game, s), on: !slug || core.includes(s.id) }));
  const log = sections.find(s => s.id === 'decisions');
  const decisions = log && docOf(game, 'decisions').body.trim();
  parts.push({ id: 'decisions', title: log?.title, text: decisions && `Already decided. Do not suggest changing these.\n\n${demote(decisions)}`, on: true });
  const deps = slug ? dependencies(game, slug) : [];
  if (slug) parts.push({ id: 'deps', title: 'Features it depends on', on: true,
    text: deps.map(f => `### ${f.data.title || f.slug}\n\n${featureText(game, f).replace(/^### /gm, '#### ')}`).join('\n\n') });
  const others = game.features.filter(f => f.slug !== slug && !deps.includes(f));
  parts.push({ id: 'others', title: slug ? 'Names of other features' : 'Features', on: !slug,
    text: slug ? others.map(f => `- ${f.data.title || f.slug} (${statusOf(game, f)})`).join('\n')
      : others.map(f => `### ${f.data.title || f.slug}\n\n${featureText(game, f).replace(/^### /gm, '#### ')}`).join('\n\n') });
  return parts.filter(p => p.text);
}

export function buildContext(game, slug, include) {
  const title = game.docs.game.data.title || game.slug;
  const f = slug && game.features.find(x => x.slug === slug);
  const out = [f
    ? `I am making a game called "${title}". Help me build one feature: "${f.data.title || f.slug}". Use the design notes below. Ask me if something important is missing.`
    : `I am making a game called "${title}". These are its design notes. Use them as the source of truth.`,
    `The original files are in ${game.dir}`];
  if (f) out.push(`# Feature to build: ${f.data.title || f.slug}\n\n${featureText(game, f)}`);
  for (const p of contextParts(game, slug)) if (include.includes(p.id)) out.push(`# ${p.title}\n\n${p.text}`);
  return out.join('\n\n') + '\n';
}
