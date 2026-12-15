import test from 'node:test';
import assert from 'node:assert/strict';
import { createPortfolioGuide } from '../src/chat-engine.js';
import { TABS, TIMELINE } from '../src/content.js';
import { richText } from '../src/rich-text.js';

test('the software engineering class points to TryOn Fitz and distinguishes personal and team work', () => {
  const guide = createPortfolioGuide();
  for (const prompt of ['SWE project', 'Tell me about the software engineering class', 'CPS4301', 'CPS 4301', 'TryOn', 'What is Fitz?']) {
    guide.resetConversation();
    const overview = guide.answerQuestion(prompt);
    assert.equal(overview.topicId, 'fitz', prompt);
    assert.match(overview.body, /catalog.*mannequin/);
    assert.ok(richText(overview.body).includes('href="#/projects/fitz-virtual-try-on"'));
  }
  guide.resetConversation('projects', 'fitz-virtual-try-on');
  assert.match(guide.answerQuestion('What was his role here?').body, /user stories and use-case diagram.*AI-assisted/s);
  assert.match(guide.answerQuestion('Who else worked on it?').body, /Maryam Ahmed.*Caleb Campbell.*Michael Sarfo/);
  assert.match(guide.answerQuestion('What did the team find in the walkthrough?').body, /stock mannequin/);
  const status = guide.answerQuestion('Did you ship this to customers?');
  assert.ok(richText(status.body).includes('href="https://tryon-fitz-sprint1.onrender.com/"'));
  assert.match(status.body, /November 5, 2026.*don’t have evidence of a commercial release/s);
  assert.ok(richText(guide.answerQuestion('Can I see the source?').body).includes('href="https://github.com/sarfooo/TryOn-Fitz"'));
  guide.resetConversation();
  assert.match(guide.answerQuestion('Tell me about your SWE').body, /If you mean my Software Engineering course/);
  assert.notEqual(guide.answerQuestion('What SWE internships are you looking for?').topicId, 'fitz');
  assert.notEqual(guide.answerQuestion('Tell me about the Society of Women Engineers').topicId, 'fitz');
});

test('a named TryOn role question answers Matthew’s contribution even after a different project', () => {
  const guide = createPortfolioGuide();
  const questions = ['What was your role in TryOn Fitz?', 'What was his role in the SWE class?', 'What was your part in TryOn?'];
  for (const question of questions) {
    for (const previous of [null, 'Tell me about PocketWatch']) {
      guide.resetConversation();
      if (previous) assert.equal(guide.answerQuestion(previous).topicId, 'hackathon');
      const reply = guide.answerQuestion(question);
      assert.equal(reply.topicId, 'fitz', question);
      assert.equal(reply.noteId, 'role', question);
      assert.match(reply.body, /user stories and use-case diagram/);
    }
  }
});

test('ownership questions inherit the active project and preserve an explicit project switch', () => {
  const guide = createPortfolioGuide();
  guide.resetConversation('research', 'debate-coach');
  for (const q of ['Was he the only person who built it?', 'Did he build it on his own?', 'Was it a solo project?']) {
    const reply = guide.answerQuestion(q);
    assert.equal(reply.noteId, 'role', q);
    assert.match(reply.body, /helped fine-tune/, q);
  }
  const next = guide.answerQuestion('Did he build PocketWatch alone?');
  assert.equal(next.topicId, 'hackathon');
  assert.match(next.body, /team hackathon prototype/);
  const education = guide.answerQuestion('Changing gears, what does Matthew study?');
  assert.equal(education.noteId, 'education');
});

test('general teamwork questions offer documented examples with named cards', () => {
  const guide = createPortfolioGuide();
  for (const q of ['Has he worked with a team before?', 'Have you collaborated with other people before?']) {
    const reply = guide.answerQuestion(q);
    assert.match(reply.body, /helped fine-tune.*two other students/);
    assert.deepEqual(reply.actions.map(a => a.card), ['debate-coach', 'cougarctf-2027']);
  }
});

