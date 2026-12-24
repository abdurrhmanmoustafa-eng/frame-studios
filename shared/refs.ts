/** Notes on the reference videos in a Framewright folder, written from watching them. The videos stay in the person's own folder: they are studied, never copied. */
export interface RefNote { title: string; note: string; style: string }
const R = (title: string, style: string, note: string): RefNote => ({ title, style, note });
export const REF_NOTES: Record<string, RefNote> = {
  'kinetic-01': R('Orbiting words', 'orbit', 'A person lit in one loud colour while words travel along curves around them. The room changes colour on the beat: green, blue, violet, then black.'),
  'kinetic-02': R('Giant word behind the speaker', 'behind', 'Chunky ultramarine letters sit behind a cut-out speaker in a bright room. Small white words are scattered in front at different depths.'),
  'kinetic-03': R('Red room', 'redroom', 'Black room, one red light. A tall red word burns behind the speaker, a thin script word crosses it, then a hard cut to clean white.'),
  'kinetic-04': R('Soft red glow', 'softglow', 'Lowercase bold words with a gentle bloom, corner brackets and small game symbols, placed in the dark half of a red-lit room.'),
  'kinetic-05': R('One creator, many sets', 'sets', 'The same seated creator on white, black, blue and green sets. Each gets one key word and one object, with cards that tilt.'),
  'kinetic-06': R('Words in a silhouette', 'redroom', 'Type wraps a face in profile, lines stack in red and white, monochrome cut-outs sit in rounded frames.'),
  'kinetic-07': R('Poster punch', 'poster', 'One word stretched to the full height of a red-orange poster with a face showing through, then bold words that swing around the speaker.'),
  'kinetic-08': R('Radial words', 'radial', 'Greyscale rays spin behind a speaker, letters bend into a ring, then red outlined letters stack like stickers in a gold frame.'),
  'saas-01': R('Meadow launch', 'meadow', 'A calm product film: off-white and lime panels wipe across, a window floats over a painted meadow, one big search field takes the click.'),
  'saas-02': R('Night desk', 'nightdesk', 'A dark desk, an old monitor glowing, tall lime and orange letters standing in the room, then red heat silhouettes.'),
  'saas-03': R('Cut-shape showcase', 'cutshape', 'Off-white with product tiles scattered around a short line, then loud organic paper shapes in lime and navy behind web pages.'),
  'saas-04': R('Soft keys', 'softkeys', 'Lavender keycaps on pale grey that press, spread into a frame and spell the point, mixed with interview footage.'),
  'saas-05': R('Blue signal', 'bluesignal', 'Almost black, one electric blue. Short claims with a pixel symbol, pills joined by curved lines, counters and sliders.'),
  'saas-06': R('The message thread', 'thread', 'Opens inside a chat at huge scale, bubbles pushing up, then breaks into full-screen words and a glowing dial.'),
  'saas-07': R('Ember glass', 'ember', 'Black space with orange-lit solid shapes: letters with edit handles, then a turning glass cube between light bars.'),
  'saas-08': R('Drifting orb', 'gloss', 'A glossy orb drifts through blue sky, splits, becomes a button, then a voice wave.'),
  'saas-09': R('Mascot energy', 'mascot', 'Flat loud colour that changes every shot, a character with big eyes, gauge arcs, stickers and starbursts.'),
  'saas-10': R('Light lines', 'lightlines', 'Black with a cyan horizon glow. A white line curves across the frame and arrives at each short phrase.'),
  'saas-11': R('Glossy phone world', 'gloss', 'Clouds, violet bubbles and glassy interface pieces, then a music player swinging in deep perspective.'),
  'saas-12': R('Tilted board', 'tiltboard', 'A dashboard laid flat and flown over in 3D, then dark olive gradients with one lime signal colour.'),
  'saas-13': R('Paper mission', 'mission', 'Blush paper with grain, flat rocket and launch tower in orange and teal, curves with handles, tall display words.'),
  'saas-14': R('Clear blue', 'clearblue', 'White fading into blue, glossy blue buttons joined by thin lines, floating cards, one italic word per line.'),
  'saas-15': R('Listening', 'quiet', 'Words on crumpled pale paper, ripples around a round button, then large lyrics curving over a dark mask.'),
  'saas-16': R('Built in the wild', 'nightdesk', 'Jungle footage with interface panels, pixel lettering and a map game layered on top of the action.'),
  'saas-17': R('Window swarm', 'blackout', 'Pure black with dozens of thin monochrome windows, a cursor picking one, a single line of light opening a menu.'),
  'saas-18': R('Search story', 'meadow', 'Off-white with one search box at huge scale, type on a drawn curve, a card pulled forward, a blue highlight at the end.'),
  'saas-19': R('Pleated light', 'pleats', 'White centre with pink and violet light folded into vertical pleats at the edges, clean cards, a pattern of half circles.'),
  'saas-20': R('Etched green', 'etched', 'Black, halftone engravings of hands, houses and stacks, a neon green number, thin frames with corner handles.'),
  'saas-21': R('Quiet green', 'quiet', 'Near-black with a slow green haze. Tiny centred type and one bright pill. Very still.'),
  'saas-22': R('Red blur board', 'redblur', 'White with a hot red blur behind the words, a wall of rounded pictures, then the same idea in black.'),
  'saas-23': R('Star stickers', 'gloss', 'Glossy blue star with a face, stickers dropping into a folder over painted clouds, white glow letters.'),
  'vox-01': R('Case file', 'casefile', 'Letters on dark wood seen from above, hands placing pages, red marker over the lines that matter, a clean label for each.'),
  'vox-02': R('Leaked story', 'casefile', 'Night rooms, monitors and masks, with small captions on dark plates and a page where one line is highlighted.'),
  'vox-03': R('Gilded wall', 'gilded', 'Crimson damask wall, a gold frame that opens onto sky, a knight cut from an old engraving, chunky white words.'),
  'vox-04': R('Old trial', 'archive', 'Parchment and engravings, a bold italic date, painted scenes, then words alone drifting in the dark.'),
  'vox-05': R('Moon files', 'mooncase', 'Black and white moon, a rocket, front pages on wood and red labels stamped over the evidence.'),
  'vox-06': R('Night folklore', 'folklore', 'Charcoal and ember orange, webs, bats and bonfires, a photo pinned by red string, scattered italic words.'),
  'vox-07': R('Toy bricks', 'bricks', 'Saturated toy colours, yellow block letters, wood tables, a caricature founder and brick walls that build up.'),
};
/** Which reference videos teach each style. */
export const refsFor = (style: string) => Object.entries(REF_NOTES).filter(([, r]) => r.style === style).map(([k]) => k);
/** Pictures that carry a stock site's watermark or a fake transparency pattern. Never shown, never shipped. */
export const BAD_PICTURES = /^(gemini-7-in-outer-space-07|international-space-station-solar-array-09|space-shuttle-atlantis-and-its-02|view-of-skylab-space-station-10|marcus-paine-pilots-his-1941-12|airplane-png-sticker-vintage-object-09|vintage-airplane-png-sticker-transparent-02|newspaper-frame-png-vintage-illustration-06|newspaper-png-sticker-vintage-hand-08|vintage-newspaper-png-clipart-illustrati-02)\./;
