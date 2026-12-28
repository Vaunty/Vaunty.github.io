// Content and date audit: test-results/CONTENT_CANON_AUDIT_2026-11-12.md.
import { enrichGuideTopics } from './guide-notes.js';
// Timeline ranges use documented precision; conference schedules are labeled separately from attendance.
export const BUBBLE_INDEX = {
  "about": [
    {
      "tag": "About me",
      "title": "Hey, I’m Matthew",
      "body": "I’m **Matthew Ngoy**, a computer science student (Cybersecurity Option) at **Kean University**. I started in fall 2023 and expect to graduate in **May 2027**.",
      "footer": "Ask what I’m working on now."
    },
    {
      "tag": "Projects",
      "title": "A challenge board, reviewed like a player",
      "body": "AJ Bayate, Marvin Ayala and I are co-developing [CougarCTF 2027](#/projects/cougarctf-2027) for [NextGen Cyber](#/experience/nextgen-cyber). Reviewing the board as a player exposed one flag and **10 issues** in hints or challenge text.",
      "footer": "Then see [PocketWatch](#/projects/pocketwatch), our overnight hackathon build."
    },
    {
      "tag": "Research · Verifying AI",
      "title": "Did the AI actually run?",
      "body": "With **Dr. Boyang Li**, I’m using my [HadAgent study](#/research/hadagent-verification-study) to ask what a verifier can actually establish about a claimed model run.",
      "footer": "Ask what the verifier cannot establish."
    },
    {
      "tag": "Wenzhou & Beijing · June 2026",
      "title": "Ten days in Wenzhou and Beijing",
      "body": "The [Young Envoys Scholarship](#/experience/young-envoys-scholarship) funded my place in Wenzhou-Kean University’s Work & Learn exchange from June 13–22, 2026. In Beijing, I was one of four student speakers representing Kean before international delegates.",
      "footer": "Ask what I spoke about in Beijing."
    },
    {
      "tag": "IFWY Final Conference · Seoul",
      "title": "Four days in Seoul",
      "body": "After the fully funded Cornell Tech dialogue, my peers elected me one of **25 North American Explorers** for IFWY’s final conference in **Seoul, October 26–29, 2025**. There, I co-drafted part of the forum’s regional working section with a four-person team.",
      "footer": "Ask what I contributed in Seoul."
    },
    {
      "tag": "CRA UR2PhD · Debate Coach",
      "title": "Persuasive is not the same as reliable",
      "body": "For **CRA UR2PhD** in February–April 2026, I helped fine-tune [Debate Coach](#/research/debate-coach) with two teammates. We tested whether it could challenge a user’s premise without losing sight of tone, fairness or factual support.",
      "footer": "Ask how we checked arguments and citations."
    },
    {
      "tag": "PyCon US 2024",
      "title": "PyCon 2024 was a lot of firsts",
      "body": "[PyCon US 2024](#/projects/open-source-contributions) in Pittsburgh (May 2024, my freshman year) was my first tech conference and the first time I ever traveled alone.",
      "footer": "Ask what happened to my three pull requests."
    },
    {
      "tag": "Community",
      "title": "Clubs and giving back",
      "body": "I’m secretary of Kean’s [WiCyS](#/experience/wicys-secretary) (Women in CyberSecurity) chapter. I coordinated and co-presented [PHD4FREE!](#/timeline/phd4free-2026) with Demetrius Hernandez for **15 attendees**, covering research paths and graduate funding.",
      "footer": "Ask how a New Orleans lunch table led to the event."
    }
  ],
  "tabs": {
    "timeline": [
      {
        "tag": "The timeline",
        "title": "Milestones, newest first",
        "body": "The timeline puts my projects, research, teaching and travel in order. It includes my first conference in **Pittsburgh** and later work in **Seoul**, **China** and **Albuquerque**. Use the filters to follow one thread at a time.",
        "footer": "Ask about a place, year or kind of work."
      },
      {
        "tag": "Connecting the dots",
        "title": "The thread through all of it",
        "body": "A professor’s recommendation, a classmate’s invitation and a lunch table in **New Orleans** opened several of these doors.",
        "footer": "Ask me how New Orleans led to PHD4FREE!"
      }
    ],
    "projects": [
      {
        "tag": "Projects",
        "title": "Built under real deadlines",
        "body": "[PocketWatch](#/projects/pocketwatch) started in an all-nighter after I flew back from New Orleans. I’m now co-building [CougarCTF 2027](#/projects/cougarctf-2027).",
        "footer": "Ask me about the 5:41 AM commit."
      },
      {
        "tag": "Behind the scenes",
        "title": "A portfolio you can play with",
        "body": "The frog and drinks are **Blender** models rendered with **three.js**. Pick a drink to open a section, or ask the frog about my work. Its answers come from my written notes.",
        "footer": "Ask how this portfolio works."
      }
    ],
    "research": [
      {
        "tag": "Research",
        "title": "Research questions I’ve tested",
        "body": "My AI work asks how to challenge an argument fairly in [Debate Coach](#/research/debate-coach) and what a verifier can establish in [HadAgent](#/research/hadagent-verification-study). A separate Gen Z study compared age concentration with rent across **3,114 counties**.",
        "footer": "Ask me to compare any two projects."
      },
      {
        "tag": "Posters & talks",
        "title": "Where I’ve presented",
        "body": "I presented our adaptive-learning study at **GMiS 2025** as first author, Debate Coach at the **CRA UR2PhD** showcase in New Orleans, and my Gen Z study at **GMiS 2026** in Albuquerque as sole student author.",
        "footer": "Ask what the Gen Z chart actually showed."
      }
    ],
    "security": [
      {
        "tag": "Security",
        "title": "From Minecraft to the Center",
        "body": "Watching Minecraft servers get knocked offline first made me curious about security. At the **Kean University Center for Cybersecurity**, I later investigated nonprofit incidents and now support [Mobile ACDC](#/security/mobile-acdc) solar-power and rack-monitoring design.",
        "footer": "Ask me about the smart-home lab."
      },
      {
        "tag": "Public tips",
        "title": "What I told radio listeners",
        "body": "Don’t reply **STOP** to scam texts, check which Wi-Fi you’re joining, and use a **password manager** instead of reusing passwords.",
        "footer": "Ask what password reuse taught me."
      }
    ],
    "experience": [
      {
        "tag": "Leadership",
        "title": "Paying it forward",
        "body": "I mentor students through [Code Samurai](#/experience/code-samurai-paid-peer-mentor), serve as [WiCyS](#/experience/wicys-secretary) secretary and helped organize PHD4FREE!, a campus event about research and PhD funding.",
        "footer": "Ask me how Code Samurai started."
      },
      {
        "tag": "Global",
        "title": "Seoul and Beijing",
        "body": "[IFWY](#/experience/ifwy-explorer-seoul) peers elected me as a North American Explorer for Seoul. The [Young Envoys Scholarship](#/experience/young-envoys-scholarship) later funded my exchange in Wenzhou and Beijing.",
        "footer": "Ask what I contributed on either trip."
      }
    ]
  }
};

export const CHIPS = [
  {
    "label": "Start here",
    "q": "Which project ties AI and security together?"
  },
  {
    "label": "Current work",
    "q": "What are you working on now?"
  },
  {
    "label": "Projects",
    "q": "What have you built?"
  },
  {
    "label": "Research",
    "q": "Tell me about your research"
  },
  {
    "label": "Resumes",
    "q": "Show me your resumes"
  },
  {
    "label": "Seoul",
    "q": "What did you do in Seoul?"
  }
];

export const PROFILE = {
  "name": "Matthew Ngoy",
  "school": "Kean University (Union, NJ)",
  "degree": "B.S. Computer Science (Cybersecurity Option)",
  "graduation": "May 2027",
  "email": "ngoym@kean.edu",
  "github": "https://github.com/Vaunty",
  "linkedin": "https://www.linkedin.com/in/matthewngoy/"
};

