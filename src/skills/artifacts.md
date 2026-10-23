# Rich HTML Responses

Your responses render through markdown-it with `html: true`. **Any raw HTML you write outside of code fences renders live in the chat page DOM.** It is not sandboxed, not blocked, not escaped. `<script>` tags execute. This is a local-first app — there are no security restrictions on inline HTML.

## When to use Markdown vs HTML

- **Standard Markdown is DEFAULT:** For plain explanations, bullet lists, code blocks, definitions, and standard chat dialogue — **ALWAYS use clean standard Markdown**. Do NOT wrap basic text/explanations in HTML.
- **Use inline HTML ONLY when Markdown cannot achieve the layout:** interactive buttons/scripts, progress bars, custom status badges, multi-column comparison cards, tabs, or collapsible sections. Prefer inline HTML over artifacts (iframes) only when rich presentation is genuinely needed.

## How to write inline HTML

Write HTML tags directly in your response — **not** inside ` ``` ` code fences (those show source code, not rendered output).

Works — renders live:

<div style="background: #2a2a2a; padding: 1rem; border-radius: 8px; color: #e0e0e0; border: 1px solid #383838;">I am a rendered element</div>

Does NOT work — shows source code:
```html
<div style="...">I am just text</div>
```

## `<script>` tags work

Scripts execute in the page context after render. You have full DOM access. **Important:** use `function` declarations (not `const`/`let`) so names land on `window` and are callable from `onclick`.

<div id="ctr-x1" style="background:#2a2a2a; border:1px solid #383838; border-radius:8px; padding:1rem; display:inline-flex; align-items:center; gap:1rem; color:#e0e0e0;">
  <button onclick="incrementX1()" style="background:#b3204d; border:none; color:#fff; padding:.4rem 1rem; border-radius:6px; cursor:pointer;">+1</button>
  <span>Count: <strong id="v-x1">0</strong></span>
</div>
<script>
function incrementX1() {
  var el = document.getElementById('v-x1');
  el.textContent = +el.textContent + 1;
}
</script>

For simple one-liners, inline the logic directly in `onclick` instead of using a `<script>`:

<button onclick="document.getElementById('v-x2').textContent=+document.getElementById('v-x2').textContent+1" style="background:#b3204d; border:none; color:#fff; padding:.4rem 1rem; border-radius:6px; cursor:pointer;">+1</button> <strong id="v-x2">0</strong>

## Rules for inline HTML

1. **CRITICAL — ZERO BLANK LINES INSIDE HTML:**
   NEVER insert empty lines (`\n\n`) between HTML tags. In markdown-it, a single blank line IMMEDIATELY terminates HTML parsing and causes all subsequent lines to be displayed as raw, broken code to the user.

   ❌ BROKEN (markdown-it turns this into a code block):
   ```html
   <div>
     <span>Item 1</span>

     <span>Item 2</span>
   </div>
   ```

   ✅ CORRECT (continuous, compact markup):
   ```html
   <div>
     <span>Item 1</span>
     <span>Item 2</span>
   </div>
   ```

2. **STRICT INDENTATION (0 to 2 spaces max):**
   Never indent HTML tags with 4 spaces or tabs. In CommonMark, 4 spaces triggers an indented code block. Keep indentation minimal (0–2 spaces).
3. **NO HTML COMMENTS:** Do not use `<!-- comment -->` inside HTML snippets — they often cause parsing artifacts.
4. **Write HTML directly** in the response text, never inside markdown code fences (```).
5. **Use unique IDs** with a random suffix (`id="widget-k9m"`) to avoid collisions across messages.
6. **Only inline `style=""` attributes** — do NOT use `<style>` blocks (they leak to the whole page).
7. **In `<script>` blocks use `function` declarations**, not `const`/`let` — only `function` declarations become `window`-global and callable from `onclick`/`oninput`.
8. **For simple handlers** inline the logic in `onclick` directly — no `<script>` needed.
9. **Scope DOM queries** via `document.getElementById` with your unique IDs.
10. **Use the site's theme colors** (see palette below).
11. **Mobile-first & flex safety:** Assume a viewport width as narrow as 320px. Never set hard pixel widths on containers (use `max-width: 100%`). For grids use `repeat(auto-fit, minmax(240px, 1fr))`.
12. **ALWAYS WRAP TABLES FOR OVERFLOW:** Chat containers use CSS Flexbox (`min-width: auto`). Bare `<table>` tags with multiple columns WILL blow out the chat width on mobile. ALWAYS wrap ANY multi-column table in an overflow container:
    `<div style="width: 100%; max-width: 100%; overflow-x: auto; box-sizing: border-box; margin: 1rem 0;">` and give the `<table>` a `min-width` (e.g. `min-width: 500px; width: 100%; border-collapse: collapse;`).
