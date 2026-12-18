// Pixel-art icons (PixelLab) stand in for emoji everywhere. The code keeps using emoji in its
// strings; a watcher swaps each known emoji in the page for its icon, and the map's canvas
// bubbles draw the icon images directly.
const MAP = {
  '🪙': 'coin', '🪵': 'lumber', '🪨': 'stone', '🔩': 'metal', '🐾': 'paw', '😊': 'happy', '🙂': 'content', '😐': 'neutral', '😟': 'sad',
  '🏠': 'home', '🛍️': 'shop', '🔨': 'hammer', '🏛️': 'civic', '🎲': 'dice', '🌟': 'star-gold', '🏘️': 'homes', '🎭': 'theatre',
  '🛤️': 'road', '🌷': 'tulip', '📜': 'scroll', '🗺️': 'map', '☰': 'menu', '✔': 'check', '✕': 'cross', '🔒': 'lock', '📦': 'box',
  '👷': 'worker', '🎨': 'palette', '🧽': 'eraser', '🧹': 'broom', '🌿': 'sprout', '🌈': 'rainbow', '✨': 'sparkles', '🚧': 'roadblock',
  '✂️': 'scissors', '⭐': 'star', '★': 'star', '🎁': 'gift', '🧸': 'teddy', '🔔': 'bell', '🐟': 'fish', '🐠': 'koi', '🎣': 'rod',
  '🔴': 'bobber', '🍞': 'bread', '🥖': 'baguette', '🐱': 'cat', '🍀': 'clover', '❔': 'question', '✉️': 'envelope', '💌': 'loveletter',
  '🧭': 'compass', '🚂': 'train', '🚃': 'carriage', '🔭': 'telescope', '🕹️': 'joystick', '🪝': 'hook', '🪀': 'yoyo', '🕰️': 'clock',
  '🗼': 'lighthouse', '⛵': 'sailboat', '🌠': 'shooting', '🎉': 'party', '🏺': 'vase', '☀️': 'sun', '⛅': 'cloud', '🌧️': 'rain',
  '⛈️': 'storm', '🌨️': 'snow', '🌫️': 'fog', '🍃': 'leaf', '🌦️': 'showers', '🌌': 'aurora', '🌙': 'moon', '🏆': 'trophy', '⏳': 'hourglass', '⌛': 'hourglass',
};
// also match each emoji without its variation selector
for (const k of Object.keys(MAP)) if (k.endsWith('\uFE0F')) MAP[k.slice(0, -1)] = MAP[k];
const keys = Object.keys(MAP).sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
const RE = new RegExp('(' + keys.join('|') + ')\uFE0F?', 'g');

export const iconSrc = (name) => 'assets/icons/' + name + '.png';
export const ICON_IMG = {};
export function iconFor(emoji) { return MAP[emoji] || MAP[emoji.replace('\uFE0F', '')]; }

export async function loadIcons() {
  await Promise.all([...new Set(Object.values(MAP))].map((n) => new Promise((res) => {
    const i = new Image(); i.onload = () => { ICON_IMG[n] = i; res(); }; i.onerror = res; i.src = iconSrc(n);
  })));
}

function swapText(node) {
  const t = node.nodeValue;
  RE.lastIndex = 0;
  if (!RE.test(t)) return;
  RE.lastIndex = 0;
  const frag = document.createDocumentFragment();
  let last = 0, m;
  while ((m = RE.exec(t))) {
    if (m.index > last) frag.append(t.slice(last, m.index));
    const img = document.createElement('img');
    img.className = 'pi'; img.alt = m[0]; img.src = iconSrc(MAP[m[1]]); img.draggable = false;
    frag.append(img);
    last = m.index + m[0].length;
  }
  if (last < t.length) frag.append(t.slice(last));
  node.replaceWith(frag);
}
function walk(root) {
  if (root.nodeType === 3) { swapText(root); return; }
  if (root.nodeType !== 1 || root.tagName === 'SCRIPT' || root.tagName === 'STYLE') return;
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const list = [];
  while (tw.nextNode()) list.push(tw.currentNode);
  list.forEach(swapText);
}
export function watchIcons(root = document.body) {
  walk(root);
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'characterData') swapText(m.target);
      else m.addedNodes.forEach(walk);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true });
}