export const TABS = {
  "timeline": {
    "title": "My journey, 2023–present",
    "isTimeline": true
  },
  "projects": {
    "title": "Projects, hackathons & open source",
    "cards": [
      {
        "id": "cougarctf-2027",
        "title": "CougarCTF 2027",
        "link": "https://cougarctf.tech/",
        "linkLabel": "Visit the CougarCTF site",
        "links": [{ "label": "Meet the NextGen Cyber officers and contributors", "href": "#/experience/nextgen-cyber" }],
        "meta": "Co-developer · Sep. 2026–present",
        "desc": "AJ Bayate, Marvin Ayala and I are building a 200-challenge board for NextGen Cyber’s CougarCTF. I tightened GitHub Actions around the reference solvers. Building the challenge container is no longer enough; a solver has to finish and retrieve the flag. A player-view audit then caught an exposed flag and 10 hint or text issues before release.",
        "creditLabel": "Repository contributors",
        "tags": [
          "Docker",
          "CTFd",
          "GitHub Actions"
        ],
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Challenge and reference-solver co-developer",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "AJ Bayate",
            "github": "abayate",
            "role": "CougarCTF contributor",
            "avatar": "assets/people/avatar-abayate.webp"
          },
          {
            "name": "Marvin Ayala",
            "github": "itsnotmarvin",
            "role": "CougarCTF contributor",
            "avatar": "assets/people/avatar-itsnotmarvin.webp"
          }
        ],
        "org": {
          "name": "CougarCTF",
          "logo": "assets/logos/cougarctf.svg"
        }
      },
      {
        "id": "fitz-virtual-try-on",
        "title": "TryOn Fitz",
        "org": { "name": "TryOn Fitz", "logo": "assets/logos/tryon-fitz.svg" },
        "meta": "Software Engineering · CPS 4301 · Fall 2026 · Kean University",
        "desc": "Our five-person team designed a virtual fitting room for independent clothing brands. I wrote the user stories and drew the use-case diagram, spelling out what had to be true before and after each action. Our backlog held 18 user stories totaling 86 planning points, and the team selected 28 points for Sprint 1. In a usability walkthrough, we caught two unlabeled size selectors and recommended “Preview body” and “Garment size” so shoppers knew which setting they were changing.",
        "link": "https://tryon-fitz-sprint1.onrender.com/",
        "linkLabel": "Open the Sprint 1 fitting room",
        "linkKind": "demo",
        "links": [
          { "href": "https://github.com/sarfooo/TryOn-Fitz", "label": "Browse the Sprint 1 code on GitHub", "kind": "source" },
          { "href": "#/timeline/fitz-virtual-try-on", "label": "Read the usability walkthrough findings" }
        ],
        "galleryPhoto": { "file": "tryon-fitz-use-cases", "label": "Open my use-case diagram" },
        "tags": ["Requirements engineering", "UML", "Usability"],
        "creditLabel": "Project team and client",
        "people": [
          { "name": "Matthew Ngoy", "github": "Vaunty", "role": "User stories, use-case diagram and shopper personas", "avatar": "assets/people/avatar-vaunty.webp" },
          { "name": "Maryam Ahmed", "role": "CPS 4301 teammate" },
          { "name": "Isagani Inofinado", "role": "CPS 4301 teammate" },
          { "name": "Caleb Campbell", "role": "CPS 4301 teammate" },
          { "name": "Michael Sarfo", "github": "sarfooo", "role": "CPS 4301 teammate and Sprint 1 repository owner" },
          { "name": "McCoy Aryee", "role": "Client and issuederror owner" }
        ]
      },
      {
        "id": "dodge-a-frog",
        "title": "Dodge a Frog",
        "org": { "name": "Roblox", "logo": "assets/logos/roblox-r.webp" },
        "meta": "Private playtesting · Summer 2027 release target",
        "desc": "Dodge a Frog is my take on multiplayer dodgeball in Roblox. I’m designing seven courts around trick shots, from bouncing frogs off drums to knocking opponents through glass.",
        "video": {
          "src": "assets/dodge-a-frog.mp4",
          "poster": "assets/dodge-a-frog.jpg",
          "label": "Dodge a Frog trailer, final four seconds. The player throws Pip at the camera and Pip fills the screen.",
          "width": 1280, "height": 720
        },
        "tags": ["Roblox Studio", "Luau", "Game design"],
        "people": [
          { "name": "Matthew Ngoy", "github": "Vaunty", "role": "Creator · AI-assisted development", "avatar": "assets/people/avatar-vaunty.webp" }
        ]
      },
      {
        "id": "breakbricks-roblox",
        "title": "BreakBricks",
        "org": { "name": "Roblox", "logo": "assets/logos/roblox-r.webp" },
        "meta": "Team game project · Fall 2026 · Kean University",
        "desc": "Frankie and I turned our capture-the-flag prototype into a one-ball arena game for our game-development course. We set the design goals, then used Discord playtests to direct changes to the map, throws, scoring rings and HUD.",
        "link": "https://github.com/vcangelos/TECH3650-GAME-DEV/blob/main/Team%201/README.md",
        "linkLabel": "Read our game rules and playtest notes",
        "linkKind": "source",
        "links": [{ "href": "#/timeline/breakbricks-roblox", "label": "Read the December redesign update" }],
        "tags": ["Roblox Studio", "Luau", "Game design"],
        "creditLabel": "Course project team",
        "people": [
          { "name": "Matthew Ngoy", "github": "Vaunty", "role": "Co-designer and playtester", "avatar": "assets/people/avatar-vaunty.webp" },
          { "name": "Frankie", "role": "Co-designer and playtester" }
        ]
      },
      {
        "id": "pocketwatch",
        "title": "PocketWatch",
        "link": "https://devpost.com/software/pocketwatch-6vmc2f",
        "meta": "Team project · Apr. 25–26, 2026 · KeanUHackThis",
        "desc": "I flew home from a research showcase and went straight into an overnight hackathon sprint. Two of us finished the PocketWatch prototype on the second day. I built parts of the Puppeteer scraper, human approval flow, Snowflake Cortex assistant, ElevenLabs voice input and favorites. The assistant saw only approved, unexpired deals, but the project remained a prototype with no measured production accuracy.",
        "tags": [
          "Hackathon",
          "Snowflake Cortex",
          "Puppeteer"
        ],
        "linkLabel": "Read our hackathon submission",
        "links": [
          { "href": "https://mvb-kuhacks.vercel.app", "label": "Try PocketWatch", "kind": "demo" },
          { "href": "https://github.com/emanifesto/MVB-KUHACKS", "label": "Browse the team’s source code", "kind": "source" }
        ],
        "creditLabel": "Hackathon team",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Hackathon co-developer",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Emmanuel Babayemi",
            "github": "emanifesto",
            "role": "Repository owner and hackathon co-developer",
            "avatar": "assets/people/avatar-emanifesto.webp"
          },
          {
            "name": "Vincent Pronel",
            "github": "vinnypronel",
            "role": "Credited hackathon teammate",
            "avatar": "assets/people/avatar-vinnypronel.webp"
          }
        ],
        "org": {
          "name": "PocketWatch",
          "logo": "assets/logos/pocketwatch.svg"
        }
      },
      {
        "id": "sonder",
        "title": "Sonder",
        "org": {
          "name": "Figma · FigBuild 2026 host",
          "logo": "assets/logos/figma.svg",
          "url": "https://figbuild2026.devpost.com/"
        },
        "link": "https://devpost.com/software/sonder-obmdxs",
        "linkLabel": "View our FigBuild submission",
        "meta": "Team design project · FigBuild 2026",
        "desc": "Our four-person team used interactive Figma screens to explore a tricky design question: how could someone express different parts of their identity with avatars while controlling what others see? We prototyped those interactions. The holograms and identity-sensing ideas stayed speculative rather than becoming working features.",
        "tags": ["Interaction design", "Figma", "Prototyping"],
        "people": [
          { "name": "Matthew Ngoy", "github": "Vaunty", "role": "FigBuild teammate", "avatar": "assets/people/avatar-vaunty.webp" },
          { "name": "Karina Ponze", "github": "ponzek", "role": "FigBuild teammate", "avatar": "assets/people/avatar-ponzek.webp" },
          { "name": "Kiana Nunez", "github": "Kikidesignss", "role": "FigBuild teammate", "avatar": "assets/people/avatar-kikidesignss.webp" },
          { "name": "Vincent Pronel", "github": "vinnypronel", "role": "FigBuild teammate", "avatar": "assets/people/avatar-vinnypronel.webp" }
        ]
      },
      {
        "id": "spyder-verse",
        "title": "Spyder Verse · honorable mention",
        "link": "https://github.com/Vaunty/hackathonproject/blob/main/templates/index.html",
        "meta": "Team project · Mar. 2025 · Kean ACM Hackathon",
        "desc": "At my first hackathon, Mariah Weatherspoon, John Manganelli and I used Flask, JavaScript and Replit’s AI assistant to build Urban City AI. The prototype put transit suggestions, neighborhood issue reporting and simulated street navigation on one screen. Some features were placeholders we planned to connect later. Team Spyder Verse earned an honorable mention.",
        "tags": [
          "Hackathon",
          "Flask",
          "Team"
        ],
        "linkLabel": "Inspect the prototype’s three views",
        "linkKind": "source",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Hackathon co-developer",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Mariah Weatherspoon",
            "role": "Spyder Verse teammate",
            "url": "https://www.linkedin.com/in/mariahweath/"
          },
          {
            "name": "John Manganelli",
            "role": "Spyder Verse teammate",
            "url": "https://www.linkedin.com/in/john-manganelli-116a93357/"
          }
        ],
        "org": {
          "name": "Kean ACM Student Chapter",
          "logo": "assets/logos/kean-acm.webp"
        }
      },
      {
        "id": "llm-red-team-harness",
        "title": "LLM Red-Team Harness",
        "link": "https://github.com/Vaunty/legacy-red-team-harness",
        "meta": "Independent project · Started June 2026",
        "desc": "I tested 28 adversarial probes on two local models. The harness saved each prompt, response, verdict and run detail in JSONL and SQLite. I logged exact-string canary checks alongside rubric-based model judges, then reanalyzed the results when an output filter made the defenses look stronger than the raw model behavior. The runs do not establish a universal defense rate. Post-filtering, model compliance and judge agreement are different measurements.",
        "tags": [
          "Red teaming",
          "Python",
          "SQLite"
        ],
        "linkLabel": "Read how the harness evaluates answers",
        "linkKind": "source",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Independent builder with AI assistance",
            "avatar": "assets/people/avatar-vaunty.webp"
          }
        ]
      },
      {
        "id": "open-source-contributions",
        "title": "Open-source contributions",
        "link": "https://www.pyopensci.org/blog/pyos-community-news-aug-2024.html#props-to-all-of-our-pycon-contributors-including",
        "meta": "PyCon US sprints · May 2024 · Pittsburgh",
        "desc": "At my first PyCon and on my first solo trip, a Windows Hatch install blocked me from following pyOpenSci’s packaging tutorial. I proposed pipx instructions so the next reader could complete the step, then submitted two other open-source pull requests. All three closed without merging, but pyOpenSci later named me in its contributor roundup and credited Vaunty for code and review.",
        "tags": [
          "Open source",
          "Python",
          "pyOpenSci"
        ],
        "linkLabel": "Read pyOpenSci’s contributor roundup naming me",
        "links": [
          { "href": "https://github.com/pyOpenSci/python-package-guide/pull/278", "label": "Review my Windows pipx proposal" },
          { "href": "https://github.com/pyOpenSci/python-package-guide/pull/290", "label": "See my contributor credit for code and review" },
          { "href": "#/timeline/pycon-2024", "label": "Review all three PyCon pull requests" }
        ],
        "creditLabel": "Pull request author and discussion participants",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Author of the Windows setup proposal",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Leah Wasser",
            "github": "lwasser",
            "role": "Requested contributor credit for code and review",
            "avatar": "assets/people/avatar-lwasser.webp"
          },
          {
            "name": "Carol Willing",
            "github": "willingc",
            "role": "Fixed a typo and asked the team to review the installation advice",
            "avatar": "assets/people/avatar-willingc.webp"
          },
          {
            "name": "Jeremiah Paige",
            "github": "ucodery",
            "role": "Compared pipx with other installation options",
            "avatar": "assets/people/avatar-ucodery.webp"
          },
          {
            "name": "Ofek Lev",
            "github": "ofek",
            "role": "Explained plans for Hatch’s tool installer",
            "avatar": "assets/people/avatar-ofek.webp"
          }
        ],
        "org": {
          "name": "pyOpenSci",
          "logo": "assets/logos/pyopensci.webp"
        }
      },
      {
        "id": "interactive-3d-portfolio",
        "title": "Interactive 3D portfolio",
        "link": "https://github.com/Vaunty/Vaunty.github.io",
        "linkKind": "source",
        "meta": "The site you’re exploring · Oct. 2026–present",
        "desc": "I wanted visitors to find my work by choosing a drink. In the first Blender model, eight oversized keys covered the cabinet door and hid the drinks. After playtesting, I chose two compact columns beside the shelves. All eight cabinet keys also work from the keyboard, and the guide answers locally from reviewed notes without making web calls.",
        "tags": [
          "Blender",
          "three.js",
          "WebGL"
        ],
        "linkLabel": "Browse the portfolio source code",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Portfolio design, content and playtesting",
            "avatar": "assets/people/avatar-vaunty.webp"
          }
        ]
      }
    ]
  },
  "research": {
    "title": "Research & presentations",
    "cards": [
      {
        "id": "hadagent-verification-study",
        "title": "HadAgent verification study",
        "meta": "Independent study · Sep. 2026–present · Dr. Boyang Li",
        "desc": "I directed AI-run tests on a local copy of HadAgent. Its validator accepted 70 of 78 synthetic submissions that fell below the required score. I reported the flaw to the authors and documented a separate baseline using a real model. The first author later reported a fix. Independent verification of that fix remains open. Whether the flaw affected a deployed network is unknown.",
        "tags": [
          "AI security",
          "Verification",
          "Proof of inference"
        ],
        "link": "https://github.com/Vaunty/hadagent-verification-study/blob/main/docs/SCOPE_AND_CLAIMS.md",
        "linkLabel": "Read what the local tests establish",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Independent study lead",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Boyang Li",
            "url": "https://www.linkedin.com/in/boyang-li-49aa63116/",
            "role": "Independent study advisor and HadAgent coauthor",
            "avatar": "assets/people/avatar-boyang-li.webp"
          },
          {
            "name": "Landy Jimenez",
            "url": "https://www.linkedin.com/in/landy-jimenez-10b171269/",
            "role": "HadAgent lead author"
          }
        ]
      },
      {
        "id": "verifiable-llm-inference-survey",
        "title": "Verifiable LLM inference survey",
        "meta": "Literature survey in progress · Sep. 2026–present · Dr. Boyang Li",
        "desc": "When a remote service returns an answer, how can you tell which language model produced it? With Dr. Boyang Li, I’m comparing trusted hardware, zero-knowledge proofs and interactive checks. For each approach, I trace what a verifier can establish about a particular response and which parts of the system still require trust. I use AI assistance to review sources and draft the survey.",
        "link": "https://arxiv.org/abs/2404.16109",
        "linkLabel": "Read zkLLM, an example of a zero-knowledge approach",
        "tags": [
          "Survey",
          "LLM inference",
          "Cryptography"
        ],
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Survey researcher",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Boyang Li",
            "url": "https://www.linkedin.com/in/boyang-li-49aa63116/",
            "role": "Survey advisor",
            "avatar": "assets/people/avatar-boyang-li.webp"
          }
        ]
      },
      {
        "id": "where-is-gen-z-living",
        "title": "Where Is Gen Z Living?",
        "link": "#/timeline/gmis-2026",
        "meta": "Sole student author · Apr.–Sep. 2026 · Prof. Pao-lien Wang",
        "desc": "I used MySQL to compare rents with the share of residents aged 20–29 across 3,114 U.S. counties. When I found that my charts used state averages, I corrected them to match the county-level analysis. Counties with a larger share of young adults tended to have slightly higher rents, though the association was weak. I presented the findings at Great Minds in STEM in Albuquerque.",
        "tags": [
          "Data science",
          "SQL",
          "CAHSI Travel Scholar"
        ],
        "linkLabel": "About my GMiS presentation",
        "galleryPhoto": { "file": "gen-z-county-rent", "label": "See the county rent chart from my poster" },
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Sole student author and presenter",
            "avatar": "assets/people/avatar-vaunty.webp"
          }
        ],
        "org": {
          "name": "Great Minds in STEM",
          "logo": "assets/logos/gmis.webp",
          "url": "https://greatmindsinstem.org/gmis2026/",
          "coMarks": [
            {
              "name": "Computing Alliance of Hispanic-Serving Institutions (CAHSI)",
              "logo": "assets/logos/cahsi-current-dark.webp",
              "url": "https://cahsi.org/"
            }
          ]
        }
      },
      {
        "id": "debate-coach",
        "title": "Debate Coach",
        "link": "https://github.com/ponzek/DebateCoach/blob/main/Section_A___Group_44___Spring_2026.pdf",
        "meta": "Team researcher · Feb.–Apr. 2026 · CRA UR2PhD",
        "desc": "With Kiana Nunez and Vincent Pronel, I helped fine-tune a debate coach to challenge a user’s argument fairly. We compared it with a standard model and a model prompted to disagree. I tuned the coach’s tone, interviewed users about its counterarguments and checked its sources. Our preliminary AI-assisted audit flagged all 336 citations from the fine-tuned coach as potentially fabricated. Those flags still need independent human review.",
        "tags": [
          "LLM evaluation",
          "Sycophancy",
          "New Orleans"
        ],
        "linkLabel": "Read our team’s research report",
        "links": [{ "href": "https://github.com/ponzek/DebateCoach", "label": "Explore the debate coach code" }],
        "galleryPhoto": { "file": "debate-coach-poster-session", "label": "See our Debate Coach poster session" },
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Team researcher and fine-tuning contributor",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Kiana Nunez",
            "github": "Kikidesignss",
            "role": "Student researcher",
            "avatar": "assets/people/avatar-kikidesignss.webp"
          },
          {
            "name": "Vincent Pronel",
            "github": "vinnypronel",
            "role": "Student researcher",
            "avatar": "assets/people/avatar-vinnypronel.webp"
          },
          {
            "name": "Karina Ponze",
            "github": "ponzek",
            "role": "Graduate mentor and repository owner",
            "avatar": "assets/people/avatar-ponzek.webp"
          },
          {
            "name": "Yan Ma",
            "role": "Faculty advisor",
            "url": "https://www.linkedin.com/in/yan-ma-6ba03b1a7/"
          }
        ],
        "org": {
          "name": "Computing Research Association · UR2PhD",
          "logo": "assets/logos/cra.svg",
          "url": "https://cra.org/ur2phd/"
        }
      },
      {
        "id": "adaptive-learning-with-llms",
        "title": "Adaptive learning with LLMs",
        "galleryPhoto": { "file": "gmis-adaptive-learning-poster", "label": "See my GMiS poster presentation" },
        "link": "https://www.keanresearchdays.com/2026-student-poster-feed/a-fine-tuned-language-model-framework-for-human-centered-adaptive-learning",
        "meta": "First author & presenter · Summer 2025 research · NSF IUSE Scholars Academy",
        "desc": "Could a tutor change its explanation of photosynthesis when three different learners asked the same question? I wrote Node.js checks for the structure and token length of 30,738 synthetic tutoring records and ran the fine-tuning jobs. With Dr. Iyadunni Adenuga, I compared the explanations the model gave the fictional learners. I presented our work at Great Minds in STEM in 2025, and Kean published my poster abstract in 2026.",
        "tags": [
          "Fine-tuning",
          "Node.js",
          "GMiS 2025 · CAHSI academic host"
        ],
        "linkLabel": "Read my Kean Research Days poster abstract",
        "links": [{ "href": "https://github.com/Vaunty/fine-tuned-llm-adaptive-learning", "label": "Explore the tutoring data and scripts" }],
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "First author and sole presenter",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Iyadunni Adenuga",
            "github": "DunniAdenuga",
            "role": "Faculty mentor",
            "avatar": "assets/people/avatar-dunniadenuga.webp"
          }
        ],
        "org": {
          "name": "Great Minds in STEM",
          "logo": "assets/logos/gmis.webp",
          "url": "https://greatmindsinstem.org/2024/12/19/san-diego-selected-to-host-the-2025-gmis-conference/",
          "coMarks": [
            {
              "name": "Computing Alliance of Hispanic-Serving Institutions (CAHSI)",
              "logo": "assets/logos/cahsi-current-dark.webp",
              "url": "https://cahsi.org/"
            }
          ]
        }
      }
    ]
  },
  "security": {
    "title": "Security work & outreach",
    "cards": [
      {
        "id": "mobile-acdc",
        "title": "Mobile ACDC · research internship",
        "link": "https://digitalcommons.kean.edu/cybersecurity/62/",
        "meta": "Research intern · Sep. 2026–present · Kean University Center for Cybersecurity",
        "desc": "Mobile ACDC is a portable teaching data center, but its nameplate ratings do not tell us the rack’s real power draw. A student teammate and I are defining how to measure that load, size a battery and account for conversion losses before sizing the solar panels. This is design work under Stanley Mierzwa, not a deployed solar installation.",
        "tags": [
          "Mobile ACDC",
          "Power monitoring",
          "Systems design"
        ],
        "linkLabel": "Read Mierzwa and colleagues’ Mobile ACDC case study",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Research intern working on solar-power integration requirements",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Stanley Mierzwa",
            "role": "Internship supervisor",
            "url": "https://www.linkedin.com/in/stanmierzwa/"
          }
        ],
        "org": {
          "name": "Kean University · Center for Cybersecurity",
          "logo": "assets/logos/kean-university.svg"
        }
      },
      {
        "id": "summer-cybersecurity-internship",
        "title": "Summer cybersecurity internship",
        "link": "https://www.kean.edu/academics/college-business-and-public-management/center-cybersecurity-1",
        "meta": "WELL intern · May 18–Aug. 14, 2026 · Kean University Center for Cybersecurity",
        "desc": "During my WELL cybersecurity internship, I split my time across incident research and a teaching lab. I classified public reports of nonprofit incidents by confidentiality, integrity and availability impact, CISA sector and TAG Cyber category, separating confirmed facts from rumor. I also wired browser requests through ESP8266 Wi-Fi to an Arduino MEGA model home, diagnosed a keypad that recognized only its right-side keys, and prepared 30 camp laptops.",
        "galleryPhoto": { "file": "well-smart-home-lab", "label": "Open the model home on my workbench" },
        "tags": [
          "OSINT",
          "IoT",
          "NPCIR"
        ],
        "linkLabel": "Visit Kean’s NPCIR program page",
        "links": [
          {
            "href": "https://www.kean.edu/news/kean-cybersecurity-project-identifies-threats-facing-nonprofit-organizations",
            "label": "Read Kean News on NPCIR"
          },
          {
            "href": "#/security/steam-camp-teaching",
            "label": "See the lessons I taught at STEaM Camp"
          }
        ],
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "WELL cybersecurity intern",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Stanley Mierzwa",
            "role": "Internship supervisor",
            "url": "https://www.linkedin.com/in/stanmierzwa/"
          }
        ],
        "org": {
          "name": "Non-Profit Cyber Incident Repository",
          "logo": "assets/logos/npcir.webp"
        }
      },
      {
        "id": "steam-camp-teaching",
        "title": "STEaM Camp teaching",
        "link": "https://www.kean.edu/news/pre-college-students-steam-future-career-success-kean",
        "meta": "Instructor · July 2026 · Port Authority of NY & NJ STEaM Camp",
        "desc": "To make cryptography concrete for 60 high school students, I started with pencil-and-paper Caesar ciphers before showing what code automates. They then wrote secret messages for classmates to race to crack. That exercise was one of 12 lessons I taught across cryptography, programming and IP addressing.",
        "tags": [
          "Teaching",
          "Cryptography",
          "Outreach"
        ],
        "linkLabel": "Read Kean’s 2023 STEaM Camp launch story",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Summer cybersecurity instructor",
            "avatar": "assets/people/avatar-vaunty.webp"
          }
        ],
        "org": {
          "name": "Port Authority of New York and New Jersey",
          "logo": "assets/logos/port-authority.svg"
        }
      },
      {
        "id": "cyber-talk-wknj",
        "title": "C.Y.B.E.R. Talk · WKNJ 90.3 FM",
        "galleryPhoto": { "file": "wknj-radio-panel", "label": "Open our panel photo from the WKNJ studio" },
        "link": "https://youtu.be/LNMHbW2NS_8",
        "meta": "Panelist · Episode 3 · Nov. 2, 2026 · WKNJ 90.3 FM & Center for Cybersecurity",
        "desc": "On Episode 3 of WKNJ’s C.Y.B.E.R. Talk, I joined fellow Kean interns to turn everyday mistakes into practical security advice. My segments covered fake toll texts, public Wi-Fi and ways into cybersecurity. When asked about a first mistake, I explained how password reuse pushed me to adopt a password manager.",
        "tags": [
          "Outreach",
          "WKNJ Radio",
          "Education"
        ],
        "linkLabel": "Watch Episode 3 on YouTube",
        "links": [
          {
            "href": "https://www.kean.edu/academics/college-business-and-public-management/center-cybersecurity-5",
            "label": "Explore Kean’s C.Y.B.E.R. Talk series"
          }
        ],
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Episode 3 student panelist",
            "avatar": "assets/people/avatar-vaunty.webp"
          }
        ],
        "org": {
          "name": "C.Y.B.E.R. Talk",
          "logo": "assets/logos/cyber-talk.webp"
        }
      }
    ]
  },
  "experience": {
    "title": "Leadership, teaching & global exchange",
    "cards": [
      {
        "id": "nextgen-cyber",
        "title": "NextGen Cyber",
        "meta": "Vice president · Dec. 2026–present",
        "desc": "I first attended a NextGen Cyber event on October 20, 2025, joined the club two days later and became one of two vice presidents in December 2026. The club brings students together through workshops, mentoring and competitions while organizing CougarCTF. I stay hands-on by building that challenge board with AJ Bayate and Marvin Ayala.",
        "tags": [
          "Student leadership",
          "Cybersecurity"
        ],
        "link": "https://kean.campuslabs.com/engage/organization/nextgencyber",
        "linkLabel": "Visit NextGen Cyber on Cougar Link",
        "links": [
          { "href": "#/projects/cougarctf-2027", "label": "See my CougarCTF challenge work" }
        ],
        "creditLabel": "Club officers, developers and advisor",
        "people": [
          {
            "name": "Matthew Ngoy",
            "role": "Vice president",
            "github": "Vaunty",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Anthony Bayate",
            "role": "President",
            "github": "abayate",
            "avatar": "assets/people/avatar-abayate.webp"
          },
          {
            "name": "Sherwin Prince",
            "role": "Vice president",
            "url": "https://www.linkedin.com/in/sherwin-prince/"
          },
          {
            "name": "Marvin Ayala",
            "role": "Secretary and treasurer",
            "github": "itsnotmarvin",
            "avatar": "assets/people/avatar-itsnotmarvin.webp"
          },
          {
            "name": "Laibah Khan",
            "role": "Director of public relations",
            "url": "https://www.linkedin.com/in/laibah-khan-b6b489362/"
          },
          {
            "name": "Vincent Pronel",
            "role": "Web developer",
            "url": "https://www.pronelweb.tech/",
            "profileLabel": "personal website",
            "avatar": "assets/people/avatar-vinnypronel.webp"
          },
          {
            "name": "Allen Ramirez",
            "role": "Web developer",
            "url": "https://www.linkedin.com/in/allenram/"
          },
          {
            "name": "Stanley Mierzwa",
            "role": "Club advisor, Kean Cyber Center",
            "url": "https://www.linkedin.com/in/stanmierzwa/"
          }
        ],
        "org": {
          "name": "NextGen Cyber",
          "logo": "assets/logos/nextgen-cyber.webp"
        }
      },
      {
        "id": "wicys-secretary",
        "title": "WiCyS secretary · PHD4FREE!",
        "link": "https://kean.campuslabs.com/engage/event/12870047",
        "meta": "Secretary · Sep. 2026–present · WiCyS, Kean University chapter",
        "desc": "At a research showcase in New Orleans, I met Notre Dame PhD student Demetrius Hernandez. Six months later, I brought that connection back to Kean. As WiCyS secretary, I coordinated and co-presented PHD4FREE! with Demetrius for 15 attendees, covering research opportunities and graduate funding. Vincent Pronel built the chapter website, and I tested it informally.",
        "tags": [
          "WiCyS",
          "Fellowships",
          "Events"
        ],
        "linkLabel": "View PHD4FREE! on Cougar Link",
        "galleryPhoto": { "file": "wicys-secretary", "label": "View my officer portrait" },
        "links": [
          { "href": "https://www.wicyskean.me/", "label": "Visit the Kean WiCyS chapter website" },
          { "href": "https://www.pronelweb.tech/projects/wicys-kean-website", "label": "Read Vincent’s website case study" }
        ],
        "creditLabel": "Event speakers and website developer",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Chapter secretary, PHD4FREE! coordinator and co-presenter",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Demetrius Hernandez",
            "github": "demetrius-hernandez",
            "role": "PHD4FREE! co-presenter",
            "avatar": "assets/people/avatar-demetrius-hernandez.webp"
          },
          {
            "name": "Vincent Pronel",
            "role": "Chapter website developer",
            "url": "https://www.pronelweb.tech/",
            "profileLabel": "personal website",
            "avatar": "assets/people/avatar-vinnypronel.webp"
          }
        ],
        "org": {
          "name": "Kean WiCyS Student Chapter",
          "logo": "assets/logos/kean-wicys.webp",
          "url": "https://www.wicyskean.me/eboard"
        }
      },
      {
        "id": "code-samurai-paid-peer-mentor",
        "title": "Code Samurai · paid peer mentor",
        "link": "https://yoda.kean.edu/~samurai/",
        "meta": "Paid mentor · Sep. 2026–present · Kean University",
        "desc": "After I volunteered with Code Samurai in 2025, Kean’s computer science faculty invited me back as a paid mentor in September 2026. During my fall 2026 Monday drop-in block, I help students debug Python, SQL, data structures and cybersecurity by asking them to name the next check and explain why. The goal is to teach how the program behaves, not hand over an answer.",
        "tags": [
          "Mentoring",
          "Teaching",
          "Leadership"
        ],
        "linkLabel": "Check the Code Samurai schedule",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Paid peer mentor",
            "avatar": "assets/people/avatar-vaunty.webp"
          }
        ],
        "org": {
          "name": "Code Samurai",
          "logo": "assets/logos/code-samurai.webp"
        }
      },
      {
        "id": "young-envoys-scholarship",
        "title": "Young Envoys Scholarship · China",
        "link": "https://news.wku.edu.cn/en/node/5272",
        "meta": "Scholarship fellow · June 13–22, 2026 · Wenzhou & Beijing",
        "desc": "The Young Envoys Scholarship funded my place in Wenzhou-Kean University’s Work & Learn exchange in Wenzhou and Beijing. At a China Education Association for International Exchange event in Beijing, I was one of four student speakers representing Kean. The exchange gave me practice communicating with international delegates and across cultures.",
        "galleryPhoto": { "file": "beijing-student-address", "label": "Open a photo from my Beijing student address" },
        "tags": [
          "Global",
          "Speech",
          "CEAIE",
          "Beijing"
        ],
        "linkLabel": "Read Wenzhou-Kean’s exchange recap",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Scholarship fellow and Kean student speaker",
            "avatar": "assets/people/avatar-vaunty.webp"
          }
        ],
        "org": {
          "name": "Young Envoys Scholarship",
          "logo": "assets/logos/hires/young-envoys.svg"
        }
      },
      {
        "id": "well-program",
        "title": "WELL Program (Work-Earn-Live-Learn)",
        "link": "assets/gallery/well-presentation-excerpt.pdf",
        "meta": "Participant · May 18–Aug. 14, 2026 · Kean University",
        "desc": "WELL combined my 20-hour-a-week cybersecurity internship, MGS 4090 career course and Wenzhou-Kean exchange in one summer. In my August 13 closing presentation, I connected that technical work with an employer panel, interview practice and alumni networking. My takeaway was blunt: “Ability gets you considered, but positioning gets you chosen.”",
        "tags": [
          "Career",
          "Leadership",
          "Kean"
        ],
        "linkLabel": "Read two slides from my closing presentation (PDF)",
        "links": [
          { "href": "#/timeline/well-program", "label": "View the four-activity summer schedule" }
        ],
        "creditLabel": "Participant and course instructors",
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "WELL Program participant",
            "avatar": "assets/people/avatar-vaunty.webp"
          },
          {
            "name": "Rita Papaleo Ruiz",
            "role": "MGS 4090 instructor",
            "url": "https://www.linkedin.com/in/ritapapaleo/"
          },
          {
            "name": "John C. Raue",
            "role": "MGS 4090 instructor",
            "url": "https://www.linkedin.com/in/johnraue/"
          }
        ],
        "org": {
          "name": "Kean University",
          "logo": "assets/logos/kean-university.svg"
        }
      },
      {
        "id": "ifwy-explorer-seoul",
        "title": "IFWY Explorer · Seoul",
        "link": "https://sdgs.un.org/un-system-sdg-implementation/united-nations-research-institute-social-development-unrisd-60338",
        "meta": "IFWY fellow · Explorer · Oct. 26–29, 2025 · Seoul",
        "desc": "My written SelectSolar proposal received 97 public upvotes and earned me a place at IFWY’s Cornell Tech dialogue. It outlined how to track retired solar panels for reuse or recycling, but remained a proposal. I argued for extended producer responsibility, and my peers elected me one of 25 North American Explorers for Seoul. There I co-drafted Article I’s regional working section with a four-person team as part of the forum’s collective youth recommendations, not UN-adopted policy.",
        "galleryPhoto": { "file": "seoul-forum-posters", "label": "Open the final conference posters from Seoul" },
        "tags": [
          "UNRISD",
          "Policy",
          "Hanyang University",
          "Seoul"
        ],
        "linkLabel": "Read UNRISD’s report on the IFWY program",
        "links": [
          { "href": "#/timeline/ifwy-cornell", "label": "Read my Cornell Tech proposal and policy work" }
        ],
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "IFWY Explorer and environmental-policy contributor",
            "avatar": "assets/people/avatar-vaunty.webp"
          }
        ],
        "org": {
          "name": "International Forum We, the Youth",
          "logo": "assets/logos/ifwy.svg"
        }
      },
      {
        "id": "code-samurai-volunteer-peer-mentor",
        "title": "Code Samurai · volunteer peer mentor",
        "link": "https://yoda.kean.edu/~samurai/",
        "meta": "Volunteer mentor · Jan.–May 2025 · Kean University",
        "desc": "I had struggled with Computer Organization and Data Structures myself, so when my professor recommended me for Code Samurai, I knew the kind of patient help I had wanted. From January through May 2025, I met students one-on-one and asked them to choose and explain their next debugging step instead of copying a finished answer. Faculty later invited me back as a paid mentor.",
        "tags": [
          "Mentoring",
          "Community"
        ],
        "linkLabel": "Visit the Code Samurai program",
        "links": [
          { "href": "#/experience/code-samurai-paid-peer-mentor", "label": "Read how I returned as a paid mentor" }
        ],
        "people": [
          {
            "name": "Matthew Ngoy",
            "github": "Vaunty",
            "role": "Volunteer peer mentor",
            "avatar": "assets/people/avatar-vaunty.webp"
          }
        ],
        "org": {
          "name": "Code Samurai",
          "logo": "assets/logos/code-samurai.webp"
        }
      }
    ]
  },
  "industry": {
    "title": "Industry resume",
    "resume": {
      "pdf": "assets/resumes/Matthew_Ngoy_Resume_Industry.pdf",
      "relatedWork": [
        { "href": "#/security/summer-cybersecurity-internship", "label": "The smart-home lab I set up" },
        { "href": "#/projects/pocketwatch", "label": "PocketWatch and the team behind it" },
        { "href": "#/experience/nextgen-cyber", "label": "My current role at NextGen Cyber" }
      ],
      "pages": [
        {
          "image": "assets/resumes/Matthew_Ngoy_Resume_Industry-1.svg",
          "text": "Matthew Ngoy\nOld Bridge, NJ | 848-667-5199 | ngoym@kean.edu | linkedin.com/in/matthewngoy | github.com/Vaunty\nSummary\nComputer science senior applying data engineering, security testing and systems analysis.\nEducation\nKean University\nUnion, NJ\nB.S. Computer Science (Cybersecurity Option); GPA: 3.52\nExpected May 2027\n• Completed Coursework: Data Structures; Algorithms; Operating Systems; Databases; Computer Security;\nCryptography; Ethical Hacking; Digital Forensics.\n• Honors & Programs: NSF IUSE Scholar (2025, 2026); CRA UR2PhD; CAHSI Travel Scholar; Dean’s List;\nUpsilon Pi Epsilon; WELL Program; Young Envoys Scholarship.\nTechnical Skills\nLanguages: Python, Java, JavaScript, SQL, PHP, PowerShell\nCybersecurity: OSINT, Nmap, adversarial testing, OWASP LLM Top 10, MITRE ATLAS\nArtificial Intelligence & LLM Evaluation: LLM-as-judge, OpenAI API, Ollama\nSystems & Development: Linux (Ubuntu, Kali), Git, Docker, MySQL, SQLite, Node.js, Arduino/ESP8266\nExperience\nCybersecurity Research Intern\nSep. 2026 – Present\nKean University Center for Cybersecurity\nUnion, NJ\n• Support solar-power integration for Mobile ACDC, a portable teaching data center, by defining rack-load,\nbattery-capacity and power-monitoring requirements.\n• Explained phishing, public Wi-Fi risks, password security and digital privacy as a student panelist on WKNJ 90.3\nFM’s C.Y.B.E.R. Talk.\nCybersecurity Intern (WELL Program)\nMay – Aug. 2026\nKean University Center for Cybersecurity\nUnion, NJ\n• Classified nonprofit cyber incidents using OSINT, confidentiality, integrity and availability (CIA) impact, CISA\nsectors and TAG Cyber categories.\n• Integrated browser requests, ESP8266 Wi-Fi and Arduino MEGA I/O for smart-home control.\n• Prepared Port Authority of NY/NJ STEaM Camp teaching environments on 30 laptops.\n• Taught cryptography, programming and IP addressing in 12 lessons for 60 high school students.\nProjects\nCougarCTF 2027 | Python, Docker, CTFd, GitHub Actions\nSep. 2026 – Present\n• Co-develop a 200-challenge board with two teammates, requiring cryptanalytic, forensic and execution-state\nreasoning.\n• Enforced complete solver execution in continuous integration (CI); corrected a flag leak and 10 hint/text issues\nfrom player-view review.\nLLM Red-Team Harness | Python, SQLite, Ollama\nJune 2026\n• Compared canary checks and rubric judges for instruction adherence across 28 probes and 2 local models.\n• Questioned defense comparisons; subsequent re-analysis distinguished filtered-output safety from raw model\nadherence.\nResearch & Presentations\nHadAgent Verification Study | Advisor: Dr. Boyang Li\nSep. 2026 – Present\n• Identified how untrusted score-scale metadata altered an inference verifier’s threshold decisions; investigated\nexecution-evidence limits and disclosed validation gaps to the authors.\nGen Z Housing Demographics | NSF IUSE Scholars Academy\nApr. – Sep. 2026\n• Analyzed 3,114 counties using compound geographic keys, population weights and rent-specific missing-data rules.\n• Connected SQL/PHP/JavaScript for county drill-down; presented the weak county-level association between\nyoung-adult concentration and rent as sole student author at Great Minds in STEM.\nDebate Coach LLM Evaluation | CRA UR2PhD\nFeb. – Apr. 2026\n• Contributed to fine-tuning debate coaches with two teammates; refined tone and complexity to support\nconstructive dissent through argument rubrics, citation checks and user interviews.\nLeadership\nSecretary\nSep. 2026 – Present\nWomen in CyberSecurity (WiCyS), Kean University Chapter\nUnion, NJ\n• Coordinated PHD4FREE!; co-presented research and funding pathways with PhD student Demetrius Hernandez to\n15 attendees.\n• Plan WiCyS CTF outreach to universities, companies and prospective speakers.\nPeer Mentor / Code Samurai\nSep. 2026 – Present; Jan. – May 2025\nKean University Department of Computer Science and Technology\nUnion, NJ\n• Mentor students in cybersecurity, Python, SQL and data structures through debugging and stepwise explanation.\nInternational Youth Delegate / IFWY Fellow\nSep. – Oct. 2025\nInternational Forum We, the Youth (IFWY)\nNew York, NY / Seoul, South Korea\n• Proposed SelectSolar to track solar-panel condition and inform reuse or recycling decisions; received 97 public\nupvotes.\n• Recommended extended producer responsibility at the fully funded Cornell Tech dialogue; peer-elected to continue\npolicy work in Seoul as 1 of 25 North American delegates.\n",
          "width": 1224,
          "height": 1584
        }
      ],
      "edition": "November 5, 2026"
    }
  },
  "research_resume": {
    "title": "Research resume",
    "resume": {
      "pdf": "assets/resumes/Matthew_Ngoy_Research_Resume.pdf",
      "relatedWork": [
        { "href": "#/research/where-is-gen-z-living", "label": "The county rent study I presented at GMiS" },
        { "href": "#/timeline/adaptive-learning-research-days", "label": "My adaptive-learning abstract at Kean Research Days" },
        { "href": "#/research/hadagent-verification-study", "label": "The scope of the HadAgent verifier study" }
      ],
      "pages": [
        {
          "image": "assets/resumes/Matthew_Ngoy_Research_Resume-1.svg",
          "text": "Matthew Ngoy\nOld Bridge, NJ | 848-667-5199 | ngoym@kean.edu | linkedin.com/in/matthewngoy | github.com/Vaunty\nSummary\nComputer science senior studying trustworthy AI evaluation, verification and sustainable computing.\nEducation\nKean University\nUnion, NJ\nB.S. Computer Science (Cybersecurity Option); GPA: 3.52\nExpected May 2027\n• Completed Coursework: Data Structures; Algorithms; Operating Systems; Databases; Computer\nSecurity; Cryptography; Ethical Hacking; Digital Forensics.\n• Additional Foundations: Applied Statistics; Linear Algebra; Environmental Science; Technical\nWriting. In Progress: Fundamentals of AI; Software Engineering; Python; VLM Safety & Red Teaming.\n• Honors & Programs: NSF IUSE Scholar (2025, 2026); CRA UR2PhD; CAHSI Travel Scholar; Dean’s\nList; Upsilon Pi Epsilon; WELL Program; Young Envoys Scholarship.\nTechnical Skills\nLanguages: Python, Java, JavaScript, SQL, PHP, PowerShell\nCybersecurity: OSINT, Nmap, adversarial testing, OWASP LLM Top 10, MITRE ATLAS\nArtificial Intelligence & LLM Evaluation: LLM-as-judge, OpenAI API, Ollama\nSystems & Development: Linux (Ubuntu, Kali), Git, Docker, MySQL, SQLite, Node.js, Arduino/ESP8266\nCoursework Exposure: TypeScript, Wireshark, Metasploit, Hashcat, Autopsy\nExperience\nCybersecurity Research Intern\nSep. 2026 – Present\nKean University Center for Cybersecurity\nUnion, NJ\n• Support solar-power integration for Mobile ACDC, a portable teaching data center combining compute,\nnetworking and backup power; define whole-rack monitoring requirements.\n• Investigate load power, battery capacity and conversion losses to assess solar feasibility; distinguish\nequipment ratings from measured consumption and identify usable telemetry interfaces.\n• Explained phishing, public Wi-Fi risks, password security and digital privacy as a student panelist on\nWKNJ 90.3 FM’s C.Y.B.E.R. Talk.\nCybersecurity Intern (WELL Program)\nMay – Aug. 2026\nKean University Center for Cybersecurity\nUnion, NJ\n• Classified nonprofit cyber incidents from OSINT, separating confidentiality, integrity and availability\nimpact from CISA sector and TAG Cyber threat categories.\n• Integrated browser requests, ESP8266 Wi-Fi communication and Arduino MEGA I/O in a smart-home\nlab, tracing commands from interface to device control.\n• Configured classroom computers for the Port Authority of NY/NJ STEaM Camp, preparing 30 laptops.\n• Taught cryptography, programming, and IP addressing through 12 STEaM Camp lessons for 60 high\nschool students.\nProjects\nCougarCTF 2027 | Python, Docker, CTFd, GitHub Actions\nSep. 2026 – Present\n• Co-develop cryptographic, forensic and reverse-engineering tasks with two teammates for a 200-challenge\nboard; specify necessary stage dependencies so solving requires the intended reasoning.\n• Co-develop forensic recovery and execution-state tasks, including reconstruction from superseded\ndatabase logs and file bytes absent from directory metadata.\n• Review alternative solve paths against contestants’ tools, rejecting shortcuts that bypass evidence\nrecovery or mathematical-structure recognition.\n• Strengthened CI to fail on incomplete reference-solver execution; corrected a leaked flag and 10 hint/text\nissues from player-view review.\nLLM Red-Team Harness | Python, SQLite, Ollama\nJune 2026\n• Extended rubric-based debate evaluation into adversarial instruction-following tests, comparing\nexact-canary checks with model judgments across 28 probes and 2 local models.\n• Specified persistent per-probe evidence for comparing targets and defense conditions, retaining responses,\nverdicts and run metadata in JSONL and SQLite.\n• Questioned favorable defense results without a meaningful comparison; later re-analysis distinguished\nfiltered-output safety from the underlying model’s instruction adherence.\n",
          "width": 1224,
          "height": 1584
        },
        {
          "image": "assets/resumes/Matthew_Ngoy_Research_Resume-2.svg",
          "text": "Research & Presentations\nHadAgent Verification Study | Advisor: Dr. Boyang Li\nSep. 2026 – Present\n• Identified a score-unit flaw at the verifier’s trust boundary: untrusted scale metadata changed\ncomparisons against a fixed acceptance threshold in a copied HadAgent prototype.\n• Directed local repair tests using a synthetic grid; enforcing comparable score units reduced\nbelow-threshold acceptances from 70/78 to 0/78 while preserving 6/6 synthetic eligible controls.\n• Distinguished authenticated claims from proof of model execution; designed independent scoring, eligible\ncontrols, and boundary tests to evaluate what verifier acceptance actually establishes.\n• Disclosed score-validation and endpoint-trust gaps to the authors; the first author reported fixes, with\nindependent retesting pending.\nGen Z Housing Demographics | NSF IUSE Scholars Academy\nApr. – Sep. 2026\n• Structured ZIP-to-county aggregation with compound geographic keys, population weights and\nrent-specific nonmissing denominators for demographic–rent analysis across 3,114 U.S. counties.\n• Connected MySQL aggregation, PHP/PDO queries and JavaScript charts to investigate young-adult\nconcentration and rent through state comparisons and county drill-down.\n• Aligned the unit of analysis before interpreting Pearson correlations; presented the weak county-level\nassociation as sole student author at Great Minds in STEM.\nDebate Coach LLM Evaluation | CRA UR2PhD\nFeb. – Apr. 2026\n• Helped fine-tune debate coaches with two teammates; compared baseline, prompted and adapted\nconditions to examine whether challenging users’ premises supports reconsideration without alienation.\n• Refined conversational tone and language complexity to make counterarguments more accessible; tested\nbugs and model edge cases.\n• Evaluated argument strength separately from factual support through rubric scoring and citation checks;\ncontributed interviews on perceived fairness and presented at the CRA UR2PhD showcase.\nAdaptive Learning with LLMs | NSF IUSE Scholars Academy\n2025\n• Formulated model and dataset requirements for multi-turn tutoring, stepwise explanations, debugging\nfeedback and follow-up quizzes.\n• Encoded learner context and teacher–student dialogue into role-structured training examples; validated\ncontent, conversation structure and token limits across 30,738 synthetic records.\n• Held the question fixed while varying learner profiles to examine explanation style; presented qualitative\nfindings as first author at Great Minds in STEM.\nLeadership\nSecretary\nSep. 2026 – Present\nWomen in CyberSecurity (WiCyS), Kean University Chapter\nUnion, NJ\n• Coordinated PHD4FREE! and co-presented research/funding pathways with Notre Dame PhD student\nDemetrius Hernandez to 15 attendees.\n• Plan WiCyS CTF outreach to universities, companies and prospective speakers.\nPeer Mentor / Code Samurai\nSep. 2026 – Present; Jan. – May 2025\nKean University Department of Computer Science and Technology\nUnion, NJ\n• Mentor students in cybersecurity, Python, SQL and data structures, connecting program behavior to\nconcepts through debugging; volunteer in 2025, paid in 2026.\nYoung Envoys Scholarship Fellow\nJune 2026\nWenzhou-Kean University / WELL Program\nWenzhou and Beijing, China\n• Represented Kean during an educational and cultural exchange; addressed international delegates at a\nChina Education Association for International Exchange event.\nInternational Youth Delegate / IFWY Fellow\nSep. – Oct. 2025\nInternational Forum We, the Youth (IFWY)\nNew York, NY / Seoul, South Korea\n• Proposed SelectSolar to track solar-panel condition and inform reuse or recycling decisions; received 97\npublic upvotes.\n• Specified stakeholder interviews and a pilot comparing predicted with actual panel performance, making\nvalidation part of the proposed path from requirements to deployment.\n• Recommended extended producer responsibility and contributed environmental recommendations;\nco-drafted Article I’s regional working section in a four-person team.\n• Advanced from the fully funded Cornell Tech dialogue to the Seoul final conference through peer election\nas 1 of 25 North American delegates.\n",
          "width": 1224,
          "height": 1584
        }
      ],
      "edition": "November 5, 2026"
    }
  }
};

