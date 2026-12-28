// Page introductions and questions point into the existing portfolio notes.
export const SECTION_GUIDES = {
  timeline: {
    intro: 'I started at Kean in fall 2023. Follow how a Java workshop, a volunteer mentoring role and my first research presentation led to the work I do now.',
    overview: 'What are you working on now?',
    questions: [['First year', 'What did you do in 2023?'], ['Early cybersecurity work', 'Which Google courses did you finish in 2024?'], ['Scholarships', 'Which honors did you earn in 2025?'], ['Academic honors', 'Which semesters did you make the Dean’s List?'], ['Research year', 'What did you do in 2025?'], ['This year', 'What did you do in 2026?']],
  },
  projects: {
    intro: 'How do you test a challenge from a player’s side, or keep expired discounts out of a chatbot’s source data? These are two of the problems I’ve worked on. The project notes include team credits, code and demos.',
    overview: 'What have you built?',
    questions: [['Challenge testing', 'How does CougarCTF use automated checks?'], ['PocketWatch', 'How did PocketWatch keep its answers grounded?'], ['Dodge a Frog', 'What is Dodge a Frog?'], ['TryOn Fitz', 'What was your part in TryOn Fitz?'], ['Open source', 'Were your PyCon pull requests merged?'], ['Model evaluation', 'What was wrong with the harness’s defense comparison?'], ['This portfolio', 'Is this a real AI chatbot?']],
  },
  research: {
    intro: 'What makes a convincing answer worth trusting? I’ve studied how a debate coach uses evidence and what a verifier can establish about a model’s output. In a separate housing study, I traced a national pattern back to data for 3,114 counties.',
    overview: 'Tell me about your research',
    questions: [['AI verification', 'What does verifier acceptance actually establish?'], ['Debate Coach role', 'What did you contribute to Debate Coach?'], ['Gen Z housing', 'What data problem did you correct in the Gen Z study?'], ['Adaptive learning', 'Did adaptive learning improve student outcomes?'], ['Literature survey', 'Is the literature survey published?'], ['Verification status', 'Have the HadAgent fixes been independently verified?']],
  },
  security: {
    intro: 'At Kean’s Center for Cybersecurity, I’ve classified incidents affecting nonprofits, set up a smart-home lab and helped plan how to power a mobile teaching lab. I’ve also taught students how ciphers work and discussed cyber risk on campus radio.',
    overview: 'Tell me about your internships',
    questions: [['Incident research', 'How did you classify nonprofit cyber incidents?'], ['Mobile ACDC', 'Is Mobile ACDC’s solar integration deployed?'], ['On the radio', 'What did you discuss on the radio?'], ['Radio recording', 'Where can I watch the C.Y.B.E.R. Talk recording?'], ['Teaching', 'How did you teach cryptography at STEaM Camp?'], ['Hardware debugging', 'What happened with the IoT lab’s keypad?']],
  },
  experience: {
    intro: 'After struggling with data structures myself, I became a peer mentor for students working through the same problems. At Kean I also help run two cybersecurity clubs. In Seoul I helped an international youth delegation draft policy recommendations.',
    overview: 'What campus leadership roles do you hold?',
    questions: [['NextGen Cyber', 'When did you join NextGen Cyber?'], ['WiCyS', 'What do you do as WiCyS Secretary?'], ['Code Samurai', 'How do you approach peer mentoring?'], ['Seoul exchange', 'What did you contribute at IFWY in Seoul?'], ['Campus connections', 'How did New Orleans lead to PHD4FREE!?'], ['SelectSolar', 'Was SelectSolar ever built?']],
  },
  industry: {
    intro: 'My industry résumé focuses on software projects, cybersecurity internships and peer mentoring. The supporting work shows how I tested software, worked through hardware failures and explained technical decisions to others.',
    overview: 'What are your technical skills?',
    questions: [['Technical skills', 'What are your technical skills?'], ['Internships', 'What did you do at your summer internship?'], ['Projects', 'How does CougarCTF use automated checks?'], ['Security tools', 'What security tools do you use?'], ['Why hire me', 'Why should we hire you?'], ['Availability', 'What kind of role are you looking for?']],
  },
  research_resume: {
    intro: 'My research résumé covers language-model evaluation, adaptive tutoring and a county-level housing study. The supporting work includes the methods, findings and presentations behind those entries.',
    overview: 'Tell me about your research',
    questions: [['Research overview', 'Tell me about your research'], ['Verification study', 'What does the HadAgent study not establish?'], ['Adaptive learning', 'What data did the adaptive-learning project use?'], ['Data methods', 'How did you handle geographic data and missing rents?'], ['Citation audit', 'What happened with Debate Coach’s citations?'], ['Survey methods', 'What approaches does the inference survey compare?']],
  },
  activity: {
    intro: 'I’ve tested early Roblox builds since 2018. Off the test server, I play THE FINALS and make playlists. Pick a playlist to hear it and see the frog change outfits.',
    overview: 'Tell me about your hobbies',
    questions: [['Games & music', 'What is on your Off duty page?'], ['Playlists', 'Which playlists did you make?'], ['Outfits', 'Does the frog have different outfits?'], ['Minecraft roots', 'How did you get into computer science?'], ['Playtesting', 'How long have you been a Q/A tester?'], ['Tester role', 'What do you do as a playtester?']],
  },
};

export function contextualQuestion(query, section) {
  const normalized = query.toLowerCase().trim().replace(/[?!.]+$/, '').replace(/\s+/g, ' ');
  return SECTION_GUIDES[section] && /^(what is this|what's this|what is this (page|section)|what's this (page|section)|tell me about (this|this page|this section)|explain (this|this page|this section)|what am i looking at)$/.test(normalized)
    ? SECTION_GUIDES[section].overview : query;
}
