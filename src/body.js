// Forge anatomical front/back body map (original SVG). Left-side shapes are mirrored for the right side.
const BASE = '#1c1c23';
const BASE_STROKE = '#2c2c38';
const LINE = '#0b0b0e';

// Sculpted athletic silhouette (left half mirrored around x = 100)
const SIL_HEAD_NECK = `
  <path d="M100,9 C112,9 119,17 119,30 C119,41 113,49 109,52 L110,61 C116,66 128,70 144,76 L144,82 L56,82 L56,76 C72,70 84,66 90,61 L91,52 C87,49 81,41 81,30 C81,17 88,9 100,9 Z"/>`;

const SIL_BODY_LEFT = `
  <!-- torso half -->
  <path d="M100,74 L58,76 C49,79 44,87 43,98 L38,140 C36,152 34,164 31,178 L26,214 C25,221 26,227 29,232 L25,244 C25,249 28,253 33,253 C38,253 41,248 42,240 L44,228 L49,212 C52,196 55,180 57,164 L61,134 L65,126 C64,148 66,172 69,194 C66,208 64,224 64,242 C64,274 68,304 72,326 C70,342 68,360 70,382 C72,396 74,406 75,414 L67,423 C65,426 68,429 75,429 L88,429 C92,429 94,426 93,421 L90,411 C91,398 94,380 94,362 C94,348 92,334 91,322 C94,302 96,278 97,246 L100,242 Z"/>`;

// Muscle paths (left side is drawn at x <= 100 and mirrored to x >= 100)
const SHAPES = {
  front: {
    traps: {
      left: `<path d="M91,58 C86,65 76,71 65,75 L73,83 C84,81 93,78 98,74 L97,62 Z"/>`,
    },
    front_delts: {
      left: `<path d="M65,77 C56,80 51,88 51,98 C53,106 60,111 66,110 C70,103 72,92 71,82 Z"/>`,
    },
    side_delts: {
      left: `<path d="M55,81 C46,85 42,96 42,109 C44,114 48,116 52,113 C52,103 52,91 56,83 Z"/>`,
    },
    chest: {
      left: `<path d="M98,84 C88,83 76,84 68,90 C65,99 65,112 70,120 C79,126 90,126 98,121 Z"/>`,
    },
    biceps: {
      left: `<path d="M51,115 C45,119 41,131 40,146 C40,156 44,163 49,164 C54,160 57,147 58,133 C58,123 56,117 51,115 Z"/>`,
    },
    forearms: {
      left: `<path d="M40,166 C35,174 32,190 30,210 C31,218 35,222 40,221 C44,212 48,196 51,179 C51,171 46,166 40,166 Z"/>`,
    },
    abs: {
      center: `
        <path d="M87,128 C91,126 96,126 99,128 L99,144 C95,146 90,146 86,144 Z"/>
        <path d="M101,128 C104,126 109,126 113,128 L114,144 C110,146 105,146 101,144 Z"/>
        <path d="M86,148 C90,147 95,147 99,148 L99,165 C95,167 90,167 86,164 Z"/>
        <path d="M101,148 C105,147 110,147 114,148 L114,164 C110,167 105,167 101,165 Z"/>
        <path d="M87,169 C91,168 95,168 99,169 L99,187 C95,189 91,188 88,185 Z"/>
        <path d="M101,169 C105,168 109,168 113,169 L112,185 C109,188 105,189 101,187 Z"/>
        <path d="M89,190 C93,189 97,189 100,190 C103,189 107,189 111,190 L108,210 C104,216 96,216 92,210 Z"/>`,
    },
    obliques: {
      left: `<path d="M68,125 C73,127 79,129 84,130 L84,188 C80,195 76,200 72,202 C69,183 66,154 68,125 Z"/>`,
    },
    quads: {
      left: `
        <path d="M71,226 C66,244 65,274 70,308 C73,314 77,316 80,312 C78,284 78,254 81,228 Z"/>
        <path d="M81,226 C79,254 79,286 82,315 C86,317 90,313 91,303 C93,276 92,248 89,226 Z"/>`,
    },
    adductors: {
      left: `<path d="M90,230 C93,246 94,268 93,288 C96,282 98,266 98,244 L97,232 Z"/>`,
    },
    calves: {
      left: `
        <path d="M71,334 C68,350 69,372 74,394 C77,395 79,390 79,379 C79,362 77,345 75,334 Z"/>
        <path d="M87,334 C85,346 84,364 85,382 C86,392 89,395 91,390 C94,370 94,349 90,334 Z"/>`,
    },
  },
  back: {
    traps: {
      center: `<path d="M100,56 L112,62 C121,69 131,74 138,79 C130,86 121,90 115,94 L106,138 L100,145 L94,138 L85,94 C79,90 70,86 62,79 C69,74 79,69 88,62 Z"/>`,
    },
    rear_delts: {
      left: `<path d="M63,79 C55,83 51,92 52,102 C55,109 62,112 68,108 C71,100 71,90 68,82 Z"/>`,
    },
    side_delts: {
      left: `<path d="M54,82 C46,87 42,97 42,109 C44,114 48,116 52,112 C51,102 52,91 55,84 Z"/>`,
    },
    upper_back: {
      left: `<path d="M70,87 L83,95 L91,131 C83,128 74,122 68,114 C67,104 68,94 70,87 Z"/>`,
    },
    lats: {
      left: `<path d="M67,118 C75,126 85,132 94,136 L94,174 C84,172 75,168 70,160 C66,147 65,131 67,118 Z"/>`,
    },
    lower_back: {
      center: `
        <path d="M87,168 C91,165 95,165 99,167 L99,208 C94,210 89,209 85,205 C85,192 85,179 87,168 Z"/>
        <path d="M113,168 C109,165 105,165 101,167 L101,208 C106,210 111,209 115,205 C115,192 115,179 113,168 Z"/>`,
    },
    triceps: {
      left: `<path d="M51,114 C44,119 40,132 40,148 C41,158 45,164 50,164 C55,159 58,145 58,131 C58,121 55,116 51,114 Z"/>`,
    },
    forearms: {
      left: `<path d="M40,166 C35,175 31,192 30,211 C31,218 35,222 40,220 C44,211 48,195 51,178 C51,170 46,166 40,166 Z"/>`,
    },
    glutes: {
      left: `<path d="M98,210 C87,208 75,212 68,222 C65,234 66,249 72,258 C81,264 92,262 98,253 Z"/>`,
    },
    hamstrings: {
      left: `
        <path d="M71,260 C68,278 68,302 73,324 C77,326 81,324 82,316 C82,296 81,277 81,262 Z"/>
        <path d="M82,263 C82,280 83,300 84,322 C88,324 91,320 92,311 C94,292 94,274 91,260 Z"/>`,
    },
    adductors: {
      left: `<path d="M93,262 C95,274 95,288 94,300 C97,294 98,280 98,264 Z"/>`,
    },
    calves: {
      left: `
        <path d="M72,334 C68,349 69,368 75,384 C78,386 81,382 81,372 C81,356 80,342 77,333 Z"/>
        <path d="M88,333 C84,342 83,357 83,373 C84,383 87,386 90,382 C94,366 94,348 90,334 Z"/>
        <path d="M76,386 C79,388 85,388 88,385 L86,406 C84,410 80,410 78,406 Z"/>`,
    },
  },
};

