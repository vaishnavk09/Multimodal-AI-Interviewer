---
version: 1
slug: "frontend-src-app-jsx"
primary_target: "frontend/src/App.jsx"
related_targets: ["frontend/src/pages/Login.jsx","frontend/src/pages/Signup.jsx","frontend/src/pages/Dashboard.jsx","frontend/src/pages/Interview.jsx","frontend/src/pages/History.jsx"]
---

: Scope & mode — the whole InterviewCoach web frontend (auth, dashboard, interview, history). Auth reads **Persuade** (first impression, one action); dashboard/interview/history read **Operate** (task, state, scanability). One cohesive evolution of the committed "Practice Desk" world, brief-pinned: keep the coral + ink-navy identity; adopt a Fraunces editorial-serif display voice; kill the template slop.

## Direction contract

THESIS: InterviewCoach is a serious practice *instrument*, not a gamified app. This surface owns a confident editorial voice — a high-contrast Fraunces serif headline doing real typographic work over a precise ink-navy/coral operate system. It refuses the category defaults it currently ships: centered template cards floating on empty canvas, the ALL-CAPS eyebrow above every heading, decorative stat banners, and emoji standing in for an icon set.

OWN-WORLD: A quiet blue-grey "desk" wash (#eef3f2) and paper white (#fff) ground; ink-navy (#182329) structure; a single Working-Coral action accent (#e5664d/#bb4938); teal (#0c8179) for verified/healthy and saffron (#d79d2c) for attention — semantic only, never decorative. Display: Fraunces (optical, high-contrast serif, tracking floor -0.04em) for headlines and numerals that matter; body/UI: DM Sans. Measured radii (14/10/8 px, pills reserved for true chips only); hairline cool borders define containers; shadows always carry offset + soft blur (no zero-offset halos). A drawn, one-stroke SVG icon set replaces all emoji.

STORY: The visitor understands within seconds that this is a rigorous, candid rehearsal tool that scores *what* they say (transcript relevance) and *how* they deliver it (speech pace/pitch, eye contact); believes it will make their next answer measurably better; and acts via one unmistakable coral action per viewport (start a practice / log in).

FIRST VIEWPORT (auth): an asymmetric editorial split, left-aligned. Left column: an oversized Fraunces headline that plainly states the job ("Rehearse the interview before it rehearses you." / "Sharpen how you interview."), a one-line concrete subhead, and a quiet three-item capability line (relevance · delivery · eye contact) — no eyebrow. Right column: a compact, crisply crafted auth card carrying the single coral primary action. Structured grid, generous page padding, strong hierarchy.

FORM: Editorial operate-desk evolving the incumbent Practice Desk; pinned by the user's brief (bolder reinvention + Fraunces). Code-led — no comp round; image generation unavailable this session. No seed key (brief-pinned direction, no roll).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