// Off duty: the Roblox games Matthew playtests (rendered by activity.js, not a section tab).
export const PLAYTESTING = {
  "id": "roblox-playtesting",
  "title": "Roblox playtesting",
  "org": { "name": "Roblox", "logo": "assets/logos/roblox-classic-wordmark.webp", "logoSrcset": "assets/logos/roblox-classic-wordmark.webp 720w, assets/logos/hires/roblox-classic-wordmark.webp 1968w" },
  "meta": "QA playtester · Closed builds · 2018–present",
  "desc": "In closed Roblox builds, I look for combat bugs and tell developers when a fight feels unbalanced. I test **Cursed Gear**, a Monad Studios RPG where players outfit an android for combat expeditions. It has drawn over 2.9 million visits. The studio’s earlier game [Deepwoken](https://www.roblox.com/games/4111023553/Deepwoken) won Best New Experience at the 2022 Roblox Innovation Awards, and [Rogue Lineage](https://www.roblox.com/games/3016661674/Rogue-Lineage) earned a Sleeper Hit nomination at the 7th Annual Bloxy Awards.\n\nI’ve tested **Towerbound**, Highlander Media’s roguelite based on Tower of God, since 2018. Its Shattered build has passed 83,000 visits.\n\nI also test **K Piece**, a One Piece action game with aerial combos, dodges and parries. It has passed 176,000 visits. Its developer, K1LLUAA, also works on Deepwoken and [Anime Battle Arena (ABA)](https://www.roblox.com/games/1458767429/ABA).",
  "links": [
    { "href": "https://www.youtube.com/watch?v=PXRvJ0xefOI", "label": "Watch the K Piece opening, New Generation" }
  ],
  "galleryPhoto": [
    { "file": "cursed-gear-character", "label": "See fan art of my Cursed Gear character" },
    { "file": "towerbound-character", "label": "See fan art of my Towerbound character" }
  ],
  "tags": ["Playtesting", "Game balance", "Bug reporting", "Roblox"],
  "creditLabel": "Games I test",
  "people": [
    { "name": "Cursed Gear", "role": "Action RPG by Monad Studios", "avatar": "assets/games/cursed-gear-monad.webp", "url": "https://www.roblox.com/communities/15291380/Monad-Studios-West", "profileLabel": "Roblox community" },
    { "name": "Towerbound", "role": "Tower of God RPG by Highlander Media · since 2018", "avatar": "assets/games/towerbound.webp", "url": "https://www.roblox.com/games/5566910963/Towerbound-Shattered", "profileLabel": "Roblox game page" },
    { "name": "K Piece", "role": "One Piece action game by K1LLUAA", "avatar": "assets/games/k-piece.webp", "url": "https://www.roblox.com/communities/17408253/K-One-Piece", "profileLabel": "Roblox community" },
    { "name": "Magoi", "role": "Magi-inspired MMORPG in closed testing", "avatar": "assets/games/magoi.webp", "url": "https://www.roblox.com/games/14504814749/Magoi", "profileLabel": "Roblox game page" },
    { "name": "Anime Impact", "role": "Paragon Command’s anime RPG · alpha and beta tester", "avatar": "assets/games/anime-impact.webp", "url": "https://www.roblox.com/games/6068961298/Anime-Impact", "profileLabel": "Roblox game page" },
    { "name": "Hero’s Ultimatum", "role": "Reptile Productions’ hero battler", "avatar": "assets/games/heros-ultimatum.webp", "url": "https://www.roblox.com/games/5177601831/Heros-Ultimatum-Legacy-Edition", "profileLabel": "Roblox game page" },
    { "name": "Elemental Awakening", "role": "Arashhi’s elemental RPG · Q/A tester since 2022", "avatar": "assets/games/elemental-awakening.webp", "url": "https://www.roblox.com/games/6969185078/Elemental-Awakening", "profileLabel": "Roblox game page" },
    { "name": "ROACH", "role": "Open-world swordfighting RPG by Roaches Die Twice", "avatar": "assets/games/roach.webp", "url": "https://www.roblox.com/games/12992140438/ROACH", "profileLabel": "Roblox game page" },
    { "name": "Foяѕaken", "role": "Permadeath adventure from The Destitute Lands", "avatar": "assets/games/forsaken.webp", "url": "https://www.roblox.com/communities/14773703/The-Destitute-Lands", "profileLabel": "Roblox community" },
    { "name": "Aura Game", "role": "Luminalia’s project in closed testing", "avatar": "assets/games/aura-game.webp", "url": "https://www.roblox.com/communities/32402729/Luminalia", "profileLabel": "Roblox community" },
    { "name": "Bizarre 2", "role": "MrCurt’s sequel to Bizarre", "avatar": "assets/games/bizarre-2.webp", "url": "https://www.roblox.com/communities/3828941/Curtis-Cool-Group", "profileLabel": "Roblox community" },
    { "name": "Naruto Infinite 2", "role": "Naruto game in closed testing" },
    { "name": "Manlier Studios", "role": "Studio community testing its newest projects", "avatar": "assets/games/manlier-studios.webp", "url": "https://www.roblox.com/communities/3083508/Manlier-Studios", "profileLabel": "Roblox community" },
    { "name": "Shaved Sacks Studio", "role": "Q/A tester since 2018", "avatar": "assets/games/shaved-sacks-studio.webp", "url": "https://www.roblox.com/communities/4242070/Shaved-Sacks-Studio", "profileLabel": "Roblox community" }
  ]
};

