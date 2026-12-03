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
      note('overview', "I'm **Matthew Ngoy**, a CS senior at **Kean University** in the Cybersecurity Option. Most of my work sits at the intersection of AI red-teaming, security testing, data engineering, and mentoring other students."),
      note('education', 'I started at **Kean University in fall 2023** and expect to graduate in **May 2027** with a **B.S. in Computer Science, Cybersecurity Option**.', ['dates'], ['graduation', 'graduate', 'started', 'degree', 'start', 'school', 'major'], 'When do you expect to graduate?'),
      note('honors', "My GPA is **3.52**. I’m a **2x NSF IUSE Scholar**, **CRA UR2PhD** researcher, **CAHSI Scholar Finalist (1 of 50)**, and **Upsilon Pi Epsilon** member.", ['results', 'quantity'], ['gpa', 'deans list', 'grade', 'honors', 'awards'], 'What is your GPA?'),
      note('interests', 'The question I keep coming back to is simple: **what evidence proves a system actually did what it claims?** That runs through my HadAgent verification study, my LLM red-team harness, and my security internships.', ['motivation'], ['interest', 'why security', 'passion', 'focus'], 'What interests you about AI security?'),
      note('plans', "I'm actively looking for a **Summer 2027 cybersecurity or AI security internship**, and longer term I plan to pursue a **CS PhD starting in fall 2027** with **UT Dallas** as a top target. That PhD track is a plan, **not admission or an offer**.", ['status'], ['phd', 'graduate school', 'grad school', 'future', 'goal', 'plans', 'summer 2027', 'next'], 'What are your graduate-school goals?'),
      note('location', "I'm based in **New Jersey** and go to school at **Kean University** in Union, NJ. My code lives on GitHub under **Vaunty**, and you can reach me at **ngoym@kean.edu**.", [], ['where', 'location', 'new jersey', 'nj', 'union', 'based', 'live', 'from'], 'How can I contact you?'),
    ],
  },
  skills: {
    aliases: ['technical skills', 'skills', 'languages', 'programming languages', 'tech stack', 'tools', 'stack', 'technologies', 'frameworks'],
    notes: [
      note('overview', 'Day to day I write **Python, Java, JavaScript, SQL, PHP and PowerShell** (with coursework exposure to **TypeScript**). Everything I list comes from real projects, research, or classes rather than padding a buzzword list.', ['tools']),
      note('security', 'On the security side, I work with **OSINT, Nmap, adversarial LLM testing, OWASP LLM Top 10, and MITRE ATLAS**, plus coursework experience with **Wireshark, Metasploit, Hashcat, and Autopsy** on **Ubuntu and Kali Linux**.', ['tools'], ['security tools', 'cybersecurity', 'nmap', 'wireshark', 'metasploit', 'hashcat', 'autopsy', 'kali', 'owasp', 'mitre', 'atlas'], 'Which computer science courses have you completed?'),
      note('ai', 'I use **Ollama** to run models locally and the **OpenAI API** for fine-tuning. In an **LLM-as-judge** evaluation, a model scores answers against a rubric. I compare those scores with exact-string checks and log the results in JSONL and SQLite.', ['tools'], ['ai tools', 'ollama', 'openai', 'fine tuning', 'judge', 'llm'], 'How does the LLM Red-Team Harness work?'),
      note('coding-assistants', 'I’ve used **Claude Code** and **Codex** as coding assistants.', ['tools'], ['claude code', 'codex'], 'Which coding assistants have you used?'),
      note('data', 'For the **Gen Z housing project**, I wired **MySQL** aggregation into **PHP/PDO** queries and **JavaScript** charts, handling compound geographic keys, population weighting, and missing-data rules across 3,114 counties.', ['method'], ['data', 'sql', 'mysql', 'php', 'javascript'], 'How did you use SQL in the Gen Z project?'),
      note('systems', 'My systems and dev toolkit includes **Linux (Ubuntu, Kali), Docker, Git, GitHub Actions, SQLite, Node.js, and Arduino/ESP8266**. CougarCTF runs on containerized challenges with automated CI checks.', ['tools'], ['linux', 'docker', 'git', 'systems', 'github actions', 'node'], 'How does CougarCTF use automated checks?'),
      note('coursework', 'Completed CS coursework covers **Data Structures, Algorithms, Operating Systems, Databases, Computer Security, Cryptography, Ethical Hacking and Digital Forensics**, plus Applied Statistics and Linear Algebra.', ['method'], ['coursework', 'courses', 'classes', 'studied'], 'Do you have any industry certifications?'),
      note('certifications', 'I do **not list an industry certification** yet. I prefer pointing to the actual projects, coursework, and research behind my skills instead of claiming credentials I have not earned.', ['limits'], ['certification', 'certified', 'certs', 'comptia', 'security+'], 'What have you built?'),
    ],
  },
  pycon: {
    aliases: ['pycon', 'pyopensci', 'pyscript', 'annotated types', 'open source', 'first conference', 'first pull request'],
    notes: [
      note('overview', '**PyCon US 2024** in Pittsburgh was my freshman-year trial by fire: my first tech conference, my first solo trip, and my first open-source pull requests.'),
      note('dates', 'PyCon US 2024 ran **May 15–23, 2024** (main conference May 17–19, sprints May 20–23). Those are the official **event dates**; my notes do not establish my exact personal attendance itinerary.', ['dates'], ['date', 'when', 'days', 'attended'], 'When was PyCon US 2024?'),
      note('windows', 'On Windows I got stuck installing Hatch for the pyOpenSci packaging tutorial. I [proposed instructions for using pipx](https://github.com/pyOpenSci/python-package-guide/pull/278) so the next reader could follow the step.', ['role', 'method'], ['windows', 'pipx', 'hatch', 'tutorial'], 'What did you contribute to pyOpenSci?'),
      note('outcome', 'pyOpenSci [named me in its PyCon contributor roundup](https://www.pyopensci.org/blog/pyos-community-news-aug-2024.html#props-to-all-of-our-pycon-contributors-including) and credited **Vaunty** for code and review. My three submitted PRs to **pyOpenSci**, **PyScript** and **annotated-types** were **closed without merging**.', ['results', 'limits'], ['merged', 'pull requests', 'recognition', 'credit', 'blog', 'roundup', 'newsletter', 'named'], 'Where did pyOpenSci credit you?'),
      note('prdates', 'The GitHub records show **May 18, 2024** for annotated-types #68, **May 20** for pyOpenSci #278, and **May 21** for PyScript docs #121. The pyOpenSci contributor-credit PR merged on **May 31**.', ['dates', 'quantity'], ['pr dates', 'opened', 'how many', 'three'], 'When did you open your first pull requests?'),
    ],
  },
  samurai_volunteer: {
    aliases: ['volunteer mentor', 'volunteer code samurai', 'samurai volunteer'],
    notes: [
      note('overview', 'I started with **Code Samurai** as a volunteer peer mentor from **January–May 2025**, helping students work through Computer Organization and Data Structures before faculty brought me back as a paid mentor.'),
      note('role', 'Instead of handing over finished code, I push students to identify their own next debugging or query step and explain why it makes sense. It takes longer in the moment, but it actually sticks.', ['role', 'method'], ['teaching', 'debugging', 'approach'], 'How do you help a student who is stuck?'),
      note('origin', "My Data Structures professor recommended me after watching me grind through tough CS classes myself. I wanted newer students to have the kind of patient help I wished I'd had.", ['motivation'], ['recommended', 'why', 'start'], 'How did you become a Code Samurai mentor?'),
      note('dates', 'My volunteer run was **January–May 2025**. I paused that summer for NSF research and projects, then came back in **September 2026** as a paid mentor.', ['dates'], ['when', 'dates', 'return', 'paid'], 'When did you return as a paid mentor?'),
      note('hours', 'I never tracked an exact **weekly volunteer-hours total**, so my notes do not establish one and I would rather leave it unspecified than guess.', ['limits'], ['hours', 'how many students', 'student count'], 'How many hours did you volunteer as a mentor?'),
    ],
  },
  samurai_paid: {
    aliases: ['code samurai', 'paid mentor', 'peer mentor', 'tutoring', 'mentoring'],
    notes: [
      note('overview', 'CS faculty invited me back to **Code Samurai** as a **paid peer mentor in September 2026**, after I volunteered in spring 2025. I help students debug Python, SQL, data structures, and cybersecurity.'),
      note('method', 'My rule is simple: get students to name their next debugging step and explain why. That keeps the session focused on how the program behaves rather than copying an answer.', ['method', 'role'], ['approach', 'teach', 'debug', 'help'], 'How do you approach peer mentoring?'),
      note('courses', 'My fall 2026 courses are **Python (CPS 3320), Data Structures (CPS 2232), Database (CPS 3740), and Cybersecurity (CPS 3498)**.', ['tools'], ['courses', 'subjects', 'python', 'sql'], 'Which courses do you mentor?'),
      note('schedule', 'My **fall 2026** drop-in block is **Monday, 2:30–4:00 p.m.** Always double-check the Code Samurai page for current hours before heading over.', ['dates'], ['office hours', 'schedule', 'drop in', 'time', 'book'], 'When are your Code Samurai hours?'),
      note('limits', 'I do not have a verified total for **students mentored** or their **grade improvements**, so I will not make up a stat. The real work is one-on-one debugging and explanation.', ['limits', 'quantity'], ['how many', 'students', 'grades', 'improvement'], 'How do you measure your mentoring impact?'),
    ],
  },
  iuse2025: {
    aliases: ['adaptive learning', 'iuse 2025', 'gmis 2025', 'learner profiles', 'adenuga', 'first ml project'],
    notes: [
      note('overview', 'In **summer 2025**, our NSF IUSE team studied **adaptive learning with LLMs** under **Dr. Iyadunni Adenuga**. I jumped into fine-tuning with very little ML background, built the data prep pipeline, and presented our poster as first author.'),
      note('role', 'I defined the model and dataset format for multi-turn tutoring, stepwise explanations, debugging hints, and follow-up quizzes, then prepared the role-structured examples and ran the fine-tuning jobs.', ['role'], ['contribution', 'responsibility', 'backend'], 'What did you contribute to adaptive learning?'),
      note('data', 'My Node.js scripts validated **30,738 synthetic records** for content, conversation structure, and token limits. Important distinction: those were generated training dialogues, **not 30,738 student participants**.', ['method', 'quantity'], ['records', 'dataset', 'data', 'examples', '30738'], 'What data did the adaptive-learning project use?'),
      note('comparison', 'We held each question fixed while varying **nine synthetic learner profiles**, then compared base vs. fine-tuned responses to inspect how explanation style shifted.', ['method', 'results', 'quantity'], ['profiles', 'nine', 'compare', 'comparison'], 'How did you compare the tutoring responses?'),
      note('limits', 'We compared generated explanations, so we **did not measure student learning gains**. Also, I was **first author and sole presenter** on the poster, not sole author of the whole team project.', ['limits', 'results'], ['learning gains', 'students', 'outcome', 'sole', 'effective'], 'Did adaptive learning improve student outcomes?'),
      note('dates', 'The summer program ran **June 23–August 15, 2025**. I presented at **GMiS 2025** in San Diego (**October 2–4, 2025**); my notes do not establish my exact presentation day.', ['dates'], ['when', 'date', 'conference'], 'When did you present adaptive learning?'),
    ],
  },
  debate_coach: {
    aliases: ['debate coach', 'debate', 'sycophancy', '336', 'citation audit'],
    notes: [
      note('overview', 'For **CRA UR2PhD**, our three-student team built **Debate Coach**, an LLM designed to push back on a user’s assumptions constructively instead of being sycophantic. Our big lesson: persuasiveness and factual truth are two separate checks.'),
      note('role', 'I **helped fine-tune** the coaches, tuned conversational tone and reading level, stress-tested edge cases, and helped run rubric scoring, citation checks, and user interviews. This was shared team work, not a solo lead.', ['role'], ['contribution', 'responsibility', 'lead'], 'What did you contribute to Debate Coach?'),
      note('method', 'We compared **baseline, prompted and fine-tuned** coaches. Argument-strength rubrics and user interviews measured whether disagreement felt fair, while citation checks tested whether the evidence actually existed.', ['method'], ['conditions', 'baseline', 'rubric', 'evaluate', 'compare'], 'How did you evaluate Debate Coach?'),
      note('citations', 'An **AI-assisted preliminary audit** flagged all **336 citations** from the fine-tuned coach as fabricated. That was a team audit, **not independent human validation**, and it showed why fluent arguments still need a separate truth check.', ['results', 'quantity'], ['citation', 'fabricated', '336', 'result'], 'What happened with Debate Coach’s citations?'),
      note('team', 'I worked with student teammates **Kiana Nunez and Vincent Pronel**, graduate mentor **Karina Ponze**, and faculty advisor **Dr. Yan Ma**. We presented together at the CRA UR2PhD showcase in New Orleans.', ['team'], ['teammates', 'mentor', 'advisor', 'who'], 'Who worked with you on Debate Coach?'),
      note('dates', 'The CRA UR2PhD research course ran **February 18–April 30, 2026**, and our New Orleans showcase was **April 24, 2026**.', ['dates'], ['when', 'date', 'showcase'], 'When did you present Debate Coach?'),
      note('limits', 'That citation audit was preliminary and AI-assisted, so I do not treat an LLM judge’s preference, smooth tone, or a small pilot as proof that a debate coach is reliable everywhere.', ['limits'], ['reliable', 'proved', 'validation', 'limitations'], 'What were Debate Coach’s limitations?'),
    ],
  },
  hackathon: {
    aliases: ['pocketwatch', 'keanuhackthis 2026', 'student discounts', 'snowflake cortex', 'puppeteer'],
    notes: [
      note('overview', '**PocketWatch** came out of an overnight sprint at **KeanUHackThis 2026**. We paired a Puppeteer scraper, a human deal-approval screen, and a Snowflake Cortex assistant grounded only in verified listings.'),
      note('pipeline', 'Deals moved through **Puppeteer scraping → preliminary queue → human approval → verified, unexpired deals**. The assistant could draw on that approved set when someone asked about a discount. We didn’t measure a production accuracy rate.', ['method', 'tools'], ['pipeline', 'architecture', 'scraper', 'approval', 'grounded'], 'How did PocketWatch keep its answers grounded?'),
      note('role', 'I worked on the scraping and approval flow, the **Snowflake Cortex** assistant, **ElevenLabs** voice input, and favorites. It was a team hackathon prototype, not a solo production app.', ['role'], ['contribution', 'built', 'responsibility'], 'What did you build for PocketWatch?'),
      note('deadline', 'I flew straight in from the New Orleans research showcase, then our third teammate dropped out, leaving two of us for day two. My **4:55 a.m.** commit message was literally "ugh" after fixing double mic starts, and a **5:41 a.m.** serverless port got reverted that morning.', ['method'], ['deadline', 'all nighter', '541', '455', 'bug', 'commit'], 'What happened during the PocketWatch all-nighter?'),
      note('dates', 'We built PocketWatch in an **overnight sprint** at KeanUHackThis on **April 25–26, 2026**. I **competed** that year and later joined the **2027 sponsor outreach team**.', ['dates', 'role'], ['when', 'date', 'organizer', 'organise', 'organize'], 'Were you an organizer of KeanUHackThis 2026?'),
      note('limits', 'PocketWatch stayed a hackathon prototype. My notes do **not** establish a prize, production user count, or guaranteed answer accuracy.', ['limits'], ['won', 'prize', 'users', 'accuracy', 'deployed'], 'What were PocketWatch’s limitations?'),
    ],
  },
  well_internship: {
    aliases: ['summer internship', 'summer intern', 'well internship'],
    actions: npcirActions,
    extraNotes: [
      note('dates', 'My **WELL summer internship** ran **May 18–August 14, 2026**. Coming back in **September 2026** as a research intern was a separate appointment with a totally different focus.', ['dates'], ['when', 'date', 'summer', 'fall'], 'How were your summer and fall internships different?'),
      note('scope', 'Summer split across three hands-on tracks: **nonprofit cyber incident classification (NPCIR)**, a **browser-controlled Arduino/ESP8266 smart-home lab**, and **prepping 30 laptops and teaching STEaM Camp**. Fall shifted to Mobile ACDC design.', ['role'], ['responsibility', 'contribution', 'work'], 'What did your summer internship involve?'),
    ],
    facets: { 0: ['overview'], 1: ['method'], 2: ['method'], 3: ['results', 'quantity'], 4: ['motivation'] },
  },
  steam_camp: {
    aliases: ['steam camp', 'steam teaching', 'port authority', 'caesar cipher', 'high school students'],
    extraNotes: [
      note('preparation', 'Before camp kicked off, I set up and tested **30 classroom laptops** and helped wire up the smart-home lab. I do not claim automated enterprise hardening across all 30 machines.', ['role', 'quantity'], ['laptops', 'prepared', 'equipment'], 'How did you prepare for STEaM Camp?'),
      note('method', 'My favorite exercise was the Caesar cipher: we decoded messages **by hand first** so students saw what code automates, then they wrote secret messages for each other to crack.', ['method'], ['teach', 'lesson', 'approach'], 'How did you teach cryptography at STEaM Camp?'),
      note('dates', 'Camp instruction started **July 6, 2026**. I taught across **July 2026**, though my notes do not lock down one single final teaching date.', ['dates'], ['when', 'date', 'end'], 'When did STEaM Camp begin?'),
    ],
    facets: { 0: ['role', 'results', 'quantity'], 1: ['method'] },
  },
  gmis2026_genz: {
    aliases: ['gen z', 'housing', 'counties', 'rent', 'gmis 2026', 'pao lien wang'],
    extraNotes: [
      note('geography', 'Keeping the geography clean was half the battle: **compound geographic keys** avoided name collisions, **population weights** kept aggregation honest, and **rent-specific nonmissing denominators** stopped missing rent values from quietly turning into zeros.', ['method'], ['geographic', 'keys', 'weights', 'missing', 'aggregation'], 'How did you handle geographic data and missing rents?'),
      note('comparison', 'I caught and fixed a mismatch between **state-average plots** and a **county-level correlation** so the visuals and stats actually referred to the same geographic unit.', ['method', 'results'], ['mismatch', 'state', 'county level', 'corrected'], 'What data problem did you correct in the Gen Z study?'),
      note('role', 'I was the **sole student author**, advised by **Prof. Pao-lien Wang**. I built the MySQL aggregation, PHP/PDO queries, and JavaScript charts for state views and county drill-down.', ['role', 'team'], ['contribution', 'advisor', 'author'], 'What was your role in the Gen Z project?'),
      note('dates', 'My research journal runs **April 30–July 1, 2026**, continuing through **GMiS 2026** in Albuquerque (**September 17–19, 2026**). My exact presentation day is not recorded here.', ['dates'], ['when', 'date', 'journal', 'presented'], 'When did the Gen Z project take place?'),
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
      note('dates', 'The independent study began in **September 2026** (recorded by start month rather than a single day).', ['dates'], ['when', 'date', 'started'], 'When did the verification study begin?'),
    ],
  },
  fall_internship: {
    aliases: ['mobile acdc', 'acdc', 'fall internship', 'research internship', 'rack monitoring', 'solar integration'],
    actions: [...cyberCenterActions, { label: 'C.Y.B.E.R. Talk page', href: CYBER_RADIO_PAGE_URL }],
    notes: [
      note('overview', 'In my **fall 2026 research internship** at the Kean Center for Cybersecurity, I help design solar-power and rack-energy monitoring for **Mobile ACDC**, a portable teaching data center.'),
      note('role', 'Working with a student teammate under **Stanley Mierzwa**, I define requirements for **rack load, battery capacity, and power monitoring**. It is a separate role from my summer WELL internship.', ['role', 'team'], ['responsibility', 'contribution', 'teammate', 'supervisor'], 'What do you work on for Mobile ACDC?'),
      note('method', 'Before sizing solar panels, we have to separate nameplate ratings from actual measured draw, account for **battery capacity and conversion losses**, and pick telemetry interfaces that reflect real rack load.', ['method'], ['how', 'requirements', 'battery', 'load', 'losses'], 'What requirements matter for Mobile ACDC?'),
      note('status', 'Right now the solar and monitoring work is **design work, not a deployed installation**. I do not have measured runtime, energy savings, or completed hardware to claim yet.', ['status', 'limits', 'results'], ['built', 'deployed', 'finished', 'runtime', 'saving', 'result', 'current'], 'Is Mobile ACDC’s solar integration deployed?'),
      note('dates', 'My fall research internship started in **September 2026**, right after my **May–August 2026** WELL summer internship.', ['dates'], ['when', 'date', 'start'], 'When did the fall research internship start?'),
    ],
  },
  projects: {
    aliases: ['projects', 'what have you built', 'what did you build', 'your work', 'github', 'repos', 'repositories'],
    notes: [
      note('overview', 'My main builds right now are **CougarCTF 2027** (Docker/CTFd challenges + CI solver checks), **PocketWatch** (grounded student-discount hackathon app), the **LLM Red-Team Harness**, and this **3D Blender/three.js portfolio**.'),
      note('security', '**CougarCTF** checks whether players can actually solve challenges the intended way; the **LLM Red-Team Harness** tests how local models behave under adversarial prompts and whether judges measure what they think they measure.', ['method'], ['compare', 'security'], 'How does the LLM Red-Team Harness work?'),
      note('team', 'On CougarCTF I work on challenge reasoning and solver checks. For this portfolio, I chose the cabinet layout, wrote the guide’s notes and playtested the interactions. Each project card names its contributors.', ['role'], ['team', 'ownership', 'contribution'], 'What is your role in CougarCTF?'),
      note('github', 'Browse my public code on [GitHub · Vaunty](https://github.com/Vaunty). For a particular project, its card lists the repository when there’s a public link to share.', ['tools'], ['github', 'vaunty', 'code', 'source', 'repo'], 'How can I contact you?'),
    ],
  },
  community: {
    aliases: ['wicys', 'wicys website', 'wicys site', 'women in cybersecurity', 'leadership', 'clubs', 'community', 'secretary'],
    extraNotes: [
      note('role', 'As **Secretary of Kean’s WiCyS chapter**, I coordinate events and outreach. I helped run [PHD4FREE!](https://kean.campuslabs.com/engage/event/12870047) and reach out to universities, companies and speakers. The [chapter roster](https://www.wicyskean.me/eboard) lists our roles. [NextGen Cyber](#/experience/nextgen-cyber) is the club organizing CougarCTF.', ['role', 'status'], ['secretary', 'responsibility', 'outreach', 'ctf'], 'What do you do as WiCyS Secretary?'),
      note('website', '[Vincent Pronel](https://www.pronelweb.tech/) built our [Kean WiCyS website](https://www.wicyskean.me/). I helped test it informally. His [case study](https://www.pronelweb.tech/projects/wicys-kean-website) shows how the board manages events, photos and student resources.', ['tools'], ['chapter website', 'wicys website', 'wicys site', 'chapter site', 'website testing', 'qa', 'vincent built'], 'Who built the WiCyS website?'),
      note('dates', 'I became WiCyS Secretary in **September 2026**, and we ran **PHD4FREE! on October 16, 2026**.', ['dates'], ['when', 'date', 'started'], 'When did you become WiCyS Secretary?'),
    ],
    facets: { 0: ['overview', 'role'], 1: ['results'], 2: ['role'] },
  },
  china: {
    aliases: ['china', 'wenzhou', 'beijing', 'young envoys', 'ceaie', 'work learn exchange'],
    extraNotes: [
      note('program', '**WELL** is Kean’s summer **Work-Earn-Live-Learn** program, while the China trip was the **Wenzhou-Kean Work & Learn** exchange funded through a **Young Envoys Scholarship**.', ['method'], ['well', 'program', 'scholarship', 'difference'], 'How do WELL and the China exchange fit together?'),
      note('role', 'At the **China Education Association for International Exchange (CEAIE)** event in Beijing, I spoke as **1 of 4 student speakers** representing Kean. That was a student address, not a diplomatic post.', ['role'], ['speaker', 'speech', 'representative', 'delegates'], 'What was your role at the Beijing event?'),
      note('dates', 'My Wenzhou and Beijing exchange ran **June 13–22, 2026**.', ['dates'], ['when', 'date', 'days'], 'When did you visit Wenzhou and Beijing?'),
    ],
    facets: { 0: ['overview'], 1: ['role'], 2: ['motivation'] },
  },
  ifwy_seoul: {
    aliases: ['seoul', 'korea', 'ifwy final', 'explorer', 'eunpyeong declaration'],
    extraNotes: [
      note('role', 'I contributed environmental recommendations and co-drafted **Article I’s regional working section** in a **four-person team**. It was collective youth-policy work, not UN-adopted law or a solo paper.', ['role', 'results', 'limits'], ['contribution', 'policy', 'author', 'article'], 'What did you contribute at IFWY in Seoul?'),
      note('dates', 'The Seoul final conference ran **October 26–29, 2025**, following the North America Regional Dialogue at Cornell Tech on **September 2–3, 2025**.', ['dates'], ['when', 'date', 'conference'], 'When were the IFWY dialogues?'),
      note('selection', 'I started as a **Catalyst** at Cornell Tech, then peers elected me one of **25 North American Explorers** for Seoul (I was an **Explorer**, not a Navigator).', ['results', 'quantity'], ['selected', 'elected', 'navigator', '25'], 'How were you selected for Seoul?'),
    ],
    facets: { 0: ['overview'], 1: ['role'], 2: ['limits'] },
  },
  ifwy: {
    aliases: ['ifwy', 'international forum', 'we the youth', 'cornell tech', 'catalyst', 'unrisd', 'extended producer responsibility'],
    extraNotes: [
      note('dates', 'The North America Regional Dialogue took place **September 2–3, 2025** at **Cornell Tech in NYC**, followed by the Seoul final conference **October 26–29, 2025**.', ['dates'], ['when', 'date', 'cornell'], 'When did you take part in IFWY?'),
      note('proposal', '**SelectSolar** was the written proposal (with **97 public upvotes**) that got me into IFWY. It proposed tracking solar-panel health for reuse and recycling, and **was not a built or deployed product**.', ['limits', 'role'], ['selectsolar', 'built', 'proposal', 'pitch'], 'Was SelectSolar ever built?'),
    ],
    facets: { 0: ['overview'], 1: ['dates'], 2: ['method'], 3: ['results'], 4: ['limits', 'team'] },
  },
  contact: {
    aliases: ['contact', 'email', 'reach you', 'linkedin', 'hire', 'hiring', 'recruiter'],
    notes: [
      note('overview', "Best way to reach me is **ngoym@kean.edu**. You can also check my code on GitHub (**Vaunty**) or connect on LinkedIn (**Matthew Ngoy**). I'm actively looking for **Summer 2027** cybersecurity and AI security internships."),
      note('resumes', 'You can read both my one-page **Industry resume** and two-page **Research resume** right here on the site, complete with accessible text and direct PDF downloads.', ['tools'], ['resume', 'cv', 'pdf', 'download'], 'Show me your resumes'),
    ],
  },
  radio: {
    aliases: ['radio', 'wknj', 'c y b e r talk', 'cyber talk', 'cyber talk show', 'cyber radio', 'radio panel', 'broadcast', 'episode 3', 'episode three', 'radio recording'],
    actions: radioActions,
    extraNotes: [
      note('recording', '**Episode Three (November 2, 2026)** is up on **YouTube** (~25 minutes) and featured on Kean University’s **C.Y.B.E.R. Talk Show** page with the rest of the series.', ['status', 'results', 'method'], ['recording', 'youtube', 'video', 'watch', 'listen', 'episode', 'episode 3', 'episode three', 'link'], 'Where can I watch the C.Y.B.E.R. Talk recording?'),
      note('role', 'My segments covered **fake toll texts**, **finding a path in cybersecurity**, **public Wi-Fi**, and my own **password-reuse mistake**. Stories from Paris, Sherwin, and Farbah stay credited to them.', ['role'], ['segments', 'topics', 'contribution'], 'What did you discuss on the radio?'),
      note('dates', 'My **Kean C.Y.B.E.R. Talk** episode aired **Episode Three on November 2, 2026** on **WKNJ 90.3 FM**. C.Y.B.E.R. stands for **Connecting Your Brain to Everyday Risks**.', ['dates'], ['when', 'date', 'stands for'], 'When was your radio appearance?'),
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
      note('overview', 'On the radio panel, **Sherwin** talked about keeping tech stress from bleeding into personal time by leaning into unrelated hobbies. Those were **his examples**, not a list of mine.'),
      note('activity', 'If you want to see what I actually do off the clock, open **Off duty** for my **THE FINALS** career highlights and curated **Spotify** playlists.', ['method'], ['your hobbies', 'matthew', 'games', 'music'], 'What is on your Off duty page?'),
    ],
  },
};

