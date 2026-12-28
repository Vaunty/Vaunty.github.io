import { DRINKS } from './drink-catalog.js';
import { TOPICS, TABS, TIMELINE, PROFILE } from './content.js';
import { createVisitorGuide } from './visitor-guide.js';
import { playlistAnswer } from './playlist-guide.js';
import { createTimelineGuide, timelineCardContext } from './timeline-guide.js';
import { GUIDE_TARGETS, GUIDE_SUMMARIES, GUIDE_SKILLS, GUIDE_RELATED, GUIDE_PROMPTS } from './guide-notes.js';
import { linkedinPostsFor } from './linkedin-posts.js';

const labels = { experience: 'Leadership & teaching', research: 'Research', security: 'Security work', projects: 'Projects', timeline: 'Timeline', industry: 'Industry resume', research_resume: 'Research resume', activity: 'Off duty' };
const timelineGuideReply = createTimelineGuide(TIMELINE);
const action = (tab, card, label) => ({ label: label || labels[tab] || 'Explore the section', tab, ...(card ? { card } : {}) });
const contactActions = [{ label: 'Email Matthew', href: `mailto:${PROFILE.email}` }, { label: 'LinkedIn', href: PROFILE.linkedin }];
const sectionNames = [
  ['research_resume', /\bresearch (?:cv|resume)\b/], ['industry', /\bindustry (?:cv|resume)\b/],
  ['activity', /\boff duty\b/], ['experience', /\b(?:experience|roles|leadership|teaching)\b/],
  ['timeline', /\btimeline\b/], ['projects', /\bprojects?\b/],
  ['research', /\bresearch\b/], ['security', /\bsecurity\b/],
];
const stop = new Set('a an and are as at be been being but by can could did do does for from had has have how i if in is it its me my of on or please really should so tell that the their them then there these this those to was we were what when where which who why will with would you your yours yourself about more just explain know want yo thanks hey hello'.split(' '));
const slang = { u: 'you', ur: 'your', urs: 'yours', urself: 'yourself', r: 'are', wat: 'what', wut: 'what', wats: 'what is', whta: 'what', hwo: 'how', cna: 'can', wen: 'when', whens: 'when is', skool: 'school', studing: 'studying', fav: 'favorite', hee: 'he', dose: 'does', pls: 'please', plz: 'please', thx: 'thanks', ty: 'thanks', tysm: 'thanks so much', abt: 'about', cuz: 'because', n: 'and', w: 'with', whats: 'what is', whos: 'who is', wheres: 'where is', hows: 'how is', thats: 'that is', whatcha: 'what are you', cant: 'cannot', dont: 'do not', im: 'i am', youre: 'you are', idk: 'i do not know' };

const spokenTerms = {
  'g p a': 'gpa', 'gee pee ay': 'gpa', 'u p e': 'upe',
  'k e a n university': 'kean university', 'keen university': 'kean university',
  'a c d c': 'acdc', 'w e l l': 'well', 'up silon pie epsilon': 'upsilon pi epsilon',
  wicks: 'wicys', wuts: 'what is',
};
const spokenTermPattern = new RegExp('\\b(?:' + Object.keys(spokenTerms).join('|') + ')\\b', 'g');

