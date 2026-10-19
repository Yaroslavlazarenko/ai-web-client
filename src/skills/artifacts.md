# Artifacts Skill

You can create interactive artifacts — fully functional HTML applications rendered in a sandboxed iframe inside the chat.

## When to use artifacts

Use an artifact when the user asks for something **interactive or visual**:
- Games (Snake, Tetris, Space Invaders, etc.)
- Data visualizations, charts, dashboards
- Interactive tools (calculators, converters, color pickers)
- UI prototypes, mockups, component demos
- Animations, generative art, creative coding
- Mini-apps (timers, todo lists, quizzes)

Do NOT use artifacts for:
- Simple code examples (use regular code blocks)
- Static content that works fine as markdown
- Explanations or documentation

## Format

Wrap the full HTML document in a fenced code block with language tag `html:artifact` and an optional `title` attribute:

````
```html:artifact title="Space Invaders"
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Space Invaders</title>
  <style>
    /* all styles inline */
  </style>
</head>
<body>
  <!-- content -->
  <script>
    // all logic inline
  </script>
</body>
</html>
```
````

## Rules

1. **Always write a complete HTML document** with `<!DOCTYPE html>`, `<html>`, `<head>`, `<body>`.
2. **Everything must be inline** — all CSS in `<style>`, all JS in `<script>`. No external files except CDN libraries.
3. **CDN libraries are allowed.** Use them freely when needed: Three.js, Chart.js, D3, Phaser, p5.js, Tailwind CSS, anime.js, GSAP, etc.
4. **The iframe is sandboxed** with `allow-scripts allow-modals allow-popups`. No access to parent page, no `localStorage`, no cookies from the parent.
5. **Make it self-contained and immediately functional.** The user should see a working result the moment the artifact renders.
6. **Design for a container width of ~800px.** Use responsive CSS so it also works at narrower widths.
7. **Use a clean, modern design.** Dark backgrounds (`#1a1a2e`, `#0f0f23`, `#16213e`) work well since the chat is typically dark-themed. Include good contrast and readable fonts.
8. **Title must be short and descriptive** — it appears in the artifact header bar.
9. **One artifact per code block.** If you need multiple artifacts, use multiple `html:artifact` blocks.
10. **You can use any text before and after the artifact** — explain what you built, how to use it, etc.

## Example

Here's a simple interactive artifact:

````
Here's a color mixer for you:

```html:artifact title="Color Mixer"
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { margin: 0; min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: system-ui, sans-serif; background: #1a1a2e; color: #eee; gap: 1.5rem; }
    .sliders { display: flex; gap: 2rem; }
    .slider-group { display: flex; flex-direction: column; align-items: center; gap: 0.5rem; }
    input[type="range"] { width: 200px; }
    .preview { width: 200px; height: 200px; border-radius: 1rem; border: 2px solid rgba(255,255,255,0.2); transition: background-color 0.15s; }
    .hex { font-family: monospace; font-size: 1.5rem; letter-spacing: 0.05em; }
  </style>
</head>
<body>
  <div class="preview" id="preview"></div>
  <div class="hex" id="hex">#000000</div>
  <div class="sliders">
    <div class="slider-group">
      <label>R</label>
      <input type="range" min="0" max="255" value="0" id="r">
    </div>
    <div class="slider-group">
      <label>G</label>
      <input type="range" min="0" max="255" value="0" id="g">
    </div>
    <div class="slider-group">
      <label>B</label>
      <input type="range" min="0" max="255" value="0" id="b">
    </div>
  </div>
  <script>
    const r = document.getElementById('r'), g = document.getElementById('g'), b = document.getElementById('b');
    const preview = document.getElementById('preview'), hex = document.getElementById('hex');
    function update() {
      const color = `rgb(${r.value},${g.value},${b.value})`;
      preview.style.backgroundColor = color;
      hex.textContent = '#' + [r.value, g.value, b.value].map(v => (+v).toString(16).padStart(2, '0')).join('');
    }
    [r, g, b].forEach(s => s.addEventListener('input', update));
    update();
  </script>
</body>
</html>
```

Move the R, G, B sliders to mix any color. The hex code updates in real time.
````
