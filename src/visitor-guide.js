// A visitor can ask for a starting point without knowing a project name. These
// short introductions lead into the same topic notes used for ordinary questions.
const stops = {
  cougarctf: {
    label: 'CougarCTF 2027', note: 'role', title: 'How I check a security challenge',
    introduction: 'For security engineering, open {card}. Two teammates and I are developing the challenges. My part includes writing reference solvers and checking what a player can see before the event.',
    followup: 'How do you review a CTF challenge?',
  },
  llm_harness: {
    label: 'LLM Red-Team Harness', note: 'scope', title: 'Two ways to grade the same AI answer',
    introduction: 'With my {card}, I ran 28 probes on two local models. I logged each answer so I could compare a search for a secret string with a model’s verdict on that same response.',
    followup: 'How do canary checks differ from model judges?',
  },
  hackathon: {
    label: 'PocketWatch', note: 'overview', title: 'An overnight build for students',
    introduction: 'Start with {card} to see how an idea became a working demo overnight. Our team built a student-discount finder. I worked on the scraper, the human review step that kept unverified deals out, voice input, and the assistant.',
    highlight: '{card} shows how an idea became a working demo overnight. Our team built a student-discount finder. I worked on the scraper, the human review step that kept unverified deals out, voice input, and the assistant.',
    followup: 'What happened during the PocketWatch all-nighter?',
  },
  samurai_paid: {
    label: 'Code Samurai', note: 'method', title: 'How I help someone get unstuck',
    introduction: 'In {card}, I sit down with students debugging Python, SQL, and data structures. I ask them to choose the next thing to check and explain why. The goal is for them to be able to make that choice when I’m gone.',
    followup: 'Which courses do you mentor?',
  },
  debate_coach: {
    label: 'Debate Coach', note: 'role', title: 'Teaching a model to push back',
    introduction: 'For {card}, our three-student team compared ways to get an AI to challenge a user’s assumptions. I helped fine-tune its responses and check its citations. The interesting part was separating a persuasive argument from one with real evidence.',
    followup: 'How did you evaluate Debate Coach?',
  },
  portfolio: {
    label: 'this interactive portfolio', note: 'overview', title: 'You can try this one right here',
    introduction: 'Try picking a drink in {card}. Each key opens a section about my work. Use **Back to vending machine** to try another.',
    followup: 'Why a frog mascot?',
  },
  steam_camp: {
    label: 'STEaM Camp', note: 'fact-1', title: 'From a handwritten cipher to code',
    introduction: 'At {card}, I taught cryptography, programming, and IP addressing to 60 high school students. After we decoded a Caesar cipher by hand, the students wrote hidden messages for one another to crack.',
    followup: 'How did you prepare for STEaM Camp?',
  },
};