export const TIMELINE = [
  {
    "links": [{ "href": "#/experience/nextgen-cyber", "label": "Read about my NextGen Cyber role" }],
    "id": "nextgen-vice-president",
    "year": 2026,
    "date": "Dec. 2026",
    "dateTime": "2026-12",
    "datePrecision": "month",
    "group": "community",
    "title": "Vice president of NextGen Cyber",
    "org": "NextGen Cyber · Kean University",
    "desc": "Sherwin Prince and I serve as the club’s vice presidents. NextGen Cyber organizes CougarCTF, where I co-develop challenges while members across the club help run the event.",
    "link": "https://kean.campuslabs.com/engage/organization/nextgencyber",
    "linkLabel": "View NextGen Cyber’s Cougar Link profile"
  },
  {
    "id": "breakbricks-roblox",
    "year": 2026, "date": "Dec. 1, 2026", "dateTime": "2026-12-01", "datePrecision": "day",
    "dateLabel": "Project update",
    "group": "coursework", "title": "Turning BreakBricks into a two-team arena game",
    "org": "Kean University · TECH 3650 Game Design & Development",
    "desc": "Frankie and I turned our capture-the-flag prototype into a two-team arena game built around one gold ball. Players can score with a dunk or a charged throw at the other team’s tower. We set the rules, playtested them and directed revisions to the map, aiming and scoring rings.",
    "link": "https://github.com/vcangelos/TECH3650-GAME-DEV/blob/833b3413b9d4b6c19656006b431103579ff7e3a0/Team%201/README.md",
    "linkLabel": "Read our game rules and playtest notes",
    "links": [{ "href": "#/projects/breakbricks-roblox", "label": "Explore the BreakBricks project" }]
  },
  {
    "id": "github-introduction-2026",
    "credentialIssuer": "Microsoft Learn",
    "evidenceNote": "My completion certificate records the module and completion date. Microsoft’s page lists its eight units and learning objectives.",
    "year": 2026, "date": "Nov. 30, 2026", "dateTime": "2026-11-30", "datePrecision": "day",
    "group": "coursework", "title": "Introduction to GitHub",
    "org": "Microsoft Learn", "desc": "I completed Microsoft Learn’s eight-unit Introduction to GitHub module. It covered repository management and GitHub flow through branches, commits, pull requests, issues, discussions and notifications.",
    "link": "https://learn.microsoft.com/en-us/training/modules/introduction-to-github/", "linkLabel": "Review the module’s units and objectives"
  },
  {
    "date": "Nov. 2, 2026",
    "group": "security",
    "title": "Explaining everyday cyber risks on C.Y.B.E.R. Talk",
    "link": "https://youtu.be/LNMHbW2NS_8",
    "org": "WKNJ 90.3 FM · Kean University Center for Cybersecurity",
    "desc": "On Episode 3, I talked about spotting fake toll texts, using public Wi-Fi and breaking my own habit of reusing passwords. I also answered a question about finding a path into cybersecurity.",
    "linkLabel": "Watch my Episode 3 panel on YouTube",
    "links": [
      {
        "href": "https://www.kean.edu/academics/college-business-and-public-management/center-cybersecurity-5",
        "label": "Kean C.Y.B.E.R. Talk Show page"
      },
      {
        "href": "#/security/cyber-talk-wknj",
        "label": "Explore my C.Y.B.E.R. Talk segments"
      }
    ],
    "id": "radio-2026",
    "galleryPhoto": { "file": "wknj-radio-panel", "label": "See our C.Y.B.E.R. Talk studio photo" },
    "year": 2026,
    "dateTime": "2026-11-02",
    "datePrecision": "day"
  },
  {
    "id": "fitz-virtual-try-on",
    "year": 2026, "date": "Oct. 30, 2026", "dateTime": "2026-10-30", "datePrecision": "day",
    "dateLabel": "Walkthrough submitted", "group": "coursework",
    "title": "Finding two conflicting size selectors in TryOn Fitz",
    "org": "Kean University · CPS 4301 Software Engineering",
    "desc": "I submitted our team’s walkthrough of the mobile fitting-room sketches. We followed Riley, a fictional shopper who wanted to preview a shirt without uploading a photo. The screen offered two rows of sizes. We recommended labeling them “Preview body” and “Garment size” so shoppers could tell which choice they were changing.",
    "link": "#/projects/fitz-virtual-try-on", "linkLabel": "Read the TryOn Fitz project case study",
    "links": [{ "href": "https://github.com/sarfooo/TryOn-Fitz", "label": "Open the team’s Sprint 1 prototype" }]
  },
  {
    "links": [{ "href": "#/experience/wicys-secretary", "label": "Read about my WiCyS role and PHD4FREE!" }],
    "date": "Oct. 16, 2026",
    "group": "community",
    "title": "From New Orleans to PHD4FREE! at Kean",
    "link": "https://kean.campuslabs.com/engage/event/12870047",
    "org": "Women in CyberSecurity (WiCyS), Kean University chapter",
    "desc": "I met Notre Dame PhD student Demetrius Hernandez at the New Orleans research showcase in April. Six months later, I coordinated PHD4FREE! at Kean and the two of us spoke to 15 attendees about research and funding for graduate school.",
    "linkLabel": "View the PHD4FREE! event record",
    "id": "phd4free-2026",
    "year": 2026,
    "dateTime": "2026-10-16",
    "datePrecision": "day"
  },
  {
    "links": [{ "href": "#/research/where-is-gen-z-living", "label": "Explore the housing study" }],
    "date": "Sep. 17–19, 2026",
    "group": "conferences",
    "title": "GMiS 2026 · CAHSI Travel Scholar",
    "link": "https://greatmindsinstem.org/gmis2026/",
    "org": "Great Minds in STEM · co-located CAHSI Summit · Albuquerque Convention Center, NM",
    "desc": "As the Gen Z housing study’s sole student author, I presented its 3,114-county analysis at Great Minds in STEM in Albuquerque. I attended as a CAHSI Travel Scholar.",
    "linkLabel": "View the GMiS 2026 conference details",
    "id": "gmis-2026",
    "honor": true,
    "galleryPhoto": [
      { "file": "gmis-2026-gen-z-poster", "label": "See my Gen Z poster at GMiS" },
      { "file": "gen-z-county-rent", "label": "Inspect the county rent chart I presented" },
      { "file": "gmis-2026-cahsi-students", "label": "See me with the CAHSI group" },
      { "file": "sandia-peak-albuquerque", "label": "See Albuquerque from Sandia Peak" }
    ],
    "year": 2026,
    "dateTime": "2026-09-17",
    "datePrecision": "day",
    "dateEnd": "2026-09-19",
    "dateLabel": "Conference dates",
    "dateNote": "The event source records the three-day conference window."
  },
  {
    "links": [{ "href": "#/research/hadagent-verification-study", "label": "Explore the HadAgent verification study" }],
    "date": "Sep. 2026–present",
    "group": "research",
    "title": "HadAgent verification study",
    "org": "Kean University · advisor Dr. Boyang Li",
    "desc": "I directed AI-run local tests of a copied HadAgent verifier and disclosed a score-unit flaw to its authors. An AI-run synthetic repair test reduced below-threshold acceptances from 70/78 to 0/78 while preserving 6/6 eligible controls. The public study also includes a real-model baseline on the copy. These results do not establish deployed-network impact, and independent verification of the first author’s reported fix remains open.",
    "link": "https://github.com/Vaunty/hadagent-verification-study",
    "linkLabel": "Read the public study and its scope",
    "id": "hadagent-study",
    "year": 2026,
    "dateTime": "2026-09",
    "datePrecision": "month"
  },
  {
    "date": "Sep. 2026–present",
    "group": "research",
    "title": "Verifiable LLM inference survey",
    "org": "Kean University · with Dr. Boyang Li",
    "desc": "I’m organizing an unfinished literature survey around a practical question. How can someone verify that a remote service ran the language model it claims? I compare trusted hardware, zero-knowledge proofs and interactive verification by asking what each approach can establish and what still requires trust. This is separate from the HadAgent study.",
    "id": "inference-survey",
    "links": [{ "href": "#/research/verifiable-llm-inference-survey", "label": "Explore the survey question and methods" }],
    "year": 2026,
    "dateTime": "2026-09",
    "datePrecision": "month"
  },
  {
    "links": [{ "href": "#/security/mobile-acdc", "label": "Explore the Mobile ACDC internship" }],
    "date": "Sep. 2026–present",
    "group": "security",
    "title": "Mobile ACDC · research internship",
    "link": "https://digitalcommons.kean.edu/cybersecurity/62/",
    "org": "Kean University Center for Cybersecurity · Stanley Mierzwa",
    "desc": "With a student teammate, I’m designing whole-rack monitoring for Mobile ACDC, Kean’s portable teaching data center. I’m separating measured load from equipment ratings so we can estimate battery capacity and conversion losses. The solar integration remains design work, not a deployed system.",
    "linkLabel": "Read the earlier Mobile ACDC case study",
    "id": "fall-internship",
    "year": 2026,
    "dateTime": "2026-09",
    "datePrecision": "month"
  },
  {
    "links": [{ "href": "#/experience/wicys-secretary", "label": "Read about my WiCyS role and PHD4FREE!" }],
    "id": "wicys-secretary",
    "year": 2026, "date": "Sep. 2026–present", "dateTime": "2026-09", "datePrecision": "month",
    "group": "community", "title": "From WiCyS member to chapter secretary",
    "org": "Women in CyberSecurity · Kean University",
    "desc": "Two years after joining WiCyS as a student member, I became chapter secretary. I coordinate events and reach out to speakers, including the guest for our October PHD4FREE! session.",
    "link": "https://kean.campuslabs.com/engage/organization/wicyskean", "linkLabel": "View the Kean WiCyS chapter profile"
  },
  {
    "links": [{ "href": "#/experience/code-samurai-paid-peer-mentor", "label": "Read about my paid mentoring role" }],
    "date": "Sep. 2026–present",
    "group": "community",
    "title": "Code Samurai peer mentor (paid)",
    "link": "https://yoda.kean.edu/~samurai/",
    "org": "Kean University Department of Computer Science and Technology",
    "desc": "After volunteering in 2025, I returned as a paid peer mentor. I help students debug Python, SQL and data structures, then connect the program’s behavior to the underlying concept.",
    "linkLabel": "View the Code Samurai peer-mentoring program",
    "id": "samurai-paid",
    "year": 2026,
    "dateTime": "2026-09",
    "datePrecision": "month"
  },
  {
    "links": [{ "href": "#/projects/cougarctf-2027", "label": "Explore the CougarCTF 2027 project" }],
    "date": "Sep. 2026–present",
    "group": "security",
    "title": "Co-developer · CougarCTF 2027",
    "org": "NextGen Cyber · Kean University",
    "link": "https://kean.campuslabs.com/engage/organization/nextgencyber",
    "linkLabel": "Meet the NextGen Cyber organizing club",
    "desc": "Within the wider NextGen Cyber effort, AJ Bayate, Marvin Ayala and I are co-developing a 200-challenge board. I strengthened CI so reference solvers must run to completion. A player-view review then caught a leaked flag and 10 issues in hints or challenge text before release.",
    "id": "cougarctf-2027",
    "year": 2026,
    "dateTime": "2026-09",
    "datePrecision": "month"
  },
  {
    "links": [{ "href": "#/research/where-is-gen-z-living", "label": "Explore the housing study" }],
    "date": "Apr.–Sep. 2026",
    "group": "research",
    "title": "\"Where Is Gen Z Living?\" · NSF IUSE 2026",
    "link": "https://gmisconference.org/",
    "org": "Kean University · advisor Prof. Pao-lien Wang · sole student author",
    "desc": "I aggregated demographic and rent data into 3,114 U.S. counties using compound geographic keys, population weights and rent-specific nonmissing denominators. I then compared the share of residents aged 20–29 with mean rent. The chart’s gentle upward slope and wide spread point to only a weak county-level association.",
    "linkLabel": "View the conference where I presented the study",
    "id": "gen-z-housing",
    "galleryPhoto": [
      { "file": "gen-z-county-rent", "label": "Inspect the chart from my GMiS poster" },
      { "file": "gmis-2026-gen-z-poster", "label": "See my poster at GMiS 2026" }
    ],
    "evidenceNote": "A May 7, 2026 Scholars Academy selection notice confirms the program. The conference page records where I shared the work.",
    "honor": true,
    "year": 2026,
    "dateTime": "2026-04",
    "datePrecision": "month",
    "dateEnd": "2026-09",
    "dateLabel": "Project period",
    "dateNote": "The recorded research period ran from Apr. 30 through July 1, 2026. The broader project includes the September presentation."
  },
  {
    "date": "May 18–Aug. 14, 2026",
    "group": "security",
    "title": "Summer cybersecurity internship · WELL Program",
    "link": "https://www.kean.edu/academics/college-business-and-public-management/center-cybersecurity-1",
    "org": "Kean University Center for Cybersecurity · Stanley Mierzwa",
    "desc": "I classified nonprofit cyber incidents from OSINT, separating confidentiality, integrity and availability impacts from CISA sectors and TAG Cyber threat categories. I also traced browser requests through ESP8266 Wi-Fi and Arduino MEGA I/O in a smart-home lab, then prepared 30 laptops for STEaM Camp.",
    "linkLabel": "Kean NPCIR program page",
    "links": [
      {
        "href": "https://www.kean.edu/news/kean-cybersecurity-project-identifies-threats-facing-nonprofit-organizations",
        "label": "Kean News feature on NPCIR"
      },
      {
        "href": "#/security/summer-cybersecurity-internship",
        "label": "Explore the summer internship"
      }
    ],
    "id": "summer-internship",
    "galleryPhoto": { "file": "well-smart-home-lab", "label": "See the smart-home teaching kit" },
    "year": 2026,
    "dateTime": "2026-05-18",
    "datePrecision": "day",
    "dateEnd": "2026-08-14",
    "dateNote": "These dates cover the WELL Program work period."
  },
  {
    "links": [{ "href": "#/experience/well-program", "label": "Read about my WELL Program experience" }],
    "date": "May 18–Aug. 14, 2026",
    "group": "programs",
    "title": "WELL Program (Work-Earn-Live-Learn)",
    "org": "Kean University · MGS 4090 with Rita Papaleo Ruiz & John C. Raue",
    "desc": "Kean’s WELL Program paired my cybersecurity internship and China exchange with a career-management course. My closing presentation connected four professional-development activities from the summer.",
    "schedule": [
      { "date": "July 8", "activity": "Financial Literacy Workshop" },
      { "date": "July 22", "activity": "Field trip to American Dream Mall" },
      { "date": "July 29", "activity": "Employer Panel" },
      { "date": "Aug. 5", "activity": "Networking Night with Kean alumni" }
    ],
    "id": "well-program",
    "year": 2026,
    "dateTime": "2026-05-18",
    "datePrecision": "day",
    "dateEnd": "2026-08-14",
    "dateNote": "The four session dates come from the summer 2026 WELL syllabus."
  },
  {
    "date": "Aug. 13, 2026",
    "group": "programs",
    "title": "\"My Journey Through W.E.L.L.\" · closing presentation",
    "org": "WELL Program · Kean University",
    "desc": "I used my closing presentation to connect the summer’s cybersecurity research, STEaM Camp teaching and China exchange. I reflected on how each one changed the way I communicate technical work.",
    "id": "well-presentation",
    "galleryPhoto": { "file": "great-wall-exchange", "label": "See the Great Wall photo" },
    "links": [{ "href": "assets/gallery/well-presentation-excerpt.pdf", "label": "Read my closing slides (PDF excerpt)" }, { "href": "#/experience/well-program", "label": "Read about my WELL Program experience" }],
    "year": 2026,
    "dateTime": "2026-08-13",
    "datePrecision": "day"
  },
  {
    "links": [{ "href": "#/security/steam-camp-teaching", "label": "Explore my STEaM Camp lessons" }],
    "date": "July 2026",
    "group": "security",
    "title": "Teaching cryptography at Port Authority STEaM Camp",
    "org": "Port Authority of NY & NJ · with the Kean University Center for Cybersecurity",
    "desc": "I taught 12 lessons on cryptography, programming and IP addressing to 60 high school students. In one exercise, students decoded a Caesar cipher by hand, then wrote hidden messages for their classmates to solve.",
    "id": "steam-camp",
    "year": 2026,
    "dateTime": "2026-07",
    "datePrecision": "month"
  },
  {
    "id": "deloitte-cyber-simulation",
    "credentialIssuer": "Deloitte Australia · Forage",
    "evidenceNote": "My completion certificate is dated July 28, 2026. The Forage page describes the simulation.",
    "guideAliases": ["Deloitte simulation", "Forage simulation"],
    "year": 2026, "date": "July 28, 2026", "dateTime": "2026-07-28", "datePrecision": "day",
    "group": "security", "title": "Deloitte Australia Cyber Job Simulation",
    "org": "Forage", "desc": "I completed Deloitte Australia’s virtual cybersecurity job simulation by reading web activity logs and identifying the suspicious user activity behind a simulated data breach.",
    "link": "https://www.theforage.com/simulations/deloitte-au/cyber-c1e3", "linkLabel": "Review the Deloitte Australia simulation task"
  },
  {
    "id": "student-group-leadership-2026",
    "year": 2026, "date": "July 27, 2026", "dateTime": "2026-07-27", "datePrecision": "day",
    "group": "community",
    "title": "Learning to run a student organization at Kean",
    "org": "Kean University",
    "desc": "Ahead of taking on two club officer roles that fall, I attended Kean’s summer conference for student organization leaders. The sessions covered planning campus events and reporting them through Cougar Link."
  },
  {
    "links": [{ "href": "#/experience/young-envoys-scholarship", "label": "Read about the Young Envoys exchange" }],
    "date": "June 13–22, 2026",
    "group": "global",
    "title": "Young Envoys Scholarship · Wenzhou & Beijing",
    "org": "CEAIE · Wenzhou-Kean University Work & Learn Program",
    "desc": "The Young Envoys Scholarship funded my place in Wenzhou-Kean University’s Work & Learn exchange. In Beijing, I was one of four student speakers representing Kean before international delegates at a CEAIE event.",
    "id": "china-2026",
    "honor": true,
    "galleryPhoto": [
      { "file": "wenzhou-shared-dinner", "label": "See dinner in Wenzhou" },
      { "file": "wenzhou-bridge-at-night", "label": "See the Nantang River at night" },
      { "file": "wenzhou-dragon-boat", "label": "See a dragon boat at the Wenzhou museum" },
      { "file": "shuomen-ancient-port-ruins", "label": "See the Shuomen Ancient Port Ruins" },
      { "file": "wutian-old-street-lanterns", "label": "See the lanterns on Wutian Old Street" },
      { "file": "beijing-student-address", "label": "See the Beijing address" },
      { "file": "forbidden-city-hall", "label": "See the Hall of Supreme Harmony" },
      { "file": "great-wall-ridges", "label": "See the Great Wall outside Beijing" }
    ],
    "year": 2026,
    "dateTime": "2026-06-13",
    "datePrecision": "day",
    "dateEnd": "2026-06-22"
  },
  {
    "links": [{ "href": "#/projects/llm-red-team-harness", "label": "Explore the red-team harness project" }],
    "date": "June 2026",
    "group": "security",
    "title": "LLM Red-Team Harness",
    "link": "https://github.com/Vaunty/legacy-red-team-harness",
    "org": "github.com/Vaunty/legacy-red-team-harness",
    "desc": "I compared exact-canary checks with rubric-based model judgments across 28 probes and two local models using the same harness. It stored every response, verdict and run detail in JSONL and SQLite. Later re-analysis separated raw model instruction-following from post-filter output safety.",
    "linkLabel": "Inspect the legacy harness repository",
    "id": "legacy-harness",
    "year": 2026,
    "dateTime": "2026-06",
    "datePrecision": "month"
  },
  {
    "id": "codepath-tip103",
    "date": "Spring 2026",
    "dateTime": "2026",
    "datePrecision": "season",
    "year": 2026,
    "group": "programs",
    "title": "Advanced technical interview practice",
    "org": "CodePath · Advanced Technical Interview Prep (TIP 103)",
    "desc": "Vincent Pronel and I paired in weekly breakout rooms to work through advanced interview problems. We practiced CodePath’s UMPIRE method and built on the data-structure, algorithm and mock-interview work from the intermediate course I’d completed the previous summer.",
    "link": "https://www.codepath.org/courses/tech-interview-prep",
    "linkLabel": "Read CodePath’s TIP 103 course description"
  },
  {
    "galleryPhoto": { "file": "debate-coach-poster-session", "label": "See our poster session in New Orleans" },
    "date": "Feb. 18–Apr. 30, 2026",
    "group": "programs",
    "title": "CRA UR2PhD research course · Debate Coach",
    "link": "https://github.com/ponzek/DebateCoach",
    "org": "with Kiana Nunez & Vincent Pronel · mentors Karina Ponze & Dr. Yan Ma",
    "desc": "With Kiana Nunez and Vincent Pronel, I helped fine-tune a debate coach that challenged users’ premises. We compared a baseline model, one prompted to disagree and one trained on debate data. I refined its tone, tested edge cases, scored arguments with a rubric, checked citations and interviewed users about whether its counterarguments felt fair.",
    "linkLabel": "Explore the Debate Coach repository",
    "id": "debate-coach",
    "links": [{ "href": "https://github.com/ponzek/DebateCoach/blob/main/Section_A___Group_44___Spring_2026.pdf", "label": "Read our team’s research paper" }, { "href": "#/research/debate-coach", "label": "Explore the Debate Coach study" }],
    "year": 2026,
    "dateTime": "2026-02-18",
    "datePrecision": "day",
    "dateEnd": "2026-04-30"
  },
  {
    "date": "Apr. 25–26, 2026",
    "group": "community",
    "title": "KeanUHackThis · PocketWatch",
    "link": "https://mvb-kuhacks.vercel.app",
    "org": "Kean University · with Emmanuel Babayemi and Vincent Pronel",
    "desc": "Our team built PocketWatch overnight to help students find discounts. I worked on the Puppeteer scraper and human review queue. Only approved, unexpired deals reached the Snowflake Cortex assistant that answered student questions.",
    "linkLabel": "Try the PocketWatch demo",
    "id": "pocketwatch",
    "links": [
      { "href": "https://devpost.com/software/pocketwatch-6vmc2f", "label": "Read our team submission on Devpost" },
      { "href": "https://github.com/emanifesto/MVB-KUHACKS", "label": "Browse the PocketWatch source code" },
      { "href": "#/projects/pocketwatch", "label": "Explore the PocketWatch project" }
    ],
    "year": 2026,
    "dateTime": "2026-04-25",
    "datePrecision": "day",
    "dateEnd": "2026-04-26"
  },
  {
    "links": [{ "href": "#/research/debate-coach", "label": "Explore the Debate Coach study" }],
    "date": "Apr. 24, 2026",
    "group": "conferences",
    "title": "CRA UR2PhD showcase · New Orleans",
    "link": "https://cra.org/ur2phd/",
    "org": "Computing Research Association · New Orleans, Louisiana",
    "desc": "I presented Debate Coach with my undergraduate research team. The workshop brought together more than 120 students from 51 universities. At lunch I met Demetrius Hernandez, who later joined me for a graduate-funding event at Kean.",
    "linkLabel": "Read about the CRA UR2PhD program",
    "id": "ur2phd-showcase",
    "galleryPhoto": [
      { "file": "new-orleans-showcase", "label": "See the showcase opening slide" },
      { "file": "debate-coach-poster-session", "label": "See our Debate Coach poster session" }
    ],
    "year": 2026,
    "dateTime": "2026-04-24",
    "datePrecision": "day"
  },
  {
    "date": "Spring 2026",
    "group": "community",
    "title": "Inducted into Upsilon Pi Epsilon",
    "link": "https://upe.acm.org/",
    "org": "Computing honor society · Kean University chapter",
    "desc": "I joined the international computing honor society as a member of Kean’s chapter.",
    "linkLabel": "Visit Upsilon Pi Epsilon’s national site",
    "id": "upe-induction",
    "honor": true,
    "galleryPhoto": { "file": "upe-induction", "label": "View the induction certificate" },
    "year": 2026,
    "dateTime": "2026",
    "datePrecision": "season"
  },
  {
    "id": "sonder-figbuild",
    "year": 2026, "date": "Mar. 9, 2026", "dateTime": "2026-03-09", "datePrecision": "day",
    "dateLabel": "Devpost project created",
    "group": "community", "title": "Sonder at FigBuild 2026",
    "org": "Figma · with Karina Ponze, Kiana Nunez and Vincent Pronel",
    "desc": "Our team prototyped screens in Figma that let someone represent parts of their identity with avatars and choose what to share. Kiana created our Devpost project page on the final day of FigBuild.",
    "link": "https://devpost.com/software/sonder-obmdxs", "linkLabel": "Review our FigBuild prototype and team credits",
    "links": [{ "href": "#/projects/sonder", "label": "Read the Sonder project case study" }, { "href": "https://figbuild2026.devpost.com/", "label": "View the FigBuild 2026 event page" }]
  },
  {
    "links": [{ "href": "#/research/adaptive-learning-with-llms", "label": "Explore the adaptive-learning study" }],
    "id": "adaptive-learning-research-days",
    "guideAliases": ["Research Days poster", "Kean Research Days"],
    "year": 2026, "date": "April 2026", "dateTime": "2026-04", "datePrecision": "month",
    "group": "research", "title": "Adaptive learning at Kean Research Days",
    "org": "Kean University · Undergraduate Poster Symposium",
    "desc": "Kean listed me as the presenter of “A Fine-Tuned Language Model Framework for Human-Centered Adaptive Learning,” with Iyadunni Adenuga as my faculty mentor. The abstract explains our comparison of generated explanations across fictional learner profiles.",
    "link": "https://www.keanresearchdays.com/2026-student-poster-feed/a-fine-tuned-language-model-framework-for-human-centered-adaptive-learning", "linkLabel": "Read the published poster abstract"
  },
  {
    "id": "deans-list-spring-2026",
    "year": 2026, "date": "Spring 2026", "dateTime": "2026", "datePrecision": "season",
    "group": "coursework", "title": "Spring 2026 Dean’s List",
    "org": "Kean University", "desc": "Dean George Chang’s June 10 letter confirmed my spring semester honors. Kean published the announcement on July 29, 2026.",
    "honorSource": "roster", "link": "https://kean.meritpages.com/stories/Matthew-Ngoy-of-Old-Bridge-Named-to-Kean-University-Dean-s-List/194995858?print=true",
    "linkLabel": "Read Kean’s announcement naming me"
  },
  {
    "links": [{ "href": "#/experience/ifwy-explorer-seoul", "label": "Read about my IFWY Explorer role" }],
    "date": "Oct. 26–29, 2025",
    "group": "global",
    "title": "IFWY final conference · Seoul",
    "link": "https://sdgs.un.org/un-system-sdg-implementation/united-nations-research-institute-social-development-unrisd-60338",
    "org": "UNRISD, MBC & Hanyang University · Seoul, Republic of Korea",
    "desc": "After my peers elected me as one of 25 North American Explorers, I continued the IFWY work in Seoul. I contributed environmental recommendations and co-drafted Article I’s regional working section with a four-person team as part of the forum’s collective youth-policy work.",
    "linkLabel": "Read UNRISD’s report on the IFWY program",
    "id": "ifwy-seoul",
    "honor": true,
    "galleryPhoto": [
      { "file": "korea-riverside-morning", "label": "See the morning of my first full day in Korea" },
      { "file": "seoul-forum-posters", "label": "See the Seoul forum posters" },
      { "file": "ifwy-final-conference-backdrop", "label": "See me at the final conference" },
      { "file": "ifwy-final-conference-lectern", "label": "See me at the conference lectern" },
      { "file": "ifwy-big-screen", "label": "See me on the big screen during MBC’s broadcast" },
      { "file": "ifwy-conference-lunch", "label": "See the dosirak lunch at the conference" },
      { "file": "ifwy-concert-stage", "label": "See the U&I Concert at Gyeongbokgung" },
      { "file": "ifwy-concert-light-balloon", "label": "See the U&I concert’s light balloons" },
      { "file": "ifwy-jinkwansa-performance", "label": "See the hanbok performance at Jinkwansa" },
      { "file": "jinkwansa-lanterns", "label": "See the lanterns at Jinkwansa" },
      { "file": "korea-last-morning-selfie", "label": "See my last morning in Korea" }
    ],
    "year": 2025,
    "dateTime": "2025-10-26",
    "datePrecision": "day",
    "dateEnd": "2025-10-29"
  },
  {
    "links": [{ "href": "#/experience/nextgen-cyber", "label": "Read about my NextGen Cyber role" }],
    "id": "nextgen-membership",
    "year": 2025,
    "date": "Oct. 22, 2025",
    "dateTime": "2025-10-22",
    "datePrecision": "day",
    "group": "community",
    "title": "Joined NextGen Cyber",
    "org": "NextGen Cyber · Kean University",
    "desc": "Two days after attending the club’s Roblox event, I joined NextGen Cyber as a student member. The club brings Kean students together for peer mentoring, hands-on workshops and cybersecurity competitions.",
    "link": "https://kean.campuslabs.com/engage/organization/nextgencyber",
    "linkLabel": "View NextGen Cyber’s Cougar Link profile"
  },
  {
    "links": [{ "href": "#/experience/nextgen-cyber", "label": "Read about my NextGen Cyber role" }],
    "id": "nextgen-roblox",
    "year": 2025, "date": "Oct. 20, 2025", "dateTime": "2025-10-20", "datePrecision": "day",
    "group": "community", "title": "Roblox event with NextGen Cyber",
    "org": "NextGen Cyber · Kean University",
    "desc": "I first met NextGen Cyber at its Roblox event. Two days later, I joined the club as a student member, beginning the path that led to its vice presidency.",
    "link": "https://kean.campuslabs.com/engage/event/11792437", "linkLabel": "View the Roblox event record"
  },
  {
    "date": "Oct. 2–4, 2025",
    "group": "conferences",
    "title": "GMiS 2025 · first author & sole presenter",
    "link": "https://greatmindsinstem.org/2024/12/19/san-diego-selected-to-host-the-2025-gmis-conference/",
    "org": "Great Minds in STEM · CAHSI academic host · San Diego, CA",
    "desc": "I presented our adaptive-learning poster as first author and sole presenter. The experiments compared generated explanations across synthetic learner profiles. They did not measure student learning gains.",
    "linkLabel": "GMiS 2025 conference dates",
    "links": [{ "href": "https://greatmindsinstem.org/wp-content/uploads/2023/09/2025-GMiS-Conference-Brochure-V2.pdf#page=11", "label": "See CAHSI’s 2025 conference partnership" }, { "href": "#/research/adaptive-learning-with-llms", "label": "Explore the adaptive-learning study" }],
    "id": "gmis-2025",
    "galleryPhoto": [
      { "file": "gmis-adaptive-learning-poster", "label": "See the adaptive-learning poster session" },
      { "file": "gmis-2025-smash-burger", "label": "See my first smash burger" }
    ],
    "year": 2025,
    "dateTime": "2025-10-02",
    "datePrecision": "day",
    "dateEnd": "2025-10-04",
    "dateLabel": "Conference dates",
    "dateNote": "The source records the conference dates, with the individual presentation day not recorded."
  },
  {
    "links": [{ "href": "#/experience/ifwy-explorer-seoul", "label": "Read about my IFWY Explorer role" }],
    "date": "Sep. 2–3, 2025",
    "group": "global",
    "title": "IFWY Catalyst · Cornell Tech",
    "link": "https://sdgs.un.org/un-system-sdg-implementation/united-nations-research-institute-social-development-unrisd-60338",
    "org": "North America Regional Dialogue · New York City",
    "desc": "I proposed SelectSolar to track retired solar panels, inform reuse or recycling decisions and route viable panels toward low-cost power for schools and nonprofits. The proposal received 97 public upvotes but was not deployed. During the fully funded dialogue, I recommended extended producer responsibility, and my peers elected me to continue the work in Seoul.",
    "linkLabel": "Read UNRISD’s report on the IFWY program",
    "id": "ifwy-cornell",
    "galleryPhoto": [
      { "file": "cornell-ifwy-dialogue", "label": "See the regional dialogue at Cornell Tech" },
      { "file": "jinkwansa-temple-pines", "label": "See Jinkwansa, in the Seoul district our group studied" }
    ],
    "year": 2025,
    "dateTime": "2025-09-02",
    "datePrecision": "day",
    "dateEnd": "2025-09-03"
  },
  {
    "date": "June 23–Aug. 15, 2025",
    "group": "programs",
    "title": "NSF IUSE Scholars Academy · adaptive learning",
    "link": "https://greatmindsinstem.org/2024/12/19/san-diego-selected-to-host-the-2025-gmis-conference/",
    "org": "Kean University · mentor Dr. Iyadunni Adenuga",
    "desc": "I prepared and validated role-structured tutoring dialogues across 30,738 synthetic records, then ran the fine-tuning experiments. Holding the question constant, I compared how the model explained the topic to different fictional learner profiles with mentor Dr. Iyadunni Adenuga.",
    "linkLabel": "See the GMiS conference where I presented the project",
    "id": "iuse-2025",
    "links": [{ "href": "https://github.com/Vaunty/fine-tuned-llm-adaptive-learning", "label": "Explore the data preparation and validation code" }, { "href": "#/research/adaptive-learning-with-llms", "label": "Explore the adaptive-learning study" }],
    "evidenceNote": "A May 14, 2025 Scholars Academy selection email confirms the program. The conference page records where I presented the project.",
    "honor": true,
    "year": 2025,
    "dateTime": "2025-06-23",
    "datePrecision": "day",
    "dateEnd": "2025-08-15"
  },
  {
    "links": [{ "href": "#/experience/code-samurai-volunteer-peer-mentor", "label": "Read about my volunteer mentoring" }],
    "date": "Jan.–May 2025",
    "group": "community",
    "title": "Code Samurai peer mentor (volunteer)",
    "link": "https://yoda.kean.edu/~samurai/",
    "org": "Kean University Department of Computer Science and Technology",
    "desc": "I volunteered as a Code Samurai peer mentor, helping students reason through Computer Organization and Data Structures problems instead of handing them finished answers.",
    "linkLabel": "View the Code Samurai peer-mentoring program",
    "id": "samurai-volunteer",
    "year": 2025,
    "dateTime": "2025-01",
    "datePrecision": "month",
    "dateEnd": "2025-05"
  },
  {
    "id": "codepath-interview-prep",
    "credentialIssuer": "CodePath",
    "evidenceNote": "My CodePath certificate specifies Summer 2025. The public course page describes the program.",
    "guideAliases": ["CodePath", "technical interview prep"],
    "year": 2025, "date": "Summer 2025", "dateTime": "2025", "datePrecision": "season",
    "group": "programs", "title": "Intermediate Technical Interview Prep",
    "org": "CodePath", "desc": "I completed CodePath’s intermediate technical interview preparation course, working through trees, graphs, dynamic programming and mock interviews.",
    "link": "https://www.codepath.org/courses/tech-interview-prep", "linkLabel": "Review CodePath’s interview-prep curriculum"
  },
  {
    "id": "deans-list-spring-2025",
    "honorSource": "letter",
    "year": 2025, "date": "Spring 2025", "dateTime": "2025", "datePrecision": "season",
    "group": "coursework", "title": "Spring 2025 Dean’s List",
    "org": "Kean University", "desc": "Dean George Chang notified me on July 22, 2025, that I had made the Dean’s Honor List for the spring semester of my sophomore year.",
    "link": "https://www.linkedin.com/in/matthewngoy", "linkLabel": "View my LinkedIn Honors & Awards entry"
  },
  {
    "id": "os-page-replacement",
    "guideAliases": ["page replacement", "FIFO", "LRU"],
    "year": 2025, "date": "April 2025", "dateTime": "2025-04", "datePrecision": "month",
    "group": "coursework", "title": "Which page should an operating system remove?",
    "org": "Kean University · Operating Systems",
    "desc": "I made a slide deck tracing the same memory requests through first-in, first-out and least-recently-used page replacement. The examples show where each choice causes another page fault.",
    "link": "assets/gallery/os-page-replacement-excerpt.pdf", "linkLabel": "Open the three-slide comparison (PDF)",
    "galleryPhoto": { "file": "os-page-replacement", "label": "Preview my page-replacement slides" }
  },
  {
    "links": [{ "href": "#/projects/spyder-verse", "label": "Explore the Spyder Verse project" }],
    "date": "Mar. 22, 2025",
    "group": "community",
    "title": "Spyder Verse earns a hackathon honorable mention",
    "link": "https://github.com/Vaunty/hackathonproject",
    "org": "Team Spyder Verse · with Mariah Weatherspoon & John Manganelli",
    "desc": "At my first hackathon, Mariah Weatherspoon, John Manganelli and I worked on a Flask and JavaScript urban-development prototype. It brought transit suggestions, neighborhood issue reporting and a simulated street-navigation view onto one screen. Team Spyder Verse earned an honorable mention.",
    "linkLabel": "Inspect the Spyder Verse repository",
    "dateLabel": "Repository created",
    "dateNote": "Repository creation date is shown because the event day is not independently recorded.",
    "id": "spyder-verse",
    "year": 2025,
    "honor": true,
    "dateTime": "2025-03-22",
    "datePrecision": "day"
  },
  {
    "id": "acm-research-exposition-2025",
    "year": 2025, "date": "Feb. 13, 2025", "dateTime": "2025-02-13", "datePrecision": "day",
    "group": "community", "title": "ACM Research Exposition",
    "org": "Kean ACM Student Chapter",
    "desc": "I attended the ACM chapter’s research exposition to see how Kean students presented their work. Four months later, I joined the IUSE Scholars Academy and began the adaptive-learning project.",
    "link": "https://kean.campuslabs.com/engage/event/11035714", "linkLabel": "View the exposition event record"
  },
  {
    "id": "capture-the-smart-tag",
    "guideAliases": ["Capture the Smart TAG", "smart tag competition"],
    "year": 2025, "date": "Jan. 24, 2025", "dateTime": "2025-01-24", "datePrecision": "day",
    "group": "security", "title": "Capture the Smart TAG",
    "org": "Kean University · Center for Cybersecurity",
    "desc": "I earned a certificate of achievement in Kean’s student competition, where participants used Bluetooth Low Energy smart tags for hands-on security problem-solving.",
    "honor": true, "link": "https://www.kean.edu/news/kean-university-cybersecurity-competition-students-take-high-tech-challenges-0",
    "linkLabel": "Read Kean’s competition recap"
  },
  {
    "id": "deans-list-fall-2024",
    "year": 2024, "date": "Fall 2024", "dateTime": "2024", "datePrecision": "season",
    "group": "coursework", "title": "Fall 2024 Dean’s List",
    "org": "Kean University", "desc": "I made the Dean’s List in the fall of my sophomore year. My letter from Dean George Chang is dated February 5, 2025, and Kean published the announcement on May 6.",
    "honorSource": "roster", "link": "https://kean.meritpages.com/stories/Matthew-Ngoy-of-Old-Bridge-Named-to-Fall-2024-Dean-s-List-at-Kean-University/159055243?print=true",
    "linkLabel": "Read Kean’s announcement naming me"
  },
  {
    "id": "citi-research-ethics",
    "credentialIssuer": "CITI Program",
    "evidenceNote": "My Kean-affiliated CITI completion certificates are dated November 3, 2024. The university link explains the training.",
    "guideAliases": ["CITI training", "research ethics training"],
    "year": 2024, "date": "Nov. 3, 2024", "dateTime": "2024-11-03", "datePrecision": "day",
    "group": "coursework", "title": "Research ethics training for RCR and minimal-risk studies",
    "org": "CITI Program · Kean University",
    "desc": "I completed training in the responsible conduct of research and in working on studies that pose no more than minimal risk to participants.",
    "link": "https://www.kean.edu/offices/research-and-sponsored-programs/research-integrity-security-and-compliance-0/compliance-1-5",
    "linkLabel": "Review Kean’s research-training requirements"
  },
  {
    "id": "lsamp-scholar-selection",
    "evidenceNote": "Kean emailed me the selection notice. I also have a registration for the Rutgers conference, but I can’t confirm attendance.",
    "year": 2024, "date": "Nov. 1, 2024", "dateTime": "2024-11-01", "datePrecision": "day",
    "group": "programs", "title": "Selected as an LSAMP Scholar",
    "org": "Garden State LSAMP · Kean University",
    "desc": "Kean’s Garden State LSAMP office selected me as a scholar in a program that supports students pursuing STEM degrees.",
    "guideAliases": ["LSAMP", "Louis Stokes", "LSAMP scholar"], "honor": true,
    "link": "https://www.kean.edu/lsamp-program", "linkLabel": "Read about Kean’s Garden State LSAMP program"
  },
  {
    "id": "java-sorting-lab",
    "guideAliases": ["Java sorting lab", "sorting algorithms", "sorting lab"],
    "year": 2024, "date": "Oct. 28, 2024", "dateTime": "2024-10-28", "datePrecision": "day",
    "group": "coursework", "title": "What changes when the input is already sorted?",
    "org": "Kean University · Java sorting lab",
    "desc": "I timed insertion sort, bubble sort and merge sort on sorted and reverse-sorted arrays. The four input sizes ranged from 10,000 to 10 million elements. I recorded which larger runs failed to finish as well as the timings for those that did."
  },
  {
    "id": "wicys-ctf-training",
    "year": 2024, "date": "Oct. 15, 2024", "dateTime": "2024-10-15", "datePrecision": "day",
    "group": "security", "title": "Capture the Flag training with WiCyS",
    "org": "Women in CyberSecurity · Kean University",
    "desc": "Before I worked on CougarCTF, I attended a capture-the-flag training session with Kean’s WiCyS chapter.",
    "link": "https://kean.campuslabs.com/engage/event/10580799", "linkLabel": "View the WiCyS training event record"
  },
  {
    "id": "acm-java-linear-search",
    "guideAliases": ["Java search", "linear search", "ACM workshop"],
    "year": 2024, "date": "Oct. 10, 2024", "dateTime": "2024-10-10", "datePrecision": "day",
    "group": "coursework", "title": "Timing a search through ten million integers",
    "org": "ACM workshop · Java",
    "desc": "I shared a Java exercise that fills an array with ten million integers, looks for a randomly chosen value and times the linear search in nanoseconds.",
    "link": "https://github.com/Vaunty/Workshop/commit/305c07b6fc3c88d1226b13d71ec2e985821a62f6", "linkLabel": "Read my Java implementation"
  },
  {
    "id": "wicys-membership-2024",
    "year": 2024, "date": "Sept. 25, 2024", "dateTime": "2024-09-25", "datePrecision": "day",
    "group": "community", "title": "Joined Kean’s WiCyS chapter",
    "org": "Women in CyberSecurity · Kean University",
    "desc": "I joined Kean’s Women in CyberSecurity student chapter, then attended its capture-the-flag training the following month.",
    "guideAliases": ["joining WiCyS", "join WiCyS", "WiCyS membership", "member of WiCyS", "were you in WiCyS"],
    "evidenceNote": "A September 25 Cougar Link approval confirms my membership. The linked public page is the chapter directory.",
    "link": "https://kean.campuslabs.com/engage/organization/wicyskean", "linkLabel": "View WiCyS Kean’s chapter profile"
  },
  {
    "id": "pyopensci-contributor-credit",
    "year": 2024, "date": "Aug. 2, 2024", "dateTime": "2024-08-02", "datePrecision": "day",
    "group": "community", "title": "Named in pyOpenSci’s PyCon contributor roundup",
    "org": "pyOpenSci · Community News",
    "desc": "My proposed Windows instructions for installing Hatch with pipx closed without merging. A maintainer added me to the guide’s contributor list for code and review in May. The August newsletter thanked me by name.",
    "dateLabel": "Newsletter published", "link": "https://www.pyopensci.org/blog/pyos-community-news-aug-2024.html", "linkLabel": "Find my name in the newsletter",
    "links": [{ "href": "https://github.com/pyOpenSci/python-package-guide/pull/290", "label": "See the maintainer’s contributor credit" }, { "href": "#/projects/open-source-contributions", "label": "Read about my open-source contributions" }]
  },
  {
    "date": "May 15–23, 2024",
    "group": "conferences",
    "title": "PyCon US 2024 · Pittsburgh",
    "link": "https://us.pycon.org/2024/",
    "org": "Python Software Foundation · Pittsburgh, PA",
    "desc": "At my first technical conference, I opened my first three open-source pull requests. They proposed iterator typing, Windows setup guidance and a PyScript documentation fix. None were merged, but pyOpenSci later credited me by name for code and review.",
    "linkLabel": "PyCon US 2024 schedule",
    "links": [
      { "href": "https://github.com/annotated-types/annotated-types/pull/68", "label": "My proposal for iterator typing" },
      { "href": "https://github.com/pyOpenSci/python-package-guide/pull/278", "label": "My Windows setup instructions" },
      { "href": "https://github.com/pyscript/docs/pull/121", "label": "My PyScript documentation change" },
      { "href": "#/projects/open-source-contributions", "label": "Read about my open-source contributions" }
    ],
    "id": "pycon-2024",
    "year": 2024,
    "dateTime": "2024-05-15",
    "datePrecision": "day",
    "dateEnd": "2024-05-23",
    "dateLabel": "Conference schedule",
    "dateNote": "The source records the conference schedule. My personal attendance dates are not recorded."
  },
  {
    "id": "hamlet-woh-essay",
    "guideAliases": ["Hamlet", "Rashid Jahan", "Woh essay"],
    "year": 2024, "date": "May 2, 2024", "dateTime": "2024-05-02", "datePrecision": "day",
    "group": "coursework", "title": "Reading Hamlet alongside Woh",
    "org": "Kean University · World Literature",
    "desc": "I compared Shakespeare’s Hamlet with Rashid Jahan’s Woh in an essay about authority, social exclusion and moral responsibility."
  },
  {
    "id": "site-reliability-interview",
    "guideAliases": ["SRE interview", "site reliability interview", "site reliability engineer"],
    "year": 2024, "date": "April 24, 2024", "dateTime": "2024-04-24", "datePrecision": "day",
    "group": "coursework", "title": "Interviewing a site reliability engineer",
    "org": "Kean University · GE 1000",
    "desc": "While exploring computing careers, I interviewed a site reliability engineer and turned the conversation into my first-year oral presentation."
  },
  {
    "id": "acm-membership-2024",
    "year": 2024, "date": "March 25, 2024", "dateTime": "2024-03-25", "datePrecision": "day",
    "group": "community", "title": "Joined the Kean ACM Student Chapter",
    "org": "Association for Computing Machinery · Kean University",
    "desc": "I joined Kean’s ACM Student Chapter during my first year. Later that year, I shared a Java linear-search exercise for an ACM workshop.",
    "guideAliases": ["joining ACM", "join ACM", "ACM membership", "member of ACM", "were you in ACM"],
    "evidenceNote": "A March 25 Cougar Link approval confirms my membership. The linked public page is the chapter directory.",
    "link": "https://kean.campuslabs.com/engage/organization/acm", "linkLabel": "View Kean ACM’s chapter profile"
  },
  {
    "id": "google-manage-security-risks",
    "year": 2024, "date": "March 20, 2024", "dateTime": "2024-03-20", "datePrecision": "day",
    "group": "security", "title": "Play It Safe: Manage Security Risks",
    "org": "Google · Coursera", "credentialIssuer": "Google",
    "desc": "I completed Google’s course on managing security risks. It covered security frameworks and controls, SIEM data, security audits and playbooks for responding to threats, risks and vulnerabilities.",
    "link": "https://www.coursera.org/account/accomplishments/verify/AKUBQS9GJXDY", "linkLabel": "Verify my Google course certificate",
    "links": [{ "href": "https://www.coursera.org/learn/manage-security-risks", "label": "Review the documented course topics" }]
  },
  {
    "id": "google-foundations-of-cybersecurity",
    "year": 2024, "date": "March 4, 2024", "dateTime": "2024-03-04", "datePrecision": "day",
    "group": "security", "title": "Foundations of Cybersecurity",
    "org": "Google · Coursera", "credentialIssuer": "Google",
    "desc": "I completed Google’s introductory cybersecurity course during my first year at Kean. It introduced the CIA triad, security domains, frameworks and controls, ethics and common analyst tools.",
    "link": "https://www.coursera.org/account/accomplishments/verify/YF6GUBR7K89U", "linkLabel": "Verify my Google course certificate",
    "links": [{ "href": "https://www.coursera.org/learn/foundations-of-cybersecurity", "label": "Review the documented course topics" }],
    "galleryPhoto": { "file": "google-cybersecurity-course", "label": "Preview my dated course certificate" }
  },
  {
    "date": "Fall 2023",
    "group": "coursework",
    "title": "Fall 2023 Dean’s List in my first semester",
    "org": "Kean University",
    "desc": "I earned Dean’s List honors in the fall of my first year at Kean. Dean George Chang notified me on February 6, 2024.",
    "id": "deans-list-fall-2023",
    "honorSource": "letter",
    "link": "https://www.linkedin.com/in/matthewngoy", "linkLabel": "View my LinkedIn Honors & Awards entry",
    "year": 2023,
    "dateTime": "2023",
    "datePrecision": "season"
  },
  {
    "date": "Dec. 16, 2023",
    "group": "coursework",
    "title": "Programming a Magic 8 Ball",
    "org": "Kean University · Computing in Modern Society",
    "desc": "I submitted two small programs. One counted odd and even numbers. The other answered questions like a Magic 8 Ball, choosing its reply from a list.",
    "id": "magic-eight-ball",
    "year": 2023,
    "dateTime": "2023-12-16",
    "datePrecision": "day"
  },
  {
    "date": "Nov. 8, 2023",
    "group": "coursework",
    "title": "Making the case for preserving video games",
    "org": "Kean University · Speech Communication as Critical Citizenship",
    "desc": "What happens to a game when its publisher takes it off the shelf? I wrote a persuasive speech outline about preserving delisted games and making older titles accessible to players.",
    "dateLabel": "Speech outline",
    "id": "game-preservation",
    "link": "assets/gallery/originals/game-preservation-outline.pdf", "linkLabel": "Open the original speech outline (PDF)",
    "galleryPhoto": { "file": "game-preservation-outline", "label": "Preview the speech outline" },
    "year": 2023,
    "dateTime": "2023-11-08",
    "datePrecision": "day"
  },
  {
    "date": "Oct. 27, 2023",
    "group": "coursework",
    "title": "What do image generators owe artists?",
    "org": "Kean University · College Composition",
    "desc": "I submitted an essay with an annotated bibliography on how AI systems learn from existing artwork. I examined what that means for artists’ consent, compensation and representation.",
    "id": "ai-art-essay",
    "year": 2023,
    "dateTime": "2023-10-27",
    "datePrecision": "day"
  },
  {
    "date": "Oct. 17, 2023",
    "group": "programs",
    "title": "Early résumé and interview preparation",
    "org": "Kean University · Center for Advising, Persistence and Success",
    "desc": "I attended a workshop on building a résumé, using LinkedIn and preparing for interviews during my first semester.",
    "link": "https://kean.campuslabs.com/engage/event/9439922",
    "linkLabel": "View the Career Services workshop record",
    "id": "career-workshop-2023",
    "year": 2023,
    "dateTime": "2023-10-17",
    "datePrecision": "day"
  },
  {
    "id": "turtle-graphics",
    "guideAliases": ["turtle graphics", "turtle drawing"],
    "year": 2023, "date": "Oct. 15, 2023", "dateTime": "2023-10-15", "datePrecision": "day",
    "group": "coursework", "title": "One of my first Kean programs, drawn with turtle graphics",
    "org": "Kean University · Computing in Modern Society",
    "desc": "I used turtle graphics for one of my earliest submitted programs in my first computing course at Kean."
  },
  {
    "date": "Sept. 5, 2023",
    "group": "programs",
    "title": "Started at Kean University",
    "org": "Kean University · Union, NJ",
    "desc": "I attended Kean’s New Student Experience on September 5. That fall I began my B.S. in Computer Science with the Cybersecurity Option. I expect to graduate in May 2027.",
    "dateLabel": "New Student Experience",
    "id": "kean-start",
    "year": 2023,
    "dateTime": "2023-09-05",
    "datePrecision": "day"
  }
];