test('a written entry and a second recommendation stay on the active AI tour', () => {
  const guide = createPortfolioGuide();
  const intro = guide.answerQuestion("I'm here for the AI work. Which project would you open first?");
  assert.equal(intro.topicId, 'debate_coach');
  const entry = guide.answerQuestion('Do you have a project page I can read?');
  assert.match(entry.body, /\[Open Debate Coach\]\(#\/research\/debate-coach\)/);
  const next = guide.answerQuestion('What would be the next project worth seeing?');
  assert.equal(next.topicId, 'llm_harness');
});

test('visitors can start with touch, keyboard or a direct HTML route', () => {
  const guide = createPortfolioGuide();
  const stage = guide.answerQuestion('I just landed here. What can I do on this stage?');
  assert.match(stage.body, /^Pick a drink.*ask the frog.*#\/projects/);
  const phone = guide.answerQuestion('Can I navigate without a physical keyboard?');
  assert.match(phone.body, /^A keyboard is optional.*tap \*\*Choose a drink\*\*.*\*\*Enter\*\* or \*\*Space\*\*/);
  assert.match(phone.body, /#\/projects/);
  const section = guide.answerQuestion('How can I get to the projects from here?');
  assert.equal(section.actions[0].tab, 'projects');
  const plain = guide.answerQuestion('Can I open the text-only version?');
  assert.deepEqual(plain.actions.map(a => a.tab), ['projects', 'timeline']);
  assert.match(plain.body, /\[Projects\]\(#\/projects\).*\[Timeline\]\(#\/timeline\)/);
  assert.equal(guide.answerQuestion('What is his private phone number?').behavior, 'privacy');
});

const conversation = (...prompts) => {
  const guide = createPortfolioGuide();
  return prompts.map(prompt => guide.answerQuestion(prompt));
};

test('card-relative role and duration questions use the card the visitor opened', () => {
  const guide = createPortfolioGuide();
  for (const [tab, card, topic] of [['projects', 'pocketwatch', 'hackathon'], ['research', 'debate-coach', 'debate_coach']]) {
    guide.resetConversation(tab, card);
    for (const prompt of ['What did he do here?', 'What was his role here?', 'What was his role on this project?']) {
      const reply = guide.answerQuestion(prompt);
      assert.deepEqual([reply.topicId, reply.noteId], [topic, 'role'], prompt);
    }
  }
  guide.resetConversation('projects', 'pocketwatch');
  assert.match(guide.answerQuestion('How long did it take?').body, /overnight sprint/i);
  assert.match(guide.answerQuestion('Who built it with him?').body, /Emmanuel Babayemi.*Vincent Pronel/);
  assert.match(guide.answerQuestion('Can I try it?').actions[0].href, /^https:\/\/mvb-kuhacks\.vercel\.app/);
});

test('counts, unknown details and source requests keep the active project', () => {
  const guide = createPortfolioGuide();
  guide.resetConversation('projects', 'llm-red-team-harness');
  assert.match(guide.answerQuestion('How many prompts did it run?').body, /28 probes on 2 local models/);
  for (const prompt of ['Was that peer reviewed?', 'How many paid subscribers did it have?']) {
    const reply = guide.answerQuestion(prompt);
    assert.deepEqual([reply.topicId, reply.behavior], ['llm_harness', 'missing'], prompt);
  }
  assert.match(guide.answerQuestion('Who else worked on it?').body, /Independent builder with AI assistance/i);
  assert.equal(guide.answerQuestion('Can I see the repo?').actions[0].href, TABS.projects.cards.find(c => c.id === 'llm-red-team-harness').link);
});

test('difficulty, authorship and publications stay distinct from approximate project names', () => {
  const guide = createPortfolioGuide();
  for (const prompt of ['hardest', 'What was the hardest build?']) {
    guide.resetConversation();
    assert.match(guide.answerQuestion(prompt).body, /haven’t ranked/);
  }
  guide.resetConversation('projects', 'pocketwatch');
  assert.equal(guide.answerQuestion('What was the hardest part?').topicId, 'hackathon');
  assert.equal(guide.answerQuestion('Tell me about the harnes').topicId, 'llm_harness');
  guide.resetConversation();
  assert.match(guide.answerQuestion('Did ChatGPT make it lol?').body, /AI-assisted.*design direction/);
  assert.match(guide.answerQuestion('Has he published anything?').body, /no confirmed publication citation/);
});

test('a resume page keeps its PDF destination across an explanatory answer', () => {
  const guide = createPortfolioGuide();
  for (const section of ['research_resume', 'industry']) {
    guide.resetConversation(section);
    guide.answerQuestion('Tell me about your research');
    assert.equal(guide.answerQuestion('Can I download it?').actions[0].href, TABS[section].resume.pdf);
    assert.equal(guide.answerQuestion('Which one should a recruiter read?').actions[0].tab, 'industry');
  }
});

test('project evidence follows the named project, then follows the current subject', () => {
  const [harness, portfolio, itsSource, demo, teamRepo] = conversation(
    'Is the harness open source?', 'How was this site built?', 'Can I see the source?',
    'Can I see a demo of PocketWatch?', 'Can I see the source?',
  );
  for (const [reply, id] of [[harness, 'llm-red-team-harness'], [itsSource, 'interactive-3d-portfolio']]) {
    const project = TABS.projects.cards.find(card => card.id === id);
    assert.equal(reply.actions[0].href, project.link);
    assert.ok(reply.body.includes(project.link));
  }
  assert.equal(portfolio.topicId, 'portfolio');
  assert.match(harness.body, /license/);
  const references = TABS.projects.cards.find(card => card.id === 'pocketwatch').links;
  for (const [reply, kind] of [[demo, 'demo'], [teamRepo, 'source']]) {
    const { href } = references.find(link => link.kind === kind);
    assert.equal(reply.topicId, 'hackathon');
    assert.equal(reply.actions[0].href, href);
    assert.ok(reply.body.includes(href));
  }
});

test('harness ownership, study scope, publication and verification are distinct', () => {
  const [scope, evaluation, role, finding, survey, verification] = conversation(
    'How many probes did you run on the models?', 'How did you evaluate the answers?',
    'What part was yours?', 'Did you find real vulnerabilities?', 'Is the survey published?',
    'Did anyone verify your results?',
  );
  assert.match(scope.body, /28 probes on 2 local models/);
  assert.equal(evaluation.noteId, 'method');
  assert.match(role.body, /AI assistance/);
  assert.match(role.body, /28 probes on 2 local models/);
  assert.equal(finding.topicId, 'llm_harness');
  assert.equal(survey.noteId, 'status');
  assert.match(verification.body, /separate HadAgent study.*reported fixes.*do not independently verify the upstream fixes/);
});

test('role, scope and missing user metrics follow the correct work', () => {
  const [solar, policy, pay, paidMentoring, method, project, pipeline, limits] = conversation(
    'What did he do at SelectSolar?', 'And the policy?', 'How much do you want to be paid?',
    'Was he paid at Code Samurai?', 'How does he help someone get unstuck?', 'Tell me about PocketWatch',
    'How did the approval flow work?', 'How many users did it have?',
  );
  assert.match(solar.body, /proposed.*SelectSolar.*97 public upvotes.*remained a proposal/);
  assert.equal(solar.actions[0].card, 'ifwy-cornell');
  assert.match(policy.body, /extended producer responsibility/);
  assert.equal(pay.behavior, 'privacy');
  assert.equal(paidMentoring.topicId, 'samurai_paid');
  assert.equal(method.noteId, 'method');
  assert.equal(project.topicId, 'hackathon');
  assert.equal(pipeline.noteId, 'pipeline');
  assert.equal(limits.noteId, 'limits');
});

test('a requested year links actual events in chronological order', () => {
  const [overview, year, nextYear] = conversation('Walk me through your experience in order', 'What happened in 2024?', 'And 2025?');
  assert.equal(overview.behavior, 'timeline');
  assert.match(year.title, /2024/);
  const ids = [...nextYear.body.matchAll(/\]\(#\/timeline\/([-\w]+)\)/g)].map(match => match[1]);
  const events = ids.map(id => TIMELINE.find(event => event.id === id));
  assert.ok(events.length >= 2 && events.every(event => event.year === 2025));
  assert.deepEqual(events.map(event => event.dateTime), events.map(event => event.dateTime).sort());
});

test('the year guide can page through every recorded milestone, including PyCon', () => {
  const guide = createPortfolioGuide();
  const events = TIMELINE.filter(event => event.year === 2024);
  const replies = [guide.answerQuestion('What was Matthew up to in 2024?')];
  while (replies.at(-1).suggestions.includes('Show me more') && replies.length <= events.length) {
    replies.push(guide.answerQuestion('What else did you do that year?'));
  }
  const text = replies.map(reply => reply.body).join('\n');
  const ids = [...text.matchAll(/\]\(#\/timeline\/([-\w]+)\)/g)].map(match => match[1]);
  assert.deepEqual(ids.sort(), events.map(event => event.id).sort());
  assert.match(text, /May 15–23, 2024.*PyCon/);
  const next = guide.answerQuestion('Actually, I meant 2023.');
  assert.match(next.title, /2023/);
  assert.doesNotMatch(next.body, /2024/);
  assert.equal(guide.answerQuestion('What did you do at PyCon in 2024?').topicId, 'pycon');
});

test('a Dean’s List question and its verification follow-up use the academic term', () => {
  const guide = createPortfolioGuide();
  const terms = TIMELINE.filter(event => event.id.startsWith('deans-list-'));
  const all = guide.answerQuestion('Which semesters did Matthew make the Dean’s List?');
  for (const event of terms) assert.ok(all.body.includes(`[${event.date}](#/timeline/${event.id})`));
  const recorded = terms.find(event => event.honorSource === 'roster');
  assert.ok(recorded, 'a named public award provides a recipient-level verification case');
  const byYear = guide.answerQuestion(`What about ${recorded.year}?`);
  assert.match(byYear.title, /Dean’s List/);
  assert.ok(byYear.body.includes(recorded.date));
  const source = guide.answerQuestion('Where can I verify that?');
  assert.ok(richText(source.body).includes(`href="${recorded.link}"`));
  const notified = guide.answerQuestion('When did Kean announce the fall 2024 Dean’s List?');
  assert.match(notified.body, /Fall 2024.*2025.*May 6/);
  const unverified = terms.find(event => event.honorSource !== 'roster');
  if (unverified) {
    guide.resetConversation('timeline', unverified.id);
    const evidence = guide.answerQuestion('Official website?');
    assert.ok(evidence.body.includes(unverified.date));
    assert.match(evidence.body, unverified.honorSource === 'letter' ? /Dean’s List letter and transcript.*private/ : /don’t have a university announcement naming me/);
  }
  const missing = guide.answerQuestion('Did you make the Dean’s List in fall 2020?');
  assert.match(missing.body, /don’t have a Dean’s List entry for \*\*Fall 2020/);
  assert.doesNotMatch(missing.body, /didn’t make|wasn’t on/);
});

test('new coursework and attendance questions land on dated work, with a grounded source follow-up', () => {
  const guide = createPortfolioGuide();
  const interview = guide.answerQuestion('What was the SRE interview about?');
  assert.equal(interview.actions[0].card, 'site-reliability-interview');
  assert.match(guide.answerQuestion('Can I have the link?').body, /don’t have a public source/);
  const essay = guide.answerQuestion('Tell me about the essay on Hamlet and Woh');
  assert.equal(essay.actions[0].card, 'hamlet-woh-essay');
  const attendance = guide.answerQuestion('Which events did he attend in 2024?');
  assert.match(attendance.body, /WiCyS/);
  assert.doesNotMatch(attendance.body, /Foundations of Cybersecurity|Dean’s List/);
});

test('Google course certificates retain their issuer and their actual verification URLs', () => {
  const guide = createPortfolioGuide();
  const courses = TIMELINE.filter(event => event.credentialIssuer === 'Google' && event.year === 2024);
  assert.equal(courses.length, 2);
  const overview = guide.answerQuestion('Which Google cybersecurity courses did you finish in 2024?');
  for (const event of courses) assert.ok(overview.body.includes(`#/timeline/${event.id}`));
  const issuer = guide.answerQuestion('Who issued them?');
  assert.match(issuer.body, /Google/);
  for (const event of courses) assert.ok(richText(issuer.body).includes(`href="${event.link}"`));
  const detail = guide.answerQuestion('Tell me about the second one');
  assert.equal(detail.title, [...courses].sort((a, b) => a.dateTime.localeCompare(b.dateTime))[1].title);
  const limit = guide.answerQuestion('Is that the full professional certificate?');
  assert.match(limit.body, /individual courses.*don’t have a completion record for the whole professional certificate/);
  const named = guide.answerQuestion('Tell me about Foundations of Cybersecurity');
  assert.equal(named.actions[0].card, 'google-foundations-of-cybersecurity');
  assert.equal(guide.answerQuestion('Did the PyCon pull requests get merged?').topicId, 'pycon');
});

test('annual certificate questions include CITI and distinguish personal evidence from a program page', () => {
  const guide = createPortfolioGuide();
  const citi = TIMELINE.find(event => event.id === 'citi-research-ethics');
  const overview = guide.answerQuestion('What certifications did you earn in 2024?');
  assert.ok(overview.body.includes(`#/timeline/${citi.id}`));
  assert.match(overview.body, /Foundations of Cybersecurity/);
  assert.doesNotMatch(overview.body, /whole professional certificate/);
  const sources = guide.answerQuestion('Where can I verify that?');
  assert.ok(sources.body.includes(citi.evidenceNote));
  assert.ok(richText(sources.body).includes(`href="${citi.link}"`));
  assert.doesNotMatch(guide.answerQuestion('Which Google courses did you finish in 2024?').body, /CITI/);
});

test('LSAMP evidence distinguishes a selection from conference attendance', () => {
  const guide = createPortfolioGuide();
  const event = TIMELINE.find(item => item.id === 'lsamp-scholar-selection');
  const selection = guide.answerQuestion('Did Matthew attend the LSAMP conference?');
  assert.ok(selection.body.includes(event.desc));
  assert.ok(selection.body.includes(event.evidenceNote));
  assert.match(selection.body, /select/i);
  assert.match(selection.body, /can’t confirm attendance/);
  const followup = guide.answerQuestion('Did he actually attend it?');
  assert.ok(followup.body.includes(event.evidenceNote));
  const source = guide.answerQuestion('Can I see the source?');
  assert.ok(source.body.includes(event.evidenceNote));
  assert.ok(richText(source.body).includes(`href="${event.link}"`));
  assert.doesNotMatch(guide.answerQuestion('Which events did he attend in 2024?').body, /LSAMP/);
});

test('mascot capabilities stay distinct from questions about the person', () => {
  const [operation, speech, identity, drink, person] = conversation(
    'wut does the frog do lol', 'Can the frog talk?', 'Is the frog Matthew?', 'Which drink should I pick?', 'What does the frog do for fun?',
  );
  assert.equal(operation.noteId, 'interaction');
  assert.match(speech.body, /speech bubble/);
  assert.match(identity.body, /Matthew Ngoy.*person.*3D mascot/);
  assert.match(drink.body, /Mountain Dew/);
  assert.equal(drink.actions[0].tab, 'projects');
  assert.equal(person.topicId, 'hobbies');
});

test('partial proper names suggest real subjects without presenting guesses as facts', () => {
  const [ctf, npc] = conversation('Cougar fest?', 'NPC ... something with incident investigations?');
  for (const [answer, name] of [[ctf, /CougarCTF/], [npc, /NPCIR/]]) {
    assert.equal(answer.behavior, 'clarify');
    assert.match(answer.body, name);
  }
  assert.equal(conversation(npc.suggestions[0])[0].topicId, 'npcir');
});

test('temporary qualifiers do not turn an unrelated question into a work update', () => {
  const [current, budget, workStyle, stress] = conversation(
    'Which projects are you focused on lately?', 'What is the budget right now?',
    'Would you prefer to work remotely or in person?', 'How do you handle stress?',
  );
  assert.equal(current.behavior, 'current');
  assert.notEqual(budget.behavior, 'current');
  assert.equal(workStyle.behavior, 'missing');
  assert.match(workStyle.body, /haven’t listed.*work-location/);
  assert.notEqual(stress.noteId, 'github');
});

test('recruiter signals distinguish hiring decisions, actual deadline evidence and anonymous research', () => {
  const [pitch, anecdote, firstStudy, interviewMethod] = conversation(
    'Why should our team shortlist Matthew for this position?', 'How did he manage a tight turnaround?',
    'Where did he first start doing research?', 'How did Debate Coach use interviews?',
  );
  assert.equal(pitch.behavior, 'availability');
  assert.match(pitch.body, /CougarCTF.*summer internship/is);
  assert.equal(anecdote.topicId, 'hackathon');
  assert.equal(firstStudy.topicId, 'iuse2025');
  assert.equal(interviewMethod.topicId, 'debate_coach');
});

test('cross-turn evidence stays with its subject and yields to a newly named one', () => {
  const [source, collection, count, publication, switchTopic] = conversation(
    'What is NPCIR?', 'Where did he collect those incidents?', 'What was the count?',
    'Were the reports ever shared publicly?', 'Were the HadAgent fixes independently verified?',
  );
  assert.equal(source.topicId, 'npcir');
  assert.equal(collection.noteId, 'method');
  assert.equal(count.noteId, 'limits');
  assert.equal(publication.behavior, 'missing');
  assert.equal(publication.topicId, 'npcir');
  assert.equal(switchTopic.topicId, 'research_verification');
  assert.equal(switchTopic.noteId, 'status');
});

test('compound profile facts, links and follow-ups keep one truthful answer', () => {
  const [education, contact, languages, known, ctf, role, privateDetail] = conversation(
    'Tell me Matthew’s degree, school and GPA.', 'Which email address and GitHub should I use?',
    'What coding languages does he know, and can he program in Elixir?',
    'Which programming languages does he use? Does he know Python?',
    'Who was on the CTF and what tools did they use?', 'What part was yours?',
    'What are his GPA and private phone number?',
  );
  assert.match(education.body, /3\.52[\s\S]*Kean University[\s\S]*May 2027/);
  assert.ok(contact.actions.some(a => a.href === 'https://github.com/Vaunty'));
  assert.ok(contact.actions.some(a => a.href?.startsWith('mailto:')));
  assert.match(languages.body, /Python[\s\S]*don’t list \*\*elixir\*\*/i);
  assert.doesNotMatch(known.body, /don’t list/);
  assert.equal(ctf.topicId, 'cougarctf');
  assert.match(ctf.body, /two teammates[\s\S]*Docker/);
  assert.equal(role.topicId, 'cougarctf');
  assert.equal(privateDetail.behavior, 'privacy');
});

test('a public contact request wins over a compliment or a previously discussed project', () => {
  const [contact, , connect, thirdParty] = conversation(
    'I liked this site. How can I get in touch with Matthew?',
    'Show me PocketWatch', 'How do I reach out to him about working together?',
    'How did he get in touch with his teammates?',
  );
  for (const reply of [contact, connect]) {
    assert.equal(reply.topicId, 'contact');
    assert.equal(reply.noteId, 'overview');
    assert.match(reply.body, /ngoym@kean\.edu/);
    assert.ok(reply.actions.some(action => action.href?.startsWith('mailto:')));
  }
  assert.notEqual(thirdParty.topicId, 'contact');
});

test('a visitor can ask about a build and its tools, campus roles, and phone navigation', () => {
  const [build, campus, experience, phone] = conversation(
    'What has he built and which technologies does he use?',
    'What are his campus roles?', 'Can I read about his experience?',
    'How do I navigate the site on a phone?',
  );
  assert.match(build.body, /PocketWatch.*Puppeteer.*Snowflake/s);
  assert.match(build.body, /Python.*SQL.*Docker/);
  for (const reply of [campus, experience]) assert.match(reply.body, /Code Samurai.*WiCyS.*#\/experience/s);
  assert.match(phone.body, /Choose a drink.*Focused Question.*Back to vending machine/);
});

test('a routed project can answer pronouns and show the evidence that project actually lists', () => {
  const g = createPortfolioGuide();
  g.resetConversation('research', 'debate-coach');
  assert.match(g.answerQuestion('What did he contribute to it?').body, /helped fine-tune/);
  const pair = g.answerQuestion('How does Debate Coach work and what was Matthew’s part in it?');
  assert.deepEqual(pair.noteIds, ['method', 'role']);
  assert.ok(pair.suggestions.every(question => !/what did you contribute/i.test(question)));
  g.resetConversation('projects', 'llm-red-team-harness');
  assert.match(g.answerQuestion('Where can I see the code for it?').body, /github\.com\/Vaunty\/legacy-red-team-harness/i);
  g.resetConversation('projects', 'unknown-card');
  assert.notEqual(g.answerQuestion('What did he contribute to it?').topicId, 'llm_harness');
});

test('game and music follow-ups distinguish undocumented details from playback controls', () => {
  const [gear, channel, close] = conversation(
    'What is his usual loadout in THE FINALS?',
    'Does he stream it anywhere?', 'How can I turn off the music?',
  );
  assert.match(gear.body, /loadout.*notes/);
  assert.match(channel.body, /haven’t listed a Twitch/);
  assert.match(close.body, /Pause.*Close Spotify player and stop playback/);
});

test('site mechanics distinguish local answers, job location and ordinary navigation', () => {
  const [build] = conversation('How did Matthew build this website?');
  assert.match(build.body, /Blender and three.js.*vending machine/);
  const [chat, server, section, remote] = conversation(
    'Is the chat processed locally?', 'Does that use cloud servers?',
    'How can I reach the experience tab?', 'Can he work on-site?',
  );
  assert.equal(chat.noteId, 'how');
  assert.match(server.body, /no remote AI or server request/);
  assert.equal(section.actions[0].tab, 'experience');
  assert.match(section.body, /#\/experience/);
  assert.equal(remote.behavior, 'missing');
});

test('asking about family cannot borrow a student count from the teaching notes', () => {
  const g = createPortfolioGuide();
  g.resetConversation('security', 'steam-camp');
  for (const prompt of ['Does Matthew have any children?', 'Is he a dad?', 'Does he have a kid of his own?']) {
    const answer = g.answerQuestion(prompt);
    assert.equal(answer.behavior, 'privacy', prompt);
    assert.doesNotMatch(answer.body, /60|students/);
  }
  const teaching = g.answerQuestion('How many kids did he teach at STEaM Camp?');
  assert.equal(teaching.topicId, 'steam_camp');
  assert.match(teaching.body, /60/);
});

test('a suggested mentoring follow-up stays with the appointment that offered it', () => {
  const g = createPortfolioGuide();
  g.resetConversation('experience','code-samurai-volunteer-peer-mentor');
  const heard = g.answerQuestion('How many hours did you volunteer as a mentor?');
  const question = heard.suggestions.find(prompt => prompt.includes('stuck'));
  assert.ok(question);
  const help = g.answerQuestion(question);
  assert.equal(help.topicId, 'samurai_volunteer');
  assert.match(help.body, /next debugging or query step/);
  const paid = g.answerQuestion('Was he paid at Code Samurai?');
  assert.equal(paid.topicId, 'samurai_paid');
  assert.equal(g.answerQuestion('How does he help a student who gets stuck?').topicId, 'samurai_paid');
});

test('a visitor returning to a project gets its difficulty, tools and actual team scope', () => {
  const g = createPortfolioGuide();
  g.resetConversation('projects', 'cougarctf-2027');
  const queries = ['What was the most difficult part of building it?', 'Back on that first project, which tools did he use?', 'Who else helped with that?'];
  const [problem, stack, team] = queries.map(query => g.answerQuestion(query));
  for (const card of [problem, stack, team]) {
    assert.equal(card.topicId, 'cougarctf');
    assert.match(card.body, /#\/projects\/cougarctf-2027/);
  }
  assert.match(problem.body, /player-view audit/i);
  assert.match(stack.body, /Docker.*CTFd/);
  assert.match(team.body, /two teammates/i);
  assert.equal(g.answerQuestion('What stack did PocketWatch use?').topicId, 'hackathon');
});

test('CougarCTF distinguishes the event organizers, named repository contributors and Matthew’s work', () => {
  const guide = createPortfolioGuide();
  for (const card of [undefined, 'cougarctf-2027']) {
    guide.resetConversation('projects', card);
    for (const query of ['Who are the CougarCTF contributors?', 'Who organizes it?', 'Who are its GitHub contributors?', 'Does WiCyS organize CougarCTF?']) {
      const reply = guide.answerQuestion(query);
      assert.equal(reply.topicId, 'cougarctf', query);
      assert.equal(reply.noteId, 'team', query);
      assert.match(reply.body, /NextGen Cyber.*organizes CougarCTF.*club members help/);
      const html = richText(reply.body);
      for (const [name, handle] of [['Matthew Ngoy', 'Vaunty'], ['AJ Bayate', 'abayate'], ['Marvin Ayala', 'itsnotmarvin']]) {
        assert.match(html, new RegExp(`href="https://github.com/${handle}"[^>]*>${name}</a>`));
      }
      assert.match(reply.body, /reference-solver checks and player-view review/);
    }
    assert.equal(guide.answerQuestion('What did Matthew contribute to CougarCTF?').noteId, 'role');
    assert.match(guide.answerQuestion('Where is CougarCTF hosted on the $0 plan?').body, /CTFd behind Cloudflare Tunnel/);
    assert.match(guide.answerQuestion('Is it finished?').body, /active development/);
    assert.equal(guide.answerQuestion('Who contributed to Debate Coach?').topicId, 'debate_coach');
  }
});

test('NextGen membership, the two vice presidents and club officers have distinct answers', () => {
  const guide = createPortfolioGuide();
  guide.resetConversation('experience', 'nextgen-cyber');
  for (const query of ['When did you join?', 'When were you promoted?', 'When did Matthew become VP?', 'What month did you become vice president of NextGen Cyber?']) {
    const reply = guide.answerQuestion(query);
    assert.equal(reply.noteId, 'dates', query);
    assert.match(reply.body, /student member on \*\*October 22, 2025\*\*.*two vice presidents in \*\*December 2026\*\*/);
  }
  assert.equal(guide.answerQuestion('How many members does the club have?').behavior, 'missing');
  assert.equal(guide.answerQuestion('Is NextGen Cyber deployed?').behavior, 'missing');
  assert.match(guide.answerQuestion('Which competition does the club organize?').body, /CougarCTF 2027.*members help/);
  for (const query of ['Are you the only VP?', 'Who is the president of NextGen Cyber?']) {
    const reply = guide.answerQuestion(query);
    assert.equal(reply.noteId, 'team');
    assert.match(reply.body, /Sherwin Prince.*Matthew Ngoy.*two vice presidents.*Anthony Bayate is president/);
  }
  for (const [query, role, handle] of [
    ['Who is Marvin Ayala?', /Marvin Ayala is secretary and treasurer/, 'itsnotmarvin'],
    ['What does AJ Bayate do?', /Anthony Bayate is president/, 'abayate'],
  ]) {
    guide.resetConversation();
    const reply = guide.answerQuestion(query);
    assert.match(reply.body, role, query);
    assert.match(reply.body, /#\/experience\/nextgen-cyber.*#\/projects\/cougarctf-2027/);
    assert.match(richText(reply.body), new RegExp(`href="https://github.com/${handle}"`));
  }
  const leadership = guide.answerQuestion('What campus leadership roles do you hold?');
  for (const card of ['nextgen-cyber', 'wicys-secretary', 'code-samurai-paid-peer-mentor']) assert.ok(leadership.body.includes(`#/experience/${card}`));
  assert.match(guide.answerQuestion('What is your role in WiCyS?').body, /secretary/i);
  assert.equal(guide.answerQuestion('Who is the president of the United States?').behavior, 'fallback');
});

test('new visitors get a starting point, a section destination and the public profiles', () => {
  const [start, where, work, social, instagram] = conversation(
    'What would you suggest I check out?', 'Where do I go to see his projects?',
    'What sort of work does Matthew do?', 'Where can I find him online?', 'What is his Instagram?',
  );
  assert.match(start.body, /Start with .*#\/projects\/pocketwatch.*demo overnight/);
  assert.equal(where.actions[0].tab, 'projects');
  assert.match(work.body, /Kean University.*mentoring/);
  assert.match(social.body, /linkedin\.com.*github\.com/i);
  assert.match(instagram.body, /haven’t listed an Instagram/);
  assert.doesNotMatch(instagram.body, /instagram\.com/i);
});
