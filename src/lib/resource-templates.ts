export const resourceTemplates = [
  {
    slug: 'weekly-study-planner', title: 'Weekly study planner',
    summary: 'Choose one outcome for the week and make room for it in seven short sessions.',
    dateLabel: 'Week beginning', opening: 'By the end of this week I want to be able to…',
    sections: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    instruction: 'For each day, write the topic, the time available and one question you want to answer.',
    finish: 'Carry forward to next week',
  },
  {
    slug: 'reading-journal', title: 'Reading journal',
    summary: 'Keep one page for a book, a question it raised and an idea to revisit.',
    dateLabel: 'Reading date', opening: 'Book, author and pages read',
    sections: ['The idea in my own words', 'A passage to find again (page number)', 'Where this connects to my life', 'A question I still have'],
    instruction: 'Pick one idea you want to remember. Leave enough detail to find it again in the book.',
    finish: 'Something to try or read next',
  },
  {
    slug: 'monthly-reflection', title: 'Monthly reflection',
    summary: 'Review what took your time this month and decide what deserves it next month.',
    dateLabel: 'Month', opening: 'One moment I want to remember',
    sections: ['Something that worked', 'Something that took more energy than expected', 'A lesson to carry forward', 'One thing to change next month'],
    instruction: 'Choose a specific moment for each prompt. An ordinary day counts.',
    finish: 'The first small step',
  },
  {
    slug: 'personal-website-checklist', title: 'Personal website checklist',
    summary: 'Walk through a personal site before sharing it, from the introduction to its first published page.',
    dateLabel: 'Review date', opening: 'Site address and who it is for',
    sections: ['Introduction — can a visitor tell who made the site and where to begin?', 'Navigation — open every main link on a phone and with a keyboard.', 'Content — check headings, image descriptions and the byline on one article.', 'Publishing — check the page title, description, share preview and contact link.'],
    instruction: 'Test the live site once for each prompt. Write down the page and the next fix as you go.',
    finish: 'Fix before sharing',
  },
] as const;
