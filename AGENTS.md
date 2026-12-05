# AGENTS.md — STRICT Operating Contract (Muse + Style-Short + 20-Runner GitHub Fleet)

**THIS CONTRACT IS NON-NEGOTIABLE.** Read `AGENT_STYLE.md`, `reference_analysis/SUMMARY_ar.md`, and `tools/style-short/SKILL.md` before writing any Short.

---

## 1. ABSOLUTE BAN ON LOCAL RENDERING (HARD RULE #1)

You are **STRICTLY FORBIDDEN** from rendering ANY frames, stills, contact sheets, or MP4 videos locally on the Muse VM.

- **FORBIDDEN locally (NEVER RUN):**
  - `node scripts/render.mjs`
  - `node scripts/stills.mjs`
  - `npx remotion render`
  - `npx remotion still`
  - `remotion studio`
- **ALLOWED locally (ONLY lightweight authoring & static checks):**
  - Reading/writing TypeScript files in `tools/style-short/kit/src/films/<slug>/`
  - Registering the composition in `tools/style-short/kit/src/Root.tsx`
  - Copying user audio/timestamps into the project
  - Running `npm run typecheck` (`tsc --noEmit`) inside `tools/style-short/kit/` (MUST exit `0` before every push!)
  - Pushing code + `.fleet/request.json` to GitHub (`git push`)
  - Downloading rendered Artifacts from GitHub Actions (`gh run download`)

**ALL stills, contact sheets, and final MP4 renders MUST execute exclusively on the GitHub Actions 20-Runner Fleet (`.github/workflows/remotion-fleet.yml`).**

---

## 2. STRICT TWO-TOOL ARCHITECTURE (NO BLOAT)

1. **`tools/reverse-video/`**: Run **ONLY ONCE** if onboarding a brand-new reference channel style. For the current RicksClips house style, the 3 reference Shorts (`7xS87iActkU`, `VS1Z_Q-Klt8`, `ZDy3xXA2iHk`) are **ALREADY analyzed** in `reference_analysis/` and summarized in `AGENT_STYLE.md`. **NEVER re-run `reverse-video` for this style.**
2. **`tools/style-short/kit/`**: Author ALL Shorts in Three.js + Remotion (TypeScript). Do **NOT** use Blender, multi-hour 6-pass pipelines, or external paid LLM APIs inside GitHub Actions.

---

## 3. STRICT ANTI-STALL & SHIPPING LAW (HARD RULE #2)

Never trap a Short in endless review loops. Follow this exact **3-step fast ship cycle**:

1. **Author + Typecheck + Push Preview (`mode: "stills"`):**
   - Write the full film (`src/films/<slug>/`) + register it in `Root.tsx`.
   - Run `npm run typecheck` locally (must pass with `0` errors).
   - Commit and push code + `.fleet/request.json` with `"mode": "stills"`.
2. **Download Fleet Stills Artifact + MAX ONE Fix Round:**
   - Wait for `.github/workflows/remotion-fleet.yml` to finish (~1–2 min) and download `fleet-stills-<slug>` (`sheet.jpg` + `f*.png`).
   - Visually inspect `sheet.jpg` and key frames (directly or via **1** fresh subagent).
   - Fix **ONLY real visual defects** (broken Arabic RTL, clipped text/face, empty frame, wrong prop, timing mismatch).
   - **HARD CAP: MAXIMUM 1 FIX ROUND.** Never loop 2, 3, or 5 times waiting for subjective perfection.
3. **Dispatch 20-Runner Final Render (`mode: "render"`):**
   - Push `.fleet/request.json` with `"mode": "render"` and `"audio_file"` pointing to the user's voiceover.
   - Wait for the 20 parallel GitHub runners to stitch and mux `final_short.mp4` (~3–5 min).
   - Deliver the `fleet-final-mp4-<slug>` Artifact directly to the user so the user judges the real video.

---

## 4. MANDATORY ARABIC RTL & VERBATIM VOICEOVER LAW

- **Zero Text Changes:** When the user provides voiceover audio (`clean.wav` / `voice.wav`) and timestamps (`clean.json` / `timestamps.txt`), use **100% verbatim words and exact timestamps**. Never alter Arabic words and never replace user voice with TTS.
- **Arabic Captions (Remotion CSS):**
  - Font: **`Cairo-Black`** (`public/fonts/Cairo-Black.ttf`, auto-fetched by the Fleet if missing).
  - Style: `direction: 'rtl'`, `unicodeBidi: 'plaintext'`, white bold (`#FFFFFF`), thin black outline, **NO background box**, centered horizontally at **~70% from top**, **1–2 words per pop** synced word-by-word across cuts.
  - Captions MUST be **`true` by default** (`--nocaps` is forbidden unless the user explicitly asks for clean video).

---

## 5. MANDATORY RICKSCLIPS HOUSE-STYLE CINEMATOGRAPHY

Enforce every rule from `AGENT_STYLE.md`:
- **Pacing:** 1 shot per spoken phrase (**4–6 words / 1.5–2.2s**); cut hard (~90%) directly on the picturable noun, number, or verb. Zero `whip_pan`; use `dissolve` (~5%) only for time/location jumps.
- **First 3 Seconds:** Zero title card/intro — Frame 0 opens mid-action with moving camera (`dolly_push_in`), 2–3 shots before `t = 3.0s`.
- **Camera Variety:** Mix `wide_establish`, `dolly_push_in`, `macro_insert` (every number/sign/secret prop), `crane_up` (scale/triumph), `crane_down` (drop/cutaway), `low_tilt_up`, `ground_track`, `ots`, and `ecu_face` (reaction on sentence end).
- **Last 10 Seconds:** Fast 1–2s montage → visual callback to opening image → held final shot (~3s) → zero outro / zero CTA.

---

## 6. FLEET TRIGGER CONTRACT (`.fleet/request.json`)

Always trigger GitHub Actions by committing and pushing `.fleet/request.json` at the repo root:

```json
{
  "composition_id": "Sarajevo1914",
  "film_slug": "sarajevo-1914",
  "mode": "stills",
  "frames": "",
  "audio_file": "projects/sarajevo-1914/audio/clean.wav",
  "quality": 1,
  "captions": true,
  "kit_dir": "tools/style-short/kit"
}
```

- Set `"mode": "stills"` for fast contact sheet + 16 frames on GitHub Actions (or specify exact frame numbers in `"frames": "0 45 90 180"`).
- Set `"mode": "render"` to fan out across **20 parallel Ubuntu runners** (`GL=swangle`), stitch with FFmpeg, mux `audio_file`, and upload `fleet-final-mp4-<film_slug>`.
- GitHub Actions NEVER pushes commits back to the repo (Artifacts only — zero infinite push loops).
