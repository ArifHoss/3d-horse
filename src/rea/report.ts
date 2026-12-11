/**
 * The REA report: what the reverse-engineering of https://www.typescript.dev/
 * found, rendered as an in-app panel.
 *
 * Evidence was collected with REA (rea-agents 7.1.0) against a headless
 * Chrome 151 attached over CDP: a browser-target listing, two page
 * inspections with script-source capture, and a static JavaScript
 * application analysis of the fetched artifacts.
 */

export interface ReaSection {
  heading: string;
  body: string[];
  /** optional key/value facts */
  facts?: Array<[string, string]>;
}

export const REA_SECTIONS: ReaSection[] = [
  {
    heading: "1 · Identity",
    body: [
      "https://www.typescript.dev/ is not about TypeScript. The page is titled “Horse” — the domain hosts a single-page procedural horse demo. Despite the name, there is no TypeScript tooling, docs or downloads anywhere in the delivery.",
    ],
    facts: [
      ["Subject", "https://www.typescript.dev/"],
      ["Page title", "Horse"],
      ["DOM", "112 nodes, single canvas, glass-panel HUD"],
      ["Storage", "0 bytes used (no cookies, no localStorage)"],
      ["Workers / WebSockets", "none observed"],
    ],
  },
  {
    heading: "2 · Delivery",
    body: [
      "One HTML document (~73 KB) with no build step: an import map resolves three@0.170.0 and its addons from cdn.jsdelivr.net, and the entire application lives in a single inline ES module (~1,100 lines, 67.5 KB, unminified, with section-banner comments).",
      "REA’s script inventory captured exactly four scripts: the page itself and the three CDN modules. No service worker, no analytics, no other origins.",
    ],
    facts: [
      ["Document", "index.html · 73 KB · inline <script type=\"module\">"],
      ["Import map", "three → three@0.170.0/build/three.module.js"],
      ["", "three/addons/ → three@0.170.0/examples/jsm/"],
      ["CDN modules", "three.module.js · OrbitControls.js · Sky.js"],
      ["Bundler", "none — source shipped as written"],
    ],
  },
  {
    heading: "3 · How it works",
    body: [
      "The same recipe as this app — procedural geometry, skinned bones, gait mathematics — but an independent implementation, packaged differently and animated differently. Line references are to the captured inline module (app.mjs).",
    ],
    facts: [
      ["Renderer / scene", "L35 — exposure 0.56, fog #c9d6e2, ACES tone mapping, camera at (4.9, 1.75, 5.6)"],
      ["Environment", "L83 — canvas-texture ground (5200 painted splotches), a 4 km plane, a procedural hill-ring backdrop built from value noise that follows the horse, 60,000 instanced grass blades in 3×3 leapfrogging tiles, THREE.Sky"],
      ["Skeleton", "L174 — 26 bones from a BONE_DEFS table: body, ribs, chest, neck1–3, head, loin, hips, tail0–4, plus per-side ear, scapula, humerus, radius, cannon, pastern, hoof, femur, tibia, hind cannon, hind pastern, hind hoof"],
      ["Anatomy", "L206 — the body is a signed-distance field: defineAnatomy builds primitives, evalPrim evaluates them, meshField polygonises the field (marching-cubes family)"],
      ["Build", "L427 — mesh, automatic skin weights, a Strands class grows the mane and tail as ribbon strands pushed out onto the skin"],
      ["Locomotion", "L667 — the horse is driven, not on a treadmill: GAITS are Stand/Walk 1.5/Trot 3.4/Canter 6.0/Gallop 11.0 m/s, and a KEYS table (stride time, duty, footfall offsets FL/FR/HL/HR, knee flex, load, spine and neck swing) is interpolated by speed; two-bone IK legs, a rear action, free-roaming x/z/yaw state"],
      ["Sound", "L949 — WebAudio, synthesised hoofbeats (hoofSound), no samples"],
      ["Input / UI", "L989 — gait buttons, on-screen steer buttons, A/D or arrows to steer, W/S gait up/down, 1–5 direct gait, Space rears, X toggles an x-ray via SkeletonHelper"],
      ["Main loop", "L1056 — sampleGait → poseTrunk/poseSecondary → solveAllLegs → render"],
    ],
  },
  {
    heading: "4 · This app vs typescript.dev",
    body: [
      "Two implementations of the same idea, agreeing on the big moves (SDF body, bone table, IK legs, footfall phases, synthesised audio) and differing everywhere else:",
    ],
    facts: [
      ["Packaging", "This app: Vite + TypeScript, 18 modules. That site: one inline module, no build"],
      ["Movement", "This app: treadmill field scrolling under the horse. That site: free-roaming drive with steering"],
      ["Gaits", "This app: one definition per gait. That site: continuous interpolation of a keyframe table by speed"],
      ["Bones", "26 there (3 neck bones, 5 tail bones) vs 24 here (2 neck, 3 tail)"],
      ["World", "There: 4 km plane, hill ring, 60 k grass tiles, overcast sky. Here: meadow with 235 k grass blades and a day sky"],
      ["Animals", "There: one horse. Here: a horse and a cow — and now this report"],
    ],
  },
  {
    heading: "5 · Method & evidence",
    body: [
      "REA 7.1.0 against headless Chrome 151 (Chrome for Testing) attached over the DevTools protocol on 127.0.0.1:9222. Four commands produced the evidence:",
      "rea list-browser-targets → rea inspect-web-page (12 s observation) → rea inspect-web-page (15 s, both origins allowed, script sources retained) → rea analyze-javascript-application on the fetched artifacts (18 files examined).",
      "Limitations: the network capture attaches after page load, so the request list comes from the script inventory rather than live request events; response bodies, console text and storage values are not retained by REA policy; source maps are reported as URLs only.",
    ],
    facts: [
      ["Target list evidence", "ev_11d9fff16d8d902e78e790c90361d2e16d12f9fa0ef089d589515f6f384638bf"],
      ["Inspection evidence", "ev_30f5dbdd36d7e5f9b54eeb8f10a96b602f0f20962f97e1d735b673d0297460a3"],
      ["Static analysis evidence", "ev_1209a0b97cbc87e1944cd11b89a2ec4821499e3b1c6eb5c488236dad6ccbcd2e"],
      ["Analyzer", "rea-cdp-browser 2 · rea-analysis-view 1"],
    ],
  },
];