// Keep each path short enough to finish. Follow-ups can still go as deep as
// the notes allow, and a fresh recommendation can start a different path.
const security = /\b(?:security|cybersecurity|cyber)\b/;
const ai = /\b(?:ai|llms?|language models?)\b/;
const mentoring = {
  interest: /\b(?:mentor(?:ing)?|teaching|beginner|freshman|freshmen|first year|community|tutoring)\b/,
  ids: ['samurai_paid', 'steam_camp', 'hackathon'],
};
const paths = [
  { interest: security, ids: ['cougarctf', 'llm_harness', 'steam_camp'] },
  { interest: /\b(?:demo|interactive|playable|visual|design|frontend|front end|3d)\b/, ids: ['portfolio', 'hackathon'] },
  { interest: /\b(?:teamwork|team|collaboration|collaborative|other people|teammates)\b/, ids: ['debate_coach', 'hackathon', 'cougarctf'] },
  mentoring,
  { interest: /\b(?:ai|llms?|research|evaluation|language models?)\b/, ids: ['debate_coach', 'llm_harness'] },
];
const generalPath = ['hackathon', 'cougarctf', 'portfolio'];
const aiSecurity = ['llm_harness', 'debate_coach', 'cougarctf'];
const another = /^(?:(?:ok(?:ay)?|please|and|then|can you|could you|show me|give me|pick|recommend|how about|what about|is there|do you have) )*(?:something (?:else|different)|what else is there|(?:a )?different (?:one|project|example)|another(?: one| project| example)?|next (?:one|example|project))(?: please| instead| for me)?$/;
const pickForMe = /^(?:(?:ok(?:ay)?|please|then|just|you) )*(?:pick|choose)(?: one| a project)? for me$/;
const strongestProject = /\b(?:what|which) (?:is |was )?(?:your |the )?(?:single )?(?:strongest|most impressive) (?:technical )?(?:project|example|piece of work)\b/;
const siteHighlight = /\b(?:coolest|most (?:interactive|interesting)) (?:thing|feature|part) (?:on|of|about) (?:this|your|the) (?:site|portfolio)\b/;
const acceptExample = /^(?:(?:ok(?:ay)?|sure|yes|please|then) )*(?:show me|let me see(?: it)?|take me (?:there|to it)|open (?:it|that one))(?: please)?$/;
const visitRequests = [
  /\bwhere (?:should|would|do|can) (?:i|you|we) (?:start|begin|look)\b/,
  /\b(?:know|sure|idea) (?:of )?where to (?:start|begin)\b/,
  /\bwhat (?:should|can) i (?:open|read|look at|check out) first\b/,
  /\bwhat (?:do|would) you (?:recommend|suggest) i (?:read|open|explore|look at|check out)\b/,
  /\b(?:what|where) (?:should|can|would) (?:a |someone )?(?:first time visitor|new visitor|newcomer) (?:look at|look|start|open|see|read)\b/,
  /\b(?:pick|recommend|suggest) (?:something|(?:a |an |one |your |me |the )*(?:example|place|project|starting point|piece of work))\b/,
  /\b(?:one|a|the) (?:project|example) (?:to start|to look at|to open|to show)\b/,
  /\b(?:what|which) (?:sample|project|example) (?:shows?|ties|combines?|connects?|demonstrates?|highlights?)\b/,
  /\b(?:show|give) me (?:one|an?) (?:good |concrete |real |relevant )?(?:example|project)\b/,
  /\b(?:something|one thing|a project) (?:i|you) can (?:actually )?(?:demo|try)\b/,
  /\b(?:(?:quick|short|guided) tour|(?:first|best) (?:thing|project) to (?:see|open|look at))\b/,
  /\b(?:give me|take me on) a tour of (?:this|your|the) (?:place|site|portfolio)\b/,
];
const quickVisit = /\b(?:30 seconds|thirty seconds|one minute|a minute|in a hurry|short on time)\b/;
const portfolioSubject = /\b(?:project|portfolio|work|remember|start|tour|highlight|see|show|recommend)\b/;
const adviceRequest = /\b(?:laptop|restaurant|movie|book|course|certification|playlist|drink|stock|investment|learn(?:ing)?|my (?:resume|portfolio|project|application)|for me to (?:make|build)|game to play|college to attend)\b/;
const practiceQuestion = /^(?:honestly )?how (?:do|can|could|should) i (?:get better at (?:coding|programming|debugging)|improve my (?:coding|programming|debugging)(?: skills)?)(?: honestly)?$/;

// An interest such as “actually, I'm more into AI” can start or redirect a
// tour. Only accept topics and neutral qualifiers in that slot. A question
// about a specific project deserves its own answer.
const statedInterest = /^(?:(?:no|ok|actually|well) )*(?:i (?:(?:am|m) (?:more |mostly |really )?(?:interested in|into|curious about|looking for)|care (?:more )?about|prefer|like)|(?:what|how) about|show me|anything else) (.+)$/;
const interestQualifiers = /\b(?:the|your|a|an|it|one|stuff|work|projects?|side|anything|examples?|something|related|instead|please|actually|more|and|in|engineering|development)\b/g;
function matchesInterest(query, touring) {
  const match = query.match(statedInterest);
  if (!match) return false;
  let subject = match[1].replace(interestQualifiers, '');
  for (const route of paths) subject = subject.replace(route.interest, '');
  if (subject.trim()) return false;
  return touring || /^(?:i |anything else|show me)/.test(query.replace(/^(?:(?:no|ok|actually|well) )+/, ''));
}