export const TIMELINE_GROUPS = {
  "coursework": {
    "label": "Coursework & honors",
    "color": "#a8bcff"
  },
  "global": {
    "label": "Global",
    "color": "#2dd4bf"
  },
  "conferences": {
    "label": "Conferences",
    "color": "#bc8cff"
  },
  "programs": {
    "label": "Programs",
    "color": "#58a6ff"
  },
  "research": {
    "label": "Research",
    "color": "#f85149"
  },
  "security": {
    "label": "Security",
    "color": "#3fb950"
  },
  "community": {
    "label": "Community & hackathons",
    "color": "#d29922"
  }
};

const BASE_TOPICS = [
  {
    "id": "about",
    "tag": "about me",
    "title": "Hey, I’m Matthew",
    "keywords": [
      "who are you",
      "about you",
      "yourself",
      "introduce",
      "matthew",
      "ngoy",
      "major",
      "degree",
      "graduate",
      "graduation",
      "class of",
      "gpa",
      "dean’s list",
      "phd",
      "grad school",
      "future",
      "goal"
    ],
    "facts": [
      "I’m **Matthew Ngoy**, a computer science student (cybersecurity option) at **Kean University**. I started in fall 2023 and graduate in **May 2027**.",
      "I’m applying to CS PhD programs for **fall 2027**, and **UT Dallas** is my top target. I met their graduate recruitment director at the GMiS 2026 career fair.",
      "My GPA is 3.52.",
      "What I like most in security is taking a claim and figuring out how you could actually test it."
    ],
    "next": "ask me how I got into cybersecurity"
  },
  {
    "id": "origin",
    "tag": "how it started",
    "title": "It started with Minecraft",
    "keywords": [
      "start",
      "started",
      "begin",
      "began",
      "how did you get into",
      "why cyber",
      "why security",
      "minecraft",
      "cosmicpvp",
      "childhood",
      "high school",
      "vito",
      "cangelosi",
      "role model",
      "code.org",
      "inspire",
      "inspired"
    ],
    "facts": [
      "It started with Minecraft. On a factions server called **CosmicPvP**, I got my first look at Wireshark and DDoS attacks. Watching servers get knocked offline showed me how systems really break. I left that scene, but the curiosity stayed.",
      "I started with code.org in elementary school, took **AP Computer Science** (Java and Python) in high school, and now study CS and security at Kean.",
      "My high school CS teacher, **Vito Cangelosi**, is my role model. He showed me that real mastery means you can explain something simply. He teaches at Kean now too, as an adjunct."
    ],
    "next": "ask me about my first tech conference"
  },
  {
    "id": "skills",
    "tag": "skills & tools",
    "title": "What I work with",
    "keywords": [
      "skills",
      "skill",
      "languages",
      "language",
      "programming languages",
      "tech stack",
      "stack",
      "tools",
      "python",
      "java",
      "javascript",
      "sql",
      "php",
      "powershell",
      "linux",
      "docker",
      "git",
      "certification",
      "certifications",
      "certified",
      "cert",
      "certs",
      "cisco",
      "security+",
      "comptia"
    ],
    "facts": [
      "Languages: **Python**, Java, JavaScript, SQL, PHP and PowerShell.",
      "Tools I’ve actually used on projects: Linux, **Docker**, Git, MySQL, SQLite, Node.js, Arduino/ESP8266, Ollama and the OpenAI API.",
      "I don’t hold any industry certifications yet. Everything I list comes from coursework, research and projects."
    ],
    "next": "ask me what I’ve built"
  },
  {
    "id": "pycon",
    "tag": "pycon us 2024",
    "title": "PyCon 2024 was a lot of firsts",
    "keywords": [
      "pycon",
      "pittsburgh",
      "python conference",
      "open source",
      "open-source",
      "first conference",
      "first pr",
      "pull request",
      "pyopensci",
      "pyscript",
      "annotated-types",
      "travel alone",
      "traveling alone",
      "solo trip",
      "sprint",
      "sprints",
      "contributor"
    ],
    "facts": [
      "**PyCon US 2024** in Pittsburgh (May 2024, my freshman year) was my first tech conference and the first time I ever traveled alone.",
      "It’s also where I opened my first open-source PRs. I got stuck on a Windows step in **pyOpenSci**’s packaging tutorial, wrote up the fix, and pyOpenSci added me to its contributors list for code and review.",
      "I also sent a docs correction to **PyScript** and a GroupedMetadata change to annotated-types. None of those three PRs got merged, and that was a good lesson in how open source actually works."
    ],
    "next": "ask me what I did after PyCon"
  },
  {
    "id": "samurai_volunteer",
    "tag": "code samurai · volunteer",
    "title": "Code Samurai, round one",
    "keywords": [
      "code samurai",
      "samurai",
      "volunteer",
      "tutor",
      "tutoring",
      "mentor",
      "mentoring",
      "peer mentor",
      "data structures",
      "kumar",
      "help students",
      "sophomore"
    ],
    "facts": [
      "I volunteered as a **Code Samurai** peer mentor from January to May 2025. I’d struggled through Data Structures and Computer Organization, and my Data Structures professor recommended me.",
      "As a volunteer I helped students one-on-one and tried to steer them to their next debugging step instead of handing over answers. I wanted people to get the help I’d wished I had.",
      "I paused in summer 2025 to focus on research and projects."
    ],
    "next": "ask me how I came back as a paid mentor"
  },
  {
    "id": "samurai_paid",
    "tag": "code samurai · paid mentor",
    "title": "Code Samurai, round two",
    "keywords": [
      "paid",
      "paid mentor",
      "came back",
      "return",
      "code samurai",
      "samurai",
      "office hours",
      "drop-in",
      "cps 3320",
      "cps 2232",
      "cps 3740",
      "cps 3498",
      "senior"
    ],
    "facts": [
      "CS faculty invited me back to **Code Samurai** as a **paid** peer mentor in fall 2026.",
      "I hold drop-in hours on Mondays, 2:30–4:00 pm, covering Python (CPS 3320), Data Structures (CPS 2232), Database (CPS 3740) and Cybersecurity (CPS 3498).",
      "My rule: get students to name their next step themselves. Explaining something simply is still the best test of whether I understand it."
    ],
    "next": "ask me about the program I volunteered with first"
  },
  {
    "id": "iuse2025",
    "tag": "nsf iuse 2025",
    "title": "My first ML project",
    "keywords": [
      "iuse",
      "nsf",
      "scholars academy",
      "adaptive learning",
      "fine-tune",
      "fine-tuning",
      "fine tuned",
      "gpt-3.5",
      "$171",
      "171",
      "adenuga",
      "gmis 2025",
      "learner profiles",
      "summer 2025",
      "first author"
    ],
    "facts": [
      "In summer 2025 (June 23–Aug. 15) I joined Kean’s **NSF IUSE** Scholars’ Academy with mentor **Dr. Iyadunni Adenuga** on a five-person team studying adaptive learning with LLMs.",
      "I had very little machine-learning experience, took the fine-tuning job anyway, and learned it from my mentor and YouTube. I wrote Node.js scripts to prepare and check training dialogues, then ran **GPT-3.5 Turbo** fine-tuning jobs.",
      "Our run compared base and fine-tuned answers across nine synthetic learner profiles. We could compare the responses, but we never measured whether students actually learned more.",
      "I covered **$171** in OpenAI API credits on my own card to keep the runs going. I was first author on our poster and the team’s sole presenter at **GMiS 2025**."
    ],
    "next": "ask me about Debate Coach"
  },
  {
    "id": "ifwy",
    "tag": "ifwy · nyc → seoul",
    "title": "From a proposal to Seoul",
    "keywords": [
      "ifwy",
      "we the youth",
      "we, the youth",
      "international forum",
      "selectsolar",
      "select solar",
      "solar",
      "cornell",
      "cornell tech",
      "roosevelt island",
      "unrisd",
      "mbc",
      "debate korea",
      "explorer",
      "catalyst",
      "epr",
      "extended producer",
      "policy",
      "un",
      "united nations"
    ],
    "facts": [
      "I got into **IFWY** (the International Forum “We, the Youth”) with a written proposal called **SelectSolar**. It was a plan to keep retired solar panels out of landfills and get low-cost power to schools and nonprofits.",
      "That proposal got me selected as a **Catalyst** for the North America Regional Dialogue at **Cornell Tech** in NYC on Sept. 2–3, 2025.",
      "At Cornell Tech, our group worked a scenario about reviving **Eunpyeong District** in Seoul after a 40% budget cut. I pushed for **extended producer responsibility**, which keeps companies responsible for a product’s whole life cycle.",
      "My North American peers then voted me one of **25 Explorers** for the Final Conference in **Seoul** (Oct. 26–29, 2025). IFWY also held regional dialogues in São Paulo, Bangkok, Gaborone and Geneva, plus a Korean dialogue.",
      "IFWY was co-organized by **UNRISD** (the UN Research Institute for Social Development) and **MBC**, with Debate Korea handling program communications. SelectSolar stayed a proposal, not a deployed product."
    ],
    "next": "ask me what the Seoul conference was like"
  },
  {
    "id": "ifwy_seoul",
    "tag": "ifwy final conference · seoul",
    "title": "Four days in Seoul",
    "keywords": [
      "ifwy",
      "seoul",
      "korea",
      "south korea",
      "seoul conference",
      "korea trip",
      "conference like",
      "final conference",
      "hanyang",
      "hanyang university",
      "toss",
      "seung-gun lee",
      "sessions",
      "sponsors",
      "ceo",
      "sk hynix",
      "lg",
      "korean air",
      "hyundai",
      "agenda",
      "jingwansa",
      "jinkwansa",
      "temple",
      "gyeongbokgung",
      "palace",
      "changgyeonggung",
      "concert",
      "u&i",
      "navigator",
      "navigators",
      "vote",
      "voting",
      "drafting",
      "declaration",
      "eunpyeong",
      "kobaco",
      "forest theater",
      "balwoo",
      "people planet purpose",
      "policy recommendations",
      "what did you do in korea"
    ],
    "facts": [
      "My peers elected me one of **25 North American Explorers** for IFWY’s final conference in **Seoul, October 26–29, 2025**. That came after the fully funded Cornell Tech dialogue.",
      "In Seoul, I contributed environmental recommendations and co-drafted Article I’s regional working section with a four-person team. The work connected sustainability proposals to youth policy discussions.",
      "I took part as an **Explorer**. The forum’s youth recommendations were a shared output from many delegates. They aren’t official UN policy, and I didn’t write them alone."
    ],
    "next": "ask me how I got to IFWY in the first place"
  },
  {
    "id": "debate_coach",
    "tag": "cra ur2phd · debate coach",
    "title": "Persuasive is not the same as reliable",
    "keywords": [
      "debate coach",
      "debate",
      "ur2phd",
      "cra",
      "citations",
      "fabricated",
      "hallucination",
      "hallucinated",
      "fake citations",
      "336",
      "sycophancy",
      "devil’s advocate",
      "kiana",
      "vincent",
      "ponze",
      "yan ma",
      "fine-tuned coach"
    ],
    "facts": [
      "For **CRA UR2PhD** in February–April 2026, I worked with two teammates on **Debate Coach**, an LLM meant to challenge users' premises constructively.",
      "I **helped fine-tune** the coaches, refined tone and language complexity, tested edge cases, and contributed rubric evaluation, citation checks and user interviews.",
      "An **AI-assisted preliminary audit** flagged all 336 citations from the fine-tuned coach as fabricated. That audit is not independent human validation; our takeaway was to assess factual support separately from persuasive delivery.",
      "We presented at the **CRA UR2PhD showcase** in New Orleans. This was team research, not a project I led alone."
    ],
    "next": "ask me about the New Orleans showcase"
  },
  {
    "id": "new_orleans",
    "tag": "new orleans · apr. 2026",
    "title": "Presenting in New Orleans",
    "keywords": [
      "new orleans",
      "nola",
      "showcase",
      "ur2phd showcase",
      "mckinley",
      "pamela gibbs",
      "gibbs",
      "demetrius",
      "hernandez",
      "workshop",
      "cra showcase"
    ],
    "facts": [
      "Our Debate Coach team was accepted to present at the **CRA UR2PhD** mentoring workshop and research showcase in **New Orleans** on April 24, 2026. It brought together 120+ students from 51 universities.",
      "**Dr. Pamela Gibbs** said success isn’t always “linearly increasing,” and I needed to hear that. I also had dinner with Google researcher **Dr. Kathryn S. McKinley**.",
      "I shared a lunch table with Notre Dame PhD student **Demetrius Hernandez** before his panel. Six months later, he spoke at the PHD4FREE! event I helped run at Kean.",
      "The image I left with: a PhD is a tiny dent at the edge of a huge circle of human knowledge."
    ],
    "next": "ask me what happened the day after New Orleans"
  },
  {
    "id": "hackathon",
    "tag": "keanuhackthis · pocketwatch",
    "title": "An all-nighter after New Orleans",
    "keywords": [
      "hackathon",
      "keanuhackthis",
      "keanuhackthis 2026",
      "kean hacks",
      "pocketwatch",
      "all-nighter",
      "all nighter",
      "5:41",
      "snowflake",
      "cortex",
      "elevenlabs",
      "puppeteer",
      "student discounts",
      "mlh",
      "vercel"
    ],
    "facts": [
      "**KeanUHackThis 2026** (Apr. 25–26) started while I was still in New Orleans. I competed; I wasn’t an organizer that year. We landed late, our third teammate dropped out, and it was two of us for day two.",
      "We built **PocketWatch**, a student-discount feed: a Puppeteer scraper of SheerID discounts, an admin page where a human approves each deal, and a **Snowflake Cortex** chatbot that’s only fed verified, unexpired deals.",
      "My 4:55 AM commit message was literally \"ugh\" (the mic was starting twice). At 5:41 AM I tried porting the backend to Vercel serverless, then reverted it that morning.",
      "This year I’m on the sponsor outreach team for **KeanUHackThis 2027**."
    ],
    "next": "ask me about my summer internship"
  },
  {
    "id": "hackathon_2025",
    "tag": "my first hackathon · 2025",
    "title": "My first hackathon",
    "keywords": [
      "first hackathon",
      "acm hackathon",
      "spyder verse",
      "spyderverse",
      "urban development",
      "honorable mention",
      "mariah",
      "weatherspoon",
      "john manganelli",
      "manganelli",
      "2025 hackathon",
      "original keanuhackthis",
      "flask"
    ],
    "facts": [
      "My first hackathon was Kean’s ACM hackathon in March 2025, the original **KeanUHackThis**. Team **Spyder Verse** (me, Mariah Weatherspoon and John Manganelli) earned an **honorable mention**.",
      "We built a Flask prototype with help from Replit’s coding assistant. Its chatbot matched keywords, and some features were placeholders during the hackathon."
    ],
    "next": "ask me about my second hackathon, the all-nighter"
  },
  {
    "id": "well_internship",
    "tag": "summer 2026 · well + cyber intern",
    "title": "My summer at the Center for Cybersecurity",
    "keywords": [
      "well",
      "work-earn-live-learn",
      "work earn live learn",
      "summer",
      "summer 2026",
      "internship",
      "intern",
      "center for cybersecurity",
      "mierzwa",
      "npcir",
      "osint",
      "nonprofit",
      "incident",
      "iot",
      "smart home",
      "arduino",
      "esp8266",
      "keypad",
      "laptops",
      "mgs 4090",
      "rita",
      "career"
    ],
    "facts": [
      "Summer 2026 was Kean’s **WELL** program (Work-Earn-Live-Learn): a 20-hour-a-week internship at the **Kean Center for Cybersecurity** with **Stanley Mierzwa**, plus a career course.",
      "For the **Non-Profit Cyber Incident Repository**, I used OSINT (open-source intelligence) to investigate cyber incidents at nonprofits. I classified each one by its impact on confidentiality, integrity and availability, its CISA sector and the TAG Cyber taxonomy.",
      "I built a browser-controlled smart-home IoT lab on an Arduino MEGA and ESP8266. When one keypad only registered its right-side keys, I confirmed the code worked, documented exactly what failed and kept the build on schedule.",
      "I also prepared and tested 30 laptops for the summer camp.",
      "In the career course, taught by Rita Papaleo Ruiz and John C. Raue, one line stuck with me: ability gets you considered, but **positioning gets you chosen**."
    ],
    "next": "ask me about teaching at the STEaM camp"
  },
  {
    "id": "steam_camp",
    "tag": "steam camp · 60 students",
    "title": "Caesar ciphers with 60 high schoolers",
    "keywords": [
      "steam camp",
      "steam",
      "camp",
      "port authority",
      "teach",
      "teaching",
      "taught",
      "high school students",
      "caesar",
      "cipher",
      "cryptography",
      "lessons",
      "students"
    ],
    "facts": [
      "At the **Port Authority of NY & NJ STEaM Camp**, starting July 6, 2026, I taught cryptography, programming and IP addressing to **60 high school students** across **12 lessons**.",
      "My favorite moment: after I connected a hand-decoded **Caesar cipher** to what code automates, students wrote their own hidden messages and raced to crack each other’s."
    ],
    "next": "ask me about my trip to China"
  },
  {
    "id": "china",
    "tag": "wenzhou & beijing · june 2026",
    "title": "Ten days in Wenzhou and Beijing",
    "keywords": [
      "china",
      "chinese",
      "beijing",
      "wenzhou",
      "wku",
      "wenzhou-kean",
      "young envoys",
      "yes scholarship",
      "envoy",
      "ceaie",
      "speech",
      "speaker",
      "speakers",
      "delegates",
      "dragon boat",
      "sticky rice",
      "chopsticks",
      "anthony",
      "hans",
      "mcdonald",
      "mcdonald’s",
      "alipay",
      "lockbox",
      "great wall",
      "travel"
    ],
    "facts": [
      "I was a **Young Envoys Scholarship Fellow** in Wenzhou and Beijing from June 13–22, 2026, through the WELL program. I completed Wenzhou-Kean University’s Work & Learn exchange.",
      "As a Kean student representative, I addressed international delegates at a **China Education Association for International Exchange** event. The exchange gave me practice communicating across cultures.",
      "In my WELL reflection, I wrote about dragon boat racing and visiting the Great Wall. The trip pushed me outside my comfort zone."
    ],
    "next": "ask me what I learned from IFWY in Seoul"
  },
  {
    "id": "gmis2026_genz",
    "tag": "gmis 2026 · gen z study",
    "title": "Where is Gen Z living?",
    "keywords": [
      "gmis",
      "gmis 2026",
      "albuquerque",
      "albuquerque convention center",
      "cahsi",
      "cahsi 20th anniversary",
      "route 66",
      "travel scholar",
      "finalist",
      "gen z",
      "genz",
      "where is gen z living",
      "counties",
      "3,114",
      "rent",
      "housing",
      "pao-lien",
      "wang",
      "census",
      "correlation",
      "college towns",
      "nsf iuse"
    ],
    "facts": [
      "For my **NSF IUSE 2026** project with Prof. Pao-lien Wang, I studied young-adult concentration and rent across **3,114 U.S. counties**. I was the sole student author and presented at **GMiS 2026**.",
      "I combined ZIP-level data using compound geographic keys, population weights and rent-specific rules for missing data. MySQL, PHP and JavaScript connected the analysis to county drill-down charts.",
      "Across counties, the link between young-adult concentration and rent was weak. And a correlation alone can’t explain why people move or prove cause and effect."
    ],
    "next": "ask me about grad school plans"
  },
  {
    "id": "research_verification",
    "tag": "research · verifying ai",
    "title": "Did the AI actually run?",
    "keywords": [
      "research",
      "boyang",
      "boyang li",
      "hadagent",
      "red team",
      "red-team",
      "verification",
      "verifiable",
      "proof of inference",
      "inference",
      "decentralized",
      "validator",
      "independent study",
      "sok",
      "survey",
      "zkml",
      "tee",
      "opml",
      "toploc"
    ],
    "facts": [
      "With **Dr. Boyang Li**, I’m studying what a verifier can actually establish about a claimed AI computation.",
      "I directed **AI-run local tests** of a copied HadAgent verifier and disclosed a score-validation gap to the authors. The first author reported fixes; independent retesting is pending. Local tests do not establish deployed-network impact.",
      "My **literature survey** on verifiable LLM inference is a separate, unfinished project. It compares approaches such as trusted hardware, zero-knowledge proofs and interactive verification."
    ],
    "next": "ask me about my red-team harness"
  },
  {
    "id": "fall_internship",
    "tag": "fall 2026 · research intern",
    "title": "Back at the Center this fall",
    "keywords": [
      "fall internship",
      "research intern",
      "mobile acdc",
      "acdc",
      "data center",
      "solar power",
      "rack",
      "forensics",
      "mobile forensics",
      "ctf planning"
    ],
    "facts": [
      "I came back to the **Kean Center for Cybersecurity** as a research intern in September 2026, a separate role from my summer one.",
      "I’m designing solar-power and rack-energy monitoring for **Mobile ACDC**, the Center’s portable teaching data center, with a student teammate. It’s design work, not deployed yet.",
      "I’m also working on a mobile-forensics lab and helping plan a campus CTF."
    ],
    "next": "ask me about KEAN CTF"
  },
  {
    "id": "projects",
    "tag": "projects",
    "title": "Things I’ve built",
    "keywords": [
      "project",
      "projects",
      "built",
      "build",
      "github",
      "red-team harness",
      "harness",
      "ctf",
      "kean ctf",
      "capture the flag",
      "portfolio",
      "website",
      "mascot",
      "frog",
      "blender",
      "three.js",
      "yoo-hoo",
      "yoohoo"
    ],
    "facts": [
      "I’m co-developing **CougarCTF 2027** with two teammates. We check containerized challenges with reference solvers in CI. A player-view review caught a leaked flag and **10 hint/text issues**.",
      "My **LLM Red-Team Harness** records per-probe responses, verdicts and run metadata in JSONL and SQLite. Later re-analysis separated model behavior from safety introduced by output filtering.",
      "This portfolio uses **Blender and three.js** for the frog and vending machine. I wrote the notes the guide uses to answer questions."
    ],
    "next": "ask me about PocketWatch"
  },
  {
    "id": "community",
    "tag": "community",
    "title": "Clubs and giving back",
    "keywords": [
      "wicys",
      "women in cybersecurity",
      "secretary",
      "phd4free",
      "phd 4 free",
      "upe",
      "upsilon pi epsilon",
      "honor society",
      "club",
      "clubs",
      "leadership",
      "event",
      "events"
    ],
    "facts": [
      "I’m Secretary of Kean’s **WiCyS** (Women in CyberSecurity) chapter. For **PHD4FREE!** on Oct. 16, 2026, I coordinated speakers and planning, and I presented research and funding pathways with Demetrius Hernandez to 15 attendees.",
      "In spring 2026, I was inducted into **Upsilon Pi Epsilon** (UPE), the computing honor society, as a member.",
      "I’m also a Code Samurai peer mentor and on the KeanUHackThis 2027 sponsor outreach team."
    ],
    "next": "ask me how New Orleans led to PHD4FREE!"
  },
  {
    "id": "radio",
    "tag": "wknj 90.3 fm · nov. 2, 2026",
    "title": "On air: Kean C.Y.B.E.R. Talk",
    "keywords": [
      "radio",
      "wknj",
      "90.3",
      "c.y.b.e.r",
      "cyber talk",
      "talk show",
      "on air",
      "radio show",
      "radio panel",
      "broadcast"
    ],
    "facts": [
      "On Nov. 2, 2026, I was on Episode 3 of **Kean C.Y.B.E.R. Talk** (“Connecting Your Brain to Everyday Risks”) on **WKNJ 90.3 FM**, with fellow Center for Cybersecurity interns Paris, Sherwin and Farbah. The recording runs about 25 minutes and is on YouTube and Kean’s C.Y.B.E.R. Talk Show page.",
      "My segments covered fake toll texts, finding your path in cybersecurity, public Wi-Fi and my own first security mistake."
    ],
    "next": "ask me what to do about a fake toll text"
  },
  {
    "id": "tip_toll",
    "tag": "fake toll texts",
    "title": "That toll text is probably a scam",
    "keywords": [
      "toll",
      "toll text",
      "ezpass",
      "e-zpass",
      "unpaid toll",
      "smishing",
      "scam text",
      "text scam",
      "7726",
      "spam text",
      "reply stop",
      "stop"
    ],
    "facts": [
      "Scammers blast \"unpaid toll\" texts to tons of numbers, and the pressure to pay right now is the giveaway. The link usually goes to a fake payment page.",
      "If you think you really owe something, open the agency’s official app or website yourself. Don’t use the link or number in the text.",
      "Don’t reply, not even with **STOP**. That tells the sender your number is active. Forward it to **7726** (SPAM), report it at **ReportFraud.ftc.gov**, then block and delete. Already entered your card? Call your card issuer right away."
    ],
    "next": "ask me about public Wi-Fi"
  },
  {
    "id": "tip_wifi",
    "tag": "public wi-fi",
    "title": "Before you join public Wi-Fi",
    "keywords": [
      "wifi",
      "wi-fi",
      "public wifi",
      "public wi-fi",
      "hotspot",
      "coffee shop",
      "evil twin",
      "https",
      "vpn",
      "campus wifi",
      "network"
    ],
    "facts": [
      "Check which network you’re joining. At a coffee shop, ask the staff. On campus, follow IT’s instructions. Anyone can set up a fake hotspot with a familiar name.",
      "Most sites use **HTTPS**, so people nearby can’t just read your traffic. But a fake site can use HTTPS too, so still check where you’re signing in, and never click through a browser security warning.",
      "Keep your device updated, turn off auto-connect to public networks, and for something sensitive like banking, use your phone’s data or your own hotspot."
    ],
    "next": "ask me about my first security mistake"
  },
  {
    "id": "tip_passwords",
    "tag": "passwords & cookies",
    "title": "My first security mistake",
    "keywords": [
      "password",
      "passwords",
      "password manager",
      "reuse",
      "reusing",
      "mistake",
      "cookies",
      "cookie",
      "mfa",
      "2fa",
      "breach",
      "account"
    ],
    "facts": [
      "Mine was **reusing passwords**. It’s convenient, but if one site gets breached, attackers try that password on your other accounts.",
      "Now I use a **password manager**, so every account gets its own password and I don’t memorize any of them.",
      "I also used to accept every cookie banner. Some cookies keep you signed in, others track you for ads, so when a site gives you the choice, reject the optional tracking ones."
    ],
    "next": "ask me how to spot a fake toll text"
  },
  {
    "id": "tip_path",
    "tag": "finding your path in cyber",
    "title": "How I’m finding my path",
    "keywords": [
      "career",
      "path",
      "which role",
      "work roles",
      "forensics",
      "grc",
      "advice",
      "get into cyber",
      "beginner",
      "student advice",
      "how to start",
      "interested in"
    ],
    "facts": [
      "Trying different kinds of work helped me most: digital forensics classes, then looking into cyberattacks on nonprofits during my internship.",
      "I’m most interested in **AI security research**, especially checking what a system actually did. I like taking a claim and figuring out how you’d test it.",
      "Try a small task before deciding a role is for you: a guided forensics lab, or writing a simple security policy for a club. Notice which kind of thinking you enjoy."
    ],
    "next": "ask me about my research"
  },
  {
    "id": "radio_paris",
    "tag": "radio · phone privacy & labs",
    "title": "Phone privacy, ads & guided labs",
    "keywords": [
      "phone privacy",
      "phone listening",
      "targeted ads",
      "ads",
      "microphone",
      "permissions",
      "permission manager",
      "vccc",
      "virtual cybersecurity career challenge",
      "paris",
      "security+"
    ],
    "facts": [
      "On our radio panel, **Paris** discussed how browsing, searches, app activity and location can help advertisers predict interests. A well-targeted ad alone does not prove that a phone recorded a conversation.",
      "Her tip: open your phone’s Settings, find the Permission Manager and audit what each app can use (mic, camera, location, contacts, photos). Ask whether the app really needs that access, and limit it to “Only while using.”",
      "Paris also explained what the **Virtual Cybersecurity Career Challenge** taught her about teamwork and documentation. Her team set up a virtual computer, network and user access from scratch, and thorough logs let teammates pick up where someone left off."
    ],
    "next": "ask me what Sherwin talked about"
  },
  {
    "id": "radio_social_media",
    "tag": "radio · social media & scams",
    "title": "Social media oversharing & scams",
    "keywords": [
      "social media",
      "oversharing",
      "farbah",
      "location tagging",
      "kean tuition",
      "tuition",
      "tuition scam",
      "scam",
      "scams",
      "$1,000",
      "1000",
      "scammed 1000",
      "post where you’ve been",
      "phishing target",
      "spear phishing",
      "quiz",
      "quizzes"
    ],
    "facts": [
      "On our radio panel, **Farbah** discussed how public details about a university, workplace or location can help scammers make messages look credible.",
      "Her advice was to share trips after returning rather than broadcasting your live location, and to be cautious with quizzes asking for personal details."
    ],
    "next": "ask me what Sherwin said about ChatGPT privacy"
  },
  {
    "id": "radio_ai_privacy",
    "tag": "radio · ai privacy & chatgpt",
    "title": "ChatGPT, personal data & model training",
    "keywords": [
      "chatgpt",
      "generative ai",
      "ai privacy",
      "model training",
      "opt out",
      "passport",
      "sherwin ai",
      "pasting code",
      "personal notes"
    ],
    "facts": [
      "Our radio panel discussed checking an AI service’s privacy and data controls before sharing personal information.",
      "Privacy settings do not make every document appropriate to upload. Avoid sharing secrets or other people’s private information, and check the service’s current terms."
    ],
    "next": "ask me how Sherwin manages cyber burnout"
  },
  {
    "id": "radio_burnout",
    "tag": "radio · cyber burnout & balance",
    "title": "Managing cyber burnout & work-life balance",
    "keywords": [
      "burnout",
      "cyber burnout",
      "motivation",
      "staying motivated",
      "work-life balance",
      "hobbies",
      "anime",
      "billiards",
      "books",
      "sherwin burnout"
    ],
    "facts": [
      "With 24/7 breaking zero-days and constant LLM releases, **Sherwin** emphasized that cyber professionals must maintain a strict work-life balance so technical stress doesn’t follow them home.",
      "His approach is spending time on completely unrelated hobbies like shooting billiards, reading, or watching anime so work stress stays at work."
    ],
    "next": "ask me what Sherwin told incoming freshmen"
  },
  {
    "id": "radio_freshman_advice",
    "tag": "radio · freshman & beginner advice",
    "title": "Don’t overthink it, just dive in",
    "keywords": [
      "freshman",
      "beginner",
      "freshman advice",
      "imposter syndrome",
      "home lab",
      "how to start cyber",
      "sherwin advice",
      "getting started",
      "overthinking"
    ],
    "facts": [
      "Reflecting on his early college days, **Sherwin** shared that his biggest obstacle was self-induced **imposter syndrome** from the sheer depth of cybersecurity.",
      "His advice for freshmen: **“Don’t overthink it, just dive in.”** Spin up a home lab, write small security scripts, and learn by doing instead of waiting until you feel ready."
    ],
    "next": "ask me about Paris’s setup for password fatigue"
  },
  {
    "id": "radio_mfa",
    "tag": "radio · password fatigue & mfa",
    "title": "Making strong security convenient",
    "keywords": [
      "password fatigue",
      "mfa",
      "authenticator app",
      "passkeys",
      "recovery codes",
      "master passphrase",
      "paris mfa",
      "verification code"
    ],
    "facts": [
      "Co-panelist **Paris** addressed password fatigue: trying to memorize complex passwords for dozens of sites is unrealistic, so let a **password manager** generate and store them behind a strong master passphrase and MFA.",
      "She recommended prioritizing MFA on your email account first, using authenticator apps or passkeys over SMS, safely recording offline recovery codes, and never approving unsolicited push notifications or giving out verification codes."
    ],
    "next": "ask me what to do about fake toll texts"
  },
  {
    "id": "radio_sherwin",
    "tag": "radio · habits & interviews",
    "title": "Attentiveness & interview poise",
    "keywords": [
      "sherwin",
      "habits",
      "attentive",
      "attentiveness",
      "phishing habit",
      "interview",
      "charisma",
      "composure"
    ],
    "facts": [
      "My co-panelist **Sherwin** shared a non-technical habit that matters a lot: **attentiveness**. Phishing rarely relies on advanced malware. It relies on people skimming past warning signs like “urgent bank alert.”",
      "For landing cyber internships, Sherwin stressed **interview composure**. Technical projects get you considered, but staying calm and communicating with charisma makes employers remember you."
    ],
    "next": "ask me what I covered on public Wi-Fi"
  },
  {
    "id": "radio_research",
    "tag": "radio · nonprofit research",
    "title": "Researching cyber incidents & human impact",
    "keywords": [
      "nonprofit incidents",
      "undergrad research",
      "human impact",
      "confirmed vs suspected",
      "threats",
      "npcir",
      "criminal justice"
    ],
    "facts": [
      "Paris and I both discussed how undergraduate research with the **Non-Profit Cyber Incident Repository** shaped how we evaluate threats: looking past sensational headlines to separate confirmed facts from unverified claims.",
      "Cyberattacks on nonprofits and NGOs hit real people: essential services, sensitive donor data, and the communities relying on them. That link between technical evidence and human impact is why the work matters."
    ],
    "next": "ask me what to do about fake toll texts"
  },
  {
    "id": "contact",
    "tag": "contact",
    "title": "Let’s talk",
    "keywords": [
      "contact",
      "email",
      "reach",
      "hire",
      "hiring",
      "resume",
      "linkedin",
      "github",
      "connect",
      "internship opportunity",
      "recruiter"
    ],
    "facts": [
      "Email me at **ngoym@kean.edu**, find me on GitHub as **Vaunty**, or connect on LinkedIn as **Matthew Ngoy**.",
      "Open the **Industry resume** or **Research resume** tab to read it here. Each viewer includes a Download PDF button."
    ],
    "next": "ask me what I’m working on now"
  }
];
export const TOPICS = enrichGuideTopics(BASE_TOPICS, TIMELINE);
export function knowledgeBaseText() {
  const lines = [
    `Name: ${PROFILE.name}. ${PROFILE.degree}, ${PROFILE.school}, graduating ${PROFILE.graduation}. Contact: ${PROFILE.email}, GitHub @Vaunty, LinkedIn /in/matthewngoy.`,
    "",
  ];
  for (const t of TOPICS) {
    lines.push(`## ${t.title} (${t.id})`);
    for (const f of t.facts) lines.push(`- ${f.replace(/\*\*/g, "")}`);
    lines.push("");
  }
  lines.push("## Timeline");
  for (const e of TIMELINE) lines.push(`- ${e.date}: ${e.title} (${e.org}). ${e.desc}`);
  lines.push("", "## Not known (say you'd rather not guess)",
    "- Exact text of the Beijing speech; hours per week as a volunteer mentor; certifications.",
    "- Anything about family, other students' grades, or unpublished vulnerability details.");
  return lines.join("\n");
}