/** Build the scrollable report panel. Hidden until the REA tab is active. */
export function createReaPanel(): HTMLElement {
  const el = document.createElement("div");
  el.id = "rea-panel";
  el.innerHTML = `
    <div class="rea-head">
      <h2>REA · reverse-engineering report</h2>
      <p>Subject: <a href="https://www.typescript.dev/" target="_blank" rel="noreferrer">https://www.typescript.dev/</a>
         — analysed with REA 7.1.0 over CDP (headless Chrome 151).</p>
    </div>
    <div class="rea-body"></div>
  `;
  const body = el.querySelector<HTMLDivElement>(".rea-body")!;
  for (const s of REA_SECTIONS) {
    const sec = document.createElement("section");
    const h = document.createElement("h3");
    h.textContent = s.heading;
    sec.appendChild(h);
    for (const p of s.body) {
      const para = document.createElement("p");
      para.textContent = p;
      sec.appendChild(para);
    }
    if (s.facts) {
      const dl = document.createElement("dl");
      for (const [k, v] of s.facts) {
        const dt = document.createElement("dt");
        dt.textContent = k;
        const dd = document.createElement("dd");
        dd.textContent = v;
        dl.appendChild(dt);
        dl.appendChild(dd);
      }
      sec.appendChild(dl);
    }
    body.appendChild(sec);
  }
  return el;
}