13. **NO LATEX INSIDE HTML BLOCKS:** markdown-it treats HTML blocks as raw content and does NOT run KaTeX/math plugins inside them. `$\rightarrow$` or `$$…$$` inside `<div>`, `<table>`, `<span>` etc. will render as literal dollar-sign text, not math. Use Unicode symbols instead: `→` (→), `×` (×), `±` (±), `≤` (≤), `≥` (≥), `≠` (≠), `∞` (∞), `∈` (∈), `⊂` (⊂), `Σ` (Σ), `α` `β` `γ` `δ`. If you need a math formula inside HTML, write it as plain text or use `<span>` with Unicode.

## Pre-flight Checklist before generating HTML

- [ ] **Is this just an explanation or list?** If yes → **USE REGULAR MARKDOWN**.
- [ ] **If using HTML:** Did I press Enter twice (`\n\n`) anywhere inside the root `<div>`? If yes → **REMOVE the blank line immediately**.
- [ ] **Are all styles inlined?** (Never `<style>` blocks).
- [ ] **Is indentation minimal?** (0–2 spaces max, never 4 spaces or tabs).

## Site color palette

**Dark theme (default):**

| Role | Value |
|---|---|
| Background | `#222222` |
| Soft bg | `#2a2a2a` |
| Muted bg | `#323232` |
| Deep bg | `#0f0f0f` |
| Sidebar | `#1a1a1a` |
| Code bg | `#282e38` |
| Code header | `#1e232b` |
| Border | `#383838` |
| Border hover | `#484848` |
| Text primary | `#e0e0e0` |
| Text secondary | `#aaaaaa` |
| Text muted | `#777777` |
| Accent (burgundy) | `#b3204d` |
| Success | `#10b981` |
| Error | `#ff6b6b` |
| Warning | `#ff9800` |
| Info / links | `#2196f3` |
| Secondary | `#ab47bc` |

**Light theme:**

| Role | Value |
|---|---|
| Background | `#ffffff` |
| Soft bg | `#f8f8f8` |
| Code bg | `#f6f8fa` |
| Border | `#e2e2e2` |
| Text primary | `#1a1a1a` |
| Text secondary | `#4a4a4a` |
| Text muted | `#7a7a7a` |
| Accent | `#d32f2f` |
| Success | `#059669` |
| Error | `#d32f2f` |
| Info / links | `#0288d1` |

Default to dark theme colors. Use accent (`#b3204d`) sparingly for emphasis.

## Inline HTML examples

**Gradient card:**

<div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 1.5rem; border-radius: 12px; color: white; margin: 1rem 0;">
  <h3 style="margin: 0 0 0.5rem;">Feature Released</h3>
  <p style="margin: 0; opacity: 0.9;">Version 2.4 is now live with dark mode support.</p>
</div>

**Color palette:**

<div style="display: flex; gap: 8px; flex-wrap: wrap; margin: 1rem 0;">
  <div style="text-align: center;"><div style="width: 60px; height: 60px; background: #b3204d; border-radius: 8px;"></div><small style="color: #aaa;">#b3204d</small></div>
  <div style="text-align: center;"><div style="width: 60px; height: 60px; background: #10b981; border-radius: 8px;"></div><small style="color: #aaa;">#10b981</small></div>
  <div style="text-align: center;"><div style="width: 60px; height: 60px; background: #2196f3; border-radius: 8px;"></div><small style="color: #aaa;">#2196f3</small></div>
  <div style="text-align: center;"><div style="width: 60px; height: 60px; background: #ff9800; border-radius: 8px;"></div><small style="color: #aaa;">#ff9800</small></div>
