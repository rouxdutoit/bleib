// SPDX-License-Identifier: AGPL-3.0-or-later
import { docs, type Block } from '../src/i18n/pages';
import { INSTALL } from '../src/config/install';
import { releaseUpdated, routes, t, type Lang, type RouteKey } from '../src/i18n/strings';

const languages = ['en', 'de'] as const;
const labels = { en: 'English', de: 'Deutsch' };
const documentKeys = Object.keys(routes).filter(
  (key): key is keyof typeof docs.en => key !== 'home',
);

function link(label: string, path: string, site: URL) {
  return `[${label}](${new URL(path, site).href})`;
}

function availability(lang: Lang, site: URL) {
  const npm = link('@bleib/wallet', INSTALL.walletCli.url, site);
  const timeline = link(lang === 'de' ? 'Entwicklungsfahrplan' : 'Development timeline', routes.developers[lang] + '#roadmap', site);
  const status = lang === 'de'
    ? `Die erste öffentliche Version von bleib (0.10.x) ist für Chrome, Edge und Firefox in Prüfung. Das Befehlszeilenprogramm ${npm} (${INSTALL.walletCli.version}) gibt es auf npm. Mit npx @bleib/wallet siehst du die verfügbaren Befehle. Es verbindet KI-Apps mit bleib, sobald die Browser-Erweiterung in Version 0.10 installiert ist. Mehr im ${timeline}.`
    : `bleib 0.10.x, the first public release, is in review for Chrome, Edge and Firefox. The ${npm} command-line tool (${INSTALL.walletCli.version}) is on npm. Run npx @bleib/wallet to see its commands. It connects AI apps to bleib once the 0.10 browser extension is installed. See the ${timeline}.`;
  return `${status} ${releaseUpdated[lang]}`;
}

export function renderIndex(site: URL) {
  const sections = languages.map((lang) => {
    const { hero } = t(lang);
    const title = `${hero.title.join(' ')}`;
    const description = `${hero.eyebrow}. ${hero.sub.join(' ')} ${availability(lang, site)}`;
    const links = [
      `- ${link(title, routes.home[lang], site)}: ${description}`,
      ...documentKeys.map((key) => {
        const { title, description } = docs[lang][key];
        return `- ${link(title, routes[key][lang], site)}: ${description}`;
      }),
    ];
    return `## ${labels[lang]}\n\n${links.join('\n')}`;
  });

  return [
    '# bleib',
    `> ${t('en').meta.description}`,
    ...sections,
    `## Full site text\n\n- ${link('English and German', '/llms-full.txt', site)}`,
  ].join('\n\n') + '\n';
}

function bullets(items: readonly string[]) {
  return items.map((item) => `- ${item}`).join('\n');
}

function renderBlock(block: Block, site: URL) {
  if ('list' in block) return bullets(block.list);
  if ('never' in block) return bullets(block.never);
  if ('address' in block) return block.address.join('\n');
  if ('code' in block) return ['```', block.code, '```'].join('\n');
  if ('commands' in block) return ['```', ...block.commands, '```'].join('\n');
  if ('rows' in block) return bullets(block.rows.map(({ k, v }) => `${k}: ${v}`));
  if ('tiles' in block) return bullets(block.tiles.map(({ t, d, tag }) =>
    `${t}${tag ? ` (${tag})` : ''}: ${d}`,
  ));
  if ('refs' in block) return bullets(block.refs.map(({ name, href, v }) =>
    `${link(name, href, site)}: ${v}`,
  ));
  if ('compare' in block) {
    const { labels, rows } = block.compare;
    return bullets(rows.map(({ name, href, description, source, cost, sourceStatus }) => [
      `${link(name, href, site)}: ${description}`,
      `  - ${labels.source}: ${labels.status[sourceStatus]}${source ? ` · ${source}` : ''}`,
      `  - ${labels.cost}: ${cost}`,
    ].join('\n')));
  }
  if ('memory' in block) {
    const m = block.memory;
    return [`${m.title} (${m.note})`, ...m.groups.map((g) => `${g.h}:\n${bullets(g.items.map(({ t, q }) => `${t} (${m.from}: ${m.quotes[0]}${q}${m.quotes[1]})`))}`)].join('\n\n');
  }
  return block.p;
}

function renderHome(lang: Lang, site: URL) {
  const { hero, story, finale, footer } = t(lang);
  return [
    `### ${hero.title.join(' ')}`,
    new URL(routes.home[lang], site).href,
    hero.eyebrow,
    ...hero.sub,
    availability(lang, site),
    `#### ${story.label}`,
    ...story.scenes.flatMap(({ h, p, more }) => [
      `##### ${h.join(' ')}`,
      p,
      link(more.label, routes[more.to as RouteKey][lang] + more.hash, site),
    ]),
    `#### ${finale.h}`,
    finale.p,
    footer.fine,
  ];
}

export function renderFullText(site: URL) {
  const sections = languages.flatMap((lang) => [
    `## ${labels[lang]}`,
    ...renderHome(lang, site),
    ...documentKeys.flatMap((key) => {
      const doc = docs[lang][key];
      const parts = [`### ${doc.title}`, new URL(routes[key][lang], site).href, ...doc.intro];
      if (doc.cta) parts.push(link(doc.cta.label, doc.cta.href, site));
      if (doc.hub) parts.push(bullets(doc.hub.map(({ to, t, d }) =>
        `${link(t, routes[to][lang], site)}: ${d}`,
      )));
      for (const { h, blocks } of doc.sections) {
        parts.push(`#### ${h}`, ...blocks.map((block) => renderBlock(block, site)));
      }
      return parts;
    }),
  ]);
  return ['# bleib', ...sections].join('\n\n') + '\n';
}
