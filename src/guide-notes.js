import { deansListSentence, isDeansList } from './timeline-guide.js';

// Public, reviewed portfolio notes. Evidence and exclusions are recorded in
// test-results/GUIDE_NOTES_EXPANSION_2026-11-12.md. No private source paths ship.
const note = (id, body, intents = [], keywords = [], question = '') => ({ id, body, intents, keywords, question });
const sections = {
  about: 'timeline', origin: 'timeline', skills: 'industry', pycon: 'projects',
  samurai_volunteer: 'experience', samurai_paid: 'experience', iuse2025: 'research',
  ifwy: 'experience', ifwy_seoul: 'experience', debate_coach: 'research',
  new_orleans: 'research', hackathon: 'projects', hackathon_2025: 'projects',
  well_internship: 'security', steam_camp: 'security', china: 'experience',
  gmis2026_genz: 'research', research_verification: 'research',
  fall_internship: 'security', projects: 'projects', community: 'experience',
  contact: 'industry', radio: 'security', radio_burnout: 'activity',
};
const tags = {
  about: 'About me', origin: 'How it started', skills: 'Skills & tools',
  pycon: 'PyCon US 2024', samurai_volunteer: 'Code Samurai · volunteer',
  samurai_paid: 'Code Samurai · paid mentor', iuse2025: 'NSF IUSE 2025',
  ifwy: 'IFWY · New York to Seoul', ifwy_seoul: 'IFWY · Seoul',
  debate_coach: 'CRA UR2PhD · Debate Coach', new_orleans: 'CRA UR2PhD · New Orleans',
  hackathon: 'KeanUHackThis · PocketWatch', hackathon_2025: 'Spyder Verse',
  well_internship: 'WELL · summer internship', steam_camp: 'STEaM Camp',
  china: 'Wenzhou & Beijing', gmis2026_genz: 'Gen Z housing · GMiS 2026',
  research_verification: 'HadAgent verification study', fall_internship: 'Mobile ACDC · fall internship',
  projects: 'Projects', community: 'WiCyS & community',
  radio: 'WKNJ 90.3 FM · November 2, 2026', tip_toll: 'Fake toll texts',
  tip_wifi: 'Public Wi-Fi', tip_passwords: 'Passwords & cookies',
  tip_path: 'Finding a path in cybersecurity', radio_paris: 'Radio · phone privacy & labs',
  radio_social_media: 'Radio · social media & scams', radio_ai_privacy: 'Radio · AI privacy',
  radio_burnout: 'Radio · burnout & balance', radio_freshman_advice: 'Radio · starting in cybersecurity',
  radio_mfa: 'Radio · passwords & MFA', radio_sherwin: 'Radio · habits & interviews',
  radio_research: 'Radio · nonprofit research', contact: 'Contact',
};
const CYBER_CENTER_URL = 'https://www.kean.edu/academics/college-business-and-public-management/center-cybersecurity-0';
const CYBER_NPCIR_URL = 'https://www.kean.edu/academics/college-business-and-public-management/center-cybersecurity-1';
const CYBER_RADIO_PAGE_URL = 'https://www.kean.edu/academics/college-business-and-public-management/center-cybersecurity-5';
const CYBER_RADIO_VIDEO_URL = 'https://youtu.be/LNMHbW2NS_8';
const radioActions = [
  { label: 'Watch Episode 3 (YouTube)', href: CYBER_RADIO_VIDEO_URL },
  { label: 'C.Y.B.E.R. Talk page', href: CYBER_RADIO_PAGE_URL },
];
const cyberCenterActions = [{ label: 'Kean Center for Cybersecurity', href: CYBER_CENTER_URL }];
const npcirActions = [
  { label: 'Kean NPCIR page', href: CYBER_NPCIR_URL },
  { label: 'Kean Center for Cybersecurity', href: CYBER_CENTER_URL },
];

