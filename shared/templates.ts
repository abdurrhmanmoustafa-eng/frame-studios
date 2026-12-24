import type { BuildOptions, StoryScene } from './types';
export interface Template {
  id: string; name: string; blurb: string; style: string; aspect: string; length: number; ask: { id: string; label: string; ph: string; long?: boolean }[];
  brief: (a: Record<string, string>) => string; board: (a: Record<string, string>) => Partial<StoryScene>[]; options?: Partial<BuildOptions>; needsUrl?: boolean;
}
const sc = (layout: string, duration: number, fields: any, transition = 'fade'): Partial<StoryScene> => ({ layout, duration, fields, title: fields.title || layout, transition: transition as any, narration: fields.say || '' });
const list = (s = '', d: string[]) => { const l = s.split(/\n|;/).map((x) => x.trim()).filter(Boolean); return l.length ? l.slice(0, 5) : d; };
const nm = (a: any) => a.name || 'Your product';
export const TEMPLATES: Template[] = [
  { id: 'launch', name: 'Launch video', blurb: 'Reveal a product, show why it matters, end on the call to action.', style: 'meadow', aspect: '16:9', length: 20,
    ask: [{ id: 'name', label: 'Product name', ph: 'Northwind' }, { id: 'line', label: 'What it does in one line', ph: 'Notes that organise themselves' }, { id: 'points', label: 'Three benefits, one per line', ph: 'Search everything\nWorks offline\nShare in a tap', long: true }, { id: 'cta', label: 'Call to action', ph: 'northwind.app' }],
    brief: (a) => `A launch video for ${nm(a)}: ${a.line || ''}. Benefits: ${list(a.points, []).join(', ')}. End on "${a.cta || 'Try it today'}".`,
    board: (a) => [sc('logo', 3.5, { title: nm(a), sub: 'Introducing' }), sc('title', 4, { title: a.line || 'Built to be simple', kicker: nm(a) }), sc('points', 6, { title: 'Why people switch', items: list(a.points, ['Fast', 'Simple', 'Yours']) }), sc('end', 4, { title: `Meet ${nm(a)}`, sub: a.cta || 'Try it today' })] },
  { id: 'explainer', name: 'Explainer', blurb: 'One question, answered step by step with narration.', style: 'layers', aspect: '16:9', length: 30, options: { narrator: true, captions: 'clean' },
    ask: [{ id: 'topic', label: 'Question to answer', ph: 'Why is the sky blue?' }, { id: 'points', label: 'Steps or facts, one per line', ph: 'Sunlight holds every colour\nAir scatters blue the most\nSo blue reaches you from everywhere', long: true }, { id: 'end', label: 'The takeaway', ph: 'Blue light bounces the most' }],
    brief: (a) => `An explainer that answers: ${a.topic}. Cover: ${list(a.points, []).join('; ')}. Takeaway: ${a.end || ''}.`,
    board: (a) => { const l = list(a.points, ['Start with what we see', 'Then look closer', 'And it makes sense']); return [sc('title', 4, { title: a.topic || 'How does it work?', kicker: 'Explained', say: a.topic }), ...l.map((x, i) => sc('title', 5, { title: x, kicker: `Step ${i + 1}`, say: x })), sc('quote', 4, { title: a.end || 'That is the whole idea.', sub: '', say: a.end })]; } },
  { id: 'ad', name: 'Ad', blurb: 'Hook, problem, offer. Fifteen seconds.', style: 'poster', aspect: '9:16', length: 15,
    ask: [{ id: 'hook', label: 'Opening hook', ph: 'Still editing by hand?' }, { id: 'name', label: 'Product name', ph: 'Northwind' }, { id: 'offer', label: 'Offer', ph: '30 days free' }, { id: 'cta', label: 'Call to action', ph: 'Tap to start' }],
    brief: (a) => `A 15 second vertical ad. Hook: ${a.hook}. Product: ${nm(a)}. Offer: ${a.offer}. Call to action: ${a.cta}.`,
    board: (a) => [sc('title', 3, { title: a.hook || 'Stop scrolling' }, 'cut'), sc('title', 3, { title: `Meet ${nm(a)}` }, 'slide-up'), sc('stat', 4, { value: a.offer || 'Free', sub: 'for new customers' }, 'zoom'), sc('end', 4, { title: a.cta || 'Start now', sub: nm(a) }, 'slide-up')] },
  { id: 'short', name: 'Short', blurb: 'A vertical fact or tip with captions.', style: 'mascot', aspect: '9:16', length: 25, options: { narrator: true, captions: 'pop' },
    ask: [{ id: 'topic', label: 'Topic', ph: 'Octopuses have three hearts' }, { id: 'points', label: 'Facts, one per line', ph: 'Two pump to the gills\nOne pumps to the body\nIt stops when they swim', long: true }],
    brief: (a) => `A vertical short about: ${a.topic}. Facts: ${list(a.points, []).join('; ')}. Fast, curious, funny.`,
    board: (a) => [sc('title', 3.5, { title: a.topic || 'Did you know?', kicker: 'Wait for it', say: a.topic }, 'cut'), ...list(a.points, ['Fact one', 'Fact two', 'Fact three']).map((x, i) => sc('title', 4.5, { title: x, kicker: `${i + 1}`, say: x }, 'slide-up')), sc('end', 3, { title: 'Follow for more', sub: '' }, 'zoom')] },
  { id: 'lyric', name: 'Lyric video', blurb: 'Words timed to a song you bring.', style: 'softglow', aspect: '16:9', length: 30,
    ask: [{ id: 'song', label: 'Song title', ph: 'Paper Moons' }, { id: 'artist', label: 'Artist', ph: 'The Night Shift' }, { id: 'points', label: 'Your lyrics, one line each', ph: 'Line one\nLine two\nLine three', long: true }],
    brief: (a) => `A lyric video for "${a.song}" by ${a.artist}. Lines supplied by the artist: ${(a.points || '').split('\n').join(' / ')}. Each line gets its own moment.`,
    board: (a) => [sc('title', 4, { title: a.song || 'Song title', sub: a.artist || 'Artist' }), ...(a.points || 'Your first line\nYour second line\nYour third line').split('\n').filter((x) => x.trim()).slice(0, 12).map((x) => sc('title', 3.5, { title: x }))] },
  { id: 'data', name: 'Data story', blurb: 'Turn a table into a point people remember.', style: 'tiltboard', aspect: '16:9', length: 20,
    ask: [{ id: 'topic', label: 'What the data shows', ph: 'Cycling doubled in five years' }, { id: 'points', label: 'Data as label: number, one per line', ph: '2022: 21\n2023: 26\n2024: 31\n2025: 38\n2026: 44', long: true }, { id: 'stat', label: 'Key number', ph: '2.1x' }, { id: 'source', label: 'Source', ph: 'City transport survey' }],
    brief: (a) => `A data story. Finding: ${a.topic}. Data: ${(a.points || '').split('\n').join(', ')}. Key number: ${a.stat}. Source: ${a.source}. Use only these numbers.`,
    board: (a) => [sc('title', 4, { title: a.topic || 'The trend is clear', kicker: 'Data story' }), sc('bars', 7, { title: a.topic || 'By the numbers', items: list(a.points, ['2022: 21', '2023: 26', '2024: 31', '2025: 38', '2026: 44']) }), sc('stat', 5, { value: a.stat || '2.1x', sub: a.source ? `Source: ${a.source}` : '' })] },
  { id: 'logo', name: 'Logo reveal', blurb: 'A five second opener for anything you make.', style: 'lightlines', aspect: '16:9', length: 5,
    ask: [{ id: 'name', label: 'Brand name', ph: 'Northwind' }, { id: 'line', label: 'Tagline', ph: 'Make it move' }], brief: (a) => `A five second logo reveal for ${nm(a)} with the tagline "${a.line}".`,
    board: (a) => [sc('logo', 5, { title: a.name || 'Your brand', sub: a.line || '' })] },
  { id: 'website', name: 'Website to video', blurb: 'Paste a link. It reads the page and builds the promo.', style: 'meadow', aspect: '16:9', length: 20, needsUrl: true,
    ask: [{ id: 'url', label: 'Website address', ph: 'https://yourwebsite.com' }, { id: 'focus', label: 'What to focus on (optional)', ph: 'The new pricing page' }],
    brief: (a) => `A promo video for the website ${a.url}. ${a.focus ? 'Focus on: ' + a.focus + '.' : ''}`,
    board: (a) => [sc('logo', 3, { title: a.siteName || 'Your site', sub: '' }), sc('title', 4, { title: a.headline || a.siteName || 'Your headline', kicker: a.siteName || '' }), sc('image', 6, { title: a.sub || 'See it in action', sub: '', image: a.shot || '' }), sc('end', 4, { title: a.headline || 'Take a look', sub: (a.url || '').replace(/^https?:\/\//, '').replace(/\/$/, '') })] },
];
