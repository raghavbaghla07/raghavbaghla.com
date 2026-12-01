import { gardenNotes } from './garden';
import { studyNotes } from './notebook';
import { resourceTemplates } from './resource-templates';

export interface DirectoryEntry {
  href: string;
  title: string;
  section: string;
  summary: string;
  keywords?: string;
}

export const collections: DirectoryEntry[] = [
  {href:'/writing/', title:'The Afterthoughts', section:'Writing', summary:'Personal essays about work, studying, and the things that stay with me.'},
  {href:'/books/', title:'The Bookshelf', section:'Reading', summary:'Book reflections, conversations and ideas from between the pages.', keywords:'communication when to leave a conversation'},
  {href:'/notebook/', title:'Raghav’s Notebook', section:'Learning', summary:'Study notes, worked examples and questions from my exam preparation.', keywords:'Telegram bot arithmetic practice'},
  {href:'/uses/', title:'Things I Use', section:'Recommendations', summary:'The tools behind this site and field notes on things I’ve used.', keywords:'Astro TypeScript Tiptap Supabase Vercel digital toolkit'},
  {href:'/projects/', title:'The Workshop', section:'Projects', summary:'Software, small experiments and the story behind this website.', keywords:'publishing studio Telegram Emmet'},
  {href:'/garden/', title:'The Garden', section:'Ideas', summary:'Connected notes on decisions, trade-offs and testing ideas.'},
  {href:'/resources/', title:'The Library', section:'Resources', summary:'Free printable worksheets, journals and a downloadable revision tracker.'},
  {href:'/creatives/', title:'Creatives', section:'Creative work', summary:'An Emmet explainer and other visual experiments.'},
];

export const directory: DirectoryEntry[] = [
  ...collections,
  {href:'/about/', title:'About Raghav', section:'About', summary:'Software engineering, reading and preparing for a government exam.'},
  {href:'/now/', title:'What I’m up to now', section:'Now', summary:'What I’m learning, writing and building.'},
  {href:'/newsletter/', title:'The Afterthoughts — Letters', section:'Newsletter', summary:'Follow new essays by email or RSS.'},
  {href:'/study/', title:'Your study dashboard', section:'Study tools', summary:'Track study time, subject progress and the countdown to your exam.'},
  {href:'/study/score-calculator/', title:'Negative marking calculator', section:'Study tools', summary:'Calculate a practice paper score using your exam’s marking scheme.'},
  {href:'/books/attitude-is-everything/', title:'The man in the next seat', section:'The Bookshelf', summary:'A bus journey and a conversation about Attitude Is Everything by Jeff Keller.'},
  {href:'/fieldnotes/', title:'Field notes', section:'Writing', summary:'The archive of published learning notes and product stories.'},
  {href:'/fieldnotes/revision-sheet/', title:'Active recall and revision sheet', section:'Resources', summary:'A printable worksheet for testing what you remember about a single topic.'},
  ...studyNotes.map(note => ({href:'/notebook/' + note.slug + '/', title:note.title, summary:note.summary, section:'Raghav’s Notebook', keywords:note.subject + ' ' + note.slug.replaceAll('-', ' ')})),
  ...resourceTemplates.map(template => ({href:'/resources/' + template.slug + '/', title:template.title, summary:template.summary, section:'Resources'})),
  ...gardenNotes.map(note => ({href:'/garden/' + note.slug + '/', title:note.title, summary:note.summary, section:'The Garden', keywords:note.stage})),
];
