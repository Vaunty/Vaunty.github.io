const entries = {
  course: ['research/debate-coach', 'timeline/debate-coach'],
  showcase: ['research/debate-coach', 'timeline/ur2phd-showcase'],
  sonder: ['projects/sonder', 'timeline/sonder-figbuild'],
  cornell: ['timeline/ifwy-cornell', 'experience/ifwy-explorer-seoul'],
  gmis: ['timeline/gmis-2025', 'research/adaptive-learning-with-llms'],
  spyder: ['projects/spyder-verse', 'timeline/spyder-verse'],
  radio: ['security/cyber-talk-wknj', 'timeline/radio-2026'],
  camp: ['security/steam-camp-teaching', 'timeline/steam-camp', 'security/summer-cybersecurity-internship'],
  google: ['timeline/google-foundations-of-cybersecurity'],
  tip: ['timeline/codepath-tip103'],
};

// A single record serves the dated milestone, section card and guide answer.
const posts = [
  {
    label: 'My account of building Debate Coach',
    href: 'https://www.linkedin.com/posts/matthewngoy_ur2phd-keanuniversity-airesearch-share-7455765199229480960-PDJm/',
    entries: entries.course, byMatthew: true,
  },
  {
    label: 'Vincent Pronel on presenting our poster',
    href: 'https://www.linkedin.com/posts/vincent-pronel_ur2phd-hci-airesearch-ugcPost-7457512108491100162-cMeW/',
    entries: entries.showcase, byMatthew: false,
  },
  {
    label: 'Kiana Nunez on presenting in New Orleans',
    href: 'https://www.linkedin.com/posts/kiananunez_ur2phd-cra-womenintech-ugcPost-7461621076813365248-N1h0/',
    entries: entries.showcase, byMatthew: false,
  },
  {
    label: 'Our graduate mentor’s workshop recap',
    href: 'https://www.linkedin.com/posts/karina-ponze-9373b05_ur2phd-eof-perseveranceaward-ugcPost-7457878773749682177-EaEY/',
    entries: entries.showcase, byMatthew: false,
  },
  {
    label: 'Kiana Nunez on our research team',
    href: 'https://www.linkedin.com/posts/kiananunez_ur2phd-cra-artificialintelligence-share-7455657588056199168-Znvz/',
    entries: entries.course, byMatthew: false,
  },
  {
    label: 'Vincent Pronel on the research course',
    href: 'https://www.linkedin.com/posts/vincent-pronel_ur2phd-undergraduateresearch-hci-share-7455722604516184064-vZ2S/',
    entries: entries.course, byMatthew: false,
  },
  {
    label: 'Karina Ponze on what we built',
    href: 'https://www.linkedin.com/posts/karina-ponze-9373b05_figmake2026-figmake-designforgood-share-7439513764456017920-ijDK/',
    entries: entries.sonder, byMatthew: false,
  },
  {
    label: 'Vincent Pronel’s Sonder design retrospective',
    href: 'https://www.linkedin.com/posts/vincent-pronel_figbuild2026-figma-devpost-share-7440091406083260416-F8OH/',
    entries: entries.sonder, byMatthew: false,
  },
  {
    label: 'Karina Ponze on the team behind Sonder',
    href: 'https://www.linkedin.com/posts/karina-ponze-9373b05_figbuild2026-figma-designthinking-ugcPost-7449135319238610944-wF9h/',
    entries: entries.sonder, byMatthew: false,
  },
  {
    label: 'Karina Ponze’s team announcement',
    href: 'https://www.linkedin.com/feed/update/urn:li:activity:7432923122149871616/',
    entries: entries.sonder, byMatthew: false,
  },
  {
    label: 'Vincent Pronel’s FigBuild announcement',
    href: 'https://www.linkedin.com/posts/vincent-pronel_figbuild2026-designathon-figma-share-7432936967107096576-567T/',
    entries: entries.sonder, byMatthew: false,
  },
  {
    label: 'Kiana Nunez’s FigBuild announcement',
    href: 'https://www.linkedin.com/posts/kiananunez_figbuild2026-figma-uxdesign-share-7433193741491912704-T7WX/',
    entries: entries.sonder, byMatthew: false,
  },
  {
    label: 'My Cornell Tech dialogue recap',
    href: 'https://www.linkedin.com/posts/matthewngoy_earlier-this-month-i-had-the-incredible-ugcPost-7370186890311786496-1jQP/',
    entries: entries.cornell, byMatthew: true,
  },
  {
    label: 'My repost of Karina Ponze’s Cornell shout-out',
    href: 'https://www.linkedin.com/posts/matthewngoy_cougarsclimbhigher-share-7369867411627331584-hDZi/',
    entries: entries.cornell, byMatthew: true,
  },
  {
    label: 'Karina Ponze’s original Cornell Tech post',
    href: 'https://www.linkedin.com/feed/update/urn:li:share:7369589842814345216/',
    entries: entries.cornell, byMatthew: false,
  },
  {
    label: 'My San Diego poster presentation',
    href: 'https://www.linkedin.com/posts/matthewngoy_gmis2025-edtech-ai-ugcPost-7382906084715413504-MwBN/',
    entries: entries.gmis, byMatthew: true,
  },
  {
    label: 'My recap of our Spyder Verse honorable mention',
    href: 'https://www.linkedin.com/posts/matthewngoy_keanuhackthis-ugcPost-7309378173115269120-TnRQ/',
    entries: entries.spyder, byMatthew: true,
  },
  {
    label: 'Sherwin Prince on our radio panel',
    href: 'https://www.linkedin.com/posts/sherwin-prince_people-say-radio-is-dead-but-share-7525590671500636161-i8jD/',
    entries: entries.radio, byMatthew: false,
  },
  {
    label: 'Kean thanks the STEaM Camp teaching team',
    href: 'https://www.linkedin.com/posts/kean-center-for-c-973347253_thats-a-wrap-on-hosting-our-fifth-year-of-ugcPost-7486386815784947712-yBAd/',
    entries: entries.camp, byMatthew: false,
  },
  {
    label: 'My Google certification announcement',
    href: 'https://www.linkedin.com/posts/matthewngoy_im-happy-to-share-that-ive-obtained-a-new-ugcPost-7170565036715814912-Qzk4/',
    entries: entries.google, byMatthew: true,
  },
  {
    label: 'Vincent Pronel on our breakout-room practice',
    href: 'https://www.linkedin.com/posts/vincent-pronel_codepath-certificate-ugcPost-7460370826916388864-BcLZ/',
    entries: entries.tip, byMatthew: false,
  },
];

export function linkedinPostsFor(tab, cardId) {
  const route = tab + '/' + cardId;
  return posts.filter(post => post.entries.includes(route));
}
