import { TABS } from './content.js';
import { esc } from './util.js';

// Match milestones to the project, chapter or program pictured on its card.
const milestoneCards = {
  'radio-2026': 'cyber-talk-wknj',
  'phd4free-2026': 'wicys-secretary',
  'nextgen-vice-president': 'nextgen-cyber',
  'nextgen-membership': 'nextgen-cyber',
  'nextgen-roblox': 'nextgen-cyber',
  'wicys-ctf-training': 'wicys-secretary',
  'wicys-membership-2024': 'wicys-secretary',
  'acm-membership-2024': 'spyder-verse',
  'acm-java-linear-search': 'spyder-verse',
  'acm-research-exposition-2025': 'spyder-verse',
  'pyopensci-contributor-credit': 'open-source-contributions',
  'fitz-virtual-try-on': 'fitz-virtual-try-on',
  'breakbricks-roblox': 'breakbricks-roblox',
  'sonder-figbuild': 'sonder',
  'wicys-secretary': 'wicys-secretary',
  'fall-internship': 'mobile-acdc',
  'capture-the-smart-tag': 'mobile-acdc',
  'gmis-2026': 'where-is-gen-z-living',
  'samurai-paid': 'code-samurai-paid-peer-mentor',
  'cougarctf-2027': 'cougarctf-2027',
  'steam-camp': 'steam-camp-teaching',
  'china-2026': 'young-envoys-scholarship',
  pocketwatch: 'pocketwatch',
  'ur2phd-showcase': 'debate-coach',
  'ifwy-seoul': 'ifwy-explorer-seoul',
  'gmis-2025': 'adaptive-learning-with-llms',
  'ifwy-cornell': 'ifwy-explorer-seoul',
  'samurai-volunteer': 'code-samurai-volunteer-peer-mentor',
  'spyder-verse': 'spyder-verse',
  'kean-start': 'well-program',
  'well-program': 'well-program',
  'well-presentation': 'well-program',
};
const cards = new Map(Object.values(TABS).flatMap(section => section.cards || []).map(card => [card.id, card]));

// These events have their own issuer or host, independent of a portfolio card.
const eventMarks = {
  'debate-coach': 'ur2phd.webp',
  'deloitte-cyber-simulation': 'deloitte.svg',
  'github-introduction-2026': 'microsoft-learn-github.svg',
  'google-foundations-of-cybersecurity': 'google.svg',
  'google-manage-security-risks': 'google.svg',
  'codepath-tip103': 'codepath.svg',
  'codepath-interview-prep': 'codepath.svg',
  'citi-research-ethics': 'citi-program.svg',
  'lsamp-scholar-selection': 'gs-lsamp.webp',
  'pycon-2024': 'pycon-2024.svg',
  'upe-induction': 'upe-key.webp',
  'deans-list-fall-2023': 'kean-university.svg',
  'deans-list-fall-2024': 'kean-university.svg',
  'deans-list-spring-2025': 'kean-university.svg',
  'deans-list-spring-2026': 'kean-university.svg',
};

// Preview dimensions and, for raster marks, the width of the native master.
const logoSizes = {
  'cougarctf.svg': [504, 572], 'pocketwatch.svg': [44, 44], 'roblox-r.webp': [198, 223],
  'tryon-fitz.svg': [118, 62],
  'kean-acm.webp': [192, 192, 2030], 'pyopensci.webp': [342, 191, 831],
  'gmis.webp': [395, 169, 1519], 'ur2phd.webp': [432, 118, 892],
  'cahsi-current-dark.webp': [749, 205],
  'kean-university.svg': [619, 168], 'npcir.webp': [384, 165, 1970],
  'port-authority.svg': [200, 96], 'cyber-talk.webp': [192, 224, 580],
  'kean-wicys.webp': [362, 186, 610], 'code-samurai.webp': [192, 191, 659],
  'young-envoys.svg': [1217, 589], 'ifwy.svg': [1313, 268], 'nextgen-cyber.webp': [192, 205, 717],
  'cra.svg': [441, 197], 'figma.svg': [40, 60], 'deloitte.svg': [182, 34],
  'microsoft-learn-github.svg': [102, 102], 'google.svg': [74, 24],
  'codepath.svg': [269, 24], 'citi-program.svg': [169, 77], 'pycon-2024.svg': [304, 49],
  'gs-lsamp.webp': [192, 182, 284], 'upe-key.webp': [108, 224, 1680],
};