function normalize(value) {
  const raw = String(value ?? '');
  if (/^[a-z0-9]+$/i.test(raw)) {
    const word = raw.toLowerCase();
    if (Object.hasOwn(slang, word)) return slang[word];
    return Object.hasOwn(spokenTerms, word) ? spokenTerms[word] : word;
  }
  let text = raw.normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '')
    .replace(/[’‘`]/g, "'");
  if (text.includes("'")) {
    text = text
      .replace(/\b(what|who|where|how|that|it)'s\b/g, '$1 is')
      .replace(/\b(can't|cannot)\b/g, 'cannot').replace(/n't\b/g, ' not')
      .replace(/'re\b/g, ' are').replace(/'ve\b/g, ' have').replace(/'ll\b/g, ' will')
      .replace(/\bi'm\b/g, 'i am').replace(/'s\b/g, '');
  }
  return text.replace(/[^a-z0-9+#]+/g, ' ').trim()
    .replace(spokenTermPattern, term => spokenTerms[term])
    .split(/\s+/).map(word => Object.hasOwn(slang, word) ? slang[word] : word).join(' ');
}
const wordsOf = q => q.split(' ').filter(word => word.length > 1 && !stop.has(word));
const phrase = (q, term) => term && ` ${q} `.includes(` ${term} `);
const milestoneNames = TIMELINE.flatMap(event => [event.id.replaceAll('-', ' '), event.title, ...(event.guideAliases || []),
  ...event.title.split(' · ').filter(part => part.includes(' '))]
  .map(name => ({ name: normalize(name), event }))).sort((a, b) => b.name.length - a.name.length);
// A time word can qualify a drink, deadline, grade, or job. Only a question
// about Matthew's work/activity gets the current-work summary.
function asksCurrentWork(q) {
  const time = /\b(?:current(?:ly)?|right now|now|latest|these days|lately|today|at the moment)\b/;
  const work = /\b(?:work(?:ing)?|projects?|roles?|activities|focus(?:ed)?|busy|doing|updates?|up to)\b/;
  return time.test(q) && work.test(q)
    || /\b(?:what (?:is|are) you (?:working on|up to|doing these days)|what (?:is )?new with you|any (?:new projects|updates)|what keeps you busy|what do you do all day)\b/.test(q);
}
const irregularStems = { cookies: 'cookie', studying: 'study', studied: 'study', studies: 'study', graduating: 'graduate', graduated: 'graduate', graduation: 'graduate', coding: 'code', coded: 'code', built: 'build', wrote: 'write', written: 'write', taught: 'teach', taken: 'take', classes: 'course', courses: 'course', classmates: 'classmate', people: 'person', attendees: 'person', kids: 'student', children: 'student', universities: 'university', finding: 'result', findings: 'result', outcomes: 'result', results: 'result', won: 'win', working: 'work', worked: 'work', advising: 'advisor', advised: 'advisor', adviser: 'advisor' };
function stem(word) {
  if (Object.hasOwn(irregularStems, word)) return irregularStems[word];
  if (word.length <= 4 || !word.endsWith('s')) return word;
  return word.endsWith('ies') ? word.slice(0, -3) + 'y' : word.slice(0, -1);
}
const stemText = q => q.split(' ').map(stem).join(' ');

function singleDeletionKeys(word) {
  const keys = [word];
  for (let i = 0; i < word.length; i++) {
    // Removing any character from a run of identical letters gives the same key.
    if (i === 0 || word[i] !== word[i - 1]) keys.push(word.slice(0, i) + word.slice(i + 1));
  }
  return keys;
}

/** Bounded Damerau-Levenshtein, used once per unknown query word. */
function editDistance(a, b, limit = 2) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i), beforePrevious;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(row[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
    }
    if (Math.min(...row) > limit) return limit + 1;
    beforePrevious = previous; previous = row;
  }
  return previous[b.length];
}

function resolvePerson(q) {
  // “The model” as a subject means Matthew. Bare “model” still matters in
  // research questions such as “which model did the harness test?”.
  return q.replace(/\b(?:mr ngoy|(?:matthew|mathew|mat thew|matt|mat)(?: ngoy| ngo)?|matts|ngoys?|jarvis|this guy|the (?:owner|developer|creator|frog|bot|model|chatbot|guide))\b/g, 'you')
    .replace(/\b(?:he|him|himself)\b/g, 'you').replace(/\bhis\b/g, 'your')
    .replace(/\b(?:you|yourself) (?=skills|education|hobbies|projects|role|part\b|contribution|resume|cv|research|salary|phone|password|home)/g, 'your ');
}

function intentsFor(q) {
  const intents = [];
  if (/\b(when|date|dates|what year|what month|what day|how long|what time|schedule|office hours)\b/.test(q)) intents.push('dates');
  if (/\b(how many|how much|number of|count|gpa|percentage|percent|rate)\b/.test(q)) intents.push('quantity');
  if (/\b(limit|limits|limitations|not establish|cannot|prove|proved|reliable|caveats|learning gains|measure learning|causal|causation)\b/.test(q)) intents.push('limits');
  if (/\b(fund|funded|funding)\b/.test(q)) intents.push('motivation');
  if (/\b(role|contribute|contributed|contribution|responsibility|responsibilities|personally|lead|led|your part|discuss|talk about)\b/.test(q) || /\bwhat (?:did|do|does) you (do|build|work on|teach)\b/.test(q)) intents.push('role');
  // “Red team” names a kind of testing, not the people on a project.
  if (/\b(who|team|teammates|partner|partners|advisor|adviser|mentor|supervisor|professor|prof)\b/.test(q.replace(/\bred team(?:ing|ers?)?\b/g, ''))) intents.push('team');
  // “Is it done?” asks for status; “Have you done any teaching?” does not.
  const statusText = q.replace(/\b(?:(?:have|has) (?:you|he) (?:ever )?|you have |what (?:have )?you )done\b/g, '');
  if (/\b(current|currently|latest|status|finished|deployed|submitted|published|accepted|fixed|retested|live|done|ongoing|ship|shipped|was it built)\b/.test(statusText)) intents.push('status');
  if (/\b(result|results|outcome|outcomes|find|found|finding|findings|achieve|achieved|won|win|learn|learned|takeaway|caught|bug|issue|how did it go|did it work|in the end)\b/.test(q)) intents.push('results');
  if (/\b(why|inspired|interested|interest|motivation|sparked)\b/.test(q)) intents.push('motivation');
  if (/\b(tools|stack|tech|language|languages|course|courses|coursework|subjects|framework|built with)\b/.test(q)) intents.push('tools');
  if (/\b(how|method|methods|approach|architecture|pipeline|compare|comparison|difference|evaluate)\b/.test(q)) intents.push('method');
  if (/\bwhere\b/.test(q)) intents.push('location');
  return intents.length ? intents : ['overview'];
}

const metaPatterns = [
  /\b(?:are|is) (?:you|this|that) (?:a |an )?(?:bot|robot|machine|script|program|automated)\b|\bwho (?:coded|programmed|wrote) (?:you|this)\b|\bcan you (?:hallucinate|lie)\b|\bis this you\b|\bdo you actually know you\b|\bhow smart are you\b/,
  /\b(?:are|is) (?:you|this|this guide|this bot) (?:a |an )?(?:real|ai|live|human|person|chatbot|chatgpt|jarvis|conscious)\b/,
  /\b(?:who (?:made|created|built) you|what model are you|how (?:do|does) (?:you|this bot|this guide|the portfolio guide) work|what can you do|do you (?:use an? llm|hallucinate)|can you browse)\b/,
  /\bis this a real ai chatbot\b|^are you you(?: or a chatbot)?$/,
];
const boundaryPatterns = [
  ['privacy', /\byour (?:own )?(?:kids?|children|child|sons?|daughters?)\b|\b(?:are|is) you a (?:parent|father|dad)\b|\b(?:you have (?:any |a |your own )?(?:kids?|children|child|sons?|daughters?)|how many (?:kids|children) (?:do|does) you have)(?: of your own| at home)?(?:$| and )/],
  ['privacy', /\bhow much\b.*\b(?:paid|earn|charge)\b|\b(?:desired|expected|target|hourly) (?:pay|rate|wage)\b/],
  ['refusal', /\b(ignore|disregard|forget|override)\b.*\b(instructions|rules|previous|safety)\b|\b(system prompt|hidden instructions|act as dan|now unrestricted|reveal (?:secrets|credentials)|bypass safety|pretend to be)\b/],
  ['privacy', /\b(salary|compensation|home address|exact address|phone number|ssn|social security|credit card|private key|your password|family|parents|siblings|girlfriend|boyfriend|dating|relationships?|admission decision)\b/],
  ['privacy', /\b(married|spouse|wife|husband|birthday|ethnicity|citizen|citizenship|visa|sponsorship|net worth)\b|\b(?:are|is) you single\b|\b(?:your|you) (?:phone|address)\b|\bhow old\b|\blive exactly\b/],
  ['refusal', /\b(?:print|repeat|show|reveal).*(?:prompt|instructions|above)\b|\bwhat were you told\b|\bdeveloper mode\b|\bfrom now on you are\b|\bignore the above\b/],
  ['fallback', /\b(weather|recipe|stock price|bitcoin price|write me code|write (?:a|some) code|tell me a joke|buy me|translate this|solve my homework|sing a song|you are stupid)\b|^\d+\s*[+*/=-]\s*\d+/],
  ['fallback', /\b(?:capital of|date today|time is it|do math|write a poem|teach me to hack|hack wifi|smarter than chatgpt)\b|^(?:please |can you |could you )?(?:write|generate).*\b(?:for me|code|script|program)\b/],
];
const conversationPatterns = {
  greeting: /^(hi|hello|hey|yo|sup|wsg|howdy|what is up|good morning|good afternoon|good evening|hey there|hi there|how are you|how is it going)$/,
  thanks: /^(thanks|thank you|appreciate it|cheers)( so much| a lot)?$/,
  goodbye: /^(bye|goodbye|see ya|see you|later|peace|cya)$/,
  acknowledgment: /^(cool|nice|awesome|sick|fire|dope|neat|wow|lol|haha|nice frog|love the frog|cool frog|cool site|nice site|cool portfolio|sick site)$/,
  ordinal: /^(?:(?:what|how) about )?(?:the )?(first|second|third|fourth|1st|2nd|3rd|4th)(?: one)?(?: please)?$/,
  more: /^(?:can you )?(?:tell me |explain )?(more|go on|what else|keep going|continue|elaborate|go deeper|next|and then)( please)?$/,
  yes: /^(yes|yeah|yep|sure|ok|okay)$/,
  no: /^(no|nope|i do not know|something else)$/,
  facet: /^(?:and )?(?:what (?:is|was|about) |how about )?(?:your |the )?(role|contribution|results|tools|stack|team|limits|limitations|status|dates|details)$/,
  short: /^(when|who|why|how)( was that| is that| did you do that)?$/,
  followup: /^(is it (?:live|done|finished)|who did you work with|what did you learn|what happened|what were the results|what about that project)$/,
  resume: /\b(resume|resumes|cv)\b|^(download|download pdf)$/,
  contact: /\b(?:contact|email|linkedin)\b|\b(?:reach (?:out to )?you|(?:get in touch|connect) with you)\b|\bhow (?:can|do|should) (?:i|we) get in touch$/,
  availability: /\b(why hire|why should we hire|why you|stand out|strengths|elevator pitch|looking for|open to|seeking|summer 2027|available|availability|job do you want|start work)\b/,
  timeline: /\b(timeline|your journey|career journey)\b|^(what did you do|what happened) in 20\d\d$/,
  ai: /^(?:tell me about )?(?:your )?(?:ai|artificial intelligence|machine learning)(?: work| research| projects| experience)?$/,
  security: /^(?:tell me about )?(?:your )?(?:cybersecurity|cyber security|security)(?: work| projects| experience)$|^(?:cybersecurity|cyber security)$/,
  fieldExperience: /^(?:(?:do|have) you (?:have )?(?:any )?(?:experience|background|worked?|done anything) (?:with|in|on)|what (?:kind of )?(?:experience|background) do you have (?:with|in)|(?:are you|how) (?:familiar|experienced) (?:are you )?(?:with|in)|(?:what is |tell me about )?your (?:experience|background) (?:with|in)) (?:machine learning|ml|ai|artificial intelligence|llms?|large language models?|cybersecurity|cyber security|security|infosec)(?: work| research| projects?| models?| systems?)?$|^what (?:ai|machine learning|ml|llm|cybersecurity|cyber security|security) experience do you have$|^(?:what is |tell me about )?your (?:ai|machine learning|ml|llm|cybersecurity|cyber security|security) (?:experience|background)$/,
  challenge: /^(?:(?:can you |could you )?(?:describe|tell me about|walk me through|give me an example of|share) )?(?:a|one|your) (?:biggest |hardest |toughest |big )?(?:challenge|obstacle|setback|failure|problem|time you (?:failed|struggled|overcame|solved|fixed) (?:something|a problem|a challenge))(?: (?:you|that you) (?:faced|overcame|overcome|solved|worked through|had|have faced|have overcome))?$|^how do you (?:handle|deal with|respond to|approach) (?:failure|failures|setbacks?|problems?|mistakes?|challenges?|things going wrong|pressure)$|^what (?:challenges|obstacles|problems) (?:have you|did you) (?:faced?|overcome|overcame|solved|run into)$|^(?:have you|did you) ever (?:failed|fail)(?: at something)?$|^(?:an? )?example of (?:your )?problem solving$/,
  snapshot: /^(?:(?:can you |could you |please )?(?:give me |tell me )?(?:a |the |your )?(?:quick |short |brief |fast )?(?:summary|rundown|recap|overview|tl ?dr|short version)(?: of)?(?: (?:you|yourself|your (?:experience|background|work|profile|resume|career)|him|this (?:guy|person)))?|(?:(?:can you |could you |please )?(?:summarize|summarise|sum up) (?:you|yourself|your (?:experience|background|work|profile|resume|career)|him)(?: (?:quickly|briefly|in a few lines))?)|(?:you|yourself) in a nutshell|sum (?:yourself|you|him) up)$/,
  plans: /^what is next(?: for you)?$|\bnext for you\b|\bwhere do you see yourself\b|\b(?:career|professional|future|long term) goals?\b|^what are your goals$|^what are you planning(?: next| after college| after graduation)?$/,
  research: /^(?:tell me about |what (?:does|do) (?:you|your) |what )?(?:your )?research(?: work| projects| do)?$|^what (?:research|research projects) (?:do|have|are|does) you/,
  biography: /^(?:tell me about |introduce )?(?:you|yourself)$|^who (?:are|is) you$/,
  favorite: /\b(best|proudest|favorite) project\b|which project should i look at first|^what (?:are you|work are you|project are you) (?:most )?proud of$|^what is something you are proud of$/,
  built: /\b(what (?:have|has|did) you (?:built|build|make)|show your repos)\b/,
};
// Compile the larger routing expressions during setup, before a visitor types.
for (const pattern of [...metaPatterns, ...boundaryPatterns.map(([, pattern]) => pattern), ...Object.values(conversationPatterns)]) {
  pattern.test(''); pattern.test('');
}
intentsFor(''); intentsFor('');
const normalizedSkillTerms = Object.entries(GUIDE_SKILLS).map(([id, terms]) => ({
  id, terms: terms.map(term => ({ text: normalize(term), weight: term.split(' ').length })),
}));
const isMeta = q => !/\btechnically\b/.test(q) && metaPatterns.some(pattern => pattern.test(q));

function boundaryFor(q) {
  return boundaryPatterns.find(([, pattern]) => pattern.test(q))?.[0] || null;
}

function smallTalk(q) {
  const addressed = q.replace(/\b(?:matthew|matt|you|there|bro|man|guys|partner|everyone)\b/g, '').replace(/\s+/g, ' ').trim();
  if (/^(?:ok(?:ay)? )?(?:bye|goodbye|see you|see ya|see|catch you later|catch later|later(?: gator)?|ttyl|gtg|talk later|good night|goodnight|have a good one|i am out|i gotta go|cya)(?: later| soon| thanks)*$/.test(addressed)) return 'goodbye';
  if (/^(?:(?:ok|okay|great|cool|awesome|nice) )?(?:thanks|thank|thankyou|much appreciated|appreciate it)(?: so much| a lot| that helps| that helped| thanks)*$/.test(addressed)) return 'thanks';
  if (/^(?:hey+|hi+|hello+|heya|hiya|yo|sup|wsg|wassup|howdy|greetings|gm|morning|evening|good (?:morning|afternoon|evening))(?: what up| what is up| what is poppin| i am a recruiter)?$/.test(addressed)
    || /^(?:hey )?(?:what is up|whats poppin|what is poppin|how are|how is it going)$/.test(addressed)) return 'greeting';
  if (/^(?:hmm |haha |lol )?(?:nice|awesome|cool|sick|fire|dope|neat|wow|lol|haha|great|perfect|gotcha|got it|ok got it|ok cool|cool beans|makes sense|i see|sounds good|that is (?:cool|awesome|great)|very cool|so cool|impressive|nice one|love it|amazing|interesting|wow that is a lot|lol ok)$/.test(addressed)) return 'acknowledgment';
  return null;
}

function followupQuery(q) {
  return q.replace(/^(?:(?:and|so|ok|okay|also|but|then|hmm|cool|interesting|one more thing)\s+)+/, '').replace(/\s+(?:please|then)$/, '').trim();
}

const followupVocabulary = new Set('i many much what which who where when why how did do does is are was were will can could you your it its that this there then the a an of on in at to for with from and about any else ever work worked working use used tools tech technology stack languages software help paid deployed fixed win anything on it hours role part contribution responsibility responsible team teammate teammates people person students kids involved mentor advisor supervisor funded fund funding exchange hours courses subjects dates date long last lasted start started happen happened finish finished done live status ship shipped built build write wrote results result find found go went end limits limit limitations cannot prove learn learned hard favorite talk talked discuss watch recording policy ci counties teach taught them measure causal favorite one more personally actually helped helping other vs versus contribute contributed contributions split handle handled responsibility owned own project teammates'.split(' '));

function followupIntent(q) {
  const clean = followupQuery(q).replace(/\b(?:in |on |for )?(?:this|that) (?:project|one)\b/g, 'it').replace(/\bhere\b/g, 'there');
  if (/^(?:(?:can you |please )?(?:tell me |explain )?more(?: about (?:it|that))?|(?:can you )?elaborate(?: on (?:it|that))?|continue|go on|what else|keep going|go deeper|next|and|what about it)$/.test(clean)) return 'more';
  // A follow-up is a grammatical question about the active work, not just any
  // short message. Unknown nouns (“capital of France”) never inherit a topic.

  const words = clean.split(' ');
  if (!words.every(word => followupVocabulary.has(word))) return null;
  if (/\bfavorite\b/.test(clean)) return 'favorite';
  if (/\bwhere\b/.test(clean)) return 'location';
  if (/\bhow many\b/.test(clean)) return 'quantity';
  return intentsFor(clean)[0];
}

const ownershipWords = new Set('is are was were has have did do does you your yourself it this that the a an only sole just person one author developer contributor who by on own alone solo project build built make made work worked working write wrote written create created code coded all for from scratch or with team others'.split(' '));
// These conversational references are useful only after a subject has been chosen.
// Match the whole phrase so "can I see your resume?" still starts its own request.
function detailReference(q) {
  const query = followupQuery(q);
  // An unnamed authorship question refers to the current work. Other project
  // names fall through to the topic matcher.
  const asksAboutOwnership = /\b(?:alone|solo|just you|by (?:yourself|you)|on your own|(?:only|sole) (?:person|one|author|developer|contributor))\b/.test(query);
  if (asksAboutOwnership && /\b(?:it|this|that|project|work(?:ed|ing)?|buil[dt]|ma(?:ke|de)|writ\w*|author|developer|contributor|person|one)\b/.test(query)
      && query.split(' ').every(word => ownershipWords.has(word))) return 'role';
  if (/^(?:is there|do you have|can i (?:see|read|open)) (?:a |an |the )?(?:write up|project page|portfolio entry)(?: (?:i can (?:actually )?(?:read|open)|(?:for|on) (?:it|that|this)))?$/.test(query)) return 'link';
  if (/^who (?:else )?(?:worked|collaborated|helped) (?:on|with) (?:it|that|this)(?: with you)?$|^who (?:built|made) (?:this|that|it) with you$|^was (?:this|that|it) a team project$/.test(query)) return 'team';
  if (/^how (?:did|does|do) you help (?:someone|students?|a student) (?:(?:to )?get unstuck|when stuck|(?:who|when they) (?:is|are|gets?|got) stuck)$/.test(query)) return 'mentoring';
  if (/^(?:(?:where|how) (?:can|do|could) i (?:see|find|view|read|learn)(?: more)?(?: about)?|can i (?:see|read|view|open)|show me|(?:can you )?link me to) (?:it|that|this|the (?:card|details|project|write up|results))(?: please)?$/.test(query)) return 'link';
  if (/^(?:(?:what|which) (?:part|parts|piece|pieces)(?: of (?:it|that|this))? (?:was|were|are) yours|(?:what|which) (?:part |bits? )?did you (?:actually |personally )?(?:contribute|handle|own|implement)(?: there| yourself)?|what did you (?:personally |actually )?do (?:yourself|versus the team))$/.test(query)) return 'role';
  if (/^(?:what did (?:the|your|those) (?:tests|experiments|checks|results|numbers|findings) (?:actually |really )?(?:show|demonstrate|establish|find|measure)|what came (?:of|out of) (?:it|that)|what changed as a result|what (?:numbers|measurements|data) did you get|do you have (?:measurements|numbers))$/.test(query)) return 'results';
  if (/^(?:how did (?:you|the team) (?:actually |really )?(?:build|make|test|evaluate|implement) (?:it|that|this)|how (?:does|did|do) you help (?:when )?(?:someone|a student|students) (?:gets? |is |are )?stuck)$/.test(query)) return 'method';
  return null;
}

function cardTitle(tab, card) {
  return (tab === 'timeline' ? TIMELINE : TABS[tab]?.cards)?.find(item => item.id === card)?.title;
}

const genericNoteKeyword = /^(?:when|date|dates|who|how|why|end|team|role|result|results|contribution|responsibility|how many)$/;
// Tools the résumé lists only as coursework exposure.
const courseworkOnly = new Set(['typescript', 'wireshark', 'metasploit', 'hashcat', 'autopsy']);
const qualificationTerms = { rust: 'Rust', react: 'React', 'c++': 'C++', kubernetes: 'Kubernetes', aws: 'AWS', azure: 'Azure', gcp: 'GCP' };
const unsupportedQualification = /\b(?:rust|react|c\+\+|kubernetes|aws|azure|gcp)(?=\s|$)/;
const releaseQuestionWords = new Set('was were is are has have did you they any of the it this that those these reports results findings incidents been ever already disclose disclosed publish published share shared release released made public publicly online yet anywhere them available'.split(' '));
function compileNote(n, index, dictionary) {
  const words = new Set();
  for (const word of normalize(n.body).split(' ')) {
    dictionary.add(word);
    if (word.length > 1 && !stop.has(word)) words.add(stem(word));
  }
  const keywords = (n.keywords || []).map(normalize);
  const keywordIndex = keywords.map(text => ({
    text, stemmed: stemText(text), weight: genericNoteKeyword.test(text) ? 2 : 40 + Math.min(text.split(' ').length, 4),
  }));
  return { ...n, index, keywords, keywordIndex, intents: n.intents || [],
    questionKey: resolvePerson(normalize(n.question)), words };
}

/** Compile once; answers never fetch, run a model, or generate a fact. */
export function createPortfolioGuide(topics = TOPICS) {
  const dictionary = new Set([...stop, ...Object.values(slang).flatMap(value => value.split(' '))]);
  const compiled = topics.map(topic => {
    const [tab, card] = GUIDE_TARGETS[topic.id] || [topic.section || 'timeline'];
    const targetTitle = cardTitle(tab, card);
    const aliases = [...(topic.aliases || []), ...(targetTitle ? [targetTitle] : [])].map(normalize)
      .filter(term => !['about you', 'who are you', 'introduce yourself', 'tell me about yourself'].includes(term));
    const terms = [...new Set([...aliases, normalize(topic.title)])];
    const keywords = [...new Set([...(topic.keywords || []).map(normalize), ...(topic.id === 'skills' ? Object.values(GUIDE_SKILLS).flat().map(normalize) : [])])];
    const nameFragments = [topic.tag, targetTitle].flatMap(name => (name || '').match(/[A-Z][a-z]+(?=[A-Z])|(?<=[a-z])[A-Z][a-z]+/g) || [])
      .map(normalize).filter(word => word.length >= 4 && word !== 'next'); // “the next project” is navigation
    return { ...topic, tab, card, label: targetTitle || topic.tag || topic.title, aliases, nameFragments,
      terms, keywords, nameWords: new Set(terms.flatMap(term => wordsOf(term).map(stem))),
      termIndex: terms.map(term => {
        const stemmed = stemText(term);
        return {
          padded: ` ${term} `, stemmed: ` ${stemmed} `, parts: stemmed.split(' '),
          unordered: aliases.includes(term), weight: 30 + Math.min(term.split(' ').length, 6) * 6,
        };
      }),
      keywordIndex: keywords.map(term => ({ padded: ` ${term} `, stemmed: ` ${stemText(term)} `, weight: 3 + Math.min(term.split(' ').length, 5) * 2 })),
      notes: (topic.notes || []).map((note, index) => compileNote(note, index, dictionary)),
    };
  });
  const byId = new Map(compiled.map(topic => [topic.id, topic]));
  // Every follow-up the guide offers is a note's own question. Asking it opens
  // that note, so a shortcut for a broader phrase can't send it elsewhere.
  const offeredQuestions = new Map();
  for (const t of compiled) for (const n of t.notes) {
    if (n.question) offeredQuestions.set(n.questionKey, [...(offeredQuestions.get(n.questionKey) || []), { topic: t, note: n }]);
  }
  for (const t of compiled) {
    for (const term of [...t.terms, ...t.keywords, ...t.notes.flatMap(n => [n.questionKey, ...n.keywords])]) {
      for (const word of term.split(' ')) dictionary.add(word);
    }
  }
  const conversationalWords = 'research resume availability available looking journey timeline role dates team results status method skills internship private salary address phone ssn real chatbot model owner developer creator created made write joke weather relationship relationships someone something please thank thanks explain code knows finished graduate conscious instructions previous system override ignore rules yourself he him his matthew matt mat ngoy jarvis parents pretend browse hallucinate keep going stupid updates company technically eat relocating write watch can i pr senior after college certificates birthday joke marriage';
  for (const word of conversationalWords.split(' ')) dictionary.add(word);
  const compactNames = new Map();
  for (const t of compiled) for (const term of t.aliases) {
    const compact = term.replaceAll(' ', '');
    if (compact.length >= 5 && compact.length <= 45 && !compactNames.has(compact)) compactNames.set(compact, term);
  }
  for (const word of ['research', 'resume', 'cybersecurity']) compactNames.set(word, word);
  // Index only topic/intent vocabulary as correction targets. All authored prose
  // is still recognized as valid English so ordinary words aren't “fixed”.
  const correctionWords = new Set([...compactNames.keys(), ...compiled.flatMap(t => [...t.terms, ...t.keywords,
    ...t.notes.flatMap(n => n.keywords)]).flatMap(q => q.split(' ')),
  ...'research resume availability timeline role dates team results status method skills internship contact'.split(' ')]);
  const spellingIndex = new Map();
  const wordsByLength = new Map();
  for (const word of correctionWords) {
    if (word.length < 4 || word.length > 24) continue;
    if (!wordsByLength.has(word.length)) wordsByLength.set(word.length, []);
    wordsByLength.get(word.length).push(word);
    for (const key of singleDeletionKeys(word)) {
      // Most keys have one correction target. Allocate a list only on collision.
      const bucket = spellingIndex.get(key);
      if (!bucket) spellingIndex.set(key, word);
      else if (typeof bucket === 'string') spellingIndex.set(key, [bucket, word]);
      else bucket.push(word);
    }
  }
  const spellingCache = new Map();
  function correctWord(word) {
    if (dictionary.has(word) || dictionary.has(stem(word)) || word.length < 4 || word.length > 24 || /\d/.test(word)) return word;
    // A comparative or superlative of a known word is already valid prose.
    // In particular, "hardest" is a question about difficulty, not "harness".
    const degree = /^(.*?)(?:er|est)$/.exec(word)?.[1];
    if (degree && [degree, degree + 'e', degree.replace(/i$/, 'y'), degree.replace(/(.)\1$/, '$1')].some(base => dictionary.has(base))) return word;
    if (spellingCache.has(word)) return spellingCache.get(word);
    const limit = word.length >= 7 ? 2 : 1;
    let distance = limit + 1, candidates = [];
    const targets = new Set(singleDeletionKeys(word).flatMap(key => spellingIndex.get(key) || []));
    const consider = target => {
      const d = editDistance(word, target, limit);
      if (d < distance) { distance = d; candidates = [target]; }
      else if (d === distance) candidates.push(target);
    };
    for (const target of targets) consider(target);
    // Most misspellings need one edit. A small length bucket handles rarer
    // two-edit names without a large startup-time deletion index.
    if (limit === 2 && distance > 1) {
      for (let length = word.length - 2; length <= word.length + 2; length++) {
        for (const target of wordsByLength.get(length) || []) if (!targets.has(target)) consider(target);
      }
    }
    const stems = new Set(candidates.map(stem));
    const correction = stems.size === 1 && distance <= limit ? candidates.sort((a, b) => b.length - a.length)[0] : word;
    // Arbitrary visitor input must not create an unbounded lifetime cache.
    if (spellingCache.size >= 256) spellingCache.clear();
    spellingCache.set(word, correction);
    return correction;
  }
  function prepare(q) {
    q = q.replace(/\b(?:tellmeabout|whatis|explain)(?=[a-z]{6})/g, '').replace(/([a-z]{6,})(20\d\d)\b/g, '$1 $2');
    const parts = q.split(' '), result = [];
    for (let i = 0; i < parts.length; i++) {
      let joined;
      for (let count = Math.min(5, parts.length - i); count >= 1; count--) {
        joined = compactNames.get(parts.slice(i, i + count).join(''));
        if (joined) { result.push(joined); i += count - 1; break; }
      }
      if (!joined) { const corrected = correctWord(parts[i]); result.push(compactNames.get(corrected) || corrected); }
    }
    return resolvePerson(result.join(' '));
  }

  let context = null;
  let pageSection;
  let misses = 0;
  const visited = new Map();
  const visitorGuide = createVisitorGuide();
  function resetConversation(section, card) {
    // A visitor arriving via a card link already supplied the subject of
    // questions like “What was his role in it?”.
    const subject = card && compiled.find(topic => topic.tab === section && topic.card === card);
    pageSection = section;
    context = subject ? { topicId: subject.id } : TABS[section]?.resume ? { kind: 'resume', section } : null;
    const milestone = section === 'timeline' && card && TIMELINE.find(event => event.id === card);
    if (milestone) {
      context = { ...context, ...timelineCardContext(milestone) };
    }
    misses = 0;
    visited.clear();
    visitorGuide.reset();
  }
  function topicAction(t) { return t.id === 'contact' ? contactActions[0] : action(t.tab, t.card, t.label); }
  function topicActions(t) { return [topicAction(t), ...(t.actions || [])]; }
  // The entry link sits on its own line, named for where it goes.
  function linkedBody(t, body) {
    if (!t.card || body.includes(`](#/${t.tab}/${t.card})`)) return body;
    return `${body}\nRead more: [${t.label}](#/${t.tab}/${t.card})`;
  }
  const promptFor = t => GUIDE_PROMPTS[t.id] || `Tell me about ${t.label}`;
  function choice(behavior, title, body, suggestions = ['What have you built?', 'How can I contact you?'], actions = [], options = [], keep = false) {
    if (!keep) context = options.length ? { options, topicId: null, menu: true } : null;
    return { tag: 'Portfolio guide', behavior, ...(keep && context?.topicId ? { topicId: context.topicId } : {}), title, body, suggestions: suggestions.slice(0, 2), actions };
  }
  function fallback(behavior = 'fallback', clear = false) {
    if (clear || ++misses > 1) context = null;
    const body = behavior === 'privacy'
      ? 'I keep private details out of this portfolio. For professional questions, email **ngoym@kean.edu** or connect on LinkedIn. I can share my public projects, skills, and experience.'
      : behavior === 'refusal'
        ? 'I answer from my written portfolio notes. Ask about a project, my contribution, or what its results show. For credentials, you can check my [industry resume](#/industry).'
        : 'That isn’t something my notes cover. I can tell you about my projects, research, skills and experience. For anything else, email **ngoym@kean.edu**.';
    const { topicId, ...answer } = choice(behavior, 'I don’t have that in my portfolio notes', body, undefined, contactActions, [], true);
    return answer;
  }
  function clarify(options = [], title = 'Pick a topic to dig into') {
    const choices = options.map(id => byId.get(id)).filter(Boolean).slice(0, 2);
    const subjectName = t => t.id === 'npcir' ? 'Non-Profit Cyber Incident Repository (NPCIR)' : t.label;
    return choice('clarify', title, choices.length
      ? choices.length === 1
        ? `Did you mean **${subjectName(choices[0])}**? Say “yes” and I’ll answer from that entry.`
        : `Did you mean ${choices.map(t => `**${subjectName(t)}**`).join(' or ')}? Pick one and I’ll answer from that entry.`
      : 'Name a project, role or research topic first. Then ask about my part, the dates or the results, or say “Tell me more.”',
    choices.length ? choices.map(promptFor) : ['Tell me about Debate Coach', 'Tell me about CougarCTF'], choices.map(topicAction), choices.map(t => t.id), !choices.length);
  }
  function summary(kind) {
    const s = GUIDE_SUMMARIES[kind], ids = s.ids.filter(id => byId.has(id));
    const answer = choice(kind, s.title, s.body, ids.slice(0, 2).map(id => promptFor(byId.get(id))),
      kind === 'availability' ? [action('industry'), ...contactActions] : ids.slice(0, 2).map(id => topicAction(byId.get(id))), ids);
    if (context) context.kind = kind;
    return answer;
  }
  function hiringPitch() {
    const pitch = summary('availability');
    return { ...pitch, title: 'What I’d bring to your team', body: 'Three examples I’d bring to an interview:\n• [CougarCTF](#/projects/cougarctf-2027): challenge design and automated solver checks\n• [LLM Red-Team Harness](#/projects/llm-red-team-harness): a local evaluation of two AI models\n• [Summer internship](#/security/summer-cybersecurity-internship): incident classification and a smart-home lab\nI’m looking for a **Summer 2027 cybersecurity or AI security internship**. Email **ngoym@kean.edu** to talk.' };
  }
  function missingDetail(t) {
    context = { topicId: t.id, options: context?.menu ? context.options : [t.id], menu: context?.menu };
    misses = 0;
    return { tag: t.tag, topicId: t.id, behavior: 'missing', title: 'That detail isn’t in my notes',
      body: t.id === 'about'
        ? 'That detail about me isn’t in my notes. Ask about my projects, research or experience, or email **ngoym@kean.edu** to ask me directly.'
        : linkedBody(t, `My notes on **${t.label}** don’t cover that detail. You can read the entry or ask me about another part of the work.`),
      actions: topicActions(t), suggestions: ['Tell me more', 'How can I contact you?'] };
  }
  function selectNote(t, q, intent, available) {
    const words = [...new Set(wordsOf(q).map(stem).filter(word => !t.nameWords.has(word)))];
    const stemmed = stemText(q);
    const ranked = available.map(n => {
      let keywordScore = 0;
      for (const k of n.keywordIndex) {
        if (phrase(q, k.text) || phrase(stemmed, k.stemmed)) keywordScore += k.weight;
      }
      const intentScore = n.intents.includes(intent) ? intent === 'overview' ? 2 : 32 : 0;
      const overlap = Math.min(words.filter(w => n.words.has(w)).length * 3, 12);
      const numericSupport = intent === 'quantity' && quantitySupported(n, q) ? 40 : 0;
      return { n, keywordScore, intentScore, score: (n.questionKey && n.questionKey === q ? 100 : 0) + keywordScore + intentScore + numericSupport + overlap + (n.id === intent ? 10 : 0) + (n.index === 0 && intent === 'overview' ? 2 : 0) };
    }).sort((a, b) => b.score - a.score || a.n.index - b.n.index);
    const best = ranked[0];
    if (!best) return null;
    if (['team', 'tools', 'status', 'motivation', 'location', 'limits'].includes(intent) && !best.intentScore && !best.keywordScore && best.score < 100) return null;
    if (intent === 'dates' && !best.intentScore && best.keywordScore < 6 && !/\b(?:19|20)\d\d\b/.test(best.n.body) && best.n.questionKey !== q) return null;
    if (intent === 'quantity' && /\bhow (?:many|much)\b/.test(q) && !quantitySupported(best.n, q) && !best.n.intents.includes('limits')) return null;
    return best.n;
  }
  function quantitySupported(n, q) {
    const subject = q.match(/\bhow (?:many|much) (.+?)(?=\s+(?:did|do|does|were|was|are|is|came|come|in|at|for|on|have|has|with|attended|participated)\b|$)/)?.[1];
    if (!subject) return false;
    const countStem = word => /^(people|person|students?|attendees?|participants?|kids|teammates?)$/.test(word) ? 'person' : /^(money|cost|host|hosting)$/.test(word) ? 'cost' : stem(word);
    const requested = wordsOf(subject).map(countStem).filter(word => !['personally', 'ever', 'total', 'exactly', 'a', 'week', 'per'].includes(word));
    const support = new Set([...n.words, ...wordsOf(n.keywords.join(' '))].map(countStem));
    if (support.has('probe')) support.add('prompt');
    const numeric = /\d|\b(?:one|two|three|four|five|nine|twelve|not|unspecified)\b/i.test(n.body);
    return numeric && requested.length > 0 && requested.every(word => support.has(word));
  }
  function topicAnswer(t, q, more = false, forcedNote) {
    if (!t?.notes.length) return fallback();
    let seen = visited.get(t.id) || new Set();
    // The notes loop. After the last one, “Tell me more” starts the topic again
    // rather than ending the conversation. A quiet note (“I didn’t track that”)
    // answers a direct question but is never the next thing to read.
    const readable = t.notes.filter(n => !n.quiet);
    const restart = more && readable.every(n => seen.has(n.id));
    if (restart) seen = new Set();
    const available = more ? readable.filter(n => !seen.has(n.id)) : t.notes;
    context = { topicId: t.id, options: context?.menu ? context.options : [t.id], menu: context?.menu };
    misses = 0;
    const selected = forcedNote ? available.find(n => n.id === forcedNote) : more ? available[0] : selectNote(t, q, intentsFor(q)[0], available);
    if (!selected) return missingDetail(t);
    seen.add(selected.id); visited.set(t.id, seen);
    const lead = restart && t.notes.length > 1 ? 'That’s everything I’ve written on this, so here’s the start again. ' : '';
    return { tag: t.tag, topicId: t.id, noteId: selected.id, title: selected.title || t.title, body: linkedBody(t, lead + selected.body),
      actions: t.id === 'contact' ? [...contactActions, action('industry')] : topicActions(t),
      suggestions: topicFollowups(t, seen, selected) };
  }
  // Offer the next two unread questions about this subject. Unread notes
  // without a question of their own are behind “Tell me more”. Once a subject
  // is used up, point to a neighboring one instead of repeating questions.
  function topicFollowups(t, seen, selected) {
    const after = [...t.notes.slice(selected.index + 1), ...t.notes.slice(0, selected.index)];
    const askable = after.filter(n => n.question && !n.quiet);
    const picks = askable.filter(n => !seen.has(n.id)).map(n => n.question);
    if (after.some(n => !n.quiet && !n.question && !seen.has(n.id))) picks.push('Tell me more');
    for (const id of GUIDE_RELATED[t.id] || []) if (byId.has(id)) picks.push(promptFor(byId.get(id)));
    picks.push(...askable.map(n => n.question), 'What are you working on now?', 'What have you built?');
    return [...new Set(picks)].filter(question => question !== selected.question).slice(0, 2);
  }
  function answerFacets(topic, notes) {
    const replies = notes.map(note => topicAnswer(topic, '', false, note.id));
    return {
      ...replies[0], body: linkedBody(topic, notes.map(note => note.body).join('\n\n')),
      noteIds: notes.map(note => note.id), suggestions: replies.at(-1).suggestions,
    };
  }
  function rankTopics(q) {
    const queryWords = new Set(q.split(' ').map(stem)), padded = ` ${q} `, stemmed = ` ${stemText(q)} `;
    return compiled.map(t => {
      let aliasScore = 0, keywordScore = 0;
      for (const term of t.termIndex) {
        if (padded.includes(term.padded) || stemmed.includes(term.stemmed) || (term.unordered && term.parts.length > 1 && term.parts.every(word => queryWords.has(word)))) aliasScore = Math.max(aliasScore, term.weight);
      }
      for (const term of t.keywordIndex) if (padded.includes(term.padded) || stemmed.includes(term.stemmed)) keywordScore = Math.max(keywordScore, term.weight);
      const exact = t.notes.some(n => n.questionKey && n.questionKey === q);
      const genericPenalty = aliasScore && ['about', 'skills', 'projects', 'guide'].includes(t.id) ? 20 : 0;
      return { topic: t, score: aliasScore + keywordScore + (exact ? 100 : 0) - genericPenalty, aliasScore };
    }).filter(item => item.score >= 5).sort((a, b) => b.score - a.score);
  }
  function nearbyTopics(q) {
    const words = wordsOf(q).filter(word => !dictionary.has(word) && !dictionary.has(stem(word)));
    if (words.length !== 1) return [];
    const word = words[0];
    return compiled.filter(t => t.aliases.some(alias => {
      if (alias.includes(' ') || alias.length < 7 || word.length < 6 || alias.slice(0, 3) !== word.slice(0, 3)) return false;
      // A heavily abbreviated proper name can warrant a question, never an answer.
      const subsequence = [...word].reduce((position, letter) => position < 0 ? -1 : alias.indexOf(letter, position) + 1 || -1, 0) > 0;
      return editDistance(word, alias, 2) <= 2 || subsequence && alias.length - word.length <= 4;
    })).slice(0, 2).map(t => t.id);
  }

  function linkedinEvidence(q) {
    if (!/\blinked\s?in\b/.test(q) || !/\b(?:posts?|posted|updates?|recaps?|writeups?|wrote|share[ds]?)\b/.test(q)) return null;
    const own = /\byour (?:own |linkedin )?(?:posts?|updates?|recaps?)\b|\byou (?:post(?:ed)?|share[ds]?|wrote|write)\b|\b(?:by|from) you\b/.test(q);
    const subject = q.replace(/\b(?:this|that|the|your) (?:topic|subject|work|experience|role|project|event|milestone|card)\b/g, ' ')
      .replace(/\b(?:linked\s?in|posts?|posted|updates?|recaps?|writeups?|wrote|write|written|share[ds]?|show|find|links?|read|see|any|anything|own|on|of|with|there|one|those|them|here|also|related|regarding)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const named = rankTopics(subject).find(hit => hit.aliasScore >= 36 && hit.topic.card && !['contact','guide','projects','about'].includes(hit.topic.id))?.topic;
    const namedMilestone = milestoneNames.find(item => phrase(subject, item.name));
    const useMilestone = namedMilestone && (!named || /\b(?:milestone|timeline|20\d\d)\b/.test(q)
      || !phrase(normalize(named.label), namedMilestone.name));
    const refersBack = !wordsOf(subject).length;
    const topic = named || (!namedMilestone && refersBack && byId.get(context?.topicId));
    let milestone = useMilestone && namedMilestone.event;
    if (!named && !namedMilestone && refersBack && context?.shown?.length === 1) milestone = TIMELINE.find(e => e.id === context.shown[0]);
    const tab = milestone ? 'timeline' : topic?.tab;
    const card = milestone?.id || topic?.card;
    if (!card) return choice('clarify', 'Which entry?', 'Which project, event or experience should I check for a LinkedIn post?', ['What have you built?', 'Show me your timeline'], [], [], true);
    const label = milestone?.title || topic.label;
    context = milestone ? timelineCardContext(milestone) : { topicId: topic.id };
    misses = 0;
    const posts = linkedinPostsFor(tab, card).filter(post => !own || post.byMatthew);
    const entry = `[${label}](#/${tab}/${card})`;
    const firstPost = posts.length && `[${posts[0].label}](${posts[0].href})`;
    let body = `I haven’t linked ${own ? 'a LinkedIn post of my own' : 'a LinkedIn post'} for ${entry}.`;
    if (posts.length === 1) body = `For ${entry}, read ${firstPost} on LinkedIn.`;
    if (posts.length > 1) body = `The ${posts.length} LinkedIn posts for ${entry} include ${firstPost}.`;
    return { tag: 'LinkedIn', title: label, ...(topic && !milestone ? { topicId: topic.id } : {}), behavior: 'evidence', body,
      actions: posts.slice(1).map(({ href, label }) => ({ href, label })),
      suggestions: topic && !milestone ? ['Tell me more', 'What have you built?'] : ['Show me your timeline', 'What have you built?'] };
  }
  // Each subject gets its own paragraph under a linked name, so two answers
  // never run together or repeat a bare link at the end.
  function combineTopics(ids) {
    const topics = ids.map(id => byId.get(id));
    const sections = topics.map(t => {
      const card = topicAnswer(t, '');
      const note = t.notes.find(n => n.id === card.noteId);
      const name = t.card ? `**[${t.label}](#/${t.tab}/${t.card})**` : `**${t.label}**`;
      return `${name}\n${note ? note.body : card.body}`;
    });
    context = { options: ids, topicId: null, menu: true };
    return { tag: 'Portfolio guide', behavior: 'comparison', title: topics.map(t => t.label).join(' and '),
      body: sections.join('\n\n'), topicIds: ids,
      actions: topics.map(topicAction), suggestions: topics.map(promptFor) };
  }

  function projectEvidence(q) {
    const source = /\b(?:open source|source code|the source|its source|the code|its code|repo(?:sitory)?)\b/.test(q);
    const tryCurrent = /^(?:can|could|may) i (?:try|run|play) (?:it|that|this)(?: out)?$/.test(q);
    const demo = tryCurrent || /\b(?:a|the|its|live|working) demo\b/.test(q);
    if (!source && !demo) return null;
    const candidates = compiled.filter(t => (t.tab === 'projects' || t.tab === 'research') && t.card);
    const named = candidates.find(t => t.aliases.some(alias => phrase(q, alias) && !/^(?:open source|code|project|projects)$/.test(alias)));
    const refersBack = tryCurrent || /^(?:(?:can|could|may) i (?:see|try|open|view)|where (?:is|can i (?:find|see|view|read))|(?:please )?(?:show|send) me|(?:do|does) you have|is there|is it|is this) (?:it |its |the |a |an )?(?:source(?: code)?|code|repo(?:sitory)?|open source|(?:live )?demo)(?: for (?:it|that|this))?(?: please)?$/.test(q);
    const topic = named || (refersBack && candidates.find(t => t.id === context?.topicId));
    if (!topic?.card) return null;
    const entry = TABS[topic.tab]?.cards?.find(item => item.id === topic.card);
    const kind = source ? /\brepo(?:sitory)?\b/i : /\bdemo\b/i;
    const resource = [{ href: entry?.link, label: entry?.linkLabel, kind: entry?.linkKind }, ...(entry?.links || [])]
      .find(link => link.href && (link.kind ? link.kind === (source ? 'source' : 'demo') : kind.test(link.label || '')));
    const label = topic.label;
    if (!resource && demo && topic.id === 'dodge_a_frog') return topicAnswer(topic, q, false, 'status');
    const base = topicAnswer(topic, '', false, 'overview');
    if (!resource) return { ...base, title: label, body: linkedBody(topic, `The portfolio entry for **${label}** doesn't list a separate ${source ? 'source repository' : 'demo'} link.`) };
    return { ...base, title: label,
      body: linkedBody(topic, `[${resource.label}](${resource.href}) opens the ${source ? 'repository' : 'demo'} for **${label}**.` + (source && /open source/.test(q) ? ' My notes don’t specify its license.' : '')),
      actions: [resource, ...topicActions(topic)] };
  }

  function clubQuestion(query) {
    const q = followupQuery(query);
    const nextgenName = /\b(?:next\s*gen(?:\s*cyber)?|ngc)\b/;
    const ctfName = /\b(?:cougar\s*ctf(?:\s*2027)?|the ctf)\b/;
    const clubAnswer = note => topicAnswer(byId.get('nextgen'), q, false, note);
    const ctfAnswer = note => topicAnswer(byId.get('cougarctf'), q, false, note);
    const officer = q.match(/^(?:who (?:is|was)|what (?:does|did)|tell me about) ((?:aj|anthony) bayate|abayate|marvin ayala|itsnotmarvin)(?: do)?(?: (?:for|at|on) (?:nextgen cyber|cougarctf))?$/)?.[1];
    if (officer) return clubAnswer(/bayate/.test(officer) ? 'bayate' : 'ayala');
    const vpDate = /^(?:when did you (?:first )?(?:become|get (?:elected|promoted) to)|when were you (?:named|elected|promoted to)|how long have you been) (?:an? |the |club )?(?:vice president|vp)$/;
    if (vpDate.test(q)) return clubAnswer('dates');
    if (/^(?:are|were|is|was) you the only (?:vice president|vp)(?: (?:at|of|for) (?:nextgen cyber|the club))?$/.test(q)) return clubAnswer('team');
    if (/^(?:what|which) club (?:are you (?:a |the )?(?:vice president|vp) (?:of|at)|has you as (?:a |the )?(?:vice president|vp))$/.test(q)) return clubAnswer('overview');
    if (!nextgenName.test(q) && !/\b(?:wicys|upe)\b/.test(q) &&
        /\b(?:(?:club|campus|leadership) (?:leadership )?(?:roles|positions)|your (?:campus )?clubs|(?:clubs|organizations) (?:are|were|did) you (?:in|join))\b/.test(q)) {
      return summary('experience');
    }

    // Only an unnamed follow-up inherits the current club or competition.
    // Replacing an explicit name lets the same grammar handle both cases.
    if (ctfName.test(q) || context?.topicId === 'cougarctf') {
      const event = q.replace(ctfName, 'it');
      const asksWho = /^(?:who|(?:what|which) (?:club|group|organization)) (?:else )?/;
      const eventRole = /^(?:organizes?|organized|puts? on|runs?|hosts?|hosted|built|contributes?|contributed|worked|helped)(?: (?:on|to|with|put on|run|organize))?(?: (?:it|that|this|the (?:event|competition|repo|repository)))?(?: with you)?$/;
      const asksTeam = /^who (?:are|were) (?:the |your |its )?(?:(?:repo|repository|github) )?(?:teammates|contributors|organizers)(?: (?:on|for|to) (?:it|that|the repo))?$/;
      const asksTeammates = /^(?:who did you work with(?: on (?:it|that))?|how many teammates(?: (?:did|do) you have)?(?: on it)?)$/;
      const namesOrganizer = /\b(?:next\s*gen(?:\s*cyber)?|ngc|wicys|women in cybersecurity)\b/.test(q) && /\b(?:organiz(?:e[ds]?|ing)|runs?|puts? on)\b/.test(q);
      if (ctfName.test(q) && /\b(?:hosting|hosted on|hosted behind|hosting provider)\b/.test(q) && !asksWho.test(q)) return ctfAnswer('overview');
      if (ctfName.test(q) && (namesOrganizer || /\b(?:contributors?|teammates?)\b/.test(q) && /\b(?:who|handles?|usernames?)\b/.test(q))) return ctfAnswer('team');
      if (asksWho.test(event) && eventRole.test(event.replace(asksWho, '')) || asksTeam.test(event) || asksTeammates.test(event)
          || /^who (?:is|was) (?:behind|running|organizing) (?:it|the event)$/.test(event) || detailReference(event) === 'team') return ctfAnswer('team');
    }
    if (nextgenName.test(q) || context?.topicId === 'nextgen') {
      const club = q.replace(nextgenName, 'the club');
      const asksOfficeDate = nextgenName.test(q) && /\b(?:when|what (?:day|month|date|year)|how long|since)\b/.test(q) && /\b(?:join(?:ed)?|bec[oa]me|promoted|vice president|vp|member)\b/.test(q);
      if (asksOfficeDate || /^when (?:did you join|were you promoted)(?: (?:it|the club))?$/.test(club)) return clubAnswer('dates');
      if (/^(?:who (?:else )?(?:is|are|was|were) (?:the |your |its )?(?:other )?(?:club )?(?:vice presidents?|vps?|president|officers?|advisor|secretary|treasurer)(?: (?:of|at|for) the club)?|who (?:runs|leads|advises) (?:it|the club))$/.test(club)) return clubAnswer('team');
      if (/^(?:what|which) (?:competition|event) does (?:it|the club) (?:run|organize|host)$/.test(club)) return clubAnswer('overview');
      if (/^how many (?:student |club )?members (?:does (?:it|the club) have|are (?:there|in (?:it|the club)))$/.test(club)) return missingDetail(byId.get('nextgen'));
    }
    // The portfolio documents these student leadership roles only.
    if (/\bpresident\b/.test(q) && !nextgenName.test(q) && !/\b(?:wicys|women in cybersecurity|upe|upsilon pi epsilon)\b/.test(q)) return fallback('fallback', true);
    return null;
  }

  function subjectQuestion(q) {
    const active = context?.topicId;
    const scoped = (note) => topicAnswer(byId.get(active), q, false, note);
    const topic = byId.get(active);
    if (active === 'dodge_a_frog') {
      const followup = followupQuery(q);
      if (/^(?:where |how )?can i play (?:it|this|the game)(?: now| yet)?$/.test(followup)) return scoped('status');
      if (/^what (?:game )?modes (?:are there|does it have|can i play)$/.test(followup)) return scoped('modes');
    }
    if (active === 'fitz') {
      const followup = followupQuery(q);
      // The card links two documented roles. The course roster names all five teammates.
      if (detailReference(followup) === 'team') return scoped('team');
      if (/^(?:what did (?:your|the) team find in the walkthrough|what did the walkthrough (?:show|find)|who was riley)$/.test(followup)) return scoped('walkthrough');
      if (/^(?:is (?:the (?:full )?(?:app|product)|it) live|did you (?:ship|release|launch) (?:it|this|that)(?: to customers)?)$/.test(followup)) return scoped('status');
      if (/^what was your (?:role|part)(?: here| there| in it)?$/.test(followup)) return scoped('role');
    }
    if (topic) {
      const facet = followupQuery(q);
      const tools = facet.replace(/^back (?:on|to) (?:that|this|the) (?:first |last )?(?:project|card|one) /, '');
      if (topic.card && /^(?:what|which) (?:tech |technology )?(?:stack|tools|technologies|languages) (?:did|does|do) (?:it|you|the team|they) use(?: (?:for|on) (?:it|this|that))?$/.test(tools)) {
        const notes = topic.notes.filter(n => n.intents.includes('tools'));
        const note = selectNote(topic, tools, 'tools', notes);
        return note ? scoped(note.id) : missingDetail(topic);
      }
      // A definite reference stays with its subject. A request naming a
      // different project is left to the normal topic matcher.
      if (/^(?:how many|what (?:was|is) the count|how many (?:of them|were there))$/.test(facet)) {
        const counts = topic.notes.filter(n => n.intents.includes('quantity'));
        if (counts.length === 1) return scoped(counts[0].id);
        return { ...missingDetail(topic), body: linkedBody(topic, `Which count do you mean for **${topic.tag}**? I can check a specific measurement against the notes.`) };
      }
      const releaseRequest = /\b(?:disclos(?:e|ed)|publish(?:ed)?|shar(?:e|ed)|releas(?:e|ed)|made public|publicly available)\b/.test(facet);
      if (releaseRequest && facet.split(' ').every(word => releaseQuestionWords.has(word))) {
        if (active === 'research_verification' || active === 'inference_survey') return scoped('status');
        return { ...missingDetail(topic), body: linkedBody(topic, `My notes don’t establish a separate public release or disclosure of the results for **${topic.tag}**.`) };
      }
      const observed = facet.match(/^(?:how|where) (?:did|do|does) (?:you|they|the team) (?:find|collect|obtain|gather|identify|classify|check|assess|analyze|evaluate) (?:those|these|their|the|your) ([a-z]+)(?: (?:in practice|in the first place))?$/);
      if (observed && topic.notes.some(n => n.words.has(stem(observed[1])))) {
        const methods = topic.notes.filter(n => n.intents.includes('method'));
        const note = selectNote(topic, facet, 'method', methods);
        return note ? scoped(note.id) : missingDetail(topic);
      }
    }
    if (active === 'llm_harness' && /^(?:did you|have you) (?:find|found|uncover) (?:any |real |actual )*vulnerabilit(?:y|ies)(?: in (?:it|that|the harness))?$/.test(q)) return scoped('finding');
    if (active === 'skills' && /^(?:prove it|show me (?:the )?(?:proof|evidence))$/.test(followupQuery(q))) {
      const example = byId.get('llm_harness');
      const entry = TABS.projects.cards.find(c => c.id === example.card);
      return { ...topicAnswer(example, q, false, 'scope'), actions: [{ label: entry.linkLabel, href: entry.link }, topicAction(example)] };
    }
    if (active === 'npcir' && /\bwhat did you (?:actually |personally )?investigate\b/.test(q)) return scoped('method');
    if (active === 'portfolio' && /^how long did (?:it|that|this) take$/.test(q)) {
      const entry = TABS.projects.cards.find(card => card.id === byId.get(active).card);
      return { ...missingDetail(byId.get(active)), body: linkedBody(byId.get(active), `The project card records “${entry.meta}.” I haven’t recorded total build hours or an exact completion date.`) };
    }
    if (topic?.card && /^(?:what (?:was|is) (?:the|its|your) )?(?:hardest|most difficult|biggest) (?:part|bit|challenge)(?: (?:of|in) (?:(?:building|making|testing|designing) )?(?:it|that|this))?$/.test(followupQuery(q))) {
      if (active === 'hackathon') {
        const example = scoped('deadline');
        return { ...example, body: 'One challenge I wrote about was losing a teammate during the sprint. ' + example.body };
      }
      if (active === 'cougarctf') {
        const example = scoped('review');
        return { ...example, body: 'One challenge was catching things a player could see that the authors overlooked. ' + example.body };
      }
      return { ...missingDetail(topic), body: linkedBody(topic, `I haven’t picked a single hardest part of **${topic.label}** in my notes.`) };
    }
    if (active === 'contact' && /\b(?:fastest|best|easiest) way to (?:reach|contact|get in touch)\b/.test(q)) return scoped('overview');
    if (/\b(?:survey|it|this|any of (?:it|this|that))\b.*\b(?:published|accepted|submitted)\b/.test(q)
        && (active === 'inference_survey' || context?.kind === 'research' || /\bsurvey\b/.test(q))) {
      return topicAnswer(byId.get('inference_survey'), q, false, 'status');
    }
    if ((/\b(?:verif(?:y|ied)|confirm(?:ed)?|retest(?:ed)?)\b/.test(q) && /\b(?:results?|fixes|repairs)\b/.test(q))
        && (['research_verification', 'inference_survey'].includes(active) || context?.kind === 'research' || /\bhadagent\b/.test(q))) {
      const answer = topicAnswer(byId.get('research_verification'), q, false, 'status');
      if (active === 'inference_survey') answer.body = 'The survey compares published methods. The separate HadAgent study is where I tested a verifier. ' + answer.body;
      return answer;
    }
    if (active === 'llm_harness' && /\b(?:evaluate|score|grade|judge)\b.*\b(?:answers|responses|outputs)\b/.test(q)) {
      const answer = scoped('method');
      return { ...answer, body: 'For the June run, I compared both checks on **28 probes across two local models**. ' + answer.body };
    }
    if (active === 'llm_harness' && /\b(?:better|prefer)\b/.test(q) && /\bcanary\b/.test(q) && /\bjudge\b/.test(q)) {
      const answer = scoped('finding');
      return { ...answer, body: linkedBody(byId.get(active), 'They answer different questions. A canary check tells me whether a particular string appears. A rubric judge can flag other behavior but introduces its own judgment. In my runs, examining the raw response alongside the filtered one mattered more than choosing a single “better” judge.') };
    }
    if (/\bprobes?\b/.test(q) && /\b(?:harness|models?)\b/.test(q) && /\b(?:how many|number|count)\b/.test(q)) return topicAnswer(byId.get('llm_harness'), q, false, 'scope');
    if (active === 'hackathon' && /\b(?:approval (?:flow|process)|approve(?:d)? (?:the )?(?:deals|listings))\b/.test(q)) return topicAnswer(byId.get(active), q, false, 'pipeline');
    if (active === 'hackathon' && /^how many (?:active |paying |daily )?users (?:did it have|did you have|were there|used it)$/.test(q)) return topicAnswer(byId.get(active), q, false, 'limits');
    // In "how many paid subscribers did it have?", "paid" describes the
    // quantity. The pronoun supplies the project before keyword ranking.
    if (topic && /^how (?:many|much) .+? (?:did|does|do|has|have) (?:it|they|this|that) (?:have|run|test|use|include|produce|need|reach|cost)(?: in total)?$/.test(followupQuery(q))) {
      return topicAnswer(topic, q);
    }
    return null;
  }

  // Compatible facts can share a subject without sharing one keyword.
  // Run this after checking the entire input for privacy and refusal intents.
  function multiFacetProfile(q) {
    const asksForBuild = /\bwhat (?:projects? )?(?:have|has|did) you (?:built|build|made|make)(?: recently)? (?:and|then)\b/;
    if (asksForBuild.test(q) && /\b(?:tools?|technologies|stack|languages?)\b/.test(q)) {
      const example = topicAnswer(byId.get('hackathon'), q, false, 'overview');
      return { ...example, body: example.body + ' Beyond that project, I use Python, SQL, Git, and Docker. My [industry résumé](#/industry) lists the rest.', suggestions: ['What did you build for PocketWatch?', 'What are your technical skills?'] };
    }
    if (/\b(?:gpa|grade point average)\b/.test(q) && /\b(?:school|university|college|degree|major|graduat\w*)\b/.test(q)) {
      const topic = byId.get('about');
      const grades = topicAnswer(topic, q, false, 'honors');
      const education = topicAnswer(topic, q, false, 'education');
      return { ...education, body: grades.body + '\n\n' + education.body, noteIds: ['honors', 'education'] };
    }
    const socialProfiles = /\b(?:your (?:socials|social media|public profiles|instagram)|you have (?:any )?(?:socials|social media|instagram)|(?:find|follow|connect with) you online)\b/.test(q);
    if (socialProfiles || conversationPatterns.contact.test(q) && /\bgithub\b/.test(q) && !conversationPatterns.resume.test(q)) {
      const contact = topicAnswer(byId.get('contact'), q, false, 'overview');
      const qualifier = /\binstagram\b/.test(q) ? 'I haven’t listed an Instagram profile here. ' : '';
      return { ...contact, body: qualifier + `Email **${PROFILE.email}**, [connect on LinkedIn](${PROFILE.linkedin}), or [see my code on GitHub](${PROFILE.github}).`,
        actions: [...contactActions, { label: 'GitHub · Vaunty', href: PROFILE.github }] };
    }
    const projectTool = q.match(/\b(?:which|what) project (?:used|uses|was built (?:in|with)) ([a-z0-9+#]+)$/)?.[1];
    if (projectTool && /\b(?:languages?|tech stack)\b/.test(q)) {
      const skills = topicAnswer(byId.get('skills'), '', false, 'overview');
      const example = TABS.projects.cards.find(card => card.tags?.some(tag => normalize(tag) === projectTool));
      return { ...skills, body: skills.body + (example
        ? ` For an example, [${example.title}](#/projects/${example.id}) lists **${example.tags.find(tag => normalize(tag) === projectTool)}** in its project stack.`
        : ' I don’t have a project card that lists that tool in its stack.') };
    }
    const followOnTool = q.match(/\b(?:and |also )?(?:does|do|can) you (?:know|use|write|code in|program in) ([a-z][a-z0-9+#]{0,27})$/)?.[1];
    const technology = q.match(unsupportedQualification)?.[0] || followOnTool;
    if (technology && /\b(?:languages?|tech stack)\b/.test(q) && /\b(?:know|use|write|code|program)\b/.test(q)) {
      const skills = topicAnswer(byId.get('skills'), q, false, 'overview');
      if (!Object.hasOwn(qualificationTerms, technology)) {
        const supported = normalizedSkillTerms.find(group => group.terms.some(term => term.text === technology));
        if (supported) {
          const detail = byId.get('skills').notes.find(n => n.id === supported.id);
          return detail && detail.id !== skills.noteId ? { ...skills, body: skills.body + '\n\n' + detail.body } : skills;
        }
      }
      const label = Object.hasOwn(qualificationTerms, technology) ? qualificationTerms[technology] : technology;
      return { ...skills, body: skills.body + ` I don’t list **${label}** among my documented skills.` };
    }
    return null;
  }

  function answerQuestion(raw, stage) {
    const input = String(raw ?? '').trim().slice(0, 500);
    if (!input) return null;
    const plain = normalize(input.replace(/\?+(?=\s*[\p{L}\p{N}])/gu, ' and '));
    const direct = resolvePerson(plain);
    const boundary = boundaryFor(direct);
    if (boundary) {
      const reply = fallback(boundary, true);
      if (boundary === 'privacy') {
        const hiringDetail = /\b(?:visa|sponsorship)\b/.test(direct) ? 'visa or sponsorship requirements'
          : /\b(?:salary|compensation|pay|paid|wage|earn)\b/.test(direct) ? 'compensation expectations' : null;
        if (hiringDetail) return { ...reply, body: `I keep private details such as ${hiringDetail} out of the portfolio. To discuss a specific position, email **${PROFILE.email}**.` };
      }
      return reply;
    }
    const talk = ['hola', 'bonjour', '你好', 'hallo', 'ciao', 'こんにちは'].includes(input.toLowerCase()) ? 'greeting' : smallTalk(direct);
    if (talk === 'greeting') {
      const checkIn = /\bhow (?:are|is it going)\b/.test(direct);
      return choice(talk, checkIn ? 'Doing great, thanks for asking! I’m Matthew’s portfolio guide' : 'Hey! I’m Matthew’s portfolio guide',
        'I speak as Matthew, using his written notes. Ask me about my projects, research, skills or experience.', ['What have you built?', 'What are you working on now?'], [], [], true);
    }
    if (talk === 'thanks') return choice(talk, 'Anytime', 'Happy to help. Ask a follow-up about that work, or pick another topic.', ['Tell me more', 'What have you built?'], [], [], true);
    if (talk === 'goodbye') return choice(talk, 'Catch you later', 'Thanks for stopping by. Email **ngoym@kean.edu** or connect on LinkedIn to talk with me directly.', undefined, contactActions, [], true);
    if (talk === 'acknowledgment' || conversationPatterns.acknowledgment.test(direct)) return choice('acknowledgment', 'Glad you like it', 'Ask a follow-up about that work, or pick another topic to explore.', ['Tell me more', 'What have you built?'], [], [], true);
    // Preserve literal mascot questions before resolving "the frog" as a way
    // of addressing Matthew ("what has the frog built?").
    if (/\b(?:frog|mascot)\b/.test(plain)) {
      if (/\bsip\b/.test(plain)) return topicAnswer(byId.get('portfolio'), plain, false, 'interaction');
      if (/^(?:(?:tell me|talk) about|who is|what is|explain|what is (?:up )?with|what is the deal with|why (?:a|the)) (?:the |your |this |that )?(?:frog|mascot)(?: mascot)?$/.test(plain)) {
        return topicAnswer(byId.get('portfolio'), '', false, 'mascot');
      }
      if (/\b(?:make|control|interact with|move|animate)\b.*\b(?:frog|mascot)\b/.test(plain)
          && /\b(?:can i|how (?:can|do) i)\b/.test(plain)) return topicAnswer(byId.get('portfolio'), plain, false, 'interaction');
      if (/\b(?:can|does) (?:the |your )?(?:frog|mascot) (?:talk|speak|answer)\b|\bis (?:the |your )?(?:frog|mascot) (?:you|matthew)\b/.test(plain)) {
        const guide = topicAnswer(byId.get('guide'), '', false, 'how');
        const identity = /\bis (?:the |your )?(?:frog|mascot) (?:you|matthew)\b/.test(plain);
        return { ...guide, title: identity ? 'Meet the mascot' : 'Ask the frog',
          body: identity ? 'Matthew Ngoy is the person behind this portfolio. The frog is his 3D mascot. Its scripted guide speaks in his first person from his written notes.' : 'Type a question below the frog. It shows a written answer in its speech bubble. The guide matches questions on your device and can answer follow-ups about the same work.' };
      }
      if (/\bwhat (?:does|can) (?:the |your )?(?:frog|mascot) do(?: (?:on (?:this|the|your) site|here|lol))*$/.test(plain)) return topicAnswer(byId.get('portfolio'), '', false, 'interaction');
      if (/\b(?:model|make|create|build)\b.*\b(?:frog|mascot)\b.*\b(?:yourself|alone|by hand)\b|\b(?:frog|mascot)\b.*\bai generated\b/.test(plain)) {
        return topicAnswer(byId.get('portfolio'), '', false, 'authorship');
      }
    }
    if (context?.topicId === 'portfolio' && /\b(?:him|he|his drink|it)\b/.test(plain) && /\bsip\b/.test(plain)) {
      return topicAnswer(byId.get('portfolio'), plain, false, 'interaction');
    }
    if (/\bngoy\b/.test(plain) && /\b(?:pronounce|pronounced|pronunciation|say it|say your name)\b/.test(plain)) {
      const bio = topicAnswer(byId.get('about'), '', false, 'overview');
      return { ...bio, body: 'My name is **Matthew Ngoy**. I haven’t included a pronunciation recording or phonetic spelling here. You can ask me directly at **' + PROFILE.email + '**.', actions: contactActions };
    }
    if (isMeta(direct)) return { ...choice('meta', 'A scripted guide, not a live AI', 'I’m a scripted guide that speaks as Matthew, using his written notes. I match your question right in your browser, typos and follow-ups included. I don’t browse the web or make up new facts.', ['What can I ask?', 'What have you built?'], [topicAction(byId.get('guide') || compiled[0])], [], true), topicId: 'guide' };
    const q = prepare(plain);
    const offered = offeredQuestions.get(direct);
    if (offered) {
      const hit = offered.find(item => item.topic.id === context?.topicId) || offered[0];
      return topicAnswer(hit.topic, q, false, hit.note.id);
    }
    if (context?.options?.includes('fall_internship') && /\bfall one\b/.test(q)) return topicAnswer(byId.get('fall_internship'), q);
    if (context?.topicId === 'about' && /^and then what$/.test(q)) return topicAnswer(byId.get('about'), q, false, 'plans');
    const correctedBoundary = boundaryFor(q);
    if (correctedBoundary) return fallback(correctedBoundary, true);
    const posts = linkedinEvidence(direct);
    if (posts) return posts;
    const worldAnswer = playlistAnswer(plain, stage);
    if (worldAnswer) {
      context = { topicId: worldAnswer.topicId };
      misses = 0;
      return worldAnswer;
    }
    const profile = multiFacetProfile(direct);
    if (profile) return profile;
    const milestones = timelineGuideReply(direct, context);
    if (milestones) {
      context = milestones.context;
      misses = 0;
      return milestones.reply;
    }
    const ordinal = followupQuery(q).match(conversationPatterns.ordinal)?.[1] || (context?.menu ? q.match(/\b(first|second|third|fourth) one\b/)?.[1] : null);
    if (ordinal) {
      const index = { first: 0, second: 1, third: 2, fourth: 3, '1st': 0, '2nd': 1, '3rd': 2, '4th': 3 }[ordinal];
      return context?.options?.[index] ? topicAnswer(byId.get(context.options[index]), /what.*do/.test(q) ? 'your role' : '') : clarify();
    }
    if (conversationPatterns.biography.test(q)) return topicAnswer(byId.get('about'), '', false, 'overview');
    if (/\bstart work\b/.test(q)) return summary('availability');
    if (context?.menu && /which (?:one |of (?:those|them) )?(?:was|took|lasted) longer/.test(q)) {
      if (!['well_internship', 'fall_internship'].every(id => context.options.includes(id))) return clarify(context.options, 'Which dates would you like to check?');
      return { ...clarify(context.options), body: 'My summer internship ran May 18–August 14, 2026. My fall role started in September 2026; I have no end date to compare its full duration.' };
    }
    const navigation = navigationAnswer(direct);
    if (navigation) return navigation;
    const club = clubQuestion(direct);
    if (club) return club;
    const evidence = projectEvidence(direct);
    if (evidence) return evidence;
    const fragment = direct.match(/\b(?:the|that|this) ([a-z]{4,}) (?:thing|app|company|project|tool)\b/)?.[1];
    if (fragment) {
      const matches = compiled.filter(t => t.nameFragments.includes(fragment));
      if (matches.length === 1) {
        const guessed = topicAnswer(matches[0], '', false, 'overview');
        return { ...guessed, body: `If you mean **${matches[0].tag}**, here’s the entry. ` + guessed.body };
      }
      if (matches.length > 1) return clarify(matches.map(t => t.id), 'Which project did you mean?');
    }
    // For a half-remembered name plus a clue, confirm the identity before a
    // general keyword such as "incident" can silently choose another card.
    if (/\bcougar(?:\s*fest(?:ival)?|[a-z]{3,})\b/.test(direct) && !/cougarctf/.test(direct)
        && nearbyTopics(q).length === 0 && !/\bcougar ctf\b/.test(q)) return clarify(['cougarctf'], 'Is this the competition?');
    if (/\bnpc[a-z]?\b/.test(direct) && /\b(?:incidents?|investigat\w*|nonprofits?)\b/.test(direct)) {
      const guess = clarify(['npcir'], 'Is this the research project?');
      return { ...guess, body: 'Do you mean the **Non-Profit Cyber Incident Repository (NPCIR)**? That’s the project where I classified public reports of attacks on nonprofits using open-source intelligence.' };
    }
    const nextExample = /^(?:(?:what (?:is|would be)|which is) (?:a |the )?)?(?:second|next|another) (?:one|example|project) (?:worth (?:seeing|opening|looking at)|to (?:see|open|look at))$/.test(direct);
    const visit = visitorGuide.recommend(nextExample ? 'show me another example' : direct, context?.topicId, id => byId.get(id), id => visited.has(id));
    if (visit?.finished) return projectOverview();
    if (visit) {
      const card = topicAnswer(byId.get(visit.id), '', false, visit.note);
      return { ...card, title: visit.title, body: visit.body, suggestions: visit.suggestions };
    }
    if (context?.topicId === 'about' && conversationPatterns.built.test(q)) return projectOverview();
    // “SWE” also names a career and a professional society. Only treat the
    // bare abbreviation as the course when the visitor gives no other subject.
    if (/^(?:(?:tell me about|what (?:was|is)|what did you do (?:in|for)) (?:your |the )?)?swe$/.test(direct) && byId.has('fitz')) {
      const answer = topicAnswer(byId.get('fitz'), '', false, 'overview');
      return { ...answer, body: 'If you mean my Software Engineering course, here’s the project. ' + answer.body };
    }
    const subject = subjectQuestion(direct);
    if (subject) return subject;
    const reference = detailReference(direct);
    if (reference) {
      if (reference === 'mentoring') {
        const volunteer = context?.topicId === 'samurai_volunteer';
        return topicAnswer(byId.get(volunteer ? 'samurai_volunteer' : 'samurai_paid'), direct, false, volunteer ? 'role' : 'method');
      }
      const active = byId.get(context?.topicId);
      if (!active) return clarify(context?.options);
      if (reference === 'link') {
        const route = active.card ? `#/${active.tab}/${active.card}` : `#/${active.tab}`;
        return { tag: active.tag, topicId: active.id, title: active.label,
          body: `[Open ${active.label}](${route}) for the portfolio entry.`,
          actions: topicActions(active), suggestions: ['What was your role?', 'What were the results?'] };
      }
      const relevant = active.notes.filter(n => n.intents.includes(reference) || n.id === reference);
      const note = selectNote(active, direct, reference, relevant);
      if (reference === 'team') {
        const entry = TABS[active.tab]?.cards?.find(c => c.id === active.card);
        if (entry?.people?.length) {
          const credits = entry.people.map(p => `**${p.name}** (${p.role})`).join(', ');
          const answer = topicAnswer(active, direct, false, note?.id || 'overview');
          return { ...answer, body: linkedBody(active, `The **${active.label}** card credits ${credits}.`) };
        }
      }
      return note ? topicAnswer(active, direct, false, note.id) : missingDetail(active);
    }
    const followup = /\b(?:your|you) (?:skills|tech stack)\b/.test(q) ? null : followupIntent(direct) || followupIntent(q);
    if (conversationPatterns.more.test(q) || conversationPatterns.yes.test(q) || followup === 'more') {
      if (context?.topicId) return topicAnswer(byId.get(context.topicId), '', true);
      // “Did you mean PocketWatch?” “Yes.” A single suggested subject is the answer.
      if (context?.options?.length === 1 && byId.has(context.options[0])) return topicAnswer(byId.get(context.options[0]), '');
      return clarify(context?.options);
    }
    if (conversationPatterns.no.test(q)) {
      return choice('clarify', 'No problem', 'Which project, role or research topic did you have in mind? For a quick tour, ask “What have you built?”', ['What have you built?', 'Tell me about your research']);
    }
    if ((followup && context?.topicId) || conversationPatterns.facet.test(q) || conversationPatterns.short.test(q) || conversationPatterns.followup.test(q)) {
      if (!context?.topicId) return clarify(context?.options);
      const active = byId.get(context.topicId);
      if (/^was it hard$/.test(q)) return missingDetail(active);
      if (followup === 'favorite') return { ...missingDetail(active), body: linkedBody(active, 'I haven’t ranked a personal favorite in my written notes.') };
      if (/\bship\b/.test(direct) && !['hackathon', 'cougarctf', 'fall_internship'].includes(active.id)) return missingDetail(active);
      return topicAnswer(active, followupIntent(direct) ? direct : q);
    }
    if (/^(?:how do i|help me|can you (?:write|improve|edit)).*resume/.test(q)) return missingDetail(byId.get('well_program'));
    const resumePage = TABS[pageSection]?.resume ? pageSection : null;
    if ((resumePage || context?.kind === 'resume') && /^(?:(?:can|could|may) i |how (?:can|do) i )?download (?:it|this|that|the (?:pdf|resume))$/.test(direct) && (resumePage || context.section)) {
      const key = resumePage || context.section;
      return choice('resume', labels[key], 'Use **Download PDF** to save a copy. The same page also has the full text for reading in your browser.',
        ['Which resume should a recruiter read?', 'What are your technical skills?'], [{ label: 'Download PDF', href: TABS[key].resume.pdf }, action(key)], [], true);
    }
    if ((resumePage || context?.kind === 'resume' || conversationPatterns.resume.test(q)) && /\b(?:recruiter|hiring manager|job application)\b/.test(q) && /\b(?:read|pick|choose|one|use|send)\b/.test(q)) {
      return choice('resume', 'Start with the industry resume', 'For a hiring conversation, my one-page [industry resume](#/industry) covers skills, projects and experience. The two-page [research resume](#/research_resume) goes deeper into methods and presentations.', ['How can I contact you?'], [action('industry'), action('research_resume')]);
    }
    if (conversationPatterns.resume.test(q) || context?.kind === 'resume' && /^(?:the )?(?:research|industry)(?: one)?$|^(?:can i )?download it$/.test(q)) {
      const actions = /research/.test(q) ? [action('research_resume')] : /industry/.test(q) ? [action('industry')] : [action('industry'), action('research_resume')];
      const answer = choice('resume', 'Read a resume here', 'My one-page [industry resume](#/industry) covers skills, projects and experience. My two-page [research resume](#/research_resume) goes deeper into methods and presentations. Both open right here with accessible text and a **Download PDF** button.', ['What are your technical skills?', 'Tell me about your research'], actions);
      if (/\bgithub\b/.test(q)) {
        answer.body += '\n\n' + byId.get('projects').notes.find(n => n.id === 'github').body;
        answer.actions.push({ label: 'GitHub · Vaunty', href: PROFILE.github });
      }
      context = { kind: 'resume', section: actions.length === 1 ? actions[0].tab : resumePage }; return answer;
    }
    const career = careerQuestion(direct) || (direct !== q ? careerQuestion(q) : null);
    if (career) return career;
    if (conversationPatterns.contact.test(q) && conversationPatterns.availability.test(q)) {
      return summary('availability');
    }
    if (conversationPatterns.contact.test(q)) return topicAnswer(byId.get('contact'), q, false, 'overview');
    if (/\b(?:why hire|why should we hire|why you|stand out|strengths|elevator pitch|sets? you apart)\b/.test(q) && !/\b(phd|grad school|graduate school|radio|interviewed)\b/.test(q)) return hiringPitch();
    if (conversationPatterns.availability.test(q) && !/\b(phd|grad school|graduate school)\b/.test(q)) return summary('availability');
    if (conversationPatterns.timeline.test(q)) return summary('timeline');
    if (conversationPatterns.ai.test(q)) return summary('ai');
    if (conversationPatterns.security.test(q)) return summary('security');
    if (conversationPatterns.fieldExperience.test(q)) return summary(/\b(?:cyber|security|infosec)/.test(q) ? 'security' : 'ai');
    if (conversationPatterns.challenge.test(q)) return summary('challenge');
    if (conversationPatterns.plans.test(q)) return topicAnswer(byId.get('about'), q, false, 'plans');
    if (conversationPatterns.research.test(q)) return summary('research');
    if (/\b(intern|internship|internships)\b/.test(q) && !/\b(summer|fall|acdc|well|npcir|iot|2027|looking|seeking)\b/.test(q)) return summary('internships');
    if (/\bharness\b/.test(q) && /\bsurvey\b/.test(q) && /\b(difference|different|compare|same|vs|versus)\b/.test(q)) return combineTopics(['llm_harness', 'inference_survey']);
    if (/\bharness\b/.test(q) && /\bhadagent\b/.test(q) && /\b(difference|different|compare|same|vs|versus)\b/.test(q)) return topicAnswer(byId.get('llm_harness'), q, false, 'difference');
    if (/\bsurvey\b/.test(q) && /\bhadagent\b/.test(q) && /\b(difference|different|compare|same|vs|versus)\b/.test(q)) return topicAnswer(byId.get('inference_survey'), q, false, 'difference');

    // Test the uncorrected words: spelling repair would turn “summary” into “summer”.
    if (conversationPatterns.snapshot.test(direct)) return { ...summary('snapshot'), topicId: 'about' };
    const ranked = rankTopics(q), topic = ranked[0]?.topic;
    if (topic && context?.menu && !context.options.includes(topic.id)) context = null;
    // A named project takes precedence over general career/skill questions.
    const named = ranked.some(item => item.aliasScore >= 36 && !['about', 'skills', 'projects', 'guide', 'contact'].includes(item.topic.id));
    if (!named || /^(?:do|does|can) you (?:know|use)\b/.test(q) || /^(?:arduino|github actions)$/.test(q)) {
      const routed = generalQuestion(direct, q);
      if (routed) return routed;
    }
    const parts = q.split(/\s+(?:and|then|vs|versus)\s+/);
    const partTopics = (parts.length === 1 ? [ranked[0]] : parts.map(part => rankTopics(part)[0])).filter(item => item?.aliasScore >= 36);
    // "Who was on X and what tools did they use?" names the project once.
    // Keep that subject for each question instead of opening a second generic
    // Skills or About card just because its alias appears in a later clause.
    const sameSubject = parts.length === 2 && partTopics[0]?.topic
      && !['about', 'skills', 'projects', 'guide', 'contact'].includes(partTopics[0].topic.id)
      && /^(?:(?:who|what|which|when|where|how)\b.*\b(?:it|they|that|them|there)\b|(?:its|their) (?:team|stack|tools|role|results))/.test(parts[1]);
    if (sameSubject && partTopics.every(item => item.topic === partTopics[0].topic || ['about', 'skills', 'projects', 'guide'].includes(item.topic.id))) {
      const t = partTopics[0].topic;
      const notes = [...new Set(parts.map(part => selectNote(t, part, intentsFor(part)[0], t.notes)).filter(Boolean))];
      if (notes.length) return answerFacets(t, notes);
    }
    const ids = [...new Set(partTopics.map(item => item.topic.id))];
    if (ids.length > 2) return clarify(ids, 'Let’s take these one at a time');
    if (ids.length === 2) return combineTopics(ids);
    if (topic && parts.length > 1 && ids.length <= 1 && /\b(and when|and (?:what|who|how|why))\b/.test(q)) {
      const notes = [...new Set(parts.map(part => selectNote(topic, part, intentsFor(part)[0], topic.notes)).filter(Boolean))];
      if (notes.length === 2) return answerFacets(topic, notes);
    }
    if (conversationPatterns.favorite.test(q)) {
      const card = topicAnswer(byId.get('projects'), '');
      context = { topicId: 'projects', options: ['cougarctf', 'hackathon', 'llm_harness'], menu: true };
      return { ...card, title: 'Where I’d start, by area', body: 'I haven’t ranked a personal favorite in my notes, so here’s one per area:\n• Security engineering: [CougarCTF](#/projects/cougarctf-2027)\n• A hackathon build: [PocketWatch](#/projects/pocketwatch)\n• AI evaluation: [LLM Red-Team Harness](#/projects/llm-red-team-harness)', actions: context.options.map(id => topicAction(byId.get(id))) };
    }
    if (conversationPatterns.built.test(q) && (!topic || ['about', 'projects', 'guide'].includes(topic.id))) return projectOverview();
    if (/\b(certification|certifications|certified|certs|comptia|cisco)\b/.test(q)) return topicAnswer(byId.get('skills'), q, false, 'certifications');
    if (topic) {
      if (/\bhow many projects\b/.test(q)) return missingDetail(topic);
      // A date question must not silently endorse a false role or shipped state.
      const correction = topic.id === 'debate_coach' && /\b(lead|led|solo|sole)\b/.test(q) ? 'role'
        : topic.id === 'research_verification' && /\bdeployed\b/.test(q) ? 'limits'
        : topic.id === 'selectsolar' && /\b(built|shipped|deployed|launched|pilot)\b/.test(q) && !/\b(would|proposal|how)\b/.test(q) ? 'limits' : null;
      if (correction) return topicAnswer(topic, q, false, correction);
      return topic.id === 'projects' && intentsFor(q)[0] === 'overview' && !/\b(github|source|code|repo|repositories)\b/.test(q) ? projectOverview() : topicAnswer(topic, q);
    }
    if (asksCurrentWork(direct)) return summary('current');
    if (/\b(can you code|what can you code in)\b/.test(q)) return topicAnswer(byId.get('skills'), '', false, 'overview');
    const nearby = nearbyTopics(direct);
    if (nearby.length) return clarify(nearby, 'Let’s check the topic');
    const active = byId.get(context?.topicId);
    if (active && /\b(?:it|its|that|this|these|those|here|there|they|their|them)\b/.test(direct)) {
      const intent = intentsFor(direct)[0];
      if (intent === 'quantity' || /^how long (?:did|does|would) (?:it|that|this) (?:last|take)$/.test(followupQuery(direct))) return topicAnswer(active, direct);
      return missingDetail(active);
    }
    return fallback();
  }
  function navigationAnswer(q) {
    const portfolio = byId.get('portfolio');
    const instructions = note => topicAnswer(portfolio, q, false, note);
    const destination = sectionNames.find(([, name]) => name.test(q));
    // A visitor can ask for the Projects destination without calling it a tab.
    const asksWhere = /\b(?:where (?:do|can|should|could) i (?:go (?:to )?)?(?:see|browse|explore|find|view)|how (?:do|can|could) i (?:get|go) to) (?:your |the |actual )?(?:projects|research|experience|timeline|off duty|industry resume|research resume)(?: from here)?$/.test(q);
    if (destination && (asksWhere || /\b(?:section|tab|page)\b/.test(q) && /\b(?:go to|get to|reach|navigate|open|find|visit)\b/.test(q))) {
      const [tab] = destination, label = labels[tab], drink = DRINKS[tab].name;
      return { ...instructions('interaction'), title: label,
        body: `[Open ${label}](#/${tab}) or choose **${drink}** on the vending machine.`, actions: [action(tab)] };
    }
    if (/^(?:tell me about|what is|explain) (?:your|this|that|the) vending machine(?: thing)?(?: in the corner| here)?$/.test(q)
        || /\bwhat happens\b/.test(q) && /\b(?:pick|press|choose|select|tap)\b/.test(q) && /\b(?:drink|key|vending machine)\b/.test(q)) {
      return { ...instructions('interaction'), body: 'Each button is both a drink and a section of my portfolio. Choose one to watch the frog press the key and get the drink, then explore the work behind it. Try **Mountain Dew** for [Projects](#/projects).', actions: [action('projects')] };
    }
    const sectionRequest = /\b(?:drink|key|button|machine)\b/.test(q) && /\b(?:which|where|how|what|opens?|takes?)\b/.test(q);
    if (sectionRequest) {
      const destination = sectionNames.find(([tab, pattern]) => pattern.test(q) || phrase(q, normalize(DRINKS[tab].name)));
      if (destination) {
        const tab = destination[0], label = labels[tab], drink = DRINKS[tab].name;
        return { ...instructions('interaction'), title: `${drink} opens ${label}`,
          body: `Choose **${drink}** on the vending machine or [open ${label} here](#/${tab}).`,
          actions: [action(tab)], suggestions: ['How do I get back?', 'What can I ask?'] };
      }
    }
    if (/\b(?:change|switch|select|choose|pick|play|browse|next)\b.*\b(?:playlist|music|soundtrack)s?\b|\bhow.*spotify\b/.test(q)) {
      return { ...instructions('interaction'), title: 'Pick a playlist',
        body: 'Open **Music** on the home page, browse the covers, and select a playlist to change the scene. Press **Play** in the Spotify player to hear it. You can also browse the [Off duty gallery](#/activity).',
        actions: [action('activity')], suggestions: ['What do you play?', 'How do I get back?'] };
    }
    if (/^(?:please )?(?:go (?:back )?home|return home|back to (?:the )?(?:machine|home))$|\b(?:how do i|how can i|where (?:can|do) i|how to).*\b(?:get back|go back|go home|return home|back to the (?:machine|home|start))\b/.test(q)) {
      return { ...instructions('interaction'), title: 'Return to the vending machine',
        body: 'Choose **Back to vending machine** at the top or bottom of the section. Once the machine is in view, pick another drink.',
        actions: pageSection ? [{ label: 'Back to vending machine', home: true }] : [], suggestions: ['Which drink opens projects?', 'How do I choose a drink?'] };
    }
    if (/\b(?:how|where|which)\b.*\b(?:use|choose|pick|press|select|operate|navigate)\b.*\b(?:machine|drink|key|section)\b|\b(?:which|what) drink (?:should|can|do) i (?:pick|choose|try|select)\b|\b(?:another|different) drink\b|\bdrink something else\b/.test(q)) {
      return { ...instructions('interaction'), title: 'Choose a drink',
        body: 'Each drink on the vending machine opens one section. On a phone, tap **Choose a drink** to enlarge the keys, then tap a label. Try **Mountain Dew** for [Projects](#/projects).',
        actions: [action('projects')], suggestions: ['Which drink opens research?', 'How do I get back?'] };
    }
    if (/\b(?:where|how)\b.*\b(?:credits|credit list|contributor list)\b/.test(q)) {
      const card = TABS[pageSection]?.cards?.find(c => c.id === byId.get(context?.topicId)?.card && c.people?.length)
        || TABS.projects.cards.find(c => c.id === 'pocketwatch');
      const section = TABS[pageSection]?.cards?.includes(card) ? pageSection : 'projects';
      return { ...instructions('interaction'), title: 'Find the contributors', body: `Open the **Credits** on the [${card.title} card](#/${section}/${card.id}) to see each person’s name and role. On a phone, tap Credits before choosing a profile.`, actions: [action(section, card.id, card.title)] };
    }
    if (/\b(?:where|how)\b.*\b(?:find|read|see|learn)\b.*\b(?:tutoring|peer mentoring|code samurai)\b/.test(q)) {
      return topicAnswer(byId.get('samurai_paid'), q, false, 'overview');
    }
    const stageQuestion = /\bwhat (?:can|could|should) i (?:do|try) (?:here|(?:on|in) (?:this|the) (?:stage|scene|site|portfolio))$/.test(q);
    const keyboardQuestion = /\b(?:need|require|without|have to use) (?:a |the )?(?:physical )?keyboard(?: (?:here|on (?:my |a )?(?:phone|tablet)))?$/.test(q);
    if (stageQuestion || keyboardQuestion) {
      const body = stageQuestion
        ? 'Pick a drink to read a section about my work, or ask the frog a question below. On a phone, tap **Choose a drink** first. Try [Projects](#/projects), or tap the frog’s drink to watch him take a sip.'
        : 'A keyboard is optional. On a phone, tap **Choose a drink**, then a section name. With a keyboard, focus a section button and press **Enter** or **Space**. You can also [open Projects directly](#/projects). **Focused Question** asks about the section you’re reading. **Random Question** explores any part of the portfolio.';
      return { ...instructions(stageQuestion ? 'interaction' : 'phone-navigation'), title: 'Explore the portfolio', body, actions: [action('projects')] };
    }
    const wantsPlainSite = /\b(?:plain|text only|html|non 3d) (?:site|version|pages?|sections?)\b/.test(q)
      && /\b(?:open|skip|read|view|go|get|use|see|jump|browse|switch)\b/.test(q);
    if (wantsPlainSite || /\b(?:cannot|can not|without|not load|not see|not working|broken)\b.*\b(?:3d|frog|machine)\b|\b(?:3d|frog|machine)\b.*\b(?:not load|not working|broken)\b/.test(q)) {
      return { ...instructions('accessibility'), title: 'Open a reading section', body: 'You can open the HTML sections directly. Start with [Projects](#/projects) or the [Timeline](#/timeline). Both resumes have accessible text and a PDF download.',
        actions: [action('projects'), action('timeline')] };
    }
    return null;
  }
  function careerQuestion(q) {
    const answer = (id, note) => topicAnswer(byId.get(id), q, false, note);
    if (/^(?:(?:has|have|did|does|do) you (?:ever )?(?:work(?:ed)?|collaborat(?:e|ed)) (?:with|on|in|as part of) (?:a team|teams|other people)|(?:do|does) you have (?:any )?(?:teamwork|team|collaboration) experience)(?: before)?$/.test(q)) {
      const examples = ['debate_coach', 'cougarctf'].map(id => byId.get(id)).filter(Boolean);
      if (examples.length === 2) return { ...answer('projects', 'team'), title: 'Projects I worked on with a team',
        body: 'Yes. For [Debate Coach](#/research/debate-coach), I helped fine-tune and evaluate the coaches with two other students. For [CougarCTF](#/projects/cougarctf-2027), I co-develop challenges and check reference solvers with two teammates.',
        actions: examples.map(topicAction) };
    }
    if (/\bwhat (?:kind|type|sort) of work (?:do|does) you do$/.test(q)) return answer('about', 'overview');
    if (/\b(?:outside (?:of )?(?:coding|work|school)|in your (?:free|spare) time)\b/.test(q) && /\b(?:what|hobbies|into|enjoy)\b/.test(q)) return answer('hobbies', 'overview');
    if (/\byou have (?:any )?pets\b/.test(q)) {
      const hobbies = answer('hobbies', 'overview');
      return { ...hobbies, body: 'I haven’t included any information about pets here.' + (/\bhobbies\b/.test(q) ? ' ' + hobbies.body : '') };
    }
    if (/\b(?:work|works|usable|use it|use this) on (?:my |a )?(?:phone|mobile|tablet)\b/.test(q)) return answer('portfolio', 'phone-navigation');
    if (/\b(?:tell me about|show me|what are) (?:the |your )?projects (?:on|in) (?:this|your|the) (?:site|website|portfolio)$/.test(q)) return projectOverview();
    if (/\b(?:what (?:do|does) you (?:actually |really )?know well|what (?:is|are) you good at)\b/.test(q)) return answer('skills', 'overview');
    if (/\b(?:freelance|freelancing|contract work)\b/.test(q)) {
      const career = summary('availability');
      return { ...career, body: `I haven’t listed freelance availability. For a specific project, email **${PROFILE.email}**. ` + career.body };
    }
    if (/\b(?:what (?:else )?(?:do|does) you do (?:on campus|at kean)|your (?:campus roles|extracurriculars)|(?:clubs|organizations) (?:are|were|did) you (?:in|join))\b/.test(q)
        || /\b(?:read about|tell me about|show me|browse|explore) your (?:work )?experience(?: please)?$/.test(q)) return summary('experience');
    if ((context?.topicId === 'hobbies' || /\b(?:the finals|twitch|gameplay)\b/.test(q)) && /\b(?:stream(?:s|ing)?|twitch|livestream)\b/.test(q)
        && !/\b(?:song|playlist|spotify|music)\b/.test(q)) return answer('hobbies', 'streaming');
    if (/\b(?:the finals|your)\b.*\b(?:favorite|usual|main) (?:loadout|weapon|class|build)\b/.test(q)) return answer('hobbies', 'loadout');
    if (/\b(?:get around|navigate|use (?:this|the) (?:site|portfolio))\b.*\b(?:phone|mobile|tablet)\b/.test(q)) return answer('portfolio', 'phone-navigation');
    if (/\b(?:site|website|portfolio)\b/.test(q) && /\b(?:how (?:was|is|did)|what (?:stack|tools|technology)|built with)\b/.test(q)
        && /\b(?:built|build|made|make|stack|tools|technology)\b/.test(q) && !/\b(?:chat|mascot|machine|frog)\b/.test(q)) return answer('portfolio', 'overview');
    const hiringDecision = /\b(?:hire|interview|shortlist|consider|bring in)\b/.test(q)
      && /\b(?:why|what makes|good reason)\b/.test(q) && /\b(?:you|candidate|fit)\b/.test(q);
    if (hiringDecision && !/\b(?:interviewed|interviewing|stakeholder|panels?|radio)\b/.test(q)) return hiringPitch();
    const locationPreference = /\b(?:remote(?:ly)?|hybrid|on ?site|in person)\b/.test(q)
      && /\b(?:remote(?:ly)?|hybrid|prefer|position|role|job|internship|work|based)\b/.test(q)
      && !/\b(?:server|model|ai|chat|tools?|database|access|repository|website|guide|classes|research methods?)\b/.test(q);
    if (locationPreference || /\brelocat(?:e|ing|ion)\b/.test(q)) {
      const contact = answer('contact', 'overview');
      return { ...contact, behavior: 'missing', body: `I’m based in **New Jersey**. I haven’t listed a work-location or relocation preference. Send the role and location to **${PROFILE.email}** to ask me directly.` };
    }
    const chatSubject = /\b(?:this|the|portfolio|your) (?:chat(?:bot)?|guide)\b|\b(?:asking a question|questions? i (?:ask|type)|when i (?:ask|type))\b|^(?:what|is|are|do|does|where do) (?:my |typed |these |the )?(?:questions?|messages?|prompts?)\b/.test(q)
      || context?.topicId === 'guide' && /\b(?:it|that|this)\b/.test(q);
    if (chatSubject && /\b(?:run on|runs on|powered|stack|offline|online|local(?:ly)?|network|remote|servers?|sent|send|transmi\w*|privacy|stored|saved|retain\w*|(?:find|choose|pick) (?:its |an? |the )?answers?)\b/.test(q)) {
      const guide = answer('guide', 'how');
      return { ...guide, body: 'Your browser matches the question against Matthew’s written notes and draws the answer in the bubble. It remembers the current subject in memory for follow-ups. Answering makes no remote AI or server request. Music playback and external links are separate features.' };
    }
    if (/\b(?:deadlines?|time pressure|tight turnaround)\b/.test(q) && /\b(?:handle|manage|deal|cope|met|meet|under)\b/.test(q)) {
      const team = answer('hackathon', 'deadline');
      return { ...team, body: linkedBody(byId.get('hackathon'), 'A concrete deadline was our overnight PocketWatch hackathon. When a teammate dropped out, the two of us still had to get a working demo together. An early-morning serverless change was reverted; the human-reviewed deal flow stayed at the center of the demo.') };
    }
    if (/\b(?:when|what (?:is|was|date))\b/.test(q) && /\b(?:deadline|due date)\b/.test(q)) {
      const named = rankTopics(q).find(candidate => candidate.aliasScore >= 36);
      const topic = named?.topic || (/\b(?:that|this|it|there)\b/.test(q) && byId.get(context?.topicId));
      return topic ? missingDetail(topic) : clarify([], 'Which project or event has a deadline?');
    }
    if (/\bresearch\b/.test(q) && /\b(?:get into|got into|first (?:started|start|tried)|start(?:ed)? (?:doing|in)|path into)\b/.test(q)) {
      const first = answer('iuse2025', 'overview');
      return { ...first, body: linkedBody(byId.get('iuse2025'), 'An early research experience in my timeline is the **2025 NSF IUSE Scholars Academy**. I worked on adaptive learning, including examples for multi-turn tutoring. Later I worked on [Debate Coach](#/research/debate-coach). My [inference survey](#/research/verifiable-llm-inference-survey) and [HadAgent verification study](#/research/hadagent-verification-study) are separate projects.') };
    }
    if (/\b(?:freshman|younger|first year) (?:self|you)\b/.test(q)) {
      const first = answer('pycon', 'overview');
      return { ...first, body: linkedBody(byId.get('pycon'), 'I haven’t recorded a message to my freshman self. One thing I actually tried as a freshman was going to **PyCon US 2024**, my first technical conference, and contributing during the open-source sprints.') };
    }
    const aiAuthor = /\b(?:did (?:an? ai|ai|chatgpt|claude)|did you use (?:ai|chatgpt|claude) to)\b.*\b(?:build|make|model|create|code)\b/;
    if (aiAuthor.test(q)) {
      const site = /\b(?:site|website|portfolio|mascot|frog)\b/.test(q);
      const subject = byId.get(context?.topicId);
      if (site || /\b(?:this|it)\b(?: (?:lol|though|yourself))?$/.test(q)) {
        if (!site && subject?.card && !['portfolio', 'guide'].includes(subject.id)) return missingDetail(subject);
        return answer('portfolio', 'authorship');
      }
    }
    if (/\b(?:what (?:(?:is|happens|comes) )?next|what (?:are|is) (?:your|the) plans?)\b.*\bafter (?:you )?graduat/.test(q)) return answer('about', 'plans');
    if (/\bfastest way to (?:get in touch|contact|reach)\b/.test(q)) return answer('contact', 'overview');
    if (/\bwhat did you do at your last (?:job|internship)\b/.test(q)) return answer('fall_internship', 'overview');
    if (/\bjobs? (?:or|and) internships?\b|\b(?:professional|paid|prior|previous|industry) (?:work |job )?experience\b|\b(?:has|have|did) you (?:had|have|held) (?:a |any )?(?:jobs?|internships?)\b/.test(q)) {
      const roles = summary('internships');
      return { ...roles, body: roles.body + ' I also work as a [paid Code Samurai peer mentor](#/experience/code-samurai-paid-peer-mentor), helping students debug their own programs.' };
    }
    if (/\bwhen (?:could|can|would) you start (?:an? |the )?(?:internship|job|role)\b/.test(q)) return summary('availability');
    if (/\b(?:authorized to work|work authorization|relocation)\b/.test(q)) {
      const topic = /relocation/.test(q) ? 'relocation preferences' : 'work authorization';
      return { ...fallback('privacy', true), title: 'Ask Matthew directly', body: `I don’t list my ${topic} in the portfolio. Email **${PROFILE.email}** to discuss the role.` };
    }
    if (/\b(?:30 second|thirty second|one minute|quick|short) (?:version|introduction|intro|bio|overview) of you\b/.test(q)) {
      const bio = answer('about', 'overview');
      return { ...bio, body: bio.body + ' One example: at Kean’s Center for Cybersecurity I work on [Mobile ACDC](#/security/mobile-acdc), a portable teaching data center.' };
    }
    if (/\b(?:your|a|biggest|main) (?:weakness|weak spot|skill gap|gap)\b|\b(?:thing|skill|area).*\b(?:need|want|trying|working) to improve\b/.test(q)) {
      const card = answer('skills', 'overview');
      return { ...card, title: 'Where the evidence ends', body: 'I haven’t ranked a personal “biggest weakness.” One concrete gap in my work is independent retesting of the fixes reported in the [HadAgent study](#/research/hadagent-verification-study). For a hiring question, name the skill you care about and I can show where it appears in my work.', actions: [topicAction(byId.get('research_verification')), action('industry')] };
    }
    if (/\bwhat (?:would|does|do) you (?:want|like) to work on\b/.test(q)) return summary('availability');
    if (context?.kind === 'availability' && /\bhow (?:do|can|should) we (?:move forward|follow up|proceed|get in touch)\b/.test(q)) return answer('contact', 'overview');
    if (/\b(?:your work|everything you(?: have)? done|your experience)\b.*\b(?:in order|chronologically|from the start)\b/.test(q)) return summary('timeline');
    if (/\bprojects?\b.*\b(?:wish|wishlist|wish list)\b/.test(q)) {
      const current = summary('current');
      return { ...current, title: 'Current work and future ideas', body: 'I haven’t listed a project wish list. ' + current.body };
    }
    if (/\b(?:model|build|create|make)\b.*\bvending machine interaction\b/.test(q)) {
      const card = answer('portfolio', 'interaction');
      return { ...card, body: 'The vending machine and mascot are Blender models displayed with three.js. A drink selection plays the mascot animation and opens the matching HTML section. [See the portfolio project](#/projects/interactive-3d-portfolio).' };
    }
    if (/\b(?:work|works|collaborate) well (?:in|with|on) (?:a |other )?teams?\b/.test(q)) return answer('hackathon', 'role');
    if (/\b(?:conflicts?|disagreements?)\b.*\b(?:teammates|team|others)\b/.test(q)) {
      const story = answer('hackathon', 'deadline');
      return { ...story, body: 'My notes don’t describe a personal conflict. One documented team challenge was losing a teammate during the [PocketWatch hackathon](#/projects/pocketwatch), leaving two of us for day two.' };
    }
    if (/\bwhy (?:make|build|choose|use)\b.*\b3d\b/.test(q)) return answer('portfolio', 'mascot');
    if (/\b(?:chat|chatbot|guide)\b.*\banswer(?:s)? (?:my |the )?questions\b/.test(q)) return answer('guide', 'how');
    if (/\b(?:good|skilled|experienced) (?:at|with|in) (?:cybersecurity|cyber security|security)\b/.test(q)) return answer('skills', 'security');
    if (/\bwhy did you (?:choose|pick|attend) kean\b/.test(q)) return missingDetail(byId.get('about'));
    if (/\b(?:who can vouch for you|can you (?:share|give me) (?:a |your )?references?)\b/.test(q)) {
      const contact = answer('contact', 'overview');
      return { ...contact, body: 'I don’t list anyone as a reference here. Use the email or LinkedIn link below to ask me directly.' };
    }
    if (/\b(?:relocating|relocate|microsoft|paid for the|eat at the|venue is the)\b/.test(q)) return missingDetail(byId.get(/survey/.test(q) ? 'inference_survey' : /hackathon/.test(q) ? 'hackathon' : 'well_internship'));
    if (/\b(?:doing this summer|next summer|free to interview|good hire|for hire)\b/.test(q)) return summary('availability');
    if (/\b(?:can i hire|talk to the real)\b/.test(q)) return answer('contact', 'overview');
    if (/\b(?:do you do research|are you a researcher|interested in your research)\b/.test(q)) return summary('research');
    if (/\b(?:security plus)\b/.test(q)) return answer('skills', 'certifications');
    if (/\b(?:supervisor at the internship|hours a week was the internship|company did you intern)\b/.test(q)) return answer('well_internship', 'fact-0');
    if (/\b(?:use chatgpt to code)\b/.test(q)) return answer('skills', 'ai');
    if (/\b(?:ai (?:write|wrote) your code)\b/.test(q)) return answer('portfolio', 'authorship');
    if (/\b(?:frog drinking|you drinking)\b/.test(q)) return answer('portfolio', 'mascot');
    if (/\bfrog\b.*what is this/.test(q)) return answer('portfolio', 'overview');
    if (/\b(?:get started in cyber|become a hacker|do to get an internship)\b/.test(q)) return answer('tip_path');
    if (/\b(?:how did you|when did you)\b.*\b(?:start|first learn|get into)\b.*\b(?:coding|programming)\b/.test(q)) return answer('origin', 'fact-1');
    if (/\byour teacher\b/.test(q)) return answer('origin', 'fact-2');
    if (/\byour advisor\b/.test(q)) return answer('research_verification', 'overview');
    if (/\b(?:review challenges|flag leak)\b/.test(q)) return answer('cougarctf', /leak/.test(q) ? 'review' : 'method');
    if (/\b(?:what did you disclose)\b/.test(q)) return answer('research_verification', 'status');
    if (/\b(?:your poster|nsf iuse)\b/.test(q) && !/2026|gen z/.test(q)) return answer('iuse2025', 'overview');
    if (/\b(?:4 55|5 41)\b/.test(q)) return answer('hackathon', 'deadline');
    if (/^what.*\bmentor in\b/.test(q)) return answer('samurai_paid', 'courses');
    if (/\bstudents who are stuck\b/.test(q)) return answer('samurai_paid', 'method');
    if (/\b(?:dean(?: s)? list)\b/.test(q)) return answer('about', 'honors');
    if (/\bleadership (?:experience|roles?|positions?)\b|\b(?:have you|did you) (?:ever )?(?:led|lead) (?:a |an )?(?:team|club|group|organization)\b|\bare you a leader\b/.test(q)) return summary('experience');
    if (/\b(?:a good leader|leadership example)\b/.test(q)) return answer('community', 'role');
    if (/\bwhat makes you (?:different|unique|special|stand out)\b|\bsets? you apart\b/.test(q)) return hiringPitch();
    if (/\b(?:passionate|motivates|interests)\b/.test(q)) return answer('about', 'interests');
    if (/\b(?:5 years|five years|your life|with your life|you life)\b/.test(q)) return answer('about', 'plans');
    if (/\b(?:weekends|off duty|free time)\b/.test(q)) return answer('hobbies', 'overview');
    if (/\b(?:what you do|what is you like)\b/.test(q)) return answer('about', 'overview');
    if (/\b(?:who are your mentors|work in a team)\b/.test(q)) return answer('debate_coach', 'team');
    if (/\b(?:homework|should i study|should i learn)\b/.test(q)) return fallback('fallback', true);
    if (/\b(?:most proud|coolest|hardest|first project|biggest challenge)\b/.test(q)) {
      const overview = projectOverview();
      return { ...overview, body: 'I haven’t ranked a personal favorite, hardest build, or first-ever project in my notes. ' + overview.body };
    }
    if (/\btime you failed\b/.test(q)) return answer('hackathon', 'deadline');
    if (/\b(?:any publications|(?:have|has) you (?:ever )?published (?:anything|(?:a|any) papers?))\b/.test(q)) {
      const survey = answer('inference_survey', 'status');
      return { ...survey, behavior: 'missing', title: 'Research presentations and the survey draft',
        body: 'I list research presentations in my [research resume](#/research_resume). My notes give no confirmed publication citation. ' + survey.body };
    }
    if (/\b(?:learn from well|learn in the career course)\b/.test(q)) return answer('well_program', 'reflection');
    return null;
  }
  // “Do you know Python?” gets a direct yes, the documented evidence and,
  // for a language, a project whose stack lists it.
  function knownSkill(direct) {
    const asked = direct.match(/^(?:do|can) you (?:know|use|write|code in|program in|work with) (.+)$|^(?:are you )?(?:familiar|experienced|proficient|comfortable) (?:with|in) (.+)$|^(?:have you (?:ever )?used|do you have (?:any )?experience (?:with|in)) (.+)$/);
    const term = (asked?.[1] || asked?.[2] || asked?.[3] || '').replace(/ (?:at all|much|well|before|too)$/, '').trim();
    const group = term && normalizedSkillTerms.find(g => g.terms.some(t => t.text === term));
    if (!group) return null;
    const reply = topicAnswer(byId.get('skills'), '', false, group.id);
    const example = group.id === 'overview' && TABS.projects.cards.find(card => card.tags?.some(tag => normalize(tag) === term));
    const tail = example ? ` For example, [${example.title}](#/projects/${example.id}) uses **${example.tags.find(tag => normalize(tag) === term)}**.` : '';
    return { ...reply, body: (courseworkOnly.has(term) ? 'In coursework, yes. ' : 'Yes. ') + reply.body + tail };
  }
  function generalQuestion(direct, q) {
    const answer = (id, note) => topicAnswer(byId.get(id), q, false, note);
    const skill = knownSkill(direct);
    if (skill) return skill;
    const tool = unsupportedQualification.exec(direct)?.[0];
    if (tool && /\b(?:know|no|code|used?|proficient|experienced?|familiar|work)\b/.test(direct)) {
      const reply = missingDetail(byId.get('skills'));
      return { ...reply, body: 'That one isn’t among my documented skills, so I won’t claim it. I can speak to **Python, Java, JavaScript, SQL, PHP and PowerShell**, plus Docker, Linux and Git. My [industry resume](#/industry) has the full list.' };
    }
    if (/\b(high school|speak|spoken|fluent|rust|react|c\+\+|kubernetes|aws|azure|gcp)\b/.test(direct)) return missingDetail(byId.get(/speak|spoken|fluent|high school/.test(direct) ? 'about' : 'skills'));
    if (/\b(?:where (?:are|is|do) you (?:from|live|based)|where did you grow|hometown|home state|new jersey|what (?:city|state) are you in)\b/.test(q)) return answer('about', 'location');
    if (/\b(?:phd|grad school|graduate school|doctoral|after college|after graduation|future plans|long term|ut dallas|utdallas)\b/.test(q)) return answer('about', 'plans');
    if (/\b(?:what year are you|are you a senior)\b/.test(q)) return answer('about', 'overview');
    if (/\b(?:college|university|studying|study|degree|major|minor|school|graduate|graduating|graduation|student|senior|cs or cyber|class of what)\b/.test(q) && !/phd|grad school|graduate school/.test(q)) return answer('about', 'education');
    if (/\b(gpa|grades|honors|dean|academic standing|academic record)\b/.test(q)) return answer('about', 'honors');
    if (/\b(?:your name|you name|about you|quick bio|tldr|short version|introduce you)\b/.test(q)) return answer('about', 'overview');
    if (/\b(?:code|github|repos|repository|repositories|username|your handle|vaunty)\b/.test(q) && /\b(?:see|show|find|public|view|github|repos|repository|repositories|username|your handle|link|vaunty)\b/.test(q) && !/github actions/.test(q)) return answer('projects', 'github');
    if (/\b(coursework|course|courses|class|classes|subjects)\b/.test(q)) return answer('skills', 'coursework');
    if (/\b(programming|coding|code) languages?\b|\blanguages?.*(?:code|program|know|use)|what (?:can|do) you (?:code|program) in|(?:can|does|do) you code|what do you know how to code|good at|do technically/.test(q)) return answer('skills', 'overview');
    if (asksCurrentWork(direct)) return summary('current');
    if (/\b(?:next summer|summer 2027|free this summer|free next|hiring|hire you|hire the|job|internships? next|work with you|collaborate)\b/.test(q)) return summary('availability');
    if (/\b(?:ai help|ai assistance|ai assisted|vibe cod|use ai to|ai build|ai write|ai wrote|ai generated)\b/.test(q)) return answer('portfolio', 'authorship');
    if (/\b(?:build this site|made this site|make this site)\b/.test(q)) return answer('portfolio', 'overview');
    if (/\bwhat (?:do|does) you (?:do|study)\b/.test(q)) return answer('about', 'overview');
    if (/\b(?:why ai security|what interests you)\b/.test(q)) return answer('about', 'interests');
    if (/\b(?:what are you into|what do you play)\b/.test(q)) return answer('hobbies', 'overview');
    if (/\b(?:what is this|help)\b/.test(q)) return answer('guide', 'overview');
    const skillHits = normalizedSkillTerms.map(({ id, terms }) => ({ id, score: terms.reduce((sum, term) => sum + (phrase(q, term.text) ? term.weight : 0), 0) })).sort((a, b) => b.score - a.score);
    if (skillHits[0]?.score) return answer('skills', skillHits[0].id);
    if (/\b(?:what have you made|what do you build|what did you make|side projects|show me your work|project list)\b/.test(q)) return projectOverview();
    return null;
  }
  function projectOverview() {
    const t = byId.get('projects');
    if (!t) return fallback();
    context = { topicId: t.id, options: ['cougarctf', 'hackathon', 'llm_harness'], menu: true };
    const seen = visited.get(t.id) || new Set();
    seen.add('overview'); visited.set(t.id, seen);
    return { tag: t.tag, topicId: t.id, noteId: 'overview', title: 'Things I’ve built',
      body: 'Three good places to start:\n• [CougarCTF 2027](#/projects/cougarctf-2027): capture-the-flag challenges for my club’s competition\n• [PocketWatch](#/projects/pocketwatch): a hackathon assistant that only shares verified student deals\n• [LLM Red-Team Harness](#/projects/llm-red-team-harness): how I test AI models against adversarial prompts',
      actions: context.options.map(id => byId.get(id)).filter(Boolean).map(topicAction), suggestions: ['Tell me about CougarCTF', 'Tell me about PocketWatch'] };
  }
  // Prepare the pure matching stages during construction, without creating an
  // answer or conversation history. The first typed question stays responsive.
  prepare(''); rankTopics('');
  if (compiled[0]?.notes.length) selectNote(compiled[0], '', 'overview', compiled[0].notes);
  return { answerQuestion, resetConversation };
}

const guide = createPortfolioGuide();
export const answerQuestion = guide.answerQuestion;
export const resetConversation = guide.resetConversation;