export const FRONT_MUSCLES = Object.keys(SHAPES.front);
export const BACK_MUSCLES = Object.keys(SHAPES.back);

const MIRROR = 'transform="translate(200,0) scale(-1,1)"';

/**
 * Render an anatomical front or back body SVG.
 * colorFor(muscleId) -> fill color or null (uses dim neutral).
 */
export function bodySvg(view, colorFor, { label = true, cls = '', interactive = false, selected = null, act = 'gainMuscle', labelFor = null } = {}) {
  let muscles = '';
  for (const [m, s] of Object.entries(SHAPES[view])) {
    const fill = colorFor(m) || '#2e2e38';
    const isSel = selected === m;
    const hitAttrs = interactive
      ? ` class="m-hit${isSel ? ' sel' : ''}" data-act="${act}" data-m="${m}" role="button" tabindex="0" aria-label="${labelFor ? labelFor(m) : m}" aria-pressed="${isSel}"`
      : '';
    const gAttrs = `fill="${fill}" data-m="${m}"${hitAttrs}`;
    const inner = (s.left ? `<g>${s.left}</g><g ${MIRROR}>${s.left}</g>` : '') + (s.center || '');
    muscles += `<g ${gAttrs}>${inner}</g>`;
  }
  const detailLines = view === 'front'
    ? `<g stroke="${LINE}" stroke-width="1.1" fill="none" opacity=".65" pointer-events="none">
        <path d="M84,82 Q100,88 116,82"/>
        <line x1="100" y1="84" x2="100" y2="122"/>
        <path d="M76,320 Q82,326 88,320"/><path d="M112,320 Q118,326 124,320"/>
      </g>`
    : `<g stroke="${LINE}" stroke-width="1.1" fill="none" opacity=".65" pointer-events="none">
        <line x1="100" y1="62" x2="100" y2="210"/>
        <path d="M74,326 Q82,331 90,326"/><path d="M110,326 Q118,331 126,326"/>
      </g>`;
  return `<svg class="body ${cls}${interactive ? ' interactive' : ''}" viewBox="0 0 200 440" role="img" aria-label="${view} body map">
    <g fill="${BASE}" stroke="${BASE_STROKE}" stroke-width="1.2" stroke-linejoin="round" pointer-events="none">${SIL_HEAD_NECK}${SIL_BODY_LEFT}<g ${MIRROR}>${SIL_BODY_LEFT}</g></g>
    <g stroke="${LINE}" stroke-width="1.4" stroke-linejoin="round">${muscles}</g>
    ${detailLines}
    ${label ? `<text x="100" y="438" text-anchor="middle" fill="#8e8e96" font-size="11.5" font-weight="700" letter-spacing="1.4">${view === 'front' ? 'FRONT' : 'BACK'}</text>` : ''}
  </svg>`;
}