const canonicalCopy = body => body.replace(/\bThree\.js\b/g, 'three.js')
  .replace(/\bKean Center for Cybersecurity\b/g, 'Kean University Center for Cybersecurity')
  .replace(/Scholars['’] Academy/g, 'Scholars Academy');

const updates = {
  about: {
    aliases: ['about you', 'who are you', 'introduce yourself', 'tell me about yourself', 'bio', 'background', 'education', 'degree', 'graduation', 'graduate', 'gpa', 'deans list', 'start at kean', 'started at kean', 'kean university'],
    notes: [
      note('overview', 'I’m **Matthew Ngoy**, a computer science senior at **Kean University** in the Cybersecurity Option. My work spans AI red-teaming, security testing, data engineering and mentoring other students.'),
      note('education', 'I started at **Kean University in fall 2023** and expect to graduate in **May 2027** with a **B.S. in Computer Science, Cybersecurity Option**.', ['dates'], ['graduation', 'graduate', 'started', 'degree', 'start', 'school', 'major'], 'When do you expect to graduate?'),
      note('honors', 'My GPA is **3.52**. I’m a 2x NSF IUSE Scholar, a CRA UR2PhD researcher, a **CAHSI Scholar Finalist (1 of 50)** and an Upsilon Pi Epsilon member.', ['results', 'quantity'], ['gpa', 'deans list', 'grade', 'honors', 'awards'], 'What is your GPA?'),
      note('interests', 'One question drives most of my work: **what evidence proves a system actually did what it claims?** It runs through my HadAgent verification study, my LLM red-team harness and my security internships.', ['motivation'], ['interest', 'why security', 'passion', 'focus'], 'What interests you about AI security?'),
      note('plans', 'I’m looking for a **Summer 2027 cybersecurity or AI security internship**. Longer term, I plan to start a **CS PhD in fall 2027**, with UT Dallas as a top target. That’s a plan, not admission or an offer.', ['status'], ['phd', 'graduate school', 'grad school', 'future', 'goal', 'plans', 'summer 2027', 'next'], 'What are your graduate-school goals?'),
      note('location', 'I’m based in **New Jersey** and study at Kean University in Union, NJ. My code is on GitHub as **Vaunty**, and you can email me at **ngoym@kean.edu**.', [], ['where', 'location', 'new jersey', 'nj', 'union', 'based', 'live', 'from'], 'How can I contact you?'),
    ],
  },
  skills: {
    aliases: ['technical skills', 'skills', 'languages', 'programming languages', 'tech stack', 'tools', 'stack', 'technologies', 'frameworks'],
    notes: [
      note('overview', 'I write **Python, Java, JavaScript, SQL, PHP and PowerShell**, and I’ve used **TypeScript** in coursework. Everything I list comes from real projects, research or classes.', ['tools']),
      note('security', 'For security work, I use **OSINT** (open-source intelligence), **Nmap**, adversarial LLM testing, the OWASP LLM Top 10 and MITRE ATLAS. In classes, I’ve also used Wireshark, Metasploit, Hashcat and Autopsy on Ubuntu and Kali Linux.', ['tools'], ['security tools', 'cybersecurity', 'nmap', 'wireshark', 'metasploit', 'hashcat', 'autopsy', 'kali', 'owasp', 'mitre', 'atlas'], 'Which computer science courses have you completed?'),
      note('ai', 'I run models locally with **Ollama** and use the **OpenAI API** for fine-tuning. In an LLM-as-judge setup, one model scores another’s answers against a rubric. I compare those scores with exact-string checks and log the results in JSONL and SQLite.', ['tools'], ['ai tools', 'ollama', 'openai', 'fine tuning', 'judge', 'llm'], 'How does the LLM Red-Team Harness work?'),
      note('coding-assistants', 'I’ve used **Claude Code** and **Codex** as coding assistants.', ['tools'], ['claude code', 'codex'], 'Which coding assistants have you used?'),
      note('data', 'For my **Gen Z housing study**, I connected **MySQL** aggregation to PHP/PDO queries and JavaScript charts. The hard parts were keeping same-named places apart, weighting by population and handling missing data across 3,114 counties.', ['method'], ['data', 'sql', 'mysql', 'php', 'javascript'], 'How did you use SQL in the Gen Z project?'),
      note('systems', 'My systems toolkit includes **Linux** (Ubuntu and Kali), **Docker**, Git, GitHub Actions, SQLite, Node.js and Arduino/ESP8266 boards. CougarCTF runs its challenges in containers with automated CI checks.', ['tools'], ['linux', 'docker', 'git', 'systems', 'github actions', 'node'], 'How does CougarCTF use automated checks?'),
      note('coursework', 'I’ve completed **Data Structures, Algorithms, Operating Systems, Databases, Computer Security, Cryptography, Ethical Hacking and Digital Forensics**, plus Applied Statistics and Linear Algebra.', ['method'], ['coursework', 'courses', 'classes', 'studied'], 'Do you have any industry certifications?'),
      note('certifications', 'I haven’t listed an industry certification yet. I’d rather point to the projects, coursework and research behind my skills. My Google course certificates are on my [timeline](#/timeline).', ['limits'], ['certification', 'certified', 'certs', 'comptia', 'security+'], 'What have you built?'),
    ],
  },
  pycon: {
    aliases: ['pycon', 'pyopensci', 'pyscript', 'annotated types', 'open source', 'first conference', 'first pull request'],
    notes: [
      note('overview', '**PyCon US 2024** in Pittsburgh was my freshman-year trial by fire: my first tech conference, my first solo trip, and my first open-source pull requests.'),
      note('dates', 'PyCon US 2024 ran **May 15–23, 2024**. The main conference was May 17–19, and the sprints ran May 20–23. Those are the official event dates. I haven’t listed which days I attended.', ['dates'], ['date', 'when', 'days', 'attended'], 'When was PyCon US 2024?'),
      note('windows', 'On Windows, I got stuck installing Hatch for pyOpenSci’s packaging tutorial. So I [proposed pipx instructions](https://github.com/pyOpenSci/python-package-guide/pull/278) to get the next reader past that step.', ['role', 'method'], ['windows', 'pipx', 'hatch', 'tutorial'], 'What did you contribute to pyOpenSci?'),
      note('outcome', 'pyOpenSci [named me in its PyCon contributor roundup](https://www.pyopensci.org/blog/pyos-community-news-aug-2024.html#props-to-all-of-our-pycon-contributors-including) and credited **Vaunty** for code and review. My three pull requests to pyOpenSci, PyScript and annotated-types were **closed without merging**.', ['results', 'limits'], ['merged', 'pull requests', 'recognition', 'credit', 'blog', 'roundup', 'newsletter', 'named'], 'Where did pyOpenSci credit you?'),
      note('prdates', 'GitHub shows I opened annotated-types #68 on **May 18, 2024**, pyOpenSci #278 on **May 20** and PyScript docs #121 on **May 21**. pyOpenSci’s contributor-credit pull request merged on **May 31**.', ['dates', 'quantity'], ['pr dates', 'opened', 'how many', 'three'], 'When did you open your first pull requests?'),
    ],
  },
  samurai_volunteer: {
    aliases: ['volunteer mentor', 'volunteer code samurai', 'samurai volunteer'],
    notes: [
      note('overview', 'I started at **Code Samurai** as a volunteer peer mentor from **January to May 2025**. I helped students through Computer Organization and Data Structures, and faculty later brought me back as a paid mentor.'),
      note('role', 'I don’t hand over finished code. I ask students to name their next debugging or query step and explain why it makes sense. It takes longer in the moment, but it sticks.', ['role', 'method'], ['teaching', 'debugging', 'approach'], 'How do you help a student who is stuck?'),
      note('origin', 'My Data Structures professor recommended me after watching me work through tough CS classes myself. I wanted newer students to get the patient help I wished I’d had.', ['motivation'], ['recommended', 'why', 'start'], 'How did you become a Code Samurai mentor?'),
      note('dates', 'I volunteered from **January to May 2025** and paused that summer for NSF research and projects. I came back as a paid mentor in **September 2026**.', ['dates'], ['when', 'dates', 'return', 'paid'], 'When did you return as a paid mentor?'),
      note('hours', 'I didn’t track my weekly volunteer hours, so I’d rather not guess a number.', ['limits'], ['hours', 'how many students', 'student count'], 'How many hours did you volunteer as a mentor?'),
    ],
  },
  samurai_paid: {
    aliases: ['code samurai', 'paid mentor', 'peer mentor', 'tutoring', 'mentoring'],
    notes: [
      note('overview', 'CS faculty invited me back to **Code Samurai** as a **paid peer mentor in September 2026**, after I volunteered in spring 2025. I help students debug Python, SQL, data structures and cybersecurity work.'),
      note('method', 'My rule is simple: the student names their next debugging step and explains why. That keeps us focused on how the program behaves, not on copying an answer.', ['method', 'role'], ['approach', 'teach', 'debug', 'help'], 'How do you approach peer mentoring?'),
      note('courses', 'In fall 2026, I mentor **Python (CPS 3320)**, **Data Structures (CPS 2232)**, **Database (CPS 3740)** and **Cybersecurity (CPS 3498)**.', ['tools'], ['courses', 'subjects', 'python', 'sql'], 'Which courses do you mentor?'),
      note('schedule', 'My **fall 2026** drop-in hours are **Mondays, 2:30–4:00 p.m.** Check the Code Samurai page before you go, since hours can change.', ['dates'], ['office hours', 'schedule', 'drop in', 'time', 'book'], 'When are your Code Samurai hours?'),
      note('limits', 'I do not have a verified total for students mentored or their grade changes, so I won’t make up a stat. The real work is one-on-one debugging and explanation.', ['limits', 'quantity'], ['how many', 'students', 'grades', 'improvement'], 'How do you measure your mentoring impact?'),
    ],
  },
  iuse2025: {
    aliases: ['adaptive learning', 'iuse 2025', 'gmis 2025', 'learner profiles', 'adenuga', 'first ml project'],
    notes: [
      note('overview', 'In **summer 2025**, our NSF IUSE team studied **adaptive learning with LLMs** under Dr. Iyadunni Adenuga. I jumped into fine-tuning with very little ML background, built the data-prep pipeline and presented our poster as first author.'),
      note('role', 'I defined the model and dataset format for multi-turn tutoring: step-by-step explanations, debugging hints and follow-up quizzes. Then I prepared the role-structured examples and ran the fine-tuning jobs.', ['role'], ['contribution', 'responsibility', 'backend'], 'What did you contribute to adaptive learning?'),
      note('data', 'My Node.js scripts checked **30,738 synthetic records** for content, conversation structure and token limits. Those were generated training dialogues, not 30,738 student participants.', ['method', 'quantity'], ['records', 'dataset', 'data', 'examples', '30738'], 'What data did the adaptive-learning project use?'),
      note('comparison', 'We held each question fixed, varied **nine synthetic learner profiles** and compared the base and fine-tuned models’ answers to see how their explanation style shifted.', ['method', 'results', 'quantity'], ['profiles', 'nine', 'compare', 'comparison'], 'How did you compare the tutoring responses?'),
      note('limits', 'We compared generated explanations, so we **did not measure student learning gains**. I was first author and the only presenter on the poster, but the project itself was a team effort.', ['limits', 'results'], ['learning gains', 'students', 'outcome', 'sole', 'effective'], 'Did adaptive learning improve student outcomes?'),
      note('dates', 'The summer program ran **June 23–August 15, 2025**. I presented at **GMiS 2025** in San Diego, held October 2–4, 2025. I haven’t listed my exact presentation day.', ['dates'], ['when', 'date', 'conference'], 'When did you present adaptive learning?'),
    ],
  },
  debate_coach: {
    aliases: ['debate coach', 'debate', 'sycophancy', '336', 'citation audit'],
    notes: [
      note('overview', 'For **CRA UR2PhD**, our three-student team built **Debate Coach**, an LLM coach that pushes back on a user’s assumptions constructively instead of just agreeing. Our big lesson: persuasive and factually true are two separate checks.'),
      note('role', 'I **helped fine-tune** the coaches, tuned their tone and reading level, and stress-tested edge cases. I also helped run rubric scoring, citation checks and user interviews. It was shared team work, and I didn’t lead it.', ['role'], ['contribution', 'responsibility', 'lead'], 'What did you contribute to Debate Coach?'),
      note('method', 'We compared **baseline, prompted and fine-tuned** coaches. Argument-strength rubrics and user interviews measured whether the disagreement felt fair. Citation checks tested whether the evidence actually existed.', ['method'], ['conditions', 'baseline', 'rubric', 'evaluate', 'compare'], 'How did you evaluate Debate Coach?'),
      note('citations', 'An **AI-assisted preliminary audit** flagged all **336 citations** from the fine-tuned coach as fabricated. It was a team audit, not independent human validation. Still, it showed why fluent arguments need a separate truth check.', ['results', 'quantity'], ['citation', 'fabricated', '336', 'result'], 'What happened with Debate Coach’s citations?'),
      note('team', 'I worked with student teammates **Kiana Nunez and Vincent Pronel**, graduate mentor **Karina Ponze**, and faculty advisor **Dr. Yan Ma**. We presented together at the CRA UR2PhD showcase in New Orleans.', ['team'], ['teammates', 'mentor', 'advisor', 'who'], 'Who worked with you on Debate Coach?'),
      note('dates', 'The CRA UR2PhD research course ran **February 18–April 30, 2026**, and our New Orleans showcase was **April 24, 2026**.', ['dates'], ['when', 'date', 'showcase'], 'When did you present Debate Coach?'),
      note('limits', 'The citation audit was preliminary and AI-assisted. So I don’t treat an LLM judge’s preference, a smooth tone or a small pilot as proof that a debate coach is reliable everywhere.', ['limits'], ['reliable', 'proved', 'validation', 'limitations'], 'What were Debate Coach’s limitations?'),
    ],
  },
  hackathon: {
    aliases: ['pocketwatch', 'keanuhackthis 2026', 'student discounts', 'snowflake cortex', 'puppeteer'],
    notes: [
      note('overview', '**PocketWatch** came out of an overnight sprint at **KeanUHackThis 2026**. We paired a Puppeteer scraper, a screen where a person approves each deal, and a Snowflake Cortex assistant that only uses verified listings.'),
      note('pipeline', 'Every deal passed through four stages: **Puppeteer scraping**, a preliminary queue, **human approval** and, finally, the list of verified, unexpired deals. The assistant drew on that approved list when someone asked about a discount. We didn’t measure a production accuracy rate.', ['method', 'tools'], ['pipeline', 'architecture', 'scraper', 'approval', 'grounded'], 'How did PocketWatch keep its answers grounded?'),
      note('role', 'I worked on the scraping and approval flow, the **Snowflake Cortex** assistant, **ElevenLabs** voice input, and favorites. It was a team hackathon prototype, not a solo production app.', ['role'], ['contribution', 'built', 'responsibility'], 'What did you build for PocketWatch?'),
      note('deadline', 'I flew straight in from the New Orleans research showcase. Then our third teammate dropped out, leaving two of us for day two. My **4:55 a.m.** commit message was literally “ugh” after fixing double mic starts, and a **5:41 a.m.** serverless port got reverted that morning.', ['method'], ['deadline', 'all nighter', '541', '455', 'bug', 'commit'], 'What happened during the PocketWatch all-nighter?'),
      note('dates', 'We built PocketWatch in an **overnight sprint** at KeanUHackThis on **April 25–26, 2026**. I **competed** that year and later joined the **2027 sponsor outreach team**.', ['dates', 'role'], ['when', 'date', 'organizer', 'organise', 'organize'], 'Were you an organizer of KeanUHackThis 2026?'),
      note('limits', 'PocketWatch stayed a hackathon prototype. I can’t point to a prize, a production user count or a measured answer accuracy for it.', ['limits'], ['won', 'prize', 'users', 'accuracy', 'deployed'], 'What were PocketWatch’s limitations?'),
    ],
  },
  well_internship: {
    aliases: ['summer internship', 'summer intern', 'well internship'],
    actions: npcirActions,
    extraNotes: [
      note('dates', 'My **WELL summer internship** ran **May 18–August 14, 2026** and was hands-on: incident research, a smart-home lab and STEaM Camp. In **September 2026**, I came back as a research intern on **Mobile ACDC**, designing solar power and monitoring for a portable teaching data center.', ['dates'], ['when', 'date', 'fall', 'different', 'difference'], 'How were your summer and fall internships different?'),
      note('scope', 'My summer had three hands-on tracks:\n• **Classifying nonprofit cyber incidents** for NPCIR\n• Building a **browser-controlled smart-home lab** on Arduino and ESP8266\n• **Prepping 30 laptops and teaching at STEaM Camp**\nIn the fall, I moved on to Mobile ACDC design.', ['role'], ['responsibility', 'contribution', 'work'], 'What did your summer internship involve?'),
    ],
    facets: { 0: ['overview'], 1: ['method'], 2: ['method'], 3: ['results', 'quantity'], 4: ['motivation'] },
  },
  steam_camp: {
    aliases: ['steam camp', 'steam teaching', 'port authority', 'caesar cipher', 'high school students'],
    extraNotes: [
      note('preparation', 'Before camp started, I set up and tested **30 classroom laptops** and helped wire up the smart-home lab.', ['role', 'quantity'], ['laptops', 'prepared', 'equipment'], 'How did you prepare for STEaM Camp?'),
      note('method', 'My favorite exercise was the Caesar cipher. We decoded messages **by hand first** so students saw what code automates. Then they wrote secret messages for each other to crack.', ['method'], ['teach', 'lesson', 'approach'], 'How did you teach cryptography at STEaM Camp?'),
      note('dates', 'Camp instruction started **July 6, 2026**, and I taught through **July 2026**. I haven’t listed an exact last teaching day.', ['dates'], ['when', 'date', 'end'], 'When did STEaM Camp begin?'),
    ],
    facets: { 0: ['role', 'results', 'quantity'], 1: ['method'] },
  },
  gmis2026_genz: {
    aliases: ['gen z', 'housing', 'counties', 'rent', 'gmis 2026', 'pao lien wang'],
    extraNotes: [
      note('geography', 'Keeping the geography clean was half the battle. **Compound geographic keys** kept same-named places apart, and **population weights** kept the averages honest. I also counted only rows that actually had rent data, so missing rents didn’t quietly turn into zeros.', ['method'], ['geographic', 'keys', 'weights', 'missing', 'aggregation'], 'How did you handle geographic data and missing rents?'),
      note('comparison', 'My charts showed state averages, but the correlation was computed by county. I caught that mismatch and fixed it, so the visuals and the statistics describe the same geographic level.', ['method', 'results'], ['mismatch', 'state', 'county level', 'corrected'], 'What data problem did you correct in the Gen Z study?'),
      note('role', 'I was the **sole student author**, advised by **Prof. Pao-lien Wang**. I built the MySQL aggregation, PHP/PDO queries, and JavaScript charts for state views and county drill-down.', ['role', 'team'], ['contribution', 'advisor', 'author'], 'What was your role in the Gen Z project?'),
      note('dates', 'My research journal runs from **April 30 to July 1, 2026**, and the work continued through **GMiS 2026** in Albuquerque (**September 17–19, 2026**). I haven’t listed my exact presentation day.', ['dates'], ['when', 'date', 'journal', 'presented'], 'When did the Gen Z project take place?'),
    ],
    facets: { 0: ['overview', 'quantity'], 1: ['tools', 'method'], 2: ['results', 'limits'] },
  },
  research_verification: {
    aliases: ['hadagent', 'verification study', 'verifier', 'did the ai run', 'ai verification'],
    notes: [
      note('overview', 'With **Dr. Boyang Li**, I study what a verifier can actually prove about a claimed AI computation. My HadAgent study tests a **copied prototype** locally and is separate from my literature survey.'),
      note('role', 'I set the research questions, analyzed the results of **AI-assisted local tests** on the copied verifier, and disclosed validation gaps to the authors.', ['role'], ['contribution', 'authored', 'built', 'ai assistance'], 'What was your role in the HadAgent study?'),
      note('method', 'I separate three different claims: **score integrity**, **authenticated claims**, and **evidence that a model actually executed**. A verifier clicking "accept" does not automatically prove all three.', ['method'], ['how', 'test', 'score', 'execution', 'signed'], 'What does verifier acceptance actually establish?'),
      note('status', 'I **disclosed** a score-validation flaw to the HadAgent authors. AI-assisted local tests showed the copied verifier could accept a result below its stated threshold. The first author **reported fixes**. The [public study](https://github.com/Vaunty/hadagent-verification-study/blob/main/docs/SCOPE_AND_CLAIMS.md) includes a real-model baseline on the copy. Those tests do not independently verify the upstream fixes.', ['status', 'results'], ['fixed', 'repair', 'remediation', 'current', 'latest', 'disclosed'], 'Have the HadAgent fixes been independently verified?'),
      note('limits', 'Everything here comes from **local, AI-assisted tests of a copied prototype**. Those results do not establish deployed-network impact, consensus failure, or independent human validation, and I am **not an author of the original HadAgent system**.', ['limits', 'team'], ['limitations', 'deployed', 'human', 'author', 'network'], 'What does the HadAgent study not establish?'),
      note('dates', 'The independent study began in **September 2026**.', ['dates'], ['when', 'date', 'started'], 'When did the verification study begin?'),
    ],
  },
  fall_internship: {
    aliases: ['mobile acdc', 'acdc', 'fall internship', 'research internship', 'rack monitoring', 'solar integration'],
    actions: [...cyberCenterActions, { label: 'C.Y.B.E.R. Talk page', href: CYBER_RADIO_PAGE_URL }],
    notes: [
      note('overview', 'In my **fall 2026 research internship** at the Kean Center for Cybersecurity, I help design solar-power and rack-energy monitoring for **Mobile ACDC**, a portable teaching data center.'),
      note('role', 'I work with a student teammate under **Stanley Mierzwa**. We define requirements for **rack load, battery capacity and power monitoring**. It’s a separate role from my summer WELL internship.', ['role', 'team'], ['responsibility', 'contribution', 'teammate', 'supervisor'], 'What do you work on for Mobile ACDC?'),
      note('method', 'Before we size solar panels, we separate nameplate ratings from the power the rack actually draws. We also account for **battery capacity and conversion losses**, and pick monitoring interfaces that reflect the real load.', ['method'], ['how', 'requirements', 'battery', 'load', 'losses'], 'What requirements matter for Mobile ACDC?'),
      note('status', 'Right now the solar and monitoring work is **design work, not a deployed installation**. I don’t have measured runtime, energy savings or finished hardware to show yet.', ['status', 'limits', 'results'], ['built', 'deployed', 'finished', 'runtime', 'saving', 'result', 'current'], 'Is Mobile ACDC’s solar integration deployed?'),
      note('dates', 'My fall research internship started in **September 2026**, right after my **May–August 2026** WELL summer internship.', ['dates'], ['when', 'date', 'start'], 'When did the fall research internship start?'),
    ],
  },
  projects: {
    aliases: ['projects', 'what have you built', 'what did you build', 'your work', 'github', 'repos', 'repositories'],
    notes: [
      note('overview', 'My main builds right now:\n• **CougarCTF 2027**: Docker challenges with automated solver checks\n• **PocketWatch**: a student-discount assistant from a hackathon\n• **LLM Red-Team Harness**: tests of how AI models handle adversarial prompts\n• **This portfolio**: a 3D site built with Blender and three.js'),
      note('security', '**CougarCTF** checks whether players can actually solve challenges the intended way. The **LLM Red-Team Harness** tests how local models behave under adversarial prompts, and whether the judges measure what they claim to.', ['method'], ['compare', 'security'], 'How does the LLM Red-Team Harness work?'),
      note('team', 'My role changes by project. On CougarCTF, I work on challenge reasoning and solver checks. For this portfolio, I chose the cabinet layout, wrote the guide’s notes and playtested the interactions. Each project card credits its contributors.', ['role'], ['team', 'ownership', 'contribution'], 'What is your role in CougarCTF?'),
      note('github', 'My public code is on [GitHub as Vaunty](https://github.com/Vaunty). When a project has a public repository, its card links to it.', ['tools'], ['github', 'vaunty', 'code', 'source', 'repo'], 'How can I contact you?'),
    ],
  },
  community: {
    aliases: ['wicys', 'wicys website', 'wicys site', 'women in cybersecurity', 'leadership', 'clubs', 'community', 'secretary'],
    extraNotes: [
      note('role', 'As **Secretary of Kean’s WiCyS chapter**, I coordinate events and outreach. I helped run [PHD4FREE!](https://kean.campuslabs.com/engage/event/12870047), and I reach out to universities, companies and speakers. The [chapter roster](https://www.wicyskean.me/eboard) lists our roles. CougarCTF is run by a different club, [NextGen Cyber](#/experience/nextgen-cyber).', ['role', 'status'], ['secretary', 'responsibility', 'outreach', 'ctf'], 'What do you do as WiCyS Secretary?'),
      note('website', '[Vincent Pronel](https://www.pronelweb.tech/) built our [Kean WiCyS website](https://www.wicyskean.me/), and I helped test it informally. His [case study](https://www.pronelweb.tech/projects/wicys-kean-website) shows how the board manages events, photos and student resources.', ['tools'], ['chapter website', 'wicys website', 'wicys site', 'chapter site', 'website testing', 'qa', 'vincent built'], 'Who built the WiCyS website?'),
      note('dates', 'I became WiCyS Secretary in **September 2026**, and we ran **PHD4FREE! on October 16, 2026**.', ['dates'], ['when', 'date', 'started'], 'When did you become WiCyS Secretary?'),
    ],
    facets: { 0: ['overview', 'role'], 1: ['results'], 2: ['role'] },
  },
  china: {
    aliases: ['china', 'wenzhou', 'beijing', 'young envoys', 'ceaie', 'work learn exchange'],
    extraNotes: [
      note('program', '**WELL** is Kean’s summer **Work-Earn-Live-Learn** program. The China trip was the **Wenzhou-Kean Work & Learn** exchange within it, funded by a **Young Envoys Scholarship**.', ['method'], ['well', 'program', 'scholarship', 'difference'], 'How do WELL and the China exchange fit together?'),
      note('role', 'At the **China Education Association for International Exchange (CEAIE)** event in Beijing, I was **1 of 4 student speakers** representing Kean.', ['role'], ['speaker', 'speech', 'representative', 'delegates'], 'What was your role at the Beijing event?'),
      note('dates', 'My Wenzhou and Beijing exchange ran **June 13–22, 2026**.', ['dates'], ['when', 'date', 'days'], 'When did you visit Wenzhou and Beijing?'),
    ],
    facets: { 0: ['overview'], 1: ['role'], 2: ['motivation'] },
  },
  ifwy_seoul: {
    aliases: ['seoul', 'korea', 'ifwy final', 'explorer', 'eunpyeong declaration'],
    extraNotes: [
      note('role', 'I contributed environmental recommendations and co-drafted **Article I’s regional working section** with a **four-person team**. It was shared youth-policy work, not official UN policy or a paper I wrote alone.', ['role', 'results', 'limits'], ['contribution', 'policy', 'author', 'article'], 'What did you contribute at IFWY in Seoul?'),
      note('dates', 'The Seoul final conference ran **October 26–29, 2025**. It followed the North America Regional Dialogue at Cornell Tech on **September 2–3, 2025**.', ['dates'], ['when', 'date', 'conference'], 'When were the IFWY dialogues?'),
      note('selection', 'I started as a **Catalyst** at Cornell Tech. Then my peers elected me one of **25 North American Explorers** for Seoul.', ['results', 'quantity'], ['selected', 'elected', 'navigator', '25'], 'How were you selected for Seoul?'),
    ],
    facets: { 0: ['overview'], 1: ['role'], 2: ['limits'] },
  },
  ifwy: {
    aliases: ['ifwy', 'international forum', 'we the youth', 'cornell tech', 'catalyst', 'unrisd', 'extended producer responsibility'],
    extraNotes: [
      note('dates', 'The North America Regional Dialogue was **September 2–3, 2025** at **Cornell Tech** in NYC. The Seoul final conference followed on **October 26–29, 2025**.', ['dates'], ['when', 'date', 'cornell'], 'When did you take part in IFWY?'),
      note('proposal', '**SelectSolar** was the written proposal that got me into IFWY, and it earned **97 public upvotes**. It proposed tracking solar-panel health for reuse and recycling. It was not a built or deployed product.', ['limits', 'role'], ['selectsolar', 'built', 'proposal', 'pitch'], 'Was SelectSolar ever built?'),
    ],
    facets: { 0: ['overview'], 1: ['dates'], 2: ['method'], 3: ['results'], 4: ['limits', 'team'] },
  },
  contact: {
    aliases: ['contact', 'email', 'reach you', 'linkedin', 'hire', 'hiring', 'recruiter'],
    notes: [
      note('overview', 'The best way to reach me is **ngoym@kean.edu**. You can also see my code on [GitHub](https://github.com/Vaunty) as **Vaunty** or connect with me on [LinkedIn](https://www.linkedin.com/in/matthewngoy/). I’m looking for **Summer 2027** cybersecurity and AI security internships.'),
      note('resumes', 'You can read my one-page **industry resume** and two-page **research resume** right here, with accessible text and PDF downloads.', ['tools'], ['resume', 'cv', 'pdf', 'download']),
    ],
  },
  radio: {
    aliases: ['radio', 'wknj', 'c y b e r talk', 'cyber talk', 'cyber talk show', 'cyber radio', 'radio panel', 'broadcast', 'episode 3', 'episode three', 'radio recording'],
    actions: radioActions,
    extraNotes: [
      note('recording', '**Episode Three** (November 2, 2026) is on **YouTube** and runs about 25 minutes. Kean University’s **C.Y.B.E.R. Talk Show** page features it with the rest of the series.', ['status', 'results', 'method'], ['recording', 'youtube', 'video', 'watch', 'listen', 'episode', 'episode 3', 'episode three', 'link'], 'Where can I watch the C.Y.B.E.R. Talk recording?'),
      note('role', 'I covered four topics:\n• Fake toll texts\n• Finding a path in cybersecurity\n• Public Wi-Fi\n• My own password-reuse mistake\nThe stories from Paris, Sherwin and Farbah are theirs.', ['role'], ['segments', 'topics', 'contribution'], 'What did you discuss on the radio?'),
      note('dates', 'My **Kean C.Y.B.E.R. Talk** episode, Episode Three, aired on **November 2, 2026** on **WKNJ 90.3 FM**. C.Y.B.E.R. stands for **Connecting Your Brain to Everyday Risks**.', ['dates'], ['when', 'date', 'stands for'], 'When was your radio appearance?'),
    ],
    facets: { 0: ['overview', 'dates'], 1: ['role'] },
  },
  tip_toll: { actions: radioActions },
  tip_wifi: { actions: radioActions },
  tip_passwords: { actions: radioActions },
  tip_path: { actions: radioActions },
  radio_paris: { actions: radioActions },
  radio_social_media: { actions: radioActions },
  radio_ai_privacy: { actions: radioActions },
  radio_freshman_advice: { actions: radioActions },
  radio_mfa: { actions: radioActions },
  radio_sherwin: { actions: radioActions },
  radio_research: {
    actions: [
      { label: 'Watch Episode 3 (YouTube)', href: CYBER_RADIO_VIDEO_URL },
      { label: 'Kean NPCIR page', href: CYBER_NPCIR_URL },
    ],
  },
  // Broad "hobbies" matching formerly attributed a co-panelist's hobbies to Matthew.
  radio_burnout: {
    aliases: ['cyber burnout', 'burnout', 'sherwin burnout', 'work life balance'],
    keywords: ['cyber burnout', 'burnout', 'sherwin burnout', 'work life balance'],
    actions: radioActions,
    notes: [
      note('overview', 'On the radio panel, **Sherwin** talked about keeping tech stress out of his personal time by leaning into unrelated hobbies. Those were his examples, not mine.'),
      note('activity', 'Want to see what I do off the clock? Open **Off duty** for my THE FINALS career highlights and the Spotify playlists I curate.', ['method'], ['your hobbies', 'matthew', 'games', 'music']),
    ],
  },
};

const additions = [
  {
    id: 'fitz', section: 'projects', tag: 'TryOn Fitz · CPS 4301', title: 'Designing a virtual fitting room',
    aliases: ['TryOn Fitz', 'TryOn', 'Fitz', 'virtual try-on', 'virtual fitting room', 'SWE class', 'SWE project', 'CPS 4301', 'CPS4301', 'software engineering class', 'software engineering course', 'software engineering project'],
    notes: [
      note('overview', 'For our fall 2026 Software Engineering class at Kean, Team 8 worked with clothing-brand owner McCoy Aryee on **TryOn Fitz**. Our Sprint 1 prototype lets a shopper browse the catalog and preview a garment on a mannequin. We also reviewed how it would feel for someone shopping on an older phone.', ['overview'], [], 'What is TryOn Fitz?'),
      note('role', 'I was mainly responsible for the **user stories and use-case diagram**. For each story, I spelled out what had to be true before the action and what should be true after it. I also created **Riley**, an AI-assisted fictional shopper our team used to review the guest try-on flow.', ['role'], ['your part', 'personally', 'own contribution', 'responsible', 'user stories', 'use case diagram'], 'What was your part in TryOn Fitz?'),
      note('team', 'I worked with **Maryam Ahmed, Isagani Inofinado, Caleb Campbell and Michael Sarfo** on Kean’s CPS 4301 Team 8. Our client was **McCoy Aryee**, the owner of issuederror. I focused on describing the shopper and brand-owner actions in the requirements.', ['team'], ['who else', 'teammates', 'client', 'team members', 'who worked'], 'Who worked on TryOn Fitz?'),
      note('walkthrough', 'In our [October 30, 2026 walkthrough](#/timeline/fitz-virtual-try-on), we reviewed the design as **Riley**, a guest on an older phone who wanted to preview a shirt without sharing a body photo. A fit label could sound personal even though the preview used a stock mannequin. We recommended explaining that limitation and making the photo-free path clearer.', ['method', 'results', 'limits', 'dates'], ['walkthrough', 'find', 'found', 'persona', 'riley', 'fit label'], 'What did the TryOn Fitz team find in the walkthrough?'),
      note('status', 'Our team deployed the [Sprint 1 fitting room](https://tryon-fitz-sprint1.onrender.com/) on November 5, 2026. You can browse the catalog or explore the [prototype source](https://github.com/sarfooo/TryOn-Fitz). We demonstrated the shopper flow for class. I don’t have evidence of a commercial release or measured shopper outcomes.', ['status', 'tools'], ['launch', 'launched', 'ship', 'shipped', 'deployed', 'finished', 'production', 'live', 'demo', 'try it', 'source', 'public release'], 'Did TryOn Fitz launch?'),
      note('planning', 'Our October 8 backlog broke the project into **18 user stories** across four areas: browsing clothes, creating a mannequin, trying on garments, and tools for the brand owner. We estimated **86 planning points** across the backlog and selected **28** for Sprint 1.', ['quantity'], ['how many', 'backlog', 'story points', 'planning'], 'How did you plan the TryOn Fitz backlog?'),
    ],
  },
  {
    id: 'dodge_a_frog', section: 'projects', tag: 'Dodge a Frog · Roblox Studio', title: 'Dodgeball with live frogs',
    aliases: ['dodge a frog', 'dodgeafrog', 'frog dodgeball', 'frog game'],
    notes: [
      note('overview', 'I’m making **Dodge a Frog** in Roblox Studio with AI assistance. You throw live frogs, bank shots off drums and catch incoming throws to bring teammates back. The game is in private playtesting.'),
      note('status', '**Dodge a Frog** is in private playtesting. I’m aiming for a **Summer 2027** release. There’s no public play link yet.', ['status', 'dates'], ['play', 'public', 'released', 'release', 'launch', 'link', 'available'], 'Can I play Dodge a Frog?'),
      note('modes', 'In **Practice**, you can repeat a trick shot until you land it. **Quick Play** puts you on a team, **Free for All** pits everyone against each other and **Endless** sends you up against bosses.', ['method'], ['modes', 'practice', 'bosses'], 'What modes does Dodge a Frog have?'),
    ],
  },
  {
    id: 'breakbricks', section: 'projects', tag: 'BreakBricks · Roblox Studio', title: 'Playtesting a one-ball arena',
    aliases: ['breakbricks', 'break bricks', 'one-ball arena', 'roblox course project'],
    notes: [
      note('overview', 'Frankie and I turned our capture-the-flag prototype into a **one-ball arena** for our game development course. Players carry or throw the ball toward the other team’s ring. The [Team 1 project notes](https://github.com/vcangelos/TECH3650-GAME-DEV/blob/main/Team%201/README.md) explain the redesign.'),
      note('team', 'Frankie and I set the design goals and playtested together over Discord. We used those sessions to direct changes to the map, throwing, rings and HUD.', ['role', 'team', 'method'], ['frankie', 'team', 'playtest', 'ai', 'luau'], 'What did you and Frankie do?'),
    ],
  },
  {
    id: 'roblox_playtesting', section: 'activity', tag: 'Roblox playtesting', title: 'Testing games before players do',
    aliases: ['roblox playtesting', 'roblox testing', 'roblox tester', 'playtesting', 'playtester', 'playtest', 'play testing',
      'play tester', 'game tester', 'game testing', 'testing games', 'games do you playtest', 'games you playtest',
      'cursed gear', 'monad studios', 'towerbound', 'k piece', 'k one piece', 'magoi', 'aura game', 'luminalia', 'bizarre 2',
      'naruto infinite 2', 'naruto infinite', 'anime impact', 'heros ultimatum', 'hero’s ultimatum', 'towerbound shattered',
      'lunar vandals', 'paragon command', 'elemental awakening', 'roach', 'roaches die twice', 'forsaken', 'destitute lands',
      'manlier studios', 'shaved sacks', 'talent hub', 'qa tester', 'q/a tester', 'games you test', 'games do you test'],
    notes: [
      note('overview', 'I’ve tested early Roblox builds since **2018**. I play through combat encounters, look for bugs and tell developers where a fight feels unbalanced. My three featured games are **Cursed Gear**, **Towerbound** and **K Piece**. [See my playtesting credits](#/activity/roblox-playtesting).', ['detail'], ['how long', 'since when', 'how many years', 'qa tester', 'q/a tester', 'games do you test'], 'How long have you been a Q/A tester?'),
      note('cursed_gear', 'I test combat and balance in **Cursed Gear**, a Monad Studios action RPG with over **2.9 million visits**. The studio’s earlier game [Deepwoken](https://www.roblox.com/games/4111023553/Deepwoken) won **Best New Experience** at the 2022 Roblox Innovation Awards. Its fantasy RPG [Rogue Lineage](https://www.roblox.com/games/3016661674/Rogue-Lineage) was nominated for **Sleeper Hit** at the 7th Annual Bloxy Awards.', ['detail'], ['cursed gear', 'monad', 'deepwoken', 'rogue lineage', 'ragoozer'], 'What is Cursed Gear?'),
      note('headliners', 'I’ve tested **Towerbound**, Highlander Media’s Tower of God roguelite, since 2018. Its Shattered build passed **83,000 visits**. I also test **K Piece**, a One Piece action game with more than **176,000 visits**. Its developer, K1LLUAA, also works on [Anime Battle Arena](https://www.roblox.com/games/1458767429/ABA) and [Deepwoken](https://www.roblox.com/games/4111023553/Deepwoken). **Magoi** is a Magi-inspired MMORPG I’ve playtested in closed builds.', ['detail'], ['k piece', 'one piece', 'magoi', 'magi', 'towerbound', 'tower of god', 'highlander media'], 'What else do you test?'),
      note('others', 'Besides Cursed Gear, Towerbound, K Piece and Magoi, I’m an **alpha and beta tester for Anime Impact** (since 2022) and a Q/A tester for **Elemental Awakening** (since 2022), **ROACH**, **Foяѕaken** from The Destitute Lands, **Manlier Studios** and **Shaved Sacks Studio**. I’ve also playtested **Hero’s Ultimatum**, and I test **Aura Game**, **Bizarre 2** and **Naruto Infinite 2**.', ['detail'], ['aura game', 'luminalia', 'bizarre', 'naruto', 'anime impact', 'heros ultimatum', 'hero’s ultimatum', 'elemental awakening', 'roach', 'forsaken', 'destitute lands', 'manlier', 'shaved sacks', 'other games', 'smaller games', 'smaller'], 'Which smaller games do you test?'),
      note('role', 'I play early builds, report bugs and give the developers feedback on combat and balance. At The Destitute Lands, we start with movement, move on to organized fights with set weapons, then stress-test the build.', ['role', 'method', 'limits'], ['what do you do', 'actually do', 'do in', 'your job', 'role', 'tester', 'bugs', 'balance', 'combat', 'when'], 'What do you do as a playtester?'),
    ],
  },
  {
    id: 'sonder', section: 'projects', tag: 'Sonder · FigBuild 2026', title: 'Designing a private space for self-expression',
    aliases: ['sonder', 'figbuild', 'figma prototype', 'identity avatars'],
    notes: [
      note('overview', 'For **FigBuild 2026**, our team prototyped **Sonder** in Figma. The screens explore how someone might represent parts of their identity with avatars and decide what to share. [See the prototype write-up](https://devpost.com/software/sonder-obmdxs).'),
      note('team', 'The [Devpost submission](https://devpost.com/software/sonder-obmdxs) credits **Karina Ponze**, **Kiana Nunez**, **Vincent Pronel**, and **me**.', ['team', 'role'], ['who', 'teammates', 'credit'], 'Who worked on Sonder?'),
      note('prototype', 'We built interactive **Figma screens**. Holograms and sensing identity transitions were speculative design ideas. The submission describes simulated interactions.', ['tools', 'method', 'limits'], ['figma', 'work', 'prototype', 'holograms', 'clinical'], 'What did the team actually build?'),
    ],
  },
  {
    id: 'nextgen', section: 'experience', tag: 'NextGen Cyber', title: 'From student member to vice president',
    aliases: ['nextgen cyber', 'nextgencyber', 'next gen cyber', 'nextgen', 'ngc'],
    notes: [
      note('overview', 'I’m one of **two vice presidents of NextGen Cyber** at Kean. Members learn from one another through workshops, mentoring and competitions. Our club organizes [CougarCTF 2027](#/projects/cougarctf-2027), and members help run the event.', ['role'], ['competition', 'event', 'organizes']),
      note('dates', 'I joined NextGen Cyber as a student member on **October 22, 2025**. I became one of its two vice presidents in **December 2026**.', ['dates'], ['join', 'joined', 'member', 'became', 'when', 'since', 'promoted'], 'When did you join NextGen Cyber?'),
      note('team', 'Sherwin Prince and I, Matthew Ngoy, are the two vice presidents. Anthony Bayate is president, Marvin Ayala is secretary and treasurer, and Stanley Mierzwa advises the club. The [Leadership card](#/experience/nextgen-cyber) lists the full board and advisor.', ['team', 'quantity'], ['officers', 'advisor', 'who', 'president', 'vice presidents', 'board', 'team'], 'Who else serves on the NextGen Cyber board?'),
      note('bayate', 'Anthony Bayate is president of [NextGen Cyber](#/experience/nextgen-cyber). He’s credited as AJ Bayate (@abayate) on the [CougarCTF project](#/projects/cougarctf-2027), where he contributes to the repository with Marvin Ayala and me.', ['team'], ['aj bayate', 'anthony bayate', 'abayate'], 'What does AJ Bayate do?'),
      note('ayala', 'Marvin Ayala is secretary and treasurer of [NextGen Cyber](#/experience/nextgen-cyber). He contributes to the [CougarCTF repository](#/projects/cougarctf-2027) as @itsnotmarvin alongside AJ Bayate and me.', ['team'], ['marvin ayala', 'itsnotmarvin'], 'Who is Marvin Ayala?'),
    ],
  },
  {
    id: 'cougarctf', section: 'projects', tag: 'CougarCTF 2027', title: 'Making challenges work for the player',
    aliases: ['cougarctf', 'cougar ctf', 'kean ctf', 'ctf', 'ctfd', 'challenge board', 'reference solvers'],
    notes: [
      note('overview', 'I’m co-developing **CougarCTF 2027**, a capture-the-flag competition run by [NextGen Cyber](#/experience/nextgen-cyber), with two teammates, AJ Bayate and Marvin Ayala. Our challenges run in Docker, and we test them with reference solvers and CI checks. We host CTFd behind Cloudflare Tunnel on a **$0 hosting plan**.'),
      note('team', '[NextGen Cyber](#/experience/nextgen-cyber) organizes CougarCTF, and club members help run the event. In the repository, I’m Matthew Ngoy (@Vaunty), and my two teammates are AJ Bayate (@abayate) and Marvin Ayala (@itsnotmarvin). I work on challenge reasoning, reference-solver checks and player-view review. The 200-challenge board is our shared target.', ['team'], ['contributors', 'organizes', 'organizer', 'teammates'], 'Who organizes and contributes to CougarCTF?'),
      note('role', 'I work on challenge reasoning, including a **9-challenge Misc set**, plus reference-solver checks and **player-view review**. The **200-challenge board** is our shared team target, not a claim that I wrote 200 myself.', ['role', 'quantity'], ['contribution', '200', 'how many', 'authored', 'team', 'misc', '9'], 'What is your role in CougarCTF?'),
      note('method', 'A good CTF challenge should force the intended reasoning. I walk through stage dependencies and other possible solve paths, and block shortcuts that would skip the crypto, forensics or execution-state puzzle.', ['method'], ['design', 'reasoning', 'shortcut', 'dependencies'], 'How do you review a CTF challenge?'),
      note('ci', 'I tightened our **GitHub Actions CI** so a pull request fails if the reference solver doesn’t finish. A container that builds isn’t enough. The solver has to actually capture the flag along the intended path.', ['method', 'results'], ['automated', 'checks', 'ci', 'solver', 'github actions', 'cloudflare'], 'How does CougarCTF use automated checks?'),
      note('review', 'A player-view audit caught an **unintended flag leak and 10 hint or text issues** before release. Testing only from what a contestant sees catches blind spots that authors miss.', ['results'], ['leak', 'hint', '10', 'fixed', 'player'], 'What did player-view review catch?'),
      note('dates', 'CougarCTF work started in **September 2026** for the **2027** event. It’s still in active development, not a finished competition.', ['dates', 'limits', 'status'], ['when', 'date', 'finished', 'ai proof'], 'When did you start working on CougarCTF?'),
    ],
  },
  {
    id: 'llm_harness', section: 'projects', tag: 'LLM Red-Team Harness', title: 'Testing the model and the measurement',
    aliases: ['llm red team harness', 'red team harness', 'harness', 'canary', 'output filter', 'jailbreak tests', 'prompt injection', 'red teaming'],
    notes: [
      note('overview', 'My **LLM Red-Team Harness** tests how AI models respond to competing instructions. It saves prompts, responses, verdicts and run details in **JSONL and SQLite**, so I can compare how different judges scored the same answer.'),
      note('scope', 'I built the harness with **AI assistance**. In June 2026, I ran **28 probes on 2 local models** and compared exact-canary checks with model-based rubric judges. The probes map to the OWASP LLM Top 10 and MITRE ATLAS.', ['quantity', 'dates', 'role'], ['28', '2', 'how many', 'when', 'models', 'probes', 'owasp', 'atlas'], 'What did the harness test?'),
      note('method', 'A **canary check** looks for one specific secret string. A **rubric judge** grades the whole response against criteria. Logging both side by side shows where simple string checks and AI judges disagree.', ['method'], ['canary', 'judge', 'rubric', 'how'], 'How do canary checks differ from model judges?'),
      note('finding', 'Some defense numbers looked too good, so I dug in. Re-analysis separated the **model’s own instruction-following** from **safety added by an output filter**. If a filter scrubs a leak before the judge sees it, that doesn’t prove the model refused.', ['results', 'method'], ['filter', 'redaction', 'leak', 'finding', 'result'], 'What was wrong with the harness’s defense comparison?'),
      note('limits', 'These runs don’t give a single defense-effectiveness percentage. Post-filter results, raw model compliance and judge agreement are **different measurements**, so they have to be reported separately.', ['limits'], ['accuracy', 'success rate', 'percent', 'effective', 'limitations'], 'What can’t the harness results tell you?'),
      note('difference', 'The harness tests **model behavior and evaluation judges**. The **HadAgent study** asks what an inference verifier can actually prove about a claimed run. They’re separate projects with separate repositories.', ['method'], ['difference', 'hadagent', 'same'], 'How is the harness different from HadAgent?'),
    ],
  },
  {
    id: 'inference_survey', section: 'research', tag: 'Verifiable LLM inference', title: 'Comparing ways to verify inference',
    aliases: ['literature survey', 'survey', 'sok', 'verifiable llm inference', 'proof of inference', 'zero knowledge', 'trusted hardware'],
    notes: [
      note('overview', 'I’m working on an **unfinished literature survey** with **Dr. Boyang Li** that compares ways to verify LLM execution. It’s separate from my experimental HadAgent study.'),
      note('method', 'The survey groups approaches like **trusted hardware** (TEEs, or trusted execution environments), **zero-knowledge proofs** (zkML) and **interactive verification**. It compares what each one guarantees and which trust assumptions it hides.', ['method'], ['approaches', 'compare', 'trust', 'how', 'tee', 'zkml'], 'What approaches does the inference survey compare?'),
      note('role', 'I organize the taxonomy and research questions, with **AI assistance for inspecting sources, synthesis and drafting**. It’s a work in progress, not a completed systematic review.', ['role', 'limits'], ['contribution', 'ai', 'systematic'], 'What is your role in the literature survey?'),
      note('status', 'The survey is **unfinished and unsubmitted**, so it hasn’t been published or accepted anywhere.', ['status', 'results', 'limits'], ['published', 'submitted', 'accepted', 'finished', 'current', 'latest'], 'Is the literature survey published?'),
      note('difference', 'The survey compares methods across the literature. The **HadAgent independent study** runs local tests on one copied verifier prototype. I keep the two projects separate.', ['method'], ['difference', 'hadagent', 'same'], 'How are the survey and HadAgent study different?'),
    ],
  },
  {
    id: 'npcir', section: 'security', tag: 'Nonprofit incident research', title: 'Classifying incidents from public evidence',
    aliases: ['npcir', 'nonprofit', 'non profit', 'incident repository', 'osint'],
    actions: npcirActions,
    notes: [
      note('overview', 'During my summer internship, I investigated cyberattacks on nonprofits for the **Non-Profit Cyber Incident Repository (NPCIR)**. I used **open-source intelligence (OSINT)**, meaning public reports and records.'),
      note('method', 'I classified public incident reports three ways: by impact on **confidentiality, integrity and availability** (the CIA triad), by **CISA sector** (the U.S. government’s critical-infrastructure categories) and by **TAG Cyber** category. I kept confirmed facts separate from rumors.', ['method', 'role'], ['classify', 'categories', 'taxonomy', 'cia', 'cisa', 'tag cyber'], 'How did you classify nonprofit cyber incidents?'),
      note('limits', 'The repository’s total size is not my personal incident count. I don’t have a verified count of my own, so I don’t claim one.', ['quantity', 'limits'], ['how many', '400', 'count', 'incidents'], 'How many incidents did you personally investigate?'),
      note('context', 'This was part of my **May–August 2026 WELL internship** at the Kean Center for Cybersecurity, under **Stanley Mierzwa**. In the fall, I moved on to Mobile ACDC design.', ['dates', 'team'], ['when', 'supervisor', 'fall'], 'When did you work on NPCIR?'),
    ],
  },
  {
    id: 'iot_lab', section: 'security', tag: 'Smart-home IoT lab', title: 'From browser input to hardware behavior',
    aliases: ['iot', 'smart home', 'arduino', 'esp8266', 'keypad', 'hardware lab'],
    notes: [
      note('overview', 'During my summer cybersecurity internship, I connected **browser requests**, **ESP8266 Wi-Fi** and **Arduino MEGA** inputs and outputs for a smart-home teaching lab.'),
      note('method', 'The build carried a click in the web interface over Wi-Fi to physical sensors and actuators on the Arduino MEGA.', ['method', 'role', 'tools'], ['how', 'stack', 'browser', 'integration'], 'How did the smart-home lab work?'),
      note('debugging', 'Before camp started, one keypad only registered its **right-side keys**. I confirmed the software side worked, documented the exact hardware failure and kept prep on schedule.', ['results', 'limits'], ['keypad', 'bug', 'fixed', 'wiring', 'debug'], 'What happened with the IoT lab’s keypad?'),
      note('dates', 'This was **summer 2026 internship work** leading up to July’s STEaM Camp. It’s separate from Mobile ACDC.', ['dates', 'limits'], ['when', 'date', 'android', 'mobile acdc'], 'When did you build the IoT lab?'),
    ],
  },
  {
    id: 'well_program', section: 'experience', tag: 'WELL Program', title: 'Work, career development and exchange',
    aliases: ['well program', 'work earn live learn', 'mgs 4090', 'career management', 'american dream mall', 'financial literacy workshop', 'networking night'],
    notes: [
      note('overview', '**WELL** stands for **Work-Earn-Live-Learn**. My summer 2026 cohort combined my Kean cybersecurity internship, career prep, and the Wenzhou-Kean exchange in China.'),
      note('sessions', 'My WELL closing presentation highlighted four activities: a financial literacy workshop, a field trip to **American Dream Mall**, an employer panel and a networking night with **Kean alumni**. The [WELL timeline entry](#/timeline/well-program) has the summer schedule.', ['role'], ['events', 'activities', 'field trip', 'mall', 'panel', 'financial literacy', 'networking night', 'alumni'], 'Which events were part of WELL?'),
      note('course', 'The career course was **MGS 4090** with **Rita Papaleo Ruiz and John C. Raue**, focusing on resumes, interviewing, networking, and explaining technical work clearly.', ['method', 'team'], ['course', 'rita', 'raue', 'career'], 'What did the WELL career course cover?'),
      note('reflection', 'My biggest takeaway was a line from my final reflection: **“ability gets you considered, but positioning gets you chosen.”** Solid technical work only goes halfway if you can’t explain why it matters.', ['motivation', 'results'], ['learned', 'takeaway', 'reflection'], 'What did you take away from WELL?'),
      note('dates', 'The WELL summer work period ran **May 18–August 14, 2026**, with the **June 13–22** Wenzhou and Beijing exchange in the middle.', ['dates'], ['when', 'date', 'duration'], 'When was the WELL Program?'),
    ],
  },
  {
    id: 'phd4free', section: 'experience', tag: 'PHD4FREE!', title: 'Turning a conference connection into a campus event',
    aliases: ['phd4free', 'phd 4 free', 'demetrius', 'funding pathways'],
    notes: [
      note('overview', 'Through **Kean WiCyS**, I coordinated **PHD4FREE!** and co-presented research and graduate-funding pathways with **Demetrius Hernandez** to **15 attendees**.'),
      note('connection', 'I met Demetrius, a **Notre Dame PhD student**, at a lunch table during the CRA UR2PhD showcase in New Orleans. Six months later, he came to Kean to talk with students.', ['motivation'], ['connection', 'new orleans', 'met', 'started'], 'How did New Orleans lead to PHD4FREE!?'),
      note('role', 'I handled **speaker coordination and planning**, and I co-presented. The slides and the event were a shared effort.', ['role'], ['contribution', 'moderator', 'organize'], 'What did you do for PHD4FREE!?'),
      note('dates', '**PHD4FREE!** took place on **October 16, 2026**, with **15 attendees**.', ['dates', 'results', 'quantity'], ['when', 'date', 'how many', 'attendees'], 'When was PHD4FREE! and how many people attended?'),
    ],
  },
  {
    id: 'honors', section: 'experience', tag: 'Honors & fellowships', title: 'Scholarships, awards & honors',
    aliases: ['honors', 'awards', 'scholarships', 'fellowships', 'cahsi', 'cahsi finalist', 'cahsi scholar', 'dean list', 'deans list'],
    notes: [
      note('overview', 'My honors include:\n• **2x NSF IUSE Scholar** (2025, 2026)\n• **CAHSI Scholar Finalist** (1 of 50) and Travel Scholar\n• **CRA UR2PhD** researcher\n• **Dean’s List**\n• **Upsilon Pi Epsilon** member\n• **Young Envoys Scholarship** Fellow\n• **IFWY Explorer** (1 of 25)'),
      note('cahsi', 'I was named a **CAHSI Scholar Finalist (1 of 50)** and attended **GMiS 2026** in Albuquerque as a **CAHSI Travel Scholar**, where I presented my Gen Z housing study as sole student author.', ['results', 'quantity'], ['cahsi', 'travel scholar', 'finalist', '50', 'albuquerque'], 'Tell me about the Gen Z study'),
      note('global', 'My two international fellowships were **IFWY Explorer** in Seoul (peer-elected 1 of 25 North American delegates) and the **Young Envoys Scholarship** in Wenzhou and Beijing (1 of 4 student speakers at CEAIE).', ['results'], ['global', 'international', 'seoul', 'china', 'beijing'], 'What did you do in Seoul?'),
    ],
  },
  {
    id: 'upe', section: 'experience', tag: 'Upsilon Pi Epsilon', title: 'Computing honor-society membership',
    aliases: ['upe', 'upsilon pi epsilon', 'honor society'],
    notes: [
      note('overview', 'I was inducted into **Upsilon Pi Epsilon (UPE)**, the international computing honor society, through **Kean’s chapter in spring 2026**.'),
      note('role', 'I’m a **member** of UPE, not president or an officer. My officer roles are [WiCyS secretary](#/experience/wicys-secretary) and one of two [NextGen Cyber vice presidents](#/experience/nextgen-cyber).', ['role', 'limits'], ['president', 'officer', 'leadership'], 'What is your role in Upsilon Pi Epsilon?'),
      note('dates', 'My certificate says **spring 2026**. I haven’t listed an exact induction day.', ['dates'], ['when', 'date', 'exact'], 'When were you inducted into UPE?'),
    ],
  },
  {
    id: 'selectsolar', section: 'experience', tag: 'SelectSolar', title: 'A proposal for the next life of a solar panel',
    aliases: ['selectsolar', 'select solar', 'retired solar panels', 'panel reuse'],
    notes: [
      note('overview', 'I proposed **SelectSolar** as my written entry to IFWY. The idea was to track retired solar panels’ condition so schools and nonprofits could decide which to reuse and which to recycle. It earned **97 public upvotes** and remained a proposal.', ['overview', 'role'], ['my role', 'what did', 'proposed']),
      note('method', 'The plan paired panel-condition tracking with **stakeholder interviews** and a **pilot comparing predicted and actual panel output** before scaling up.', ['method'], ['how', 'pilot', 'validation', 'condition'], 'How would SelectSolar have been validated?'),
      note('limits', 'SelectSolar **remained a proposal**. There’s no shipped product, completed pilot or live degradation model.', ['limits', 'status', 'results'], ['built', 'implemented', 'deployed', 'finished', 'results'], 'Was SelectSolar ever built?'),
      note('policy', 'Alongside SelectSolar, I recommended **extended producer responsibility** at the IFWY regional dialogue: manufacturers stay accountable for a panel through the end of its life. [The Cornell Tech entry covers both](#/timeline/ifwy-cornell).', ['method'], ['policy', 'producer', 'epr'], 'What policy did you recommend at IFWY?'),
    ],
  },
  {
    id: 'portfolio', section: 'projects', tag: 'This portfolio', title: 'A 3D way into the work',
    aliases: ['portfolio', 'website', 'this site', 'the site', 'your site', 'frog', 'mascot', 'blender', 'three js', 'vending machine', 'yoo hoo', 'yoohoo'],
    notes: [
      note('cabinet', 'The first mint cabinet gave most of its door to eight oversized buttons. I moved the keys beside the shelves so the drinks stay visible. The red cabinet now has two columns of larger, easier-to-read keys. You can enlarge [the three Blender builds on the project card](#/projects/interactive-3d-portfolio).', ['design'], ['cabinet design', 'machine design', 'design change', 'prototype', 'redesign', 'cabinet versions'], 'How did the vending machine design change?'),
      note('overview', 'This portfolio uses **Blender and three.js** for the vending machine and frog. Pick a drink to open a section, or ask the frog about my work. The guide matches your question to my written notes.'),
      note('authorship', 'Yes, the build was **AI-assisted**. I set the design direction, supplied the content and references, and playtested the interactions.', ['role'], ['ai assistance', 'ai assisted', 'vibe coded'], 'How did the vending machine design change?'),
      note('mascot', 'The green frog in red visor glasses, sipping a Yoo-hoo, is my mascot. I wanted a portfolio that feels fun and personal, not another copy-paste dark-mode template.', ['motivation'], ['why frog', 'frog', 'mascot', 'yoo hoo', 'yoohoo', 'glasses', 'visor', 'vending machine'], 'How does the portfolio guide work?'),
      note('interaction', 'Choose a drink on the vending machine to watch the frog press the key and open that section. Tap his drink to make him take a sip. You can type a question below the frog anytime, or use **Back to vending machine** to choose again.', ['method'], ['navigate', 'how', 'selection', 'back', 'sip'], 'How do I explore this portfolio?'),
      note('phone-navigation', 'Tap **Choose a drink** to bring the cabinet keys closer. Pick a section and tap **Focused Question** to hear about that part of my work. **Random Question** picks from across the portfolio. Use **Back to vending machine** to choose another drink.', ['method'], ['navigate on mobile'], 'How do I get around on my phone?'),
      note('guide', 'This guide matches your questions on your device against **written, reviewed notes**. It’s **not a live language model** and makes no web calls. If something isn’t in my notes, it says so instead of making something up.', ['method', 'limits'], ['chatbot', 'ai', 'notes', 'live', 'answers'], 'Is this a real AI chatbot?'),
      note('accessibility', 'Every reading section uses plain HTML text and buttons. Both resumes have **accessible text and PDF downloads**, and motion tones down automatically if you’ve turned on reduced motion.', ['method'], ['accessibility', 'keyboard', 'reduced motion', 'mobile'], 'Can I use the portfolio without the 3D scene?'),
    ],
  },
  {
    id: 'guide', section: 'projects', tag: 'Portfolio guide', title: 'Written notes, useful follow-ups',
    aliases: ['chatbot', 'chat bot', 'fake chatbot', 'portfolio guide', 'written notes', 'what can i ask', 'what to ask'],
    notes: [
      note('overview', 'You can ask about **any project, my role, the tech stack, dates, internships, research or limits**. Try “What did you contribute to Debate Coach?” or “Why should we hire you?”'),
      note('how', 'I match your question against Matthew’s reviewed notes, right in your browser, with typo tolerance and follow-ups. There’s **no remote AI request**, so replies are instant and stick to what’s written.', ['method'], ['how', 'latency', 'offline', 'live ai', 'real ai'], 'How does the portfolio guide work?'),
      note('followup', 'After any reply, tap a suggested question or type **“Tell me more”**. Short follow-ups like **“who?”**, **“when?”** or **“tools?”** also work, and I won’t repeat notes you’ve already seen.', ['method'], ['followup', 'more', 'continue'], 'What does Tell me more do?'),
      note('limits', 'I can’t browse the web, check live private accounts or fill in missing dates and counts. **Unknown facts stay unknown.** For anything beyond these notes, email **ngoym@kean.edu**.', ['limits'], ['unknown', 'private', 'accurate', 'limits'], 'What can’t the guide answer?'),
    ],
  },
  {
    id: 'hobbies', section: 'activity', tag: 'Off duty', title: 'Games and music outside the workday',
    aliases: ['hobbies', 'off duty', 'games', 'gaming', 'music', 'spotify', 'the finals', 'finals', 'playlists', 'fun'],
    notes: [
      note('overview', 'Off the clock, I play **THE FINALS** and curate **Spotify** playlists. The **Off duty** page has my THE FINALS career highlights and the playlists.'),
      note('freshness', 'Game stats and playlists change over time. The Off duty cards show the latest snapshots they can load, so I don’t claim a current rank, song or exact playtime here.', ['status', 'limits', 'quantity'], ['rank', 'playing', 'current', 'hours', 'stats', 'song', 'kd', 'kills'], 'What are your current game stats?'),
      note('streaming', 'I haven’t listed a Twitch channel or a streaming schedule. My [Off duty page](#/activity) has my THE FINALS career highlights and the playlists I curate.', ['limits'], ['stream gameplay', 'twitch channel'], 'Do you stream your games?'),
      note('loadout', 'My favorite class, weapon and loadout in **THE FINALS** aren’t in my notes yet. My career highlights are on the [Off duty page](#/activity).', ['limits'], ['favorite loadout', 'favorite class'], 'What is your favorite loadout in THE FINALS?'),
      note('privacy', 'Some live service cards can be temporarily unavailable. Off duty says when that happens instead of filling a card with fake zeros. Spotify players load only after you choose a playlist.', ['method'], ['private', 'unavailable', 'spotify', 'load'], 'Why might an Off duty card be unavailable?'),
      note('origin', '**Minecraft** first got me interested in computing and security. I started on a factions server called **CosmicPvP**, then moved into AP CS and cybersecurity at Kean.', ['motivation'], ['minecraft', 'origin'], 'How did Minecraft get you interested in security?'),
    ],
  },
];

// Stable card destinations shared with the answer engine. Topics without a card
// retain a section destination; never manufacture an anchor from a topic id.
export const GUIDE_TARGETS = {
  nextgen: ['experience', 'nextgen-cyber'],
  about: ['timeline', 'kean-start'], origin: ['timeline', 'kean-start'],
  pycon: ['projects', 'open-source-contributions'],
  samurai_volunteer: ['experience', 'code-samurai-volunteer-peer-mentor'],
  samurai_paid: ['experience', 'code-samurai-paid-peer-mentor'],
  iuse2025: ['research', 'adaptive-learning-with-llms'], ifwy: ['experience', 'ifwy-explorer-seoul'],
  ifwy_seoul: ['experience', 'ifwy-explorer-seoul'], debate_coach: ['research', 'debate-coach'],
  new_orleans: ['timeline', 'ur2phd-showcase'], hackathon: ['projects', 'pocketwatch'],
  hackathon_2025: ['projects', 'spyder-verse'], well_internship: ['security', 'summer-cybersecurity-internship'],
  steam_camp: ['security', 'steam-camp-teaching'], china: ['experience', 'young-envoys-scholarship'],
  gmis2026_genz: ['research', 'where-is-gen-z-living'], research_verification: ['research', 'hadagent-verification-study'],
  fall_internship: ['security', 'mobile-acdc'], community: ['experience', 'wicys-secretary'],
  cougarctf: ['projects', 'cougarctf-2027'], llm_harness: ['projects', 'llm-red-team-harness'],
  inference_survey: ['research', 'verifiable-llm-inference-survey'],
  npcir: ['security', 'summer-cybersecurity-internship'], iot_lab: ['security', 'summer-cybersecurity-internship'],
  well_program: ['experience', 'well-program'], phd4free: ['experience', 'wicys-secretary'],
  sonder: ['projects', 'sonder'],
  dodge_a_frog: ['projects', 'dodge-a-frog'],
  breakbricks: ['projects', 'breakbricks-roblox'],
  roblox_playtesting: ['activity', 'roblox-playtesting'],
  fitz: ['projects', 'fitz-virtual-try-on'],
  honors: ['timeline', 'gmis-2026'], upe: ['timeline', 'upe-induction'],
  selectsolar: ['timeline', 'ifwy-cornell'], portfolio: ['projects', 'interactive-3d-portfolio'],
  guide: ['projects', 'interactive-3d-portfolio'],
  ...Object.fromEntries(['radio', 'tip_toll', 'tip_wifi', 'tip_passwords', 'tip_path',
    'radio_paris', 'radio_social_media', 'radio_ai_privacy', 'radio_burnout',
    'radio_freshman_advice', 'radio_mfa', 'radio_sherwin', 'radio_research']
    .map(id => [id, ['security', 'cyber-talk-wknj']])),
};

// These are topic names, not factual additions. Keep recognition vocabulary next
// to the notes so adding an alias never requires an engine special case.
const extraAliases = {
  about: ['school', 'major', 'based', 'location', 'study', 'your name', 'you name', 'you a student'], origin: ['minecraft', 'cosmicpvp', 'why cybersecurity', 'get into cybersecurity', 'get into cyber security'],
  samurai_paid: ['paid code samurai'], new_orleans: ['new orleans', 'new orleans showcase', 'ur2phd showcase'],
  hackathon_2025: ['spyder verse', 'spyderverse', 'first hackathon'],
  tip_toll: ['fake toll texts', 'toll text', 'smishing'], tip_wifi: ['public wifi', 'public wi fi', 'evil twin'],
  tip_passwords: ['password reuse', 'reusing passwords', 'first security mistake', 'cookies'],
  tip_path: ['finding a path in cybersecurity', 'career advice', 'get into cyber'],
  radio_paris: ['phone privacy', 'phone listening', 'targeted ads'],
  radio_social_media: ['social media oversharing', 'social media', 'tuition scam'],
  radio_ai_privacy: ['ai privacy', 'chatgpt privacy', 'model training'],
  radio_freshman_advice: ['freshman advice', 'imposter syndrome', 'home lab'],
  radio_mfa: ['password fatigue', 'authenticator app', 'passkeys', 'recovery codes'],
  radio_sherwin: ['interview composure', 'attentiveness', 'sherwin'],
  radio_research: ['human impact of nonprofit incidents', 'human impact', 'confirmed vs suspected'],
  guide: ['what cannot you answer'], portfolio: ['red glasses', 'threejs'],
  community: ['women in cyber security'], iot_lab: ['smart home lab'], hobbies: ['listening'],
};

// A note's question is its own facet, not an unrelated next-question prompt.
const noteQuestions = {
  about: { location: 'Where are you based?' },
  skills: { security: 'What security tools do you use?', ai: 'What AI tools do you use?',
    data: 'What data tools do you use?', systems: 'What systems tools do you use?',
    coursework: 'Which computer science courses have you completed?', certifications: 'Do you have any industry certifications?' },
  honors: { cahsi: 'What is your CAHSI honor?', global: 'What international fellowships have you held?' },
  portfolio: { mascot: 'Why a frog mascot?', authorship: 'Did you use AI to build this portfolio?' },
  projects: { security: 'How do your security projects differ?', team: 'Who did what on your projects?', github: 'Where can I find your public code?' },
  hackathon: { dates: 'When did you build PocketWatch?' },
  hobbies: { overview: 'What is on your Off duty page?' },
};

// A headline answers the question its note answers. Notes without one keep
// the topic's title, which reads as the subject's introduction.
const noteTitles = {
  about: { education: 'Graduating in May 2027', honors: 'My GPA and honors', interests: 'The question behind my work',
    plans: 'An internship, then a PhD', location: 'Based in New Jersey' },
  origin: { 'fact-1': 'From code.org to Kean', 'fact-2': 'The teacher who shaped me' },
  skills: { security: 'My security toolkit', ai: 'How I use AI tools', 'coding-assistants': 'Coding assistants I use',
    data: 'Data work on the Gen Z study', systems: 'Systems and dev tools', coursework: 'CS courses I’ve completed',
    certifications: 'No certification listed yet' },
  pycon: { dates: 'PyCon US 2024 dates', windows: 'My pyOpenSci contribution', outcome: 'Credited, but not merged',
    prdates: 'My first pull requests' },
  samurai_volunteer: { role: 'Helping a stuck student', origin: 'How I became a mentor', dates: 'From volunteer to paid mentor',
    hours: 'Hours I didn’t track' },
  samurai_paid: { method: 'My one mentoring rule', courses: 'Courses I mentor', schedule: 'My drop-in hours',
    limits: 'No made-up mentoring stats' },
  iuse2025: { role: 'What I built for the project', data: '30,738 synthetic training records', comparison: 'Nine learner profiles',
    limits: 'What we didn’t measure', dates: 'Summer 2025, then GMiS 2025' },
  ifwy: { 'fact-1': 'Selected for Cornell Tech', 'fact-2': 'Reviving Eunpyeong District', 'fact-3': 'Elected to go to Seoul',
    'fact-4': 'Who ran IFWY', dates: 'IFWY dates', proposal: 'SelectSolar stayed a proposal' },
  ifwy_seoul: { 'fact-1': 'My work in Seoul', 'fact-2': 'A shared youth output', role: 'What I drafted in Seoul',
    dates: 'Cornell Tech, then Seoul', selection: 'From Catalyst to Explorer' },
  debate_coach: { role: 'My part in Debate Coach', method: 'How we evaluated the coaches', citations: '336 flagged citations',
    team: 'The Debate Coach team', dates: 'Course and showcase dates', limits: 'What the audit can’t prove' },
  new_orleans: { 'fact-1': 'Advice I needed to hear', 'fact-2': 'A lunch-table connection', 'fact-3': 'The image I left with' },
  hackathon: { pipeline: 'Only approved deals', role: 'What I built for PocketWatch', deadline: 'Two of us, one all-nighter',
    dates: 'Built April 25–26, 2026', limits: 'Still a prototype' },
  hackathon_2025: { 'fact-1': 'How we built it' },
  well_internship: { 'fact-1': 'Nonprofit incident research', 'fact-2': 'The smart-home lab', 'fact-3': '30 laptops for camp',
    'fact-4': 'The line that stuck with me', dates: 'Summer 2026, then a fall role', scope: 'Three tracks in one summer' },
  steam_camp: { 'fact-1': 'My favorite moment', preparation: 'Getting 30 laptops ready', method: 'By hand first, then code',
    dates: 'Camp started July 6' },
  china: { 'fact-1': 'Speaking in Beijing', 'fact-2': 'Dragon boats and the Great Wall', program: 'How WELL and the exchange fit',
    role: '1 of 4 student speakers', dates: 'June 13–22, 2026' },
  gmis2026_genz: { 'fact-1': 'How I built the analysis', 'fact-2': 'A weak link', geography: 'Keeping the geography clean',
    comparison: 'Fixing a mismatched comparison', role: 'Sole student author', dates: 'From April 2026 to GMiS' },
  research_verification: { role: 'My role in the study', method: 'Three separate claims',
    status: 'Fixes reported, not independently verified', limits: 'What the study can’t show', dates: 'Started September 2026' },
  fall_internship: { role: 'My Mobile ACDC work', method: 'Requirements that matter', status: 'Still in design',
    dates: 'Started September 2026' },
  projects: { security: 'Two kinds of security testing', team: 'My role on each project', github: 'My public code' },
  community: { 'fact-1': 'Upsilon Pi Epsilon member', 'fact-2': 'Other ways I help', role: 'WiCyS Secretary',
    website: 'The WiCyS website', dates: 'Secretary since September 2026' },
  radio: { 'fact-1': 'My segments', recording: 'Watch the episode', role: 'What I talked about', dates: 'Aired November 2, 2026' },
  tip_toll: { 'fact-1': 'Check the real site yourself', 'fact-2': 'Don’t reply. Report it.' },
  tip_wifi: { 'fact-1': 'HTTPS helps, but check the site', 'fact-2': 'Habits that help' },
  tip_passwords: { 'fact-1': 'What I do now', 'fact-2': 'About those cookie banners' },
  tip_path: { 'fact-1': 'Where I’m headed', 'fact-2': 'Try a small task first' },
  radio_paris: { 'fact-1': 'Audit your app permissions', 'fact-2': 'Teamwork and good logs' },
  radio_social_media: { 'fact-1': 'Share trips after you’re back' },
  radio_ai_privacy: { 'fact-1': 'Settings aren’t everything' },
  radio_burnout: { activity: 'What I do off duty' },
  radio_freshman_advice: { 'fact-1': 'Just dive in' },
  radio_mfa: { 'fact-1': 'Start with your email' },
  radio_sherwin: { 'fact-1': 'Staying calm in interviews' },
  radio_research: { 'fact-1': 'Why this work matters' },
  contact: { resumes: 'Both resumes are here' },
  fitz: { role: 'My part in TryOn Fitz', team: 'Team 8 and our client', walkthrough: 'What the walkthrough found',
    status: 'Deployed for class', planning: '18 user stories, 28 points in Sprint 1' },
  breakbricks: { team: 'Frankie and me' },
  roblox_playtesting: { overview: 'Playtesting since 2018', cursed_gear: 'Testing Cursed Gear', headliners: 'Towerbound, K Piece and Magoi',
    others: 'Smaller games I test', role: 'What a playtester does' },
  sonder: { team: 'The Sonder team', prototype: 'Screens, not hardware' },
  nextgen: { dates: 'Member in 2025, VP in 2026', team: 'The NextGen Cyber board', bayate: 'AJ Bayate', ayala: 'Marvin Ayala' },
  cougarctf: { team: 'Who builds CougarCTF', role: 'My part in CougarCTF', method: 'How I review a challenge',
    ci: 'CI that runs the solver', review: 'What player-view review caught', dates: 'In progress since September 2026' },
  llm_harness: { scope: '28 probes, 2 local models', method: 'Canary checks vs. rubric judges',
    finding: 'Filter safety isn’t model safety', limits: 'No single defense score', difference: 'The harness vs. HadAgent' },
  inference_survey: { method: 'Three families of approaches', role: 'My role in the survey', status: 'Unfinished and unsubmitted',
    difference: 'The survey vs. the HadAgent study' },
  npcir: { method: 'How I classified incidents', limits: 'No personal count claimed', context: 'Summer 2026 at the Center' },
  iot_lab: { method: 'From a click to a sensor', debugging: 'The half-working keypad', dates: 'Summer 2026' },
  well_program: { sessions: 'WELL events I highlighted', course: 'The career course', reflection: 'Positioning gets you chosen',
    dates: 'May 18 to August 14, 2026' },
  phd4free: { connection: 'From a lunch table to Kean', role: 'My PHD4FREE! role', dates: 'October 16, 2026' },
  honors: { cahsi: 'CAHSI Scholar Finalist', global: 'Two international fellowships' },
  upe: { role: 'Member, not an officer', dates: 'Inducted in spring 2026' },
  selectsolar: { method: 'How it would be tested', limits: 'Still a proposal', policy: 'Extended producer responsibility' },
  portfolio: { cabinet: 'How the cabinet evolved', authorship: 'Built with AI assistance', mascot: 'Why a frog',
    interaction: 'How to explore', 'phone-navigation': 'Using it on a phone', guide: 'A scripted guide, not live AI',
    accessibility: 'Reading without the 3D scene' },
  guide: { overview: 'What you can ask me', how: 'How I find answers', followup: 'Keep digging', limits: 'What I can’t answer' },
  hobbies: { freshness: 'Stats change, so check Off duty', streaming: 'No stream listed', loadout: 'Loadout not listed',
    privacy: 'When a card is unavailable', origin: 'Minecraft started it' },
};

// These answers honestly say a detail isn't recorded. They still answer a
// visitor who asks, but the guide never suggests them as a next question.
const quietNotes = {
  skills: ['certifications'], samurai_volunteer: ['hours'], samurai_paid: ['limits'], npcir: ['limits'],
  hobbies: ['freshness', 'streaming', 'loadout', 'privacy'],
};

// Once a visitor has read a subject's questions, offer a neighboring one.
export const GUIDE_RELATED = {
  about: ['skills', 'projects'], origin: ['pycon', 'about'], skills: ['projects', 'llm_harness'], pycon: ['origin', 'hackathon_2025'],
  samurai_volunteer: ['samurai_paid'], samurai_paid: ['samurai_volunteer', 'community'], iuse2025: ['gmis2026_genz', 'debate_coach'],
  ifwy: ['ifwy_seoul', 'selectsolar'], ifwy_seoul: ['china', 'ifwy'], debate_coach: ['new_orleans', 'hackathon'],
  new_orleans: ['phd4free', 'debate_coach'], hackathon: ['hackathon_2025', 'cougarctf'], hackathon_2025: ['hackathon', 'pycon'],
  well_internship: ['npcir', 'iot_lab'], steam_camp: ['iot_lab', 'well_internship'], china: ['well_program', 'ifwy_seoul'],
  gmis2026_genz: ['iuse2025', 'honors'], research_verification: ['inference_survey', 'llm_harness'],
  fall_internship: ['well_internship', 'radio'], projects: ['cougarctf', 'hackathon'], community: ['phd4free', 'nextgen'],
  radio: ['tip_toll', 'tip_passwords'], tip_toll: ['tip_wifi', 'radio'], tip_wifi: ['tip_passwords', 'radio'],
  tip_passwords: ['radio_mfa', 'radio'], tip_path: ['radio_freshman_advice', 'radio'], radio_paris: ['radio_mfa', 'radio'],
  radio_social_media: ['radio_ai_privacy', 'radio'], radio_ai_privacy: ['radio_social_media', 'radio'],
  radio_burnout: ['hobbies', 'radio'], radio_freshman_advice: ['tip_path', 'radio'], radio_mfa: ['tip_passwords', 'radio'],
  radio_sherwin: ['radio_freshman_advice', 'radio'], radio_research: ['npcir', 'radio'], contact: ['about', 'projects'],
  dodge_a_frog: ['breakbricks', 'roblox_playtesting'],
  fitz: ['sonder', 'projects'], breakbricks: ['dodge_a_frog', 'roblox_playtesting'], roblox_playtesting: ['breakbricks', 'hobbies'],
  sonder: ['fitz', 'debate_coach'], nextgen: ['cougarctf', 'community'], cougarctf: ['nextgen', 'llm_harness'],
  llm_harness: ['research_verification', 'cougarctf'], inference_survey: ['research_verification', 'llm_harness'],
  npcir: ['iot_lab', 'radio_research'], iot_lab: ['steam_camp', 'npcir'], well_program: ['china', 'well_internship'],
  phd4free: ['new_orleans', 'community'], honors: ['upe', 'gmis2026_genz'], upe: ['honors', 'community'],
  selectsolar: ['ifwy', 'ifwy_seoul'], portfolio: ['guide', 'projects'], guide: ['portfolio', 'projects'],
  hobbies: ['roblox_playtesting', 'portfolio'],
};

// How the guide names a subject when it suggests one. Each prompt is a
// question the guide answers with that subject's introduction.
export const GUIDE_PROMPTS = {
  dodge_a_frog: 'What is Dodge a Frog?',
  about: 'Tell me about yourself', origin: 'How did you get into computer science?', skills: 'What are your technical skills?',
  pycon: 'Tell me about PyCon', samurai_volunteer: 'How did you become a Code Samurai mentor?', samurai_paid: 'Tell me about Code Samurai',
  iuse2025: 'Tell me about adaptive learning', ifwy: 'Tell me about IFWY', ifwy_seoul: 'What did you do in Seoul?',
  debate_coach: 'Tell me about Debate Coach', new_orleans: 'Tell me about New Orleans', hackathon: 'Tell me about PocketWatch',
  hackathon_2025: 'Tell me about Spyder Verse', well_internship: 'Tell me about your summer internship',
  steam_camp: 'Tell me about STEaM Camp', china: 'Tell me about Wenzhou and Beijing', gmis2026_genz: 'Tell me about the Gen Z study',
  research_verification: 'Tell me about the HadAgent study', fall_internship: 'Tell me about Mobile ACDC',
  projects: 'What have you built?', community: 'Tell me about WiCyS', radio: 'Tell me about the radio show',
  tip_toll: 'What should I do about a fake toll text?', tip_wifi: 'Is public Wi-Fi safe?', tip_passwords: 'What was your first security mistake?',
  tip_path: 'How do I find a path in cybersecurity?', radio_paris: 'Can my phone listen to me for ads?',
  radio_social_media: 'Is it safe to post my vacation?', radio_ai_privacy: 'Is it safe to share personal data with ChatGPT?',
  radio_burnout: 'Tell me about cyber burnout', radio_freshman_advice: 'What advice do you have for freshmen?',
  radio_mfa: 'How should I set up MFA?', radio_sherwin: 'How do I prepare for interviews?', radio_research: 'What is the human impact of nonprofit incidents?',
  contact: 'How can I contact you?', fitz: 'Tell me about TryOn Fitz', breakbricks: 'Tell me about BreakBricks',
  roblox_playtesting: 'How long have you been a Q/A tester?', sonder: 'Tell me about Sonder', nextgen: 'Tell me about NextGen Cyber',
  cougarctf: 'Tell me about CougarCTF', llm_harness: 'Tell me about the LLM Red-Team Harness', inference_survey: 'Tell me about the inference survey',
  npcir: 'Tell me about NPCIR', iot_lab: 'Tell me about the smart-home lab', well_program: 'Tell me about the WELL Program',
  phd4free: 'Tell me about PHD4FREE!', honors: 'Tell me about your honors', upe: 'Tell me about UPE', selectsolar: 'Tell me about SelectSolar',
  portfolio: 'Tell me about this portfolio', guide: 'How does the portfolio guide work?', hobbies: 'Tell me about your hobbies',
};

// Search facets describe existing prose; they do not add accomplishments or facts.
// Keep generic conversational verbs out of topic aliases: “live” and “year”, for
// example, mean different things in a profile, a deployment, and a conference.
const searchAliases = {
  about: ['college', 'university', 'uni', 'studying', 'graduating', 'graduate school', 'grad school', 'ut dallas', 'full name', 'real name', 'quick bio', 'tldr', 'computer science major'],
  skills: ['coursework', 'courses', 'classes', 'programming', 'coding languages', 'software', 'operating systems', 'databases', 'security tools', 'ai tools', 'technically', 'machine learning'],
  projects: ['github link', 'public code', 'source code', 'repositories', 'username', 'vaunty'],
  portfolio: ['ai assistance', 'ai assisted', 'vibe coded', 'reduced motion', 'accessible', '3d tools', 'frog drinking', 'red glasses'],
  hobbies: ['game', 'gamer', 'game stats', 'playlist', 'play music', 'play games'],
  research_verification: ['boyang li', 'research advisor', 'vulnerability', 'vulnerabilities', 'disclosure', 'disclosed', 'verifier acceptance'],
  inference_survey: ['paper', 'publication', 'publications', 'icbc', 'zkml', 'tees', 'verifiable inference'],
  origin: ['vito cangelosi', 'ap cs', 'ap computer science', 'learn to code', 'started coding', 'role model', 'before kean'],
  pycon: ['pull requests', 'prs', 'first pr', 'contributor'],
  hackathon_2025: ['replit', 'urban development'],
  new_orleans: ['pamela gibbs', 'kathryn mckinley', 'lunch table', 'dent', '51 universities'],
  well_program: ['career course', 'mgs4090', 'rita papaleo ruiz', 'john raue', 'career reflection'],
  well_internship: ['center for cybersecurity', 'stanley mierzwa', 'last summer'],
  steam_camp: ['laptops', 'caesar cipher'],
  china: ['great wall', 'dragon boat', 'exchange'],
  samurai_volunteer: ['recommended you', 'volunteer', 'volunteering'],
  samurai_paid: ['tutor', 'peer mentoring'],
  community: ['organizations', 'extracurriculars'],
  honors: ['accomplishment', 'nsf scholar'],
  npcir: ['cia triad', 'cisa sector', 'tag cyber', 'incident taxonomy'],
  llm_harness: ['jailbreaks', 'canary check', 'rubric judge', 'defense numbers', 'local models'],
  tip_passwords: ['protect my accounts', 'password habit', 'cookie banners'],
  radio_mfa: ['mfa', 'passkey', 'sms codes'],
  radio_paris: ['phone listen', 'vccc', 'virtual cybersecurity career challenge'],
  radio_social_media: ['post my vacation', 'share my location'],
  radio_freshman_advice: ['freshmen', 'beginner advice'],
  radio_sherwin: ['prepare for interviews', 'get an internship'],
};

export const GUIDE_SKILLS = {
  overview: ['python', 'java', 'javascript', 'sql', 'php', 'powershell', 'typescript'],
  security: ['osint', 'nmap', 'wireshark', 'metasploit', 'hashcat', 'autopsy', 'kali', 'owasp', 'mitre atlas', 'adversarial llm testing'],
  ai: ['ollama', 'openai api', 'fine tuning', 'llm as judge'],
  'coding-assistants': ['claude code', 'codex'],
  data: ['mysql', 'php pdo', 'data engineering'],
  systems: ['linux', 'ubuntu', 'docker', 'git', 'github actions', 'sqlite', 'node', 'node js', 'arduino', 'esp8266'],
  coursework: ['data structures', 'algorithms', 'operating systems', 'databases', 'computer security', 'cryptography', 'ethical hacking', 'digital forensics', 'applied statistics', 'linear algebra'],
};

const noteSearch = {
  about: {
    overview: { keywords: ['senior', 'student', 'background', 'bio', 'name'] },
    education: { keywords: ['study', 'studying', 'degree', 'major', 'college', 'university', 'graduating', 'finish school', 'class of'] },
    location: { keywords: ['from', 'live', 'city', 'state', 'based', 'new jersey'] },
    honors: { keywords: ['grades', 'dean', 'gpa'] },
    plans: { keywords: ['phd', 'plans', 'goal', 'grad school', 'after college', 'after graduation', 'ut dallas'] },
  },
  skills: {
    overview: { keywords: ['programming languages', 'coding languages', 'program in', 'languages', 'code in', 'python', 'java', 'javascript', 'typescript', 'powershell', 'sql', 'php'] },
    coursework: { keywords: ['courses', 'classes', 'coursework', 'taken', 'studied'] },
    systems: { keywords: ['operating systems', 'databases'] },
  },
  origin: {
    'fact-0': { keywords: ['minecraft', 'cosmicpvp', 'cybersecurity', 'cyber'], intents: ['motivation'] },
    'fact-1': { keywords: ['coding', 'code org', 'ap', 'high school', 'before kean', 'learn to code'], intents: ['dates'] },
    'fact-2': { keywords: ['vito', 'teacher', 'role model', 'inspired'], intents: ['team'] },
  },
  research_verification: {
    overview: { keywords: ['boyang', 'advisor', 'adviser'], intents: ['team', 'motivation'] },
    status: { keywords: ['disclose', 'disclosed', 'vulnerabilities', 'vulnerability', 'authors', 'fixed'] },
    limits: { intents: ['limits', 'location'], keywords: ['original', 'your project', 'write it', 'authored', 'system'] },
    method: { keywords: ['verifier accept', 'acceptance'] },
    role: { intents: ['role', 'tools'] },
  },
  inference_survey: {
    overview: { keywords: ['advisor', 'adviser', 'advising', 'boyang'], intents: ['team'] },
    method: { keywords: ['tees', 'trusted hardware', 'zkml'] },
    status: { keywords: ['publications'] },
  },
  iuse2025: {
    overview: { keywords: ['advisor', 'adenuga', 'poster', 'first author'], intents: ['team', 'status', 'motivation'] },
    limits: { keywords: ['measure learning', 'learning gains', 'student outcomes'] },
    dates: { intents: ['dates', 'location'], keywords: [] },
    data: { intents: ['method', 'quantity', 'tools'] },
  },
  new_orleans: {
    'fact-0': { keywords: ['universities', 'students', 'showcase'], intents: ['dates', 'quantity'] },
    'fact-1': { keywords: ['gibbs', 'mckinley', 'dinner', 'meet'], intents: ['team'] },
    'fact-2': { keywords: ['lunch', 'demetrius', 'hernandez'] },
    'fact-3': { keywords: ['image', 'dent', 'circle', 'takeaway'], intents: ['results'] },
  },
  hackathon_2025: {
    'fact-0': { keywords: ['teammates', 'mariah', 'win', 'honorable'], intents: ['team', 'dates', 'results'] },
    'fact-1': { keywords: ['build', 'urban', 'flask', 'replit', 'spyder verse'], intents: ['method', 'tools', 'role'] },
  },
  hackathon: {
    limits: { keywords: ['win', 'won', 'users', 'prize'], intents: ['results', 'status', 'limits'] },
    role: { intents: ['role', 'tools'] },
    deadline: { keywords: ['4 55', '5 41'], intents: ['method', 'team', 'quantity'] },
    dates: { intents: ['dates'], keywords: [] },
    overview: { intents: ['location'] },
  },
  cougarctf: {
    overview: { keywords: ['cost', 'host', 'hosting'], intents: ['tools', 'quantity'] },
    role: { keywords: ['challenges'] },
    dates: { keywords: ['win', 'won', 'finished'] },
    method: { intents: ['method', 'motivation'] },
  },
  gmis2026_genz: {
    'fact-1': { keywords: ['database', 'mysql', 'php', 'javascript'] },
    'fact-2': { keywords: ['finding', 'causal', 'cause', 'correlation'] },
    dates: { intents: ['dates', 'location'], keywords: [] },
    'fact-0': { keywords: ['counties'], intents: ['overview', 'quantity', 'status', 'motivation'] },
  },
  ifwy: {
    'fact-0': { keywords: ['hear', 'entry', 'proposal', 'selected'] },
    'fact-1': { keywords: ['north america', 'dialogue', 'where'], intents: ['location'] },
    'fact-2': { keywords: ['extended producer', 'life cycle', 'epr', 'policy'] },
    'fact-3': { keywords: ['explorers', 'chosen', '25'], intents: ['results', 'quantity'] },
    'fact-4': { keywords: ['organized', 'organizers', 'unrisd', 'mbc'], intents: ['team', 'limits'] },
  },
  china: {
    'fact-2': { keywords: ['dragon', 'boat', 'great wall', 'visit', 'see'], intents: ['motivation'] },
    program: { keywords: ['funded', 'funding', 'exchange', 'scholarship'], intents: ['motivation'] },
    role: { intents: ['role', 'team'] },
    'fact-0': { intents: ['status', 'results', 'location'] },
  },
  well_internship: {
    'fact-0': { keywords: ['hours', 'week', 'supervisor', 'stanley', 'mierzwa'], intents: ['team', 'quantity'] },
    'fact-4': { keywords: ['course', 'rita', 'raue', 'career', 'learned'] },
    dates: { keywords: ['long', 'duration'] },
  },
  well_program: {
    course: { keywords: ['mgs', '4090', 'career course'] },
    reflection: { keywords: ['learn', 'career course'] },
  },
  steam_camp: {
    'fact-0': { keywords: ['students', 'kids', 'lessons', 'cryptography', 'programming', 'ip addressing'], intents: ['role', 'results', 'quantity', 'location'] },
    'fact-1': { keywords: ['favorite', 'caesar', 'moment'] },
    dates: { intents: ['dates', 'status'] },
    preparation: { intents: ['role', 'quantity', 'tools'] },
  },
  radio: {
    'fact-0': { keywords: ['station', 'team', 'paris', 'farbah', 'sherwin', 'who'], intents: ['team', 'location'] },
    recording: { intents: ['status', 'results', 'method', 'location'], keywords: [] },
  },
  tip_toll: {
    'fact-0': { keywords: ['warning', 'signs', 'pressure'] },
    'fact-2': { keywords: ['reply', 'report', '7726', 'stop', 'entered'] },
  },
  tip_wifi: {
    'fact-0': { keywords: ['evil twin', 'hotspot', 'fake', 'network'] },
    'fact-1': { keywords: ['https', 'encryption'] },
    'fact-2': { keywords: ['vpn', 'banking', 'data'] },
  },
  tip_passwords: {
    'fact-0': { keywords: ['reuse', 'mistake', 'breach'] },
    'fact-1': { keywords: ['manager', 'habit', 'protect'] },
    'fact-2': { keywords: ['cookie', 'banners', 'tracking', 'cookies'] },
  },
  radio_mfa: {
    'fact-1': { keywords: ['mfa', 'sms', 'passkeys', 'codes', 'authenticator'] },
  },
  radio_paris: {
    'fact-2': { keywords: ['virtual', 'vccc', 'career challenge'] },
  },
  portfolio: {
    overview: { keywords: ['3d tools', 'built with'] },
    mascot: { keywords: ['frog', 'drinking', 'red', 'visor', 'glasses'] },
    accessibility: { keywords: ['without 3d', 'without the 3d', 'accessible', 'reduced motion'] },
  },
  hobbies: {
    overview: { keywords: ['play', 'game', 'music', 'playlist'] },
    freshness: { keywords: ['game stats'] },
  },
  pycon: {
    prdates: { keywords: ['first pr', 'first pull request', 'pr'] },
    outcome: { keywords: ['accepted', 'merged', 'contributors', 'annotated types'] },
  },
  debate_coach: {
    citations: { keywords: ['lie', 'lied', 'fabrication'] },
    overview: { intents: ['motivation'] },
    dates: { intents: ['dates', 'status', 'location'] },
  },
  samurai_paid: {
    schedule: { keywords: ['hours'] },
    overview: { keywords: ['again', 'return', 'become'] },
    courses: { keywords: ['mentor in'] },
  },
  samurai_volunteer: {
    role: { keywords: ['stuck', 'help students'] },
  },
  llm_harness: {
    limits: { keywords: [] },
    finding: { keywords: ['defense numbers', 'weird'] },
  },
  ifwy_seoul: {
    selection: { keywords: ['explorers', 'chosen'] },
  },
  fall_internship: {
    overview: { intents: ['location', 'motivation'] },
  },
  phd4free: {
    connection: { intents: ['motivation', 'team'], keywords: ['demetrius', 'hernandez'] },
  },
};

export const GUIDE_SUMMARIES = {
  experience: {
    title: 'Mentoring and campus leadership', ids: ['samurai_paid', 'community', 'nextgen'],
    body: 'Three roles keep me busy at Kean:\n• [Code Samurai peer mentor](#/experience/code-samurai-paid-peer-mentor): I help students debug their own programs\n• [WiCyS secretary](#/experience/wicys-secretary): I coordinate events and outreach\n• One of two [NextGen Cyber vice presidents](#/experience/nextgen-cyber): our club runs CougarCTF, and I help build its challenges',
  },
  research: {
    title: 'Research across AI and data', ids: ['research_verification', 'inference_survey', 'debate_coach', 'iuse2025', 'gmis2026_genz'],
    body: 'My research spans five projects:\n• [HadAgent verification](#/research/hadagent-verification-study): what a verifier can prove about an AI run\n• [Inference survey](#/research/verifiable-llm-inference-survey): ways to verify LLM execution\n• [Debate Coach](#/research/debate-coach): an AI coach that argues back\n• [Adaptive learning](#/research/adaptive-learning-with-llms): tutoring models tuned for different learners\n• [Gen Z housing](#/research/where-is-gen-z-living): young adults and rent in 3,114 counties',
  },
  timeline: {
    title: 'My path through the work', ids: ['pycon', 'iuse2025', 'debate_coach', 'fall_internship'],
    body: 'Here’s my path by year:\n• **2023**: started at Kean, wrote about [AI art and artists’ rights](#/timeline/ai-art-essay) and [programmed a Magic 8 Ball](#/timeline/magic-eight-ball)\n• **2024**: PyCon US, my first tech conference\n• **2025**: adaptive-learning research and IFWY in Seoul\n• **2026**: Debate Coach, PocketWatch and two security internships\n[Browse all the milestones](#/timeline).',
  },
  availability: {
    title: 'The kind of work I’m looking for', ids: ['contact', 'skills'],
    body: 'I’m looking for a **Summer 2027 cybersecurity or AI security internship**. I bring hands-on security testing, AI evaluation, data work and peer mentoring. For start dates and availability, email **ngoym@kean.edu**. My [industry resume](#/industry) has the full picture.',
  },
  current: {
    title: 'What I’m working on', ids: ['fall_internship', 'cougarctf', 'research_verification', 'inference_survey'],
    body: 'Right now I’m working on:\n• [Mobile ACDC](#/security/mobile-acdc): solar and power-monitoring design for a portable teaching data center\n• [CougarCTF 2027](#/projects/cougarctf-2027): challenges and solver checks for our club’s competition\n• HadAgent verification and a separate inference survey, both with Dr. Boyang Li\n• Code Samurai mentoring and WiCyS outreach\nThese come from my written notes, not a live status feed.',
  },
  snapshot: {
    title: 'Matthew in a nutshell', ids: ['about', 'well_internship', 'fall_internship', 'community'],
    body: 'Here’s the short version:\n• Computer science senior at Kean University (Cybersecurity Option), graduating in **May 2027**\n• Two 2026 roles at Kean’s Center for Cybersecurity: a [summer internship](#/security/summer-cybersecurity-internship) and [Mobile ACDC](#/security/mobile-acdc)\n• [Research](#/research) on AI verification, debate coaches, AI tutoring and housing data\n• WiCyS secretary, NextGen Cyber vice president and Code Samurai mentor\nI’m looking for a **Summer 2027** cybersecurity or AI security internship.',
  },
  ai: {
    title: 'Where AI shows up in my work', ids: ['llm_harness', 'debate_coach', 'iuse2025', 'research_verification'],
    body: 'AI runs through most of my work:\n• [LLM Red-Team Harness](#/projects/llm-red-team-harness): 28 adversarial probes on two local models\n• [Debate Coach](#/research/debate-coach): I helped fine-tune AI debate coaches\n• [Adaptive learning](#/research/adaptive-learning-with-llms): I ran the fine-tuning jobs for a tutoring model\n• [HadAgent verification](#/research/hadagent-verification-study): what a verifier can prove about an AI run\nMy tools: Ollama, the OpenAI API and LLM-as-judge rubrics.',
  },
  security: {
    title: 'My hands-on security work', ids: ['cougarctf', 'well_internship', 'fall_internship', 'radio'],
    body: 'Most of my security work is hands-on:\n• [CougarCTF 2027](#/projects/cougarctf-2027): capture-the-flag challenges with solver checks in CI\n• [Summer internship](#/security/summer-cybersecurity-internship): nonprofit incident research and a smart-home IoT lab\n• [Mobile ACDC](#/security/mobile-acdc): solar power and monitoring design for a portable teaching data center\n• [C.Y.B.E.R. Talk](#/security/cyber-talk-wknj): everyday security advice on WKNJ 90.3 FM',
  },
  challenge: {
    title: 'Problems I’ve worked through', ids: ['iot_lab', 'gmis2026_genz', 'llm_harness'],
    body: 'Three I’d bring up in an interview:\n• [A half-working keypad](#/security/summer-cybersecurity-internship): I confirmed the code worked, documented the hardware failure and kept camp prep on schedule\n• [A mismatched comparison](#/research/where-is-gen-z-living): my charts used state averages but the correlation used counties, so I put both on one level\n• [Numbers that looked too good](#/projects/llm-red-team-harness): I questioned them, and re-analysis separated the model’s own instruction-following from an output filter’s safety',
  },
  internships: {
    title: 'Two roles at Kean’s Center for Cybersecurity', ids: ['well_internship', 'fall_internship'],
    body: '• **Summer 2026**, [WELL internship](#/security/summer-cybersecurity-internship): I classified nonprofit cyber incidents, built a smart-home lab and taught at STEaM Camp.\n• **Fall 2026**, [Mobile ACDC](#/security/mobile-acdc): I help design solar power and rack monitoring for a portable teaching data center.',
  },
};

/** Enrich the shared note collection without importing content.js (no cycle). */
export function enrichGuideTopics(baseTopics, timeline = []) {
  const semesters = timeline.filter(isDeansList).sort((a, b) => a.dateTime.localeCompare(b.dateTime));
  const merge = topic => {
    const update = updates[topic.id] || {};
    const original = topic.notes || topic.facts.map((body, i) => note(`fact-${i}`, body, update.facets?.[i] || []));
    const notes = (update.notes || [...original, ...(update.extraNotes || []).filter(n => !original.some(o => o.id === n.id))])
      .map(n => {
        const search = noteSearch[topic.id]?.[n.id] || {};
        const body = topic.id === 'about' && n.id === 'honors' && semesters.length
          ? n.body + ' ' + deansListSentence(semesters) : n.body;
        const title = noteTitles[topic.id]?.[n.id];
        return { ...n, intents: search.intents || n.intents,
          keywords: [...new Set([...(n.keywords || []), ...(search.keywords || []), ...(topic.id === 'skills' ? GUIDE_SKILLS[n.id] || [] : [])])],
          question: noteQuestions[topic.id]?.[n.id] || n.question, body: canonicalCopy(body),
          ...(title ? { title } : {}), ...(quietNotes[topic.id]?.includes(n.id) ? { quiet: true } : {}) };
      });
    const aliases = [...new Set([...(update.aliases || topic.aliases || []), ...(extraAliases[topic.id] || []), ...(searchAliases[topic.id] || [])])];
    return { ...topic, ...update, tag: tags[topic.id] || update.tag || topic.tag, section: update.section || topic.section || sections[topic.id] || 'security',
      aliases, keywords: update.keywords || topic.keywords || aliases, notes, facts: notes.map(n => n.body),
      next: topic.next || 'ask me about another project' };
  };
  const known = new Set(baseTopics.map(t => t.id));
  return [...baseTopics.map(merge), ...additions.filter(t => !known.has(t.id)).map(merge)];
}