export function createVisitorGuide() {
  let path = null;
  let index = 0;
  function reset() { path = null; index = 0; }

  function recommend(query, activeId, getTopic, seenTopic = () => false) {
    if (path?.[index] === activeId && activeId && /^(?:why (?:this|that)(?: one| project)?|why (?:did you )?(?:pick|recommend|choose) (?:it|that|this)(?: one)?)$/.test(query)) {
      const topic = getTopic(activeId), stop = stops[activeId];
      const example = topic.notes.find(n => n.id !== stop.note && n.intents.includes('method'));
      if (example) return { id: activeId, note: example.id, title: `Why start with ${stop.label}?`, body: example.body + ` [View ${stop.label}](#/${topic.tab}/${topic.card}).`, suggestions: [stop.followup, 'Show me another example'] };
    }
    if (acceptExample.test(query) && Object.hasOwn(stops, activeId)) {
      const stop = stops[activeId], topic = getTopic(activeId);
      if (!topic?.card) return null;
      const link = `[${stop.label}](#/${topic.tab}/${topic.card})`;
      return {
        id: activeId, note: stop.note, title: stop.label,
        body: activeId === 'portfolio'
          ? `Pick **Projects** on the machine to see the frog collect a Mountain Dew. To see how the scene was built, open ${link}.`
          : `Open ${link} for the details. You can also ask me **${stop.followup}**`,
        suggestions: [stop.followup, path?.[index] === activeId ? 'Show me another example' : 'What have you built?'],
      };
    }
    if (another.test(query)) {
      if (!path || activeId !== path[index]) return null;
      if (index + 1 >= path.length) {
        reset();
        return { finished: true };
      }
      index++;
    } else {
      if (adviceRequest.test(query)) return null;
      const asksForPractice = practiceQuestion.test(query);
      const wantsSiteDemo = siteHighlight.test(query);
      const domain = asksForPractice ? mentoring : paths.find(route => route.interest.test(query));
      const touring = Boolean(path && activeId === path[index]);
      const asksForMatch = domain && (asksForPractice || matchesInterest(query, touring) || /\b(?:(?:what|which) (?:sample|project|example) (?:should|would)|what can you show me|show me (?:some of )?your work|advice from what you did|what can i (?:click|try))\b/.test(query));
      const acceptsProject = activeId === 'projects' && acceptExample.test(query);
      if (!asksForMatch && !wantsSiteDemo && !acceptsProject && !strongestProject.test(query) && !pickForMe.test(query) && !visitRequests.some(pattern => pattern.test(query)) && !(quickVisit.test(query) && portfolioSubject.test(query))) return null;
      const ids = wantsSiteDemo ? ['portfolio', 'hackathon'] : ai.test(query) && security.test(query) ? aiSecurity : domain?.ids || generalPath;
      path = ids.filter(id => getTopic(id)?.card);
      if (!path.length) { reset(); return null; }
      // A request for something else in a named field should not immediately
      // repeat the example already in front of the visitor.
      const nextUnseen = /\b(?:else|another|different)\b/.test(query)
        ? path.findIndex(id => id !== activeId && !seenTopic(id)) : 0;
      index = Math.max(0, nextUnseen);
    }
    const id = path[index], topic = getTopic(id), stop = stops[id];
    const link = `[${stop.label}](#/${topic.tab}/${topic.card})`;
    return {
      id, note: stop.note, title: stop.title,
      body: strongestProject.test(query)
        ? 'I haven’t ranked my projects, but this one is worth a close look. ' + (stop.highlight || stop.introduction).replace('{card}', link)
        : stop.introduction.replace('{card}', link),
      suggestions: [stop.followup, index + 1 < path.length ? 'Show me another example' : 'What have you built?'],
    };
  }
  return { recommend, reset };
}