function organizationMark(org, milestone = false, linkMilestone = false) {
  const url = (!milestone || linkMilestone) && /^https:\/\//i.test(org.url || '') ? org.url : '';
  const decorative = milestone && !url;
  const className = `work-mark ${milestone ? 'milestone-mark' : 'card-identity'}${milestone && url ? ' card-identity' : ''}`;
  const link = url ? ` href="${esc(url)}" target="_blank" rel="noreferrer" title="${esc(org.name)}" aria-label="${esc(org.name)} (opens in a new tab)"` : '';
  const tag = url ? 'a' : 'span';
  if (!org.logo) return `<${tag} class="${className}"${link}>${esc(org.name)}</${tag}>`;
  const name = org.logo.split('/').pop();
  const [width, height, nativeWidth] = logoSizes[name] || [108, 108];
  const ratio = width / height;
  const fallbackWidth = milestone ? Math.min(224, 120 * ratio) : Math.min(192, 66 * ratio);
  const sources = nativeWidth ? ` srcset="${esc(org.logo)} ${width}w, assets/logos/hires/${esc(name)} ${nativeWidth}w" sizes="auto, ${Math.round(fallbackWidth)}px"` : '';
  return `<${tag} class="${className}${ratio >= 1.65 ? ' wordmark' : ''}" style="--mark-ratio:${ratio.toFixed(4)}"${link}${decorative ? ' aria-hidden="true"' : ''}>
    <img src="${esc(org.logo)}"${sources} alt="${decorative ? '' : esc(org.name)}" width="${width}" height="${height}" loading="lazy" decoding="async">
  </${tag}>`;
}

function organizationMarks(org, milestone = false) {
  const coMarks = Array.isArray(org.coMarks) ? org.coMarks.filter(mark => mark?.logo) : [];
  if (!coMarks.length) return organizationMark(org, milestone);
  const marks = [organizationMark(org, milestone), ...coMarks.map(mark => organizationMark(mark, milestone, milestone))];
  return `<span class="work-mark-set${milestone ? ' milestone-mark-set' : ''}">${marks.join('')}</span>`;
}

export function cardVisual(card) {
  return card.org ? organizationMarks(card.org) : '';
}

export function timelineVisual(id) {
  const org = Object.hasOwn(eventMarks, id)
    ? {logo: `assets/logos/${eventMarks[id]}`}
    : cards.get(milestoneCards[id])?.org;
  return org?.logo ? organizationMarks(org, true) : '';
}

// Contributor portraits retain the source publisher's native resolution.
const portraitWidths = {
  'boyang-li': 1004, 'demetrius-hernandez': 420, dunniadenuga: 460,
  emanifesto: 460, itsnotmarvin: 420, kikidesignss: 126, lwasser: 460,
  ofek: 460, ponzek: 460, ucodery: 413, vaunty: 460, vinnypronel: 1086, willingc: 460,
};

export function portraitSources(path) {
  const id = /^assets\/people\/avatar-([\w-]+)\.webp$/.exec(path)?.[1];
  const width = portraitWidths[id];
  if (!width) return '';
  const previewWidth = id === 'itsnotmarvin' ? 216 : 108;
  return ` srcset="${esc(path)} ${previewWidth}w, assets/people/hires/avatar-${id}.webp ${width}w" sizes="auto, 36px"`;
}
