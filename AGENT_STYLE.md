# Channel Shorts house style (for any AI agent)

Read this whole file, then `tools/style-short/SKILL.md`. Build every new Short for this channel in this style.

## Tools (both MIT, open source)
- `tools/style-short/` (https://github.com/kelano86/style-short): three.js scenes inside Remotion; flat cartoon cast in painted 3D sets, flying camera, one-word captions. Run `npm install` in `kit/`. Render with `GL=swangle` on machines without a GPU (the default `angle` fails there).
- `tools/reverse-video/` (https://github.com/kelano86/reverse-video): measures a video's style (cuts, shot lengths, colour, captions, audio). Run it on local mp4 files; YouTube downloads from servers are often bot-blocked.

## References (measured)
| Short | Shots | Mean shot | Cuts/min |
|---|---|---|---|
| Why Perfect Railroads Don't Work (youtube.com/shorts/7xS87iActkU) | 42 | 1.59 s | 37.7 |
| The Ancient Jar That Warned an Empire (youtube.com/shorts/VS1Z_Q-Klt8) | 38 | 1.71 s | 35.1 |
| The Town Built Around a Button (youtube.com/shorts/ZDy3xXA2iHk) | 32 | 2.08 s | 28.9 |
| Combined | 112 | ~1.77 s | ~34 |

Shot-by-shot tables: `reference_analysis/<id>/analysis.md` and `.json` (notes in Arabic). Full summary: `reference_analysis/SUMMARY_ar.md`.

## Look
- Bright, saturated painted 3D sets; blue skies; clean simple shapes.
- Cast: big round white heads, dot/line eyes, expressive brows and mouths, thin black stick arms and legs, small bean/rectangle bodies in costume colour, hats, thin dark outlines.
- Strong emotion faces: face turns a colour when angry, steam puffs.
- Match the genre closely; just don't clone one specific character from the reference channel one-to-one.

## Pacing
- One shot per spoken phrase (4-6 words); cut on the picturable noun, number or verb.
- Most shots under 2 s; a single vivid word can be a 0.4-0.6 s shot.
- Visuals literal to the words, even puns.

## First 3 seconds
- No title or intro: frame 1 is the strange act itself.
- About 3 shots; camera already moving (push-in); threat or question before 3 s.

## Camera vocabulary
- wide_establish: first line in a new place.
- macro_insert: every number, and the prop that holds the secret.
- dolly_push_in: secret, threat, "but".
- crane_up: scale, system, victory.
- crane_down: fall, danger, under the surface.
- ecu_face: reaction.
- ground_track / low_tilt_up: vehicles and heroic beats.
- Transitions: about 90% hard cuts; dissolve only for a time jump or a return to a place; no whip pans.

## Last 10 seconds
- Fast montage, then a visual callback to the opening; last shot held about 3 s.
- The twist is said in the last line and shown literally.
- No outro or call to action, so the Short loops.

## Captions
- Arabic: Cairo Black (English: bold sans). White, thin black outline, no box.
- Centred, about 70% from the top. 1-2 words (max 3).
- Change on every spoken word (from word timings), independent of cuts.

## Audio and output
- Narrator voice only, no music; light SFX allowed.
- 1080x1920, 30 fps, length = voice length.