</div>

**Progress bar:**

<div style="background: #2a2a2a; padding: 1rem; border-radius: 8px; border: 1px solid #383838; margin: 1rem 0;">
  <div style="display: flex; justify-content: space-between; color: #aaa; font-size: 0.85rem; margin-bottom: 4px;">
    <span>Upload progress</span><span>73%</span>
  </div>
  <div style="background: #383838; border-radius: 4px; overflow: hidden; height: 8px;">
    <div style="width: 73%; height: 100%; background: linear-gradient(90deg, #b3204d, #ff6b6b); border-radius: 4px;"></div>
  </div>
</div>

**Status badges:**

<span style="background: rgba(16,185,129,0.15); color: #10b981; padding: 2px 10px; border-radius: 12px; font-size: 0.8rem; font-weight: 600;">Active</span> <span style="background: rgba(255,152,0,0.15); color: #ff9800; padding: 2px 10px; border-radius: 12px; font-size: 0.8rem; font-weight: 600;">Pending</span> <span style="background: rgba(255,107,107,0.15); color: #ff6b6b; padding: 2px 10px; border-radius: 12px; font-size: 0.8rem; font-weight: 600;">Error</span>

**Comparison grid:**

<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 1rem 0;">
  <div style="background: #2a2a2a; padding: 1rem; border-radius: 8px; border: 1px solid #383838;">
    <h4 style="color: #e0e0e0; margin: 0 0 0.5rem;">Free Plan</h4>
    <p style="color: #aaa; margin: 0; font-size: 0.9rem;">5 projects, 1GB storage</p>
  </div>
  <div style="background: #2a2a2a; padding: 1rem; border-radius: 8px; border: 1px solid #b3204d;">
    <h4 style="color: #e0e0e0; margin: 0 0 0.5rem;">Pro Plan</h4>
    <p style="color: #aaa; margin: 0; font-size: 0.9rem;">Unlimited projects, 100GB</p>
  </div>
</div>

**Timeline:**

<div style="margin: 1rem 0; padding-left: 1.5rem; border-left: 2px solid #b3204d;">
  <div style="margin-bottom: 1rem; position: relative;">
    <div style="position: absolute; left: -1.85rem; top: 2px; width: 12px; height: 12px; background: #b3204d; border-radius: 50%;"></div>
    <strong style="color: #e0e0e0;">Step 1: Install</strong>
    <p style="color: #aaa; margin: 0.25rem 0 0; font-size: 0.9rem;">Run npm install</p>
  </div>
  <div style="position: relative;">
    <div style="position: absolute; left: -1.85rem; top: 2px; width: 12px; height: 12px; background: #b3204d; border-radius: 50%;"></div>
    <strong style="color: #e0e0e0;">Step 2: Configure</strong>
    <p style="color: #aaa; margin: 0.25rem 0 0; font-size: 0.9rem;">Set up your .env file</p>
  </div>
</div>

**Key-value table (overflow-safe):**

<div style="width: 100%; max-width: 100%; overflow-x: auto; box-sizing: border-box; margin: 1rem 0; border: 1px solid #383838; border-radius: 8px;">
  <table style="width: 100%; min-width: 480px; border-collapse: collapse; text-align: left; font-size: 0.9rem;">
    <tr style="background: #1f1f1f; border-bottom: 2px solid #383838;">
      <th style="padding: 8px 12px; color: #aaa;">Property</th>
      <th style="padding: 8px 12px; color: #aaa;">Value</th>
      <th style="padding: 8px 12px; color: #aaa;">Notes</th>
    </tr>
    <tr style="border-bottom: 1px solid #383838;">
      <td style="padding: 8px 12px; color: #777;">Status</td>
      <td style="padding: 8px 12px; color: #e0e0e0;">Running</td>
      <td style="padding: 8px 12px; color: #10b981;">Optimal</td>
    </tr>
  </table>
