// Keep answers, follow-ups and evidence links tied to the same milestones as the timeline.
export const isDeansList = event => /^deans?-list-/.test(event.id);
const groups = {
  year: { label: 'milestones', noun: ['milestone', 'milestones'], match: () => true },
  deans: { label: 'Dean’s List', noun: ['semester', 'semesters'], match: isDeansList },
  honors: { label: 'Honors', noun: ['honor', 'honors'], match: event => isDeansList(event) || event.honor === true },
  courses: { label: 'Certificates & training', noun: ['course certificate', 'course certificates'], match: event => Boolean(event.credentialIssuer) },
  attended: { label: 'Events I took part in', noun: ['event', 'events'], match: event => /\b(?:attended|presented|co-presented|participated|gave a talk)\b/i.test(event.desc) },
};

const termPattern = /\b(spring|summer|fall|autumn|winter)\b/;
const shortPeriod = /^(?:(?:and|but|actually|sorry|no|i meant|what about|how about|tell me about|what is in|show me|just|in|for|the year) )*(?:(?:spring|summer|fall|autumn|winter)(?: of)? )?20\d\d(?: instead)?$/;
const yearOverview = /\b(?:what (?:else )?(?:happened|did you (?:do|get up to)|(?:was|were) you (?:doing|up to))|your (?:work|activities|journey)|(?:the |your )?(?:events|milestones|highlights|timeline)) (?:back |way back )?(?:in |during |from |for |of )?(?:the year )?20\d\d$|\bwhat was 20\d\d like(?: for you)?$|\b20\d\d (?:timeline|milestones|highlights|year in review)\b/;
const sourceTerms = /\b(?:verif(?:y|ied|ication)|proof|sources?|official|rosters?|evidence|confirm|documented|accreditation|accredation|issued|issuer)\b/;
const sourceFollowup = /^(?:links?|proof|sources?|official (?:page|website|record|source)|(?:show me|what is|where is|can i (?:have|see|open)) (?:the |your )?(?:(?:actual|official) )?(?:sources?|proof|links?|evidence|roster|certificates?)(?: for (?:this|that|those))?|(?:how|where) (?:do|can|could) i (?:verify|confirm|check|see|find|read) (?:this|that|those|it|them|the (?:official )?(?:sources?|roster|list))|who (?:issued|awarded|published) (?:it|them|those|these))$/;
const more = /^(?:(?:show|tell|give) me )?(?:more(?: from that year)?|the (?:next|remaining|other) (?:entries|milestones|events)|what else(?: did you do(?: that year)?)?|anything else(?: that year)?)$/;
const pageSize = 3;

// “2023 has 7 milestones on my timeline. Here are the first 3:”
function listLead([one, many], period, total, offset, count) {
  const noun = total === 1 ? one : many;
  const intro = period ? `**${period}** has ${total} ${noun} on my timeline.` : `My timeline has ${total} ${noun}.`;
  if (!offset && count === total) return intro.replace(/\.$/, ':');
  if (!offset) return `${intro} Here are the first ${count}:`;
  const last = offset + count === total;
  if (last) return count === 1 ? 'Here’s the last one:' : `Here are the last ${count}:`;
  return `Here are ${many} ${offset + 1}–${offset + count} of ${total}:`;
}

function linked(event, label = event.title) {
  return `[${label}](#/timeline/${event.id})`;
}

const listTerms = new Intl.ListFormat('en-US');

export function deansListSentence(terms) {
  return terms.length ? `I made Kean University’s **Dean’s List** in ${listTerms.format(terms.map(event => linked(event, event.date)))}.` : '';
}

function academicRecords(terms) {
  const first = terms[0];
  const profile = first.link ? ` [${first.linkLabel}](${first.link})` : '';
  const dates = listTerms.format(terms.map(event => event.date));
  const records = terms.length > 1 ? 'these terms in my Dean’s List letters' : 'this term in my Dean’s List letter';
  return `${dates} · Kean confirmed ${records} and transcript. Those records are private.${profile}`;
}

function sourceLine(event) {
  const label = isDeansList(event) ? event.date : event.title;
  if (isDeansList(event) && event.honorSource === 'letter') return academicRecords([event]);
  if (isDeansList(event) && event.honorSource !== 'roster') {
    const background = event.link ? ` [${event.linkLabel || 'University information'}](${event.link}).` : '';
    return `${linked(event, label)} is recorded in my portfolio. I don’t have a university announcement naming me for that semester here.${background}`;
  }
  const issuer = event.credentialIssuer ? ` (${event.credentialIssuer})` : '';
  if (event.evidenceNote) {
    const reference = event.link ? ` [${event.linkLabel || event.org}](${event.link})` : '';
    return `${label}${issuer} · ${event.evidenceNote}${reference}`;
  }
  if (!event.link) return `${linked(event, label)}${issuer} has my account of the milestone. I don’t have a public source attached to it here.`;
  return `${label}${issuer} · [${event.linkLabel || event.org}](${event.link})`;
}