const additions = [
  {
    id: 'fitz', section: 'projects', tag: 'TryOn Fitz · CPS 4301', title: 'Designing a virtual fitting room',
    aliases: ['TryOn Fitz', 'TryOn', 'Fitz', 'virtual try-on', 'virtual fitting room', 'SWE class', 'SWE project', 'CPS 4301', 'CPS4301', 'software engineering class', 'software engineering course', 'software engineering project'],
    notes: [
      note('overview', 'For our fall 2026 Software Engineering class at Kean, Team 8 worked with clothing-brand owner McCoy Aryee on **TryOn Fitz**. Our Sprint 1 prototype lets a shopper browse the catalog and preview a garment on a mannequin. We reviewed what that experience would be like for someone shopping on an older phone.', ['overview'], [], 'What is TryOn Fitz?'),
      note('role', 'I was primarily responsible for the **user stories and use-case diagram**. For each user story, I spelled out what had to be true before the action and what should be true afterward. I also created **Riley**, an AI-assisted fictional shopper our team used to review the guest try-on flow.', ['role'], ['your part', 'personally', 'own contribution', 'responsible', 'user stories', 'use case diagram'], 'What was your part in TryOn Fitz?'),
      note('team', 'I worked with **Maryam Ahmed, Isagani Inofinado, Caleb Campbell and Michael Sarfo** on Kean’s CPS 4301 Team 8. Our client was **McCoy Aryee**, the owner of issuederror. I focused on describing the shopper and brand-owner actions in the requirements.', ['team'], ['who else', 'teammates', 'client', 'team members', 'who worked'], 'Who worked on TryOn Fitz?'),
      note('walkthrough', 'In our [October 30, 2026 walkthrough](#/timeline/fitz-virtual-try-on), we reviewed the design as **Riley**, a guest on an older phone who wanted to preview a shirt without sharing a body photo. A fit label could sound personal even though the preview used a stock mannequin. We recommended explaining that limitation and making the photo-free path clearer.', ['method', 'results', 'limits', 'dates'], ['walkthrough', 'find', 'found', 'persona', 'riley', 'fit label'], 'What did the TryOn Fitz team find in the walkthrough?'),
      note('status', 'Our team deployed the [Sprint 1 fitting room](https://tryon-fitz-sprint1.onrender.com/) on November 5, 2026. You can browse the catalog or explore the [prototype source](https://github.com/sarfooo/TryOn-Fitz). We demonstrated the shopper flow for class. I don’t have evidence of a commercial release or measured shopper outcomes.', ['status', 'tools'], ['launch', 'launched', 'ship', 'shipped', 'deployed', 'finished', 'production', 'live', 'demo', 'try it', 'source', 'public release'], 'Did TryOn Fitz launch?'),
      note('planning', 'Our October 8 backlog broke the project into **18 user stories** across four areas: browsing clothes, creating a mannequin, trying on garments, and tools for the brand owner. We estimated **86 planning points** across the backlog and selected **28** for Sprint 1.', ['quantity'], ['how many', 'backlog', 'story points', 'planning'], 'How did you plan the TryOn Fitz backlog?'),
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
      note('overview', 'I’m co-developing **CougarCTF 2027**, a [NextGen Cyber](#/experience/nextgen-cyber) event, with two teammates, AJ Bayate and Marvin Ayala. Our challenges run in Docker. We use reference solvers and CI checks to test them, and host CTFd behind Cloudflare Tunnel on a **$0 hosting plan**.'),
      note('team', '[NextGen Cyber](#/experience/nextgen-cyber) organizes CougarCTF, and club members help run the event. I’m Matthew Ngoy (@Vaunty). My two teammates in the repository are AJ Bayate (@abayate) and Marvin Ayala (@itsnotmarvin). I work on challenge reasoning, reference-solver checks and player-view review. The 200-challenge board is our shared target.', ['team'], ['contributors', 'organizes', 'organizer', 'teammates'], 'Who organizes and contributes to CougarCTF?'),
      note('role', 'I work on challenge reasoning (including a **9-challenge Misc set**), reference-solver checks, and **player-view review**. The **200-challenge board** is our shared team target, not a claim that I wrote 200 solo.', ['role', 'quantity'], ['contribution', '200', 'how many', 'authored', 'team', 'misc', '9'], 'What is your role in CougarCTF?'),
      note('method', 'Good CTF challenges should force the intended reasoning. I walk through stage dependencies and alternative solve paths to block shortcuts that skip the crypto, forensics, or execution-state puzzle.', ['method'], ['design', 'reasoning', 'shortcut', 'dependencies'], 'How do you review a CTF challenge?'),
      note('ci', 'I tightened **GitHub Actions CI** so an incomplete reference-solver run fails the PR. Building a container is not enough; the solver has to actually pull the flag along the intended path.', ['method', 'results'], ['automated', 'checks', 'ci', 'solver', 'github actions', 'cloudflare'], 'How does CougarCTF use automated checks?'),
      note('review', 'Doing a player-view audit caught an **unintended flag leak and 10 hint/text issues** before release. Testing strictly from what a contestant sees catches blind spots authors miss.', ['results'], ['leak', 'hint', '10', 'fixed', 'player'], 'What did player-view review catch?'),
      note('dates', 'CougarCTF work started in **September 2026** for the **2027** event. It is still in active development, not a finished competition.', ['dates', 'limits', 'status'], ['when', 'date', 'finished', 'ai proof'], 'When did you start working on CougarCTF?'),
    ],
  },
  {
    id: 'llm_harness', section: 'projects', tag: 'LLM Red-Team Harness', title: 'Testing the model and the measurement',
    aliases: ['llm red team harness', 'red team harness', 'harness', 'canary', 'output filter', 'jailbreak tests', 'prompt injection', 'red teaming'],
    notes: [
      note('overview', 'My **LLM Red-Team Harness** tests how models respond to competing instructions. It saves prompts, responses, verdicts and run metadata in **JSONL and SQLite** so I can compare how different judges scored the same answer.'),
      note('scope', 'I developed the harness with **AI assistance**. In June 2026 I tested **28 probes on 2 local models** and compared exact-canary checks against model-based rubric judges. The probes mapped to OWASP LLM Top 10 and MITRE ATLAS.', ['quantity', 'dates', 'role'], ['28', '2', 'how many', 'when', 'models', 'probes', 'owasp', 'atlas'], 'What did the harness test?'),
      note('method', 'A **canary check** hunts for a specific secret string, while a **rubric judge** grades the response against criteria. Logging both side by side surfaces where deterministic checks and LLM judges disagree.', ['method'], ['canary', 'judge', 'rubric', 'how'], 'How do canary checks differ from model judges?'),
      note('finding', 'When I questioned unusually good defense numbers, re-analysis separated **raw model instruction-following** from **safety added by an output filter**. If a filter scrubs a leak before the judge sees it, that does not prove the model refused.', ['results', 'method'], ['filter', 'redaction', 'leak', 'finding', 'result'], 'What was wrong with the harness’s defense comparison?'),
      note('limits', 'These runs do not yield a universal defense-effectiveness percentage. Post-filtering, raw model compliance, and judge agreement are **different measurements** and need to be reported separately.', ['limits'], ['accuracy', 'success rate', 'percent', 'effective', 'limitations'], 'What can’t the harness results tell you?'),
      note('difference', 'The harness tests **model behavior and evaluation judges**. The **HadAgent study** examines what an inference verifier can actually prove about claimed execution. They are separate projects with separate repositories.', ['method'], ['difference', 'hadagent', 'same'], 'How is the harness different from HadAgent?'),
    ],
  },
  {
    id: 'inference_survey', section: 'research', tag: 'Verifiable LLM inference', title: 'Comparing ways to verify inference',
    aliases: ['literature survey', 'survey', 'sok', 'verifiable llm inference', 'proof of inference', 'zero knowledge', 'trusted hardware'],
    notes: [
      note('overview', 'I am working on an **unfinished literature survey** with **Dr. Boyang Li** comparing ways to verify LLM execution. It is a separate project from my experimental HadAgent study.'),
      note('method', 'The survey groups approaches like **trusted hardware (TEEs)**, **zero-knowledge proofs (zkML)**, and **interactive verification**, comparing what each guarantees and what trust assumptions it hides.', ['method'], ['approaches', 'compare', 'trust', 'how', 'tee', 'zkml'], 'What approaches does the inference survey compare?'),
      note('role', 'I organize the taxonomy and research questions with **AI assistance for source inspection, synthesis, and drafting**. It is a work in progress, not a completed systematic review.', ['role', 'limits'], ['contribution', 'ai', 'systematic'], 'What is your role in the literature survey?'),
      note('status', 'The survey is **unfinished and unsubmitted**. Having a draft or target venue is not a publication, acceptance, or faculty endorsement.', ['status', 'results', 'limits'], ['published', 'submitted', 'accepted', 'finished', 'current', 'latest'], 'Is the literature survey published?'),
      note('difference', 'The survey compares methods across the literature; the **HadAgent independent study** runs local tests against one copied verifier prototype. I keep those two lines of work cleanly separated.', ['method'], ['difference', 'hadagent', 'same'], 'How are the survey and HadAgent study different?'),
    ],
  },
  {
    id: 'npcir', section: 'security', tag: 'Nonprofit incident research', title: 'Classifying incidents from public evidence',
    aliases: ['npcir', 'nonprofit', 'non profit', 'incident repository', 'osint'],
    actions: npcirActions,
    notes: [
      note('overview', 'During my summer internship, I investigated cyberattacks on nonprofits for the **Non-Profit Cyber Incident Repository (NPCIR)** using **open-source intelligence (OSINT)**.'),
      note('method', 'I classified public incident reports by **confidentiality, integrity and availability (CIA)** impact, **CISA sector**, and **TAG Cyber** categories, separating confirmed facts from rumor.', ['method', 'role'], ['classify', 'categories', 'taxonomy', 'cia', 'cisa', 'tag cyber'], 'How did you classify nonprofit cyber incidents?'),
      note('limits', 'The repository’s overall size is **not my personal incident count**. Since I do not have a verified individual count on hand, I do not claim one.', ['quantity', 'limits'], ['how many', '400', 'count', 'incidents'], 'How many incidents did you personally investigate?'),
      note('context', 'That work was part of my **May–August 2026 WELL internship** at the Kean Center for Cybersecurity under **Stanley Mierzwa**, before shifting to Mobile ACDC design in the fall.', ['dates', 'team'], ['when', 'supervisor', 'fall'], 'When did you work on NPCIR?'),
    ],
  },
  {
    id: 'iot_lab', section: 'security', tag: 'Smart-home IoT lab', title: 'From browser input to hardware behavior',
    aliases: ['iot', 'smart home', 'arduino', 'esp8266', 'keypad', 'hardware lab'],
    notes: [
      note('overview', 'During my summer cybersecurity internship, I wired together **browser requests**, **ESP8266 Wi-Fi**, and **Arduino MEGA input/output** for a smart-home teaching lab.'),
      note('method', 'The build traced a click in a web interface all the way through Wi-Fi communication to physical sensors and actuators on the Arduino MEGA.', ['method', 'role', 'tools'], ['how', 'stack', 'browser', 'integration'], 'How did the smart-home lab work?'),
      note('debugging', 'Before camp started, one keypad only registered its **right-side keys**. I verified the software path worked, logged the exact hardware failure, and kept prep moving without pretending I rewired it live in class.', ['results', 'limits'], ['keypad', 'bug', 'fixed', 'wiring', 'debug'], 'What happened with the IoT lab’s keypad?'),
      note('dates', 'That was **summer 2026 internship work** leading up to July’s STEaM Camp, separate from Mobile ACDC.', ['dates', 'limits'], ['when', 'date', 'android', 'mobile acdc'], 'When did you build the IoT lab?'),
    ],
  },
  {
    id: 'well_program', section: 'experience', tag: 'WELL Program', title: 'Work, career development and exchange',
    aliases: ['well program', 'work earn live learn', 'mgs 4090', 'career management', 'american dream mall', 'financial literacy workshop', 'networking night'],
    notes: [
      note('overview', '**WELL** stands for **Work-Earn-Live-Learn**. My summer 2026 cohort combined my Kean cybersecurity internship, career prep, and the Wenzhou-Kean exchange in China.'),
      note('sessions', 'I highlighted four activities in my WELL closing presentation: a financial literacy workshop, a field trip to **American Dream Mall**, an employer panel, and a networking night with **Kean alumni**. The [WELL timeline entry](#/timeline/well-program) has the summer schedule.', ['role'], ['events', 'activities', 'field trip', 'mall', 'panel', 'financial literacy', 'networking night', 'alumni'], 'Which events were part of WELL?'),
      note('course', 'The career course was **MGS 4090** with **Rita Papaleo Ruiz and John C. Raue**, focusing on resumes, interviewing, networking, and explaining technical work clearly.', ['method', 'team'], ['course', 'rita', 'raue', 'career'], 'What did the WELL career course cover?'),
      note('reflection', 'My biggest takeaway from the course was one line I wrote in my final reflection: **“ability gets you considered, but positioning gets you chosen.”** Doing solid technical work only goes half the distance if you cannot explain why it matters.', ['motivation', 'results'], ['learned', 'takeaway', 'reflection'], 'What did you take away from WELL?'),
      note('dates', 'The WELL summer work period ran **May 18–August 14, 2026**, with the **June 13–22** Wenzhou and Beijing exchange in the middle.', ['dates'], ['when', 'date', 'duration'], 'When was the WELL Program?'),
    ],
  },
  {
    id: 'phd4free', section: 'experience', tag: 'PHD4FREE!', title: 'Turning a conference connection into a campus event',
    aliases: ['phd4free', 'phd 4 free', 'demetrius', 'funding pathways'],
    notes: [
      note('overview', 'I coordinated **PHD4FREE!** through **Kean WiCyS** and co-presented research and graduate-funding pathways with **Demetrius Hernandez** to **15 attendees**.'),
      note('connection', 'I met Demetrius, a **Notre Dame PhD student**, at a lunch table during the CRA UR2PhD showcase in New Orleans. Six months later he came to talk with students at Kean.', ['motivation'], ['connection', 'new orleans', 'met', 'started'], 'How did New Orleans lead to PHD4FREE!?'),
      note('role', 'My role was **speaker coordination, planning, and co-presenting**. I do not claim sole authorship of every slide or an unverified moderator role.', ['role'], ['contribution', 'moderator', 'organize'], 'What did you do for PHD4FREE!?'),
      note('dates', '**PHD4FREE! took place October 16, 2026**, with **15 attendees**.', ['dates', 'results', 'quantity'], ['when', 'date', 'how many', 'attendees'], 'When was PHD4FREE! and how many people attended?'),
    ],
  },
  {
    id: 'honors', section: 'experience', tag: 'Honors & fellowships', title: 'Scholarships, awards & honors',
    aliases: ['honors', 'awards', 'scholarships', 'fellowships', 'cahsi', 'cahsi finalist', 'cahsi scholar', 'dean list', 'deans list'],
    notes: [
      note('overview', 'My honors include **2x NSF IUSE Scholar (2025, 2026)**, **CAHSI Scholar Finalist (1 of 50) & Travel Scholar**, **CRA UR2PhD**, **Dean’s List**, **Upsilon Pi Epsilon**, **Young Envoys Scholarship Fellow**, and **IFWY Explorer (1 of 25)**.'),
      note('cahsi', 'I was named a **CAHSI Scholar Finalist (1 of 50)** and attended **GMiS 2026** in Albuquerque as a **CAHSI Travel Scholar**, where I presented my Gen Z housing study as sole student author.', ['results', 'quantity'], ['cahsi', 'travel scholar', 'finalist', '50', 'albuquerque'], 'Tell me about the Gen Z study'),
      note('global', 'My two international fellowships were **IFWY Explorer** in Seoul (peer-elected 1 of 25 North American delegates) and the **Young Envoys Scholarship** in Wenzhou and Beijing (1 of 4 student speakers at CEAIE).', ['results'], ['global', 'international', 'seoul', 'china', 'beijing'], 'What did you do in Seoul?'),
    ],
  },
  {
    id: 'upe', section: 'experience', tag: 'Upsilon Pi Epsilon', title: 'Computing honor-society membership',
    aliases: ['upe', 'upsilon pi epsilon', 'honor society'],
    notes: [
      note('overview', 'I was inducted into **Upsilon Pi Epsilon (UPE)**, the international computing honor society, through **Kean’s chapter in spring 2026**.'),
      note('role', 'My UPE role is **member**, not president or an officer. I serve as [WiCyS secretary](#/experience/wicys-secretary) and as one of two [NextGen Cyber vice presidents](#/experience/nextgen-cyber).', ['role', 'limits'], ['president', 'officer', 'leadership'], 'What is your role in Upsilon Pi Epsilon?'),
      note('dates', 'My certificate lists **spring 2026**. My notes do not establish an exact induction day, so I keep it at the season level.', ['dates'], ['when', 'date', 'exact'], 'When were you inducted into UPE?'),
    ],
  },
  {
    id: 'selectsolar', section: 'experience', tag: 'SelectSolar', title: 'A proposal for the next life of a solar panel',
    aliases: ['selectsolar', 'select solar', 'retired solar panels', 'panel reuse'],
    notes: [
      note('overview', 'I proposed **SelectSolar** as my written entry to IFWY. The idea was to track retired solar panels’ condition so schools and nonprofits could decide which to reuse and which to recycle. It earned **97 public upvotes** and remained a proposal.', ['overview', 'role'], ['my role', 'what did', 'proposed']),
      note('method', 'The proposal paired panel-condition tracking with **stakeholder interviews** and a **pilot comparing predicted vs. actual panel output** before scaling.', ['method'], ['how', 'pilot', 'validation', 'condition'], 'How would SelectSolar have been validated?'),
      note('limits', 'SelectSolar **remained a proposal**. I do not claim a shipped product, completed pilot, or live degradation model.', ['limits', 'status', 'results'], ['built', 'implemented', 'deployed', 'finished', 'results'], 'Was SelectSolar ever built?'),
      note('policy', 'Alongside the SelectSolar proposal, I recommended **extended producer responsibility** at the IFWY regional dialogue: manufacturers should remain accountable through a panel’s end of life. [The Cornell Tech entry covers both](#/timeline/ifwy-cornell).', ['method'], ['policy', 'producer', 'epr'], 'What policy did you recommend at IFWY?'),
    ],
  },
  {
    id: 'portfolio', section: 'projects', tag: 'This portfolio', title: 'A 3D way into the work',
    aliases: ['portfolio', 'website', 'this site', 'the site', 'your site', 'frog', 'mascot', 'blender', 'three js', 'vending machine', 'yoo hoo', 'yoohoo'],
    notes: [
      note('cabinet', 'The first mint cabinet gave most of its door to eight oversized buttons. I moved the keys beside the shelves to make the drinks visible, then used two compact columns on the red cabinet. You can enlarge [the three Blender builds on the project card](#/projects/interactive-3d-portfolio).', ['design'], ['cabinet design', 'machine design', 'design change', 'prototype', 'redesign', 'cabinet versions'], 'How did the vending machine design change?'),
      note('overview', 'This portfolio uses **Blender and three.js** for the vending machine and frog. Pick a drink to open a section, or ask the frog about my work. The guide matches your question to my written notes.'),
      note('authorship', 'The build was **AI-assisted**. I set the design direction, supplied the content and references, and playtested the interactions.', ['role'], ['ai assistance', 'ai assisted', 'vibe coded'], 'How did the vending machine design change?'),
      note('mascot', 'The green frog in red visor glasses sipping a Yoo-hoo is my mascot. I wanted a portfolio that feels fun and personal instead of another copy-paste dark-mode template.', ['motivation'], ['why frog', 'frog', 'mascot', 'yoo hoo', 'yoohoo', 'glasses', 'visor', 'vending machine'], 'How does the portfolio guide work?'),
      note('interaction', 'Tap his drink for a sip. Choose a drink on the vending machine to see the frog press the key and open its section. Type a question below the frog or use **Back to vending machine** to choose again.', ['method'], ['navigate', 'how', 'selection', 'back', 'sip'], 'How do I explore this portfolio?'),
      note('phone-navigation', 'Tap **Choose a drink** to bring the cabinet keys closer. Pick a section and tap **Focused Question** to hear about that part of my work. **Random Question** picks from across the portfolio. Use **Back to vending machine** to choose another drink.', ['method'], ['navigate on mobile'], 'How do I get around on my phone?'),
      note('guide', 'This guide matches your questions locally against **written, reviewed notes**. It is **not a live language model** and makes zero web calls, so if something is outside my notes it tells you straight up instead of hallucinating.', ['method', 'limits'], ['chatbot', 'ai', 'notes', 'live', 'answers'], 'Is this a real AI chatbot?'),
      note('accessibility', 'All reading sections use native HTML text and buttons, both resumes include **accessible text and PDF downloads**, and motion tones down automatically for reduced-motion settings.', ['method'], ['accessibility', 'keyboard', 'reduced motion', 'mobile'], 'Can I use the portfolio without the 3D scene?'),
    ],
  },
  {
    id: 'guide', section: 'projects', tag: 'Portfolio guide', title: 'Written notes, useful follow-ups',
    aliases: ['chatbot', 'chat bot', 'fake chatbot', 'portfolio guide', 'written notes', 'what can i ask', 'what to ask'],
    notes: [
      note('overview', 'You can ask about **any project, my role, tech stack, dates, internships, research, or limits**. Try something like "What did you contribute to Debate Coach?" or "Why should we hire you?"'),
      note('how', 'Answers are matched locally against Matthew’s reviewed notes with typo tolerance and topic follow-ups. There is **no remote AI request**, so replies are instant and stay grounded in real facts.', ['method'], ['how', 'latency', 'offline', 'live ai', 'real ai'], 'How does the portfolio guide work?'),
      note('followup', 'After any reply, click a suggested question or type **"Tell me more"** (or short follow-ups like **"who?"**, **"when?"**, **"tools?"**) to keep digging into that topic without repeating notes.', ['method'], ['followup', 'more', 'continue'], 'What does Tell me more do?'),
      note('limits', 'I cannot browse the web, check live private accounts, or invent missing dates and counts. **Unknown facts stay unknown**, and you can always email **ngoym@kean.edu** for anything beyond these notes.', ['limits'], ['unknown', 'private', 'accurate', 'limits'], 'What can’t the guide answer?'),
    ],
  },
  {
    id: 'hobbies', section: 'activity', tag: 'Off duty', title: 'Games and music outside the workday',
    aliases: ['hobbies', 'off duty', 'games', 'gaming', 'music', 'spotify', 'the finals', 'finals', 'playlists', 'fun'],
    notes: [
      note('overview', 'Off the clock, I play **THE FINALS** and curate **Spotify** playlists. The **Off duty** page shows my consolidated THE FINALS career highlights and the playlists.'),
      note('freshness', 'Game stats and playlists change over time. The Off duty cards pull the latest available snapshots, so this written guide does **not** claim a current rank, live song, or exact playtime.', ['status', 'limits', 'quantity'], ['rank', 'playing', 'current', 'hours', 'stats', 'song', 'kd', 'kills'], 'What are your current game stats?'),
      note('streaming', 'I haven’t listed a Twitch channel or a streaming schedule. The [Off duty page](#/activity) has my THE FINALS career highlights and the Spotify playlists I curate.', ['limits'], ['stream gameplay', 'twitch channel'], 'Do you stream your games?'),
      note('loadout', 'I play **THE FINALS**. My preferred class, weapon, and loadout aren’t in my notes. You can check my career highlights on the [Off duty page](#/activity).', ['limits'], ['favorite loadout', 'favorite class'], 'What is your favorite loadout in THE FINALS?'),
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
  portfolio: { mascot: 'Why a frog mascot?' },
  projects: { security: 'How do your security projects differ?', team: 'How does ownership vary across your projects?', github: 'Where can I find your public code?' },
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
    body: 'At Kean, I help students debug their programs as a [Code Samurai peer mentor](#/experience/code-samurai-paid-peer-mentor). As [WiCyS secretary](#/experience/wicys-secretary), I coordinate events and outreach. I’m also one of two [NextGen Cyber vice presidents](#/experience/nextgen-cyber). NextGen organizes CougarCTF, and I help build its challenges.',
  },
  research: {
    title: 'Research across AI and data', ids: ['research_verification', 'inference_survey', 'debate_coach', 'iuse2025', 'gmis2026_genz'],
    body: 'My research covers [HadAgent verification](#/research/hadagent-verification-study), a separate [inference survey](#/research/verifiable-llm-inference-survey), [Debate Coach](#/research/debate-coach), adaptive learning, and Gen Z housing. Ask about my role, methods, results, or what each study cannot establish.',
  },
  timeline: {
    title: 'My path through the work', ids: ['pycon', 'iuse2025', 'debate_coach', 'fall_internship'],
    body: 'In my first semester at Kean in **2023**, I wrote about [AI art and artists’ rights](#/timeline/ai-art-essay) and [programmed a Magic 8 Ball](#/timeline/magic-eight-ball). I went to PyCon in **2024** and worked on adaptive learning and IFWY in **2025**. My **2026** timeline includes Debate Coach, PocketWatch and two security internships. [Browse the milestones](#/timeline).',
  },
  availability: {
    title: 'The kind of work I’m looking for', ids: ['contact', 'skills'],
    body: 'I’m looking for a **Summer 2027 cybersecurity or AI security internship**. I bring hands-on security testing, AI evaluation, data work, and peer mentoring. My notes don’t give an exact start date or weekly availability; email **ngoym@kean.edu** to discuss a role. My [industry resume](#/industry) has the overview.',
  },
  current: {
    title: 'What I’m working on', ids: ['fall_internship', 'cougarctf', 'research_verification', 'inference_survey'],
    body: 'My latest portfolio notes cover [Mobile ACDC](#/security/mobile-acdc) design, [CougarCTF 2027](#/projects/cougarctf-2027), HadAgent verification, my separate inference survey, Code Samurai mentoring, and WiCyS outreach. These are written updates, not a live work-status feed.',
  },
  internships: {
    title: 'Two roles at Kean’s Center for Cybersecurity', ids: ['well_internship', 'fall_internship'],
    body: 'In **summer 2026**, I investigated nonprofit cyber incidents, built a smart-home lab, and taught at STEaM Camp. In **fall 2026**, I returned for Mobile ACDC solar-power and rack-monitoring design. Open the [summer internship](#/security/summer-cybersecurity-internship) or [Mobile ACDC](#/security/mobile-acdc).',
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
        return { ...n, intents: search.intents || n.intents,
          keywords: [...new Set([...(n.keywords || []), ...(search.keywords || []), ...(topic.id === 'skills' ? GUIDE_SKILLS[n.id] || [] : [])])],
          question: noteQuestions[topic.id]?.[n.id] || n.question, body: canonicalCopy(body) };
      });
    const aliases = [...new Set([...(update.aliases || topic.aliases || []), ...(extraAliases[topic.id] || []), ...(searchAliases[topic.id] || [])])];
    return { ...topic, ...update, tag: tags[topic.id] || update.tag || topic.tag, section: update.section || topic.section || sections[topic.id] || 'security',
      aliases, keywords: update.keywords || topic.keywords || aliases, notes, facts: notes.map(n => n.body),
      next: topic.next || 'ask me about another project' };
  };
  const known = new Set(baseTopics.map(t => t.id));
  return [...baseTopics.map(merge), ...additions.filter(t => !known.has(t.id)).map(merge)];
}
