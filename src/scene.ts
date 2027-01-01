import { app } from './state';
import { PALETTE } from './paint';
import { makePaper, fit, drawThings, aim, finishPieces, repaint } from './pieces';
import { HERO, walk, animateHero } from './play';
import { wireCanvas } from './input';
import { say, HELP } from './world';
import { refresh } from './panels';
import { skyPanel, blow, cycle, setHour, hour, pour, flow } from './sky';
import { shaderWater, canShade } from './shader';

// Painted or shader water, to compare them on the same pond
export function waterSwitch() {
  const box = document.getElementById('watermode'), buttons = [...document.querySelectorAll<any>('#watermode button')];
  if (!box) return;
  box.hidden = !canShade();
  for (const b of buttons) b.onclick = () => {
    shaderWater.on = !!b.dataset.shader;
    for (const o of buttons) o.classList.toggle('on', o === b);
    b.blur(); // so Space and arrows stay with the walker
    repaint();
  };
}

export class Village extends Phaser.Scene {
  declare paper: any;

  create() {
    app.scene = this;
    this.cameras.main.setBackgroundColor(PALETTE.paper);
    this.paper = makePaper();
    app.dusk = this.add.rectangle(0, 0, 16, 16, 0xffffff).setOrigin(0).setDepth(9e5).setBlendMode(Phaser.BlendModes.MULTIPLY);
    app.things = this.add.graphics();
    this.textures.createCanvas('girl', 220 * HERO.res, 225 * HERO.res);
    app.hero = this.add.image(0, 0, 'girl').setOrigin(0.5, 200 / 225).setScale(HERO.size / HERO.res).setVisible(false);
    wireCanvas(this.game.canvas);
    fit();
    say(HELP);
    refresh();
    skyPanel();
    waterSwitch();
  }
  update(t, delta) {
    // The paper fills the view but its grain stays put on the world
    const v = this.cameras.main.worldView;
    this.paper.setPosition(v.x - 8, v.y - 8).setSize(v.width + 16, v.height + 16).setTilePosition(v.x - 8, v.y - 8);
    if (app.player) { walk(Math.min(delta, 50) / 1000); animateHero(Math.min(delta, 50) / 1000); }
    if (app.player) drawThings();
    aim();
    blow(Math.min(delta, 50) / 1000);
    if (cycle) setHour(hour + Math.min(delta, 50) / 1000 * 24 / cycle);
    app.dusk.setPosition(v.x - 64, v.y - 64).setSize(v.width + 128, v.height + 128);
    pour(Math.min(delta, 50) / 1000);
    flow(Math.min(delta, 50) / 1000);
    finishPieces();
  }
}

if (window.Phaser) {
  window.game = new Phaser.Game({
    type: Phaser.AUTO, antialias: true, parent: 'game', backgroundColor: '#f1e9d6', scene: Village,
    scale: { mode: Phaser.Scale.RESIZE },
    // Input is handled with plain DOM events above, so Phaser never steals keys from the panels
    input: { keyboard: false, mouse: false, touch: false }
  });
} else say('Phaser did not load. Check your internet connection.');
