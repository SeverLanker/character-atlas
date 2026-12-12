export const flowPrompt = `From the attached front-facing illustrated portrait, generate ONE square true transparent RGBA PNG, a Live2D parts texture atlas. Follow a strict invisible 3 by 3 grid of nine equal square cells. Keep every part entirely inside its own cell, centered, scaled up to fill that cell with at least 8% transparent padding on each edge. Independent scale per cell. No visible grid, no text or numbers, no drop shadows, no white, no checkerboard. Preserve exact original character, fine linework, shading, colors and accessories. Trace the source jawline, chin length, cheek width, eye shape, iris color and fringe exactly. Never redesign or beautify the face. Reconstruct only hidden surfaces for animation.
Top row left to right:
1. Complete back hair, filled solid behind the entire head, no face or clothing.
2. Full bald face skin base with ears, forehead, eyebrows, nose and blush. Completely blank skin where eyes and lips will be. No eyes, no lashes, no mouth, no hair, no neck.
3. Front fringe/bangs only. Preserve the upper silhouette and hair parting. No side locks.
Middle row left to right:
4. Only the side lock on the viewer's left, with any matching hair ornament attached.
5. Complete fully clothed bust from neck to lower crop, both shoulders and sleeves as in original. Extend neck behind chin. No head or hair.
6. Only the side lock on the viewer's right, with its matching ornament.
Bottom row left to right:
7. Both original open eyes as a correctly spaced horizontal pair with detailed irises, eye whites and lashes, NO eyebrows or surrounding skin.
8. Both closed eyelash lines in the same spacing as the open eyes, a naturally relaxed blink. No skin, no brows.
9. Two isolated mouth sprites vertically stacked and separated: closed lips above, a small speaking mouth below. No skin patches.
Only these nine cells. Leave generous clear alpha gutters between cells. Do not include a composite portrait.`;
