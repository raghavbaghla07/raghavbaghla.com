export const gardenStages = {
  Seedling: 'An open question with a first example.',
  Growing: 'An idea taking shape through examples and connections.',
  Evergreen: 'A developed explanation to come back to.',
} as const;

type GardenNote = {
  slug: string;
  title: string;
  summary: string;
  stage: keyof typeof gardenStages;
  updated: string;
  paragraphs: string[];
  prompt: string;
  related: string[];
  resource: { href: string; label: string };
  source: { href: string; label: string };
};

export const gardenNotes: GardenNote[] = [
  {
    slug: 'keeping-a-decision-journal',
    title: 'Keeping a decision journal',
    summary: 'What would the record of a choice look like if you wrote it before you knew the result?',
    stage: 'Seedling',
    updated: '2026-11-30',
    paragraphs: [
      'Suppose you choose three topics to revise for a test. One of them appears on the paper. It is tempting to call the plan a success. How much did you really know when you made it?',
      'In a set of experiments, Jonathan Baron and John Hershey showed people descriptions of decisions. Learning that a choice had turned out well led participants to judge the reasoning behind it more favourably. The information available to the original decision-maker had stayed the same.',
      'Try leaving a dated note before the test. Write down the topics you picked, why you picked them, and one reason you might be wrong. After the test, add what happened on a new line. Now the two accounts can sit beside each other.',
    ],
    prompt: 'How short could the first entry be and still tell you something a month later?',
    related: ['opportunity-cost'],
    resource: { href: '/resources/monthly-reflection/', label: 'Use the monthly reflection template' },
    source: { href: 'https://pubmed.ncbi.nlm.nih.gov/3367280/', label: 'Baron and Hershey, “Outcome Bias in Decision Evaluation”' },
  },
  {
    slug: 'opportunity-cost',
    title: 'Opportunity cost',
    summary: 'A free evening has a cost too. The clue is what you would have done with it.',
    stage: 'Growing',
    updated: '2026-11-30',
    paragraphs: [
      'There is half an hour left before dinner. You could finish a chapter, practise five questions, or take a walk. If you pick the chapter, which alternative would you actually have chosen next?',
      'Economists call the value of that next-best option the opportunity cost. If the walk was your second choice, its value is the cost of reading. Adding the walk and the five questions would count the same half-hour twice.',
      'A planner can make the trade easier to see. Next to a study session, write down the most important thing that will have to move. Sometimes the answer helps you keep the session. Sometimes it gives you a reason to change it.',
    ],
    prompt: 'Which activity would fill the space if you cancelled your next planned session?',
    related: ['keeping-a-decision-journal', 'counterexamples'],
    resource: { href: '/study/', label: 'Open the study dashboard' },
    source: { href: 'https://www.stlouisfed.org/open-vault/2020/march/three-ways-think-like-an-economist', label: 'Federal Reserve Bank of St. Louis, “3 Ways to Think Like an Economist”' },
  },
  {
    slug: 'counterexamples',
    title: 'What a counterexample can do',
    summary: 'A single carefully chosen example can show exactly where a rule breaks.',
    stage: 'Evergreen',
    updated: '2026-11-30',
    paragraphs: [
      'Take the claim “the average of two groups is always halfway between their averages.” Try it with a group of one person who scores 100 and a group of nine people who each score 50. The halfway point is 75. The ten scores add to 550, so their average is 55.',
      'The word “always” made the claim testable. One case that fits the stated conditions and breaks the rule is enough to disprove it. A counterexample also points to a better question. What happens if the two groups are the same size?',
      'The same habit is handy while reading. When a passage makes a sweeping claim, copy its exact wording into the margin. Look for an example within its scope. A claim about what usually happens can allow exceptions. A claim about every case cannot.',
    ],
    prompt: 'What condition would make the original statement about averages hold?',
    related: ['opportunity-cost'],
    resource: { href: '/notebook/combining-averages/', label: 'Work through the Notebook example on combining averages' },
    source: { href: 'https://math.libretexts.org/Bookshelves/Mathematical_Logic_and_Proof/Book%3A_Mathematical_Reasoning__Writing_and_Proof_%28Sundstrom%29/02%3A_Logical_Reasoning/2.04%3A_Quantifiers_and_Negations', label: 'Ted Sundstrom, “Quantifiers and Negations”' },
  },
];
