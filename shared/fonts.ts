/** Every font family in the library, sorted by what it is good for. */
const G: Record<string, string> = {
  'Heavy display': 'Anton|Archivo Black|Alfa Slab One|Bowlby One|Black Ops One|Days One|Fugaz One|Passion One|Paytone One|Righteous|Rubik Mono One|Russo One|Sigmar One|Titan One|Lalezar|Staatliches|Unbounded',
  'Tall and condensed': 'Bebas Neue|League Gothic|Big Shoulders|Barlow Condensed|Oswald|Fjalla One|Saira Extra Condensed|Sofia Sans Extra Condensed|Teko|Archivo Narrow',
  'Modern sans': 'Figtree|Geist|Afacad|Albert Sans|Archivo|Barlow|Be Vietnam Pro|Bricolage Grotesque|DM Sans|Epilogue|Exo 2|Familjen Grotesk|Funnel Display|Gabarito|Golos Text|Hanken Grotesk|Host Grotesk|Hubot Sans|IBM Plex Sans|Instrument Sans|Kanit|League Spartan|Lexend|Manrope|Mona Sans|Onest|Outfit|Plus Jakarta Sans|Readex Pro|Red Hat Display|Rethink Sans|Rubik|Schibsted Grotesk|Sora|Space Grotesk|Syne|Wix Madefor Display',
  'Technical': 'Chakra Petch|Orbitron|DM Mono|Geist Mono|IBM Plex Mono|JetBrains Mono|Martian Mono|Red Hat Mono|Sometype Mono|Space Mono',
  'Typewriter': 'Courier Prime|Cutive Mono|Special Elite',
  'Elegant serif': 'Abril Fatface|Bodoni Moda|Cormorant Garamond|Fraunces|Gloock|Instrument Serif|Libre Caslon Display|Playfair Display|Young Serif',
  'Book serif': 'Crimson Pro|IBM Plex Serif|Libre Baskerville|Lora|Newsreader|Old Standard TT|PT Serif|Source Serif 4|Spectral|Zilla Slab',
  'Rounded and friendly': 'Baloo 2|Bagel Fat One|Bubblegum Sans|Cherry Bomb One|DynaPuff|Fredoka|Grandstander|Lilita One|Luckiest Guy|Nunito|Quicksand|Sniglet|Varela Round|Bangers|Comic Neue',
  'Handwriting': 'Architects Daughter|Caveat Brush|Covered By Your Grace|Gochi Hand|Handlee|Indie Flower|Kalam|Mali|Nanum Pen Script|Pangolin|Patrick Hand|Permanent Marker|Reenie Beanie|Rock Salt|Shadows Into Light|Shantell Sans|Caveat',
  'Pixel and blackletter': 'VT323|Press Start 2P|UnifrakturCook',
};
export const FONT_GROUPS = Object.keys(G);
export const FONT_GROUP: Record<string, string> = Object.fromEntries(Object.entries(G).flatMap(([g, l]) => l.split('|').map((f) => [f, g])));
export const FONT_LIST = Object.keys(FONT_GROUP).sort((a, b) => a.localeCompare(b));
/** The catalogue as a model reads it. */
export const fontMenu = () => Object.entries(G).map(([g, l]) => `${g}: ${l.split('|').join(', ')}`).join('\n');