function details(event) {
  return {
    tag: 'Timeline', behavior: 'timeline', title: event.title,
    body: [`${event.date} · ${event.org}`, event.desc, event.evidenceNote].filter(Boolean).join('\n\n') + `\nRead more: ${linked(event, 'Open this milestone')}`,
    actions: [{ tab: 'timeline', card: event.id, label: event.title }],
    suggestions: ['Where can I verify that?', `What else happened in ${event.year}?`],
  };
}

export function timelineCardContext(event) {
  const scope = isDeansList(event) ? 'deans' : event.credentialIssuer ? 'courses' : 'year';
  return { kind: 'timeline', scope, year: event.year, issuer: event.credentialIssuer, shown: [event.id] };
}

export function createTimelineGuide(events) {
  const names = [];
  const issuerNames = new Map();
  for (const event of events) {
    if (!event.credentialIssuer && !event.guideAliases) continue;
    if (event.credentialIssuer) {
      const name = event.credentialIssuer.toLowerCase();
      issuerNames.set(name.split(/[^a-z0-9]+/)[0], event.credentialIssuer);
      issuerNames.set(name, event.credentialIssuer);
    }
    for (const name of [event.title, event.id.replaceAll('-', ' '), ...(event.guideAliases || [])]) {
      const normalized = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (normalized) names.push({ phrase: ` ${normalized} `, event });
    }
  }
  names.sort((a, b) => b.phrase.length - a.phrase.length);
  return (query, context) => {
    const padded = ` ${query} `;
    const named = names.find(item => padded.includes(item.phrase))?.event;
    let issuer;
    for (const [name, value] of issuerNames) {
      if (padded.includes(` ${name} `)) { issuer = value; break; }
    }
    return timelineReply(query, context, events, named, issuer);
  };
}