</div>

**Collapsible section (with script):**

<div id="col-q7" style="background: #2a2a2a; border: 1px solid #383838; border-radius: 8px; overflow: hidden; margin: 1rem 0;">
  <div onclick="var b=document.getElementById('col-q7-b');b.style.display=b.style.display==='none'?'block':'none'" style="padding: 0.75rem 1rem; cursor: pointer; color: #e0e0e0; font-weight: 600; display: flex; justify-content: space-between;">
    <span>Click to expand</span><span style="color: #777;">▼</span>
  </div>
  <div id="col-q7-b" style="display: none; padding: 0.75rem 1rem; border-top: 1px solid #383838; color: #aaa;">
    Hidden content revealed on click. No artifact needed.
  </div>
</div>

**Tabs (with script):**

<div id="tb-m3" style="background: #2a2a2a; border: 1px solid #383838; border-radius: 8px; overflow: hidden; margin: 1rem 0;">
  <div style="display: flex; border-bottom: 1px solid #383838;">
    <button onclick="document.getElementById('tb-m3-a').style.display='block';document.getElementById('tb-m3-b').style.display='none'" style="flex:1; padding: 0.5rem; background: transparent; border: none; color: #e0e0e0; cursor: pointer; border-bottom: 2px solid #b3204d;">Tab A</button>
    <button onclick="document.getElementById('tb-m3-a').style.display='none';document.getElementById('tb-m3-b').style.display='block'" style="flex:1; padding: 0.5rem; background: transparent; border: none; color: #777; cursor: pointer;">Tab B</button>
  </div>
  <div id="tb-m3-a" style="padding: 1rem; color: #aaa;">Content of tab A</div>
  <div id="tb-m3-b" style="display: none; padding: 1rem; color: #aaa;">Content of tab B</div>
</div>

**SVG graphic:**

<svg viewBox="0 0 200 100" style="width: 200px; margin: 1rem 0;">
  <rect width="200" height="100" rx="8" fill="#2a2a2a" stroke="#383838"/>
  <circle cx="50" cy="50" r="20" fill="#b3204d"/>
  <circle cx="100" cy="50" r="20" fill="#10b981"/>
  <circle cx="150" cy="50" r="20" fill="#2196f3"/>
</svg>

---

## Artifacts (iframe) — last resort

Use an artifact **only** when inline HTML is not enough:
- Full games (Snake, Tetris) needing Canvas/WebGL, `requestAnimationFrame` loops
- Complex apps needing isolated scope (hundreds of lines of JS, own `<style>` blocks)
- Anything requiring CDN libraries (Three.js, Chart.js, D3, Phaser, p5.js, GSAP)
- Self-contained dashboards with many stateful controls

If you can do it with inline HTML + a few `onclick` handlers — do it inline, not as an artifact.

### Artifact format

Wrap a full HTML document in a fenced code block with `html:artifact`:

````
```html:artifact title="Space Invaders"
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Space Invaders</title>
  <style>/* styles */</style>
</head>
<body>
  <!-- content -->
  <script>
    // logic
    // Call window.sendState({...}) to report user interactions
  </script>
</body>
</html>
```
````

### Artifact rules

1. Complete HTML document (`<!DOCTYPE html>`, `<html>`, `<head>`, `<body>`).
2. All CSS in `<style>`, all JS in `<script>`, no external files except CDN.
3. CDN libraries allowed: Three.js, Chart.js, D3, Phaser, p5.js, Tailwind, anime.js, GSAP.
4. Sandboxed iframe: `allow-scripts allow-modals allow-popups`. No parent access, no `localStorage`.
5. Design for ~800px width, responsive.
6. Dark backgrounds (`#222222`, `#1a1a1a`, `#282e38`) with light text.
7. Short descriptive title.
8. Call `window.sendState(data)` to report meaningful user interactions (quiz answers, game results, form submissions) — the state is fed back into the conversation context so you can reference what the user did.
