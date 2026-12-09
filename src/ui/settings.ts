import { engine, AudioSettings } from '../audio/engine';
import { sfx } from '../audio/sfx';

// Volume and screen shake sliders, used on the title screen and in the Tab menu. Saved in the browser.

const ROWS: [keyof AudioSettings, string][] = [
  ['master', 'Master volume'],
  ['music', 'Music'],
  ['sfx', 'Sound effects'],
  ['shake', 'Screen shake'],
];

export function settingsHtml(): string {
  const s = engine.settings;
  return `<div class="sliders">${ROWS.map(([k, label]) => `
    <label class="slider"><span>${label}</span>
      <input type="range" min="0" max="100" step="5" value="${Math.round(s[k] * 100)}" data-key="${k}">
      <b>${Math.round(s[k] * 100)}%</b></label>`).join('')}
  </div>
  <details class="controls"><summary>Controls</summary>
    <table class="keys">
      <tr><td>Move</td><td>A D or arrows</td></tr><tr><td>Jump</td><td>W, Up or Space</td></tr>
      <tr><td>Drop through or fast fall</td><td>S or Down</td></tr><tr><td>Light attack</td><td>J</td></tr>
      <tr><td>Heavy attack</td><td>K</td></tr><tr><td>Special</td><td>L</td></tr>
      <tr><td>Ultimate</td><td>U</td></tr><tr><td>Dodge</td><td>Shift</td></tr>
      <tr><td>Small hop on the trampoline</td><td>Hold S or Down</td></tr>
      <tr><td>Menu</td><td>Tab or Esc</td></tr>
    </table></details>`;
}

export function bindSettings(root: HTMLElement) {
  root.querySelectorAll<HTMLInputElement>('.slider input').forEach(inp => {
    const k = inp.dataset.key as keyof AudioSettings;
    const label = inp.parentElement!.querySelector('b')!;
    inp.oninput = () => {
      const v = Number(inp.value) / 100;
      engine.set(k, v);
      label.textContent = inp.value + '%';
    };
    // a sample so you can hear the new level
    inp.onchange = () => { if (k === 'sfx' || k === 'master') sfx('hit', { v: 0.8 }); };
  });
}