function timelineReply(query, context, events, named, requestedIssuer) {
  const previous = context?.kind === 'timeline' ? context : undefined;
  const yearText = query.match(/\b20\d\d\b/)?.[0];
  const requestedYear = yearText ? Number(yearText) : undefined;
  const semester = query.match(termPattern)?.[1]?.replace('autumn', 'fall');
  const explicitDean = /\bdean(?:s| s)? (?:honors? )?list\b/.test(query);
  const explicitCourses = /\b(?:certificates?|credentials?|certifications?)\b/.test(query);
  if (!named && previous?.shown?.length === 1 && /^(?:did you (?:actually )?(?:attend|go(?: to)?|participate in)(?: (?:it|that|the (?:conference|event|summit)))?(?: in person)?|(?:was|were) you (?:actually )?there(?: in person)?)$/.test(query)) {
    const event = events.find(item => item.id === previous.shown[0]);
    if (event?.evidenceNote) return { reply: details(event), context: previous };
  }
  if (named && !sourceTerms.test(query) && (!yearText || named.year === requestedYear)) {
    return { reply: details(named), context: timelineCardContext(named) };
  }
  const coursera = /\bcoursera\b/.test(query);
  const asksCourses = (explicitCourses && (requestedYear || requestedIssuer || coursera || /\bcourses?\b/.test(query)
    || /^(?:(?:what|which|any|your) )?(?:(?:professional|industry|course) )?(?:certificates?|certifications?)(?: (?:have you (?:earned|received)|do you (?:have|hold)))?$/.test(query)))
    || (requestedIssuer || coursera) && /\b(?:courses?|training|modules?)\b/.test(query);
  const asksHonors = /\b(?:awards?|honors?|recognitions?)\b/.test(query) && (requestedYear || previous?.year);
  const asksAttendance = /\b(?:events?|conferences?|workshops?)\b/.test(query) && /\b(?:attend|attended|went to|go to|participate in)\b/.test(query) && (requestedYear || previous?.year);
  const scope = named ? timelineCardContext(named).scope : explicitDean ? 'deans' : asksCourses ? 'courses'
    : asksHonors ? 'honors' : asksAttendance ? 'attended' : undefined;
  const asksYear = requestedYear && (shortPeriod.test(query) || yearOverview.test(query));
  const continueScope = previous?.scope && (shortPeriod.test(query)
    || /^(?:(?:and|what about|how about|in|for) )?(?:spring|summer|fall|autumn|winter)$/.test(query));
  const asksMore = previous?.next && more.test(query);
  const asksSource = scope && sourceTerms.test(query) || previous?.shown?.length && sourceFollowup.test(query);
  const asksAllTerms = ['deans','honors'].includes(previous?.scope) && /\b(?:all|which|what|other) (?:the )?(?:semesters|terms)\b/.test(query);
  const googleQuestion = requestedIssuer === 'Google' || previous?.issuer === 'Google' && !requestedIssuer && !named;
  const fullCertificate = googleQuestion && /\b(?:whole|full|entire|professional)\b/.test(query) && /\b(?:certificate|certification)\b/.test(query);
  const notificationDate = (explicitDean || previous?.scope === 'deans') && /\b(?:when|date|day)\b/.test(query)
    && /\b(?:notify|notified|letter|announced?|announcement|publish(?:ed)?|post(?:ed)?)\b/.test(query);

  if (!scope && !asksYear && !continueScope && !asksMore && !asksSource && !asksAllTerms && !fullCertificate && !notificationDate) {
    if (!previous?.shown?.length) return null;
    const ordinal = query.match(/^(?:(?:tell me (?:more )?about|what was|show me) )?(?:the )?(first|second|third|last) (?:one|milestone|event|course)$/)?.[1];
    const index = { first: 0, second: 1, third: 2, last: previous.shown.length - 1 }[ordinal];
    const event = events.find(item => item.id === previous.shown[index]);
    if (event) return { reply: details(event), context: { ...previous, shown: [event.id] } };
    if (previous.shown.length === 1 && /^(?:tell me (?:more|about it)|what (?:was that|did you do (?:there|here))|what was it about)$/.test(query)) {
      const current = events.find(item => item.id === previous.shown[0]);
      return current && { reply: details(current), context: previous };
    }
    return null;
  }
  const filter = asksAllTerms || notificationDate ? 'deans' : scope || (continueScope || asksMore || asksSource || fullCertificate ? previous?.scope : undefined) || 'year';
  const allYears = asksAllTerms || scope && /\b(?:ever|all|semesters|terms|overall)\b/.test(query);
  const year = requestedYear ?? named?.year ?? (allYears ? undefined : previous?.year);
  const term = semester || (asksSource && !scope && !asksAllTerms ? previous?.term : undefined);
  const issuer = filter === 'courses' && (requestedIssuer || (!scope || continueScope ? previous?.issuer : undefined));
  const platform = filter === 'courses' && (coursera ? 'Coursera' : !scope || continueScope ? previous?.platform : undefined);
  let matches = events.filter(event => (!year || event.year === year) && groups[filter].match(event)
    && (!term || event.date.toLowerCase().includes(term)) && (!issuer || event.credentialIssuer === issuer)
    && (!platform || event.org.includes(platform)) && (!named || event.id === named.id));
  if ((asksSource || notificationDate) && !scope && !yearText && !semester) matches = matches.filter(event => previous.shown.includes(event.id));
  matches.sort((a, b) => a.year - b.year || Number(a.dateTime.length === 4) - Number(b.dateTime.length === 4) || a.dateTime.localeCompare(b.dateTime));
  const offset = asksMore && !scope && !asksSource ? previous.next ?? 0 : 0;
  const shown = filter === 'deans' ? matches : matches.slice(offset, offset + pageSize);
  const period = [term && term[0].toUpperCase() + term.slice(1), year].filter(Boolean).join(' ');
  const title = asksSource && shown.length === 1 ? `Source · ${isDeansList(shown[0]) ? shown[0].date : shown[0].title}`
    : filter === 'year' ? `${year} in the timeline` : [groups[filter].label, period].filter(Boolean).join(' · ');
  const lines = [];
  if (!shown.length) {
    lines.push(matches.length ? 'Those are all the entries I’ve recorded for that selection.'
      : `I don’t have ${filter === 'deans' ? 'a Dean’s List entry' : filter === 'courses' ? 'a course certificate' : 'an entry'}${period ? ` for **${period}**` : ''} in my timeline.`);
  } else if (notificationDate) {
    lines.push(...shown.map(event => `${linked(event, event.date)} · ${event.desc}`));
  } else if (asksSource) {
    const sources = filter === 'deans'
      ? [...shown].sort((a, b) => Number(b.honorSource === 'roster') - Number(a.honorSource === 'roster')) : shown;
    const sourcesByTerm = sources.filter(event => event.honorSource === 'letter');
    // One sentence can explain the private evidence for multiple semesters.
    if (filter === 'deans' && sourcesByTerm.length > 1 && sourcesByTerm.every(event => event.link === sourcesByTerm[0].link)) {
      lines.push(...sources.filter(event => event.honorSource !== 'letter').map(sourceLine));
      lines.push(academicRecords(sourcesByTerm));
    } else {
      lines.push(...sources.map(sourceLine));
    }
  } else if (filter === 'deans') {
    lines.push(deansListSentence(shown));
  } else {
    if (fullCertificate) lines.push('I can verify individual courses here. I don’t have a completion record for the whole professional certificate in this timeline.');
    const items = shown.map(event => filter === 'courses'
      ? `• ${linked(event)} (${event.credentialIssuer}, ${event.date})` : `• ${event.date}: ${linked(event)}`);
    lines.push(`${listLead(groups[filter].noun, period, matches.length, offset, shown.length)}\n${items.join('\n')}`);
  }
  const next = offset + shown.length;
  const suggestions = [];
  if (next < matches.length) suggestions.push('Show me more');
  if (shown.length && !asksSource) suggestions.push('Where can I verify that?');
  suggestions.push('Show me the whole timeline');
  const reply = { tag: 'Timeline', behavior: 'timeline', title, body: lines.join('\n\n'), suggestions: suggestions.slice(0, 2),
    actions: [{ tab: 'timeline', label: 'Open timeline' }] };
  if (filter === 'deans') reply.topicId = 'about';
  return { reply, context: { kind: 'timeline', scope: filter, year, term, issuer, platform, next, shown: shown.map(event => event.id) } };
}
