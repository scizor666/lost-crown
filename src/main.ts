import Phaser from 'phaser';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import './style.css';
import type { MazeData, Direction, Room, RoomTheme, SearchSpot } from './maze';
import { generateMaze, THEME_NAMES } from './maze';
import {
  playDoorOpen, playSearch, playEmpty,
  playCrownFound, playWinFanfare, playStep,
} from './audio';
import { computeView, roomLayout, screenLayout } from './layout';
import type { View, RoomLayout } from './layout';
import { registerSW } from 'virtual:pwa-register';

registerSW({ immediate: true });


// ─────────────────────────────────────────────
//  CONSTANTS
// ─────────────────────────────────────────────
const GRID_COLS = 5;
const GRID_ROWS = 5;

const ROOM_COLORS: Record<RoomTheme, [number, number]> = {
  throne:      [0x6b21a8, 0x9333ea],
  bedroom:     [0xdb2777, 0xf472b6],
  library:     [0x1d4ed8, 0x60a5fa],
  kitchen:     [0xb45309, 0xfbbf24],
  garden:      [0x15803d, 0x4ade80],
  dungeon:     [0x374151, 0x6b7280],
  armory:      [0x7f1d1d, 0xef4444],
  ballroom:    [0x701a75, 0xe879f9],
  treasury:    [0x854d0e, 0xfde047],
  playroom:    [0xbe185d, 0xfb7185],
  gallery:     [0x1e3a8a, 0x93c5fd],
  chapel:      [0x4c1d95, 0xc4b5fd],
  stables:     [0x78350f, 0xd97706],
  observatory: [0x1e1b4b, 0x818cf8],
  dining:      [0x831843, 0xfda4af],
};

const FONT = '"Nunito", sans-serif';
const DELTA: Record<Direction, [number, number]> = {
  N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0],
};
const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches;

// ─────────────────────────────────────────────
//  RESPONSIVE BASE SCENE
// ─────────────────────────────────────────────
const RELAYOUT = 'relayout';
const container = document.getElementById('game-container')!;
const measure = (): View =>
  computeView(container.clientWidth, container.clientHeight, window.devicePixelRatio);
let view = measure();

/**
 * Scenes keep their state in fields and create every game object in draw(), so
 * the screen can be rebuilt for a new size or orientation without losing progress.
 */
abstract class ResponsiveScene extends Phaser.Scene {
  protected abstract draw(): void;

  protected mount(): void {
    this.game.events.on(RELAYOUT, this.relayout, this);
    this.events.once('shutdown', () => this.game.events.off(RELAYOUT, this.relayout, this));
    this.fitCamera();
    this.draw();
  }

  private relayout(): void {
    this.tweens.killAll();
    this.children.getAll().slice().forEach(o => o.destroy());
    this.fitCamera();
    this.draw();
  }

  private fitCamera(): void {
    this.cameras.main.setSize(view.pxW, view.pxH).setOrigin(0, 0).setZoom(view.k);
  }

  protected label(
    x: number, y: number, text: string | string[], size: number, color: string,
    style: Phaser.Types.GameObjects.Text.TextStyle = {},
  ): Phaser.GameObjects.Text {
    return this.add.text(x, y, text, {
      fontFamily: FONT, fontSize: `${size}px`, color,
      resolution: Math.max(1, view.k),
      ...style,
    }).setOrigin(0.5);
  }

  /** Adds an image scaled to the given height */
  protected sprite(x: number, y: number, key: string, height: number): Phaser.GameObjects.Image {
    const img = this.add.image(x, y, key);
    return img.setScale(height / img.height);
  }

  protected bob(target: Phaser.GameObjects.Image, dy: number, duration: number): void {
    this.tweens.add({
      targets: target, y: target.y + dy,
      yoyo: true, repeat: -1, duration, ease: 'Sine.easeInOut',
    });
  }

  protected nightSky(): void {
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x4c1d95, 0x4c1d95, 0x1e1b4b, 0x1e1b4b, 1);
    bg.fillRect(0, 0, view.W, view.H);
  }

  protected bigButton(text: string, box: { y: number; w: number; h: number }, onPress: () => void): void {
    const { y, w, h } = box;
    const x = view.W / 2;
    const bg = this.add.graphics();
    const paint = (color: number) => {
      bg.clear();
      bg.fillStyle(color, 1);
      bg.fillRoundedRect(x - w / 2, y - h / 2, w, h, h / 2);
    };
    paint(0xfbbf24);
    this.label(x, y, text, 27, '#7c2d12', { fontStyle: 'bold' });
    const zone = this.add.zone(x, y, w, h).setInteractive({ cursor: 'pointer' });
    zone.on('pointerover', () => paint(0xfde68a));
    zone.on('pointerout', () => paint(0xfbbf24));
    zone.on('pointerdown', onPress);
  }

  private leaving = false;

  protected startGame(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.cameras.main.fadeOut(400, 0, 0, 0);
    this.time.delayedCall(420, () => {
      this.leaving = false;
      this.scene.start('Game');
    });
  }
}

// ─────────────────────────────────────────────
//  BOOT SCENE
// ─────────────────────────────────────────────
class BootScene extends ResponsiveScene {
  private progress = 0;
  private fill?: Phaser.GameObjects.Graphics;

  constructor() { super('Boot'); }

  preload(): void {
    this.mount();
    this.load.on('progress', (v: number) => {
      this.progress = v;
      this.paintProgress();
    });
    // Relative to the page, so the URLs match the offline cache exactly
    this.load.setBaseURL(import.meta.env.BASE_URL);
    this.load.image('may',   'assets/may.png');
    this.load.image('didi',  'assets/didi.png');
    this.load.image('crown', 'assets/crown.png');
  }

  create(): void {
    this.scene.start('Title');
  }

  protected draw(): void {
    const { W, H } = view;
    const bar = this.add.graphics();
    bar.fillStyle(0xffffff, 0.3);
    bar.fillRoundedRect(W / 2 - 200, H / 2 - 16, 400, 32, 16);
    this.fill = this.add.graphics();
    this.paintProgress();
    this.label(W / 2, H / 2 - 60, '👑 Lost Crown', 40, '#fbbf24', { stroke: '#7c2d12', strokeThickness: 6 });
    this.label(W / 2, H / 2 + 60, 'Loading castle…', 20, '#fde68a');
  }

  private paintProgress(): void {
    if (!this.fill || this.progress < 0.07) return;
    this.fill.clear();
    this.fill.fillStyle(0xfbbf24, 1);
    this.fill.fillRoundedRect(view.W / 2 - 196, view.H / 2 - 12, 392 * this.progress, 24, 12);
  }
}

// ─────────────────────────────────────────────
//  TITLE SCENE
// ─────────────────────────────────────────────
class TitleScene extends ResponsiveScene {
  constructor() { super('Title'); }

  create(): void {
    this.mount();
    this.input.keyboard?.on('keydown-SPACE', () => this.startGame());
  }

  protected draw(): void {
    const { W, H } = view;
    const L = screenLayout(view);

    this.nightSky();

    // Stars
    for (let i = 0; i < 80; i++) {
      const star = this.add.circle(
        Phaser.Math.Between(0, W), Phaser.Math.Between(0, H * 0.7),
        Math.random() * 2 + 0.5, 0xffffff, Math.random() * 0.8 + 0.2);
      this.tweens.add({
        targets: star,
        alpha: { from: 0.2, to: 1 },
        duration: Phaser.Math.Between(800, 2000),
        yoyo: true,
        repeat: -1,
        delay: Phaser.Math.Between(0, 2000),
      });
    }

    this.drawCastleSilhouette();

    const title = this.label(W / 2, L.title.y, '👑 Lost Crown', L.title.size, '#fbbf24', {
      stroke: '#7c2d12',
      strokeThickness: 8,
      shadow: { offsetX: 3, offsetY: 3, color: '#000', blur: 8, fill: true },
    });
    this.tweens.add({
      targets: title,
      scaleX: 1.04, scaleY: 1.04,
      yoyo: true, repeat: -1,
      duration: 1200, ease: 'Sine.easeInOut',
    });

    const crown = this.sprite(W / 2, L.crown.y, 'crown', L.crown.h);
    this.tweens.add({
      targets: crown,
      angle: { from: -8, to: 8 },
      yoyo: true, repeat: -1,
      duration: 900, ease: 'Sine.easeInOut',
    });

    this.bob(this.sprite(L.chars.mayX, L.chars.y, 'may', L.chars.mayH), -10, 1400);
    this.bob(this.sprite(L.chars.didiX, L.chars.y + 8, 'didi', L.chars.didiH), 10, 1100);

    this.label(W / 2, L.body.y,
      'Princess May was playing with Didi and her cat fish pole… ' +
      'and accidentally lost her crown somewhere in the 25-room castle! ' +
      'Help them search every room to find it! 🐾',
      L.body.size, '#e9d5ff',
      { align: 'center', wordWrap: { width: L.body.width }, lineSpacing: 3 });

    this.label(W / 2, L.hint.y,
      IS_TOUCH
        ? '🗝️  Tap the arrows or doors to move\n🔍  Tap objects in each room to search them'
        : '🗝️  Use arrow keys (or click arrows and doors) to move\n🔍  Click objects in each room to search them',
      L.hint.size, '#c4b5fd',
      { align: 'center', wordWrap: { width: L.body.width }, lineSpacing: 4 });

    this.bigButton('✨  Play!', L.button, () => this.startGame());
  }

  private drawCastleSilhouette(): void {
    const { W, H } = view;
    const g = this.add.graphics();
    // Drawn on an 800x600 sheet, then centred and scaled to the screen
    const s = Math.min(W / 700, H / 600);
    g.setScale(s).setPosition(W / 2 - 400 * s, H / 2 - 300 * s);

    g.fillStyle(0x1e1b4b, 0.9);
    // Main body
    g.fillRect(120, 200, 560, 250);
    // Towers
    const towers = [[100, 140, 80, 80], [620, 140, 80, 80], [240, 160, 70, 60], [490, 160, 70, 60]];
    towers.forEach(([x, y, w, h]) => g.fillRect(x, y, w, h));
    // Battlements
    [[100, 140, 80], [620, 140, 80], [240, 160, 70], [490, 160, 70]].forEach(([x, , w]) => {
      for (let i = 0; i < 4; i++) {
        g.fillRect(x + i * (w / 3) + 2, (x === 240 || x === 490 ? 148 : 128), w / 5, 16);
      }
    });
    // Gate arch
    g.fillStyle(0x4c1d95, 1);
    g.fillRect(350, 310, 100, 140);
    g.fillCircle(400, 315, 50);
  }
}

// ─────────────────────────────────────────────
//  GAME SCENE
// ─────────────────────────────────────────────
class GameScene extends ResponsiveScene {
  // Game state (survives a relayout)
  private maze!: MazeData;
  private currentCol = 0;
  private currentRow = 0;
  private turnCount = 0;
  private crownFound = false;
  private moving = false;
  private message?: { text: string; color: string };
  private messageTimer?: Phaser.Time.TimerEvent;

  // Display objects (rebuilt by draw)
  private L!: RoomLayout;
  private roomContainer?: Phaser.GameObjects.Container;
  private navButtons: { dir: Direction; bg: Phaser.GameObjects.Graphics; txt: Phaser.GameObjects.Text }[] = [];
  private miniMapCells: Phaser.GameObjects.Rectangle[][] = [];
  private miniMapPlayer!: Phaser.GameObjects.Arc;
  private turnText!: Phaser.GameObjects.Text;
  private roomNameText!: Phaser.GameObjects.Text;
  private messageText!: Phaser.GameObjects.Text;

  constructor() { super('Game'); }

  create(): void {
    this.maze = generateMaze();
    this.currentCol = this.maze.startCol;
    this.currentRow = this.maze.startRow;
    this.turnCount = 0;
    this.crownFound = false;
    this.moving = false;
    this.message = undefined;
    this.messageTimer = undefined;

    this.mount();

    // Keyboard
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      const map: Record<string, Direction> = {
        ArrowUp: 'N', KeyW: 'N',
        ArrowDown: 'S', KeyS: 'S',
        ArrowRight: 'E', KeyD: 'E',
        ArrowLeft: 'W', KeyA: 'W',
      };
      const dir = map[e.code];
      if (dir) this.tryMove(dir);
    });

    this.cameras.main.fadeIn(400);
  }

  protected draw(): void {
    this.L = roomLayout(view);
    this.roomContainer = undefined;
    this.buildHUD();
    this.buildNavButtons();
    this.renderRoom();
    this.updateMiniMap();
    this.updateNavButtons();
  }

  private get room(): Room {
    return this.maze.grid[this.currentRow][this.currentCol];
  }

  // ── HUD ──────────────────────────────────────
  private buildHUD(): void {
    const { W, H, mode } = view;
    const { barH, roomBottom, map, messageY } = this.L;

    const panels = this.add.graphics().setDepth(10);
    panels.fillStyle(0x0f0a1e, 0.92);
    panels.fillRect(0, 0, W, barH);
    if (roomBottom < H) {
      // Control panel under the room
      panels.fillStyle(0x0f0a1e, 1);
      panels.fillRect(0, roomBottom, W, H - roomBottom);
      panels.fillStyle(0x7c3aed, 1);
      panels.fillRect(0, roomBottom, W, 3);
    }

    // Not enough width for the game title in portrait: the room name takes its place
    const portrait = mode === 'portrait';
    if (!portrait) {
      this.label(16, barH / 2, '👑 Lost Crown', 22, '#fbbf24', { fontStyle: 'bold' })
        .setOrigin(0, 0.5).setDepth(11);
    }
    this.roomNameText = this.label(portrait ? 16 : W / 2, barH / 2, '', portrait ? 23 : 20, '#e9d5ff', { fontStyle: 'bold' })
      .setOrigin(portrait ? 0 : 0.5, 0.5).setDepth(11);
    this.turnText = this.label(W - 16, barH / 2, `Turns: ${this.turnCount}`, 20, '#fde68a')
      .setOrigin(1, 0.5).setDepth(11);

    // Mini-map
    panels.fillStyle(0x1e1b4b, 0.9);
    panels.fillRoundedRect(map.x, map.y, map.size, map.size, 10);
    this.label(map.x + map.size / 2, map.y + 10, 'Map', 13, '#a78bfa').setDepth(11);

    this.miniMapCells = [];
    const pitch = this.mapPitch;
    for (let r = 0; r < GRID_ROWS; r++) {
      this.miniMapCells[r] = [];
      for (let c = 0; c < GRID_COLS; c++) {
        const { x, y } = this.mapCell(c, r);
        this.miniMapCells[r][c] = this.add.rectangle(x, y, pitch - 4, pitch - 4, 0x312e81, 1).setDepth(11);
      }
    }
    this.miniMapPlayer = this.add.arc(0, 0, 5.5, 0, 360, false, 0xfbbf24, 1).setDepth(20);

    // Popup messages; restored if one was showing before a relayout
    this.messageText = this.label(W / 2, messageY, this.message?.text ?? '', 21, this.message?.color ?? '#fde68a', {
      align: 'center',
      backgroundColor: 'rgba(15, 10, 30, 0.85)',
      padding: { x: 16, y: 10 },
      wordWrap: { width: Math.min(420, W - 72) },
    }).setDepth(100).setAlpha(this.message ? 1 : 0);
  }

  private get mapPitch(): number {
    return (this.L.map.size - 24) / GRID_COLS;
  }

  private mapCell(col: number, row: number): { x: number; y: number } {
    const { map } = this.L;
    const pitch = this.mapPitch;
    return { x: map.x + 12 + (col + 0.5) * pitch, y: map.y + 19 + (row + 0.5) * pitch };
  }

  // ── NAV BUTTONS ──────────────────────────────
  private buildNavButtons(): void {
    const { pad } = this.L;
    const labels: Record<Direction, string> = { N: '▲', S: '▼', E: '▶', W: '◀' };

    this.navButtons = (Object.keys(labels) as Direction[]).map(dir => {
      const [dx, dy] = DELTA[dir];
      const x = pad.x + dx * pad.offset;
      const y = pad.y + dy * pad.offset;
      const bg = this.add.graphics({ x, y }).setDepth(12);
      // U+FE0E keeps iOS from swapping the arrows for emoji
      const txt = this.label(x, y, `${labels[dir]}\uFE0E`, 26, '#fff').setDepth(13);
      const size = pad.r * 2 + 6;
      const zone = this.add.zone(x, y, size, size).setDepth(14).setInteractive({ cursor: 'pointer' });
      zone.on('pointerover', () => {
        bg.clear();
        bg.fillStyle(0xfbbf24, 1);
        bg.fillCircle(0, 0, pad.r);
      });
      zone.on('pointerout', () => this.drawNavBtn(bg, dir));
      zone.on('pointerdown', () => this.tryMove(dir));
      return { dir, bg, txt };
    });
  }

  private drawNavBtn(bg: Phaser.GameObjects.Graphics, dir: Direction): void {
    const { r } = this.L.pad;
    const active = this.room.doors[dir];
    bg.clear();
    bg.fillStyle(active ? 0x7c3aed : 0x374151, active ? 0.9 : 0.4);
    bg.fillCircle(0, 0, r);
    bg.lineStyle(2, active ? 0xc4b5fd : 0x4b5563, 1);
    bg.strokeCircle(0, 0, r);
  }

  private updateNavButtons(): void {
    this.navButtons.forEach(({ dir, bg, txt }) => {
      this.drawNavBtn(bg, dir);
      txt.setColor(this.room.doors[dir] ? '#fff' : '#6b7280');
    });
  }

  // ── MINI MAP ─────────────────────────────────
  private updateMiniMap(): void {
    this.maze.grid.forEach((row, r) => row.forEach((room, c) => {
      this.miniMapCells[r][c].setFillStyle(room.explored ? ROOM_COLORS[room.theme][0] : 0x312e81);
    }));
    const { x, y } = this.mapCell(this.currentCol, this.currentRow);
    this.miniMapPlayer.setPosition(x, y);
  }

  // ── ROOM RENDERING ────────────────────────────
  private renderRoom(): void {
    this.roomContainer?.destroy();
    const roomContainer = this.add.container(0, 0).setDepth(1);
    this.roomContainer = roomContainer;

    const { W } = view;
    const { barH, roomBottom, floorH, card } = this.L;
    const room = this.room;
    const [darkC, lightC] = ROOM_COLORS[room.theme];

    // Background gradient
    const bgGfx = this.add.graphics();
    bgGfx.fillGradientStyle(darkC, darkC, lightC, lightC, 1);
    bgGfx.fillRect(0, barH, W, roomBottom - barH);
    roomContainer.add(bgGfx);

    // Floor
    const floorTop = roomBottom - floorH;
    const floorGfx = this.add.graphics();
    floorGfx.fillStyle(0x0f0a1e, 0.35);
    floorGfx.fillRect(0, floorTop, W, floorH);
    // Floor tiles
    floorGfx.lineStyle(1, 0xffffff, 0.06);
    for (let x = 0; x < W; x += 90) floorGfx.lineBetween(x, floorTop, x, roomBottom);
    for (let y = floorTop; y < roomBottom; y += 28) floorGfx.lineBetween(0, y, W, y);
    roomContainer.add(floorGfx);

    // Doors (rendered as archways)
    this.drawDoors(room);

    this.roomNameText.setText(THEME_NAMES[room.theme]);

    // Decorative arch top
    const archGfx = this.add.graphics();
    archGfx.fillStyle(0x000000, 0.2);
    archGfx.fillRect(0, barH, W, 28);
    roomContainer.add(archGfx);

    // Characters
    this.drawCharacters();

    // Search spots
    room.searchSpots.forEach((spot, i) => this.drawSearchSpot(spot, card.xs[i], lightC));

    // Sparkle particles if room has crown (don't reveal which spot)
    if (room.hasCrown && !this.crownFound) {
      for (let i = 0; i < 8; i++) {
        const sx = Phaser.Math.Between(60, W - 60);
        const sy = Phaser.Math.Between(barH + 60, floorTop);
        const spark = this.label(sx, sy, '✨', 14, '#fff').setAlpha(0);
        roomContainer.add(spark);
        this.tweens.add({
          targets: spark, alpha: { from: 0, to: 0.8 }, y: sy - 20,
          yoyo: true, repeat: -1,
          duration: Phaser.Math.Between(600, 1400),
          delay: Phaser.Math.Between(0, 1000),
        });
      }
    }
  }

  private drawSearchSpot(spot: SearchSpot, x: number, color: number): void {
    const { w, h, y } = this.L.card;

    // The whole card lives in one container so it can lift on hover
    const cardBox = this.add.container(x, y);
    const bg = this.add.graphics();
    bg.fillStyle(0x0f0a1e, 0.25);
    bg.fillRoundedRect(-w / 2, -h / 2 + 5, w, h, 16);
    bg.fillStyle(spot.searched ? 0x374151 : color, spot.searched ? 0.6 : 0.95);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 16);
    bg.lineStyle(3, 0xffffff, spot.searched ? 0.2 : 0.6);
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 16);

    const emoji = this.label(0, -h * 0.16, spot.emoji, 38, '#fff').setAlpha(spot.searched ? 0.35 : 1);
    const name = this.label(0, h * 0.3, spot.label, 15, spot.searched ? '#9ca3af' : '#fff', {
      fontStyle: 'bold', stroke: '#1f1235', strokeThickness: spot.searched ? 0 : 3,
    });
    // Long names shrink to stay on one line
    name.setScale(Math.min(1, (w - 10) / name.width));
    cardBox.add([bg, emoji, name]);
    if (spot.searched) cardBox.add(this.label(0, -h * 0.16, '✓', 34, '#4ade80', { fontStyle: 'bold' }));
    this.roomContainer!.add(cardBox);

    if (spot.searched || this.crownFound) return;
    const zone = this.add.zone(x, y, w, h).setInteractive({ cursor: 'pointer' });
    const lift = (to: number) => this.tweens.add({ targets: cardBox, y: to, duration: 80, ease: 'Power1' });
    zone.on('pointerover', () => lift(y - 4));
    zone.on('pointerout', () => lift(y));
    zone.on('pointerdown', () => this.searchSpot(spot.id));
    this.roomContainer!.add(zone);
  }

  private drawDoors(room: Room): void {
    const { W } = view;
    const { barH, roomBottom, northDoorH, sideDoor } = this.L;
    const gfx = this.add.graphics();
    this.roomContainer!.add(gfx);
    const doorColor = 0x1a0533;
    const archColor = 0x7c3aed;

    const arch = (x: number, y: number, r: number, from: number, to: number) => {
      gfx.fillStyle(archColor, 0.7);
      gfx.slice(x, y, r, Phaser.Math.DegToRad(from), Phaser.Math.DegToRad(to), false);
      gfx.fillPath();
    };
    // Doors can be tapped as well as the arrow buttons
    const tappable = (dir: Direction, x: number, y: number, w: number, h: number) => {
      const zone = this.add.zone(x, y, w, h).setInteractive({ cursor: 'pointer' });
      zone.on('pointerdown', () => this.tryMove(dir));
      this.roomContainer!.add(zone);
    };

    // North door (top center)
    if (room.doors.N) {
      gfx.fillStyle(doorColor, 1);
      gfx.fillRect(W / 2 - 40, barH, 80, northDoorH);
      arch(W / 2, barH + northDoorH, 42, 180, 360);
      gfx.fillStyle(0xfde68a, 0.25);
      gfx.fillRect(W / 2 - 3, barH + 14, 6, northDoorH - 14);
      tappable('N', W / 2, barH + northDoorH / 2, 96, northDoorH);
    }
    // South door (bottom center)
    if (room.doors.S) {
      gfx.fillStyle(doorColor, 1);
      gfx.fillRect(W / 2 - 40, roomBottom - 90, 80, 90);
      arch(W / 2, roomBottom - 90, 42, 180, 360);
      tappable('S', W / 2, roomBottom - 45, 96, 90);
    }
    // West / east doors
    const { y, w, h } = sideDoor;
    if (room.doors.W) {
      gfx.fillStyle(doorColor, 1);
      gfx.fillRect(0, y - h / 2, w, h);
      arch(w, y, Math.min(w, h / 2), 90, 270);
      tappable('W', w / 2, y, w + 12, h);
    }
    if (room.doors.E) {
      gfx.fillStyle(doorColor, 1);
      gfx.fillRect(W - w, y - h / 2, w, h);
      arch(W - w, y, Math.min(w, h / 2), 270, 90);
      tappable('E', W - w / 2, y, w + 12, h);
    }
  }

  private drawCharacters(): void {
    const { h, bottom } = this.L.chars;
    const x = view.W / 2;
    const may = this.sprite(x - h * 0.31, bottom - h / 2, 'may', h);
    const didi = this.sprite(x + h * 0.33, bottom - h * 0.4 - 8, 'didi', h * 0.8);
    this.bob(may, -8, 1200);
    this.bob(didi, 8, 900);
    this.roomContainer!.add([may, didi]);
  }

  // ── MOVEMENT ─────────────────────────────────
  private tryMove(dir: Direction): void {
    if (this.crownFound || this.moving) return;
    if (!this.room.doors[dir]) {
      this.showMessage('🚫 No door that way!', '#ff6b6b');
      return;
    }

    playDoorOpen();
    playStep();
    this.addTurn();
    this.moving = true;

    this.cameras.main.fadeOut(200, 0, 0, 0);
    this.time.delayedCall(210, () => {
      const [dc, dr] = DELTA[dir];
      this.currentCol += dc;
      this.currentRow += dr;
      this.room.explored = true;
      this.moving = false;
      this.renderRoom();
      this.updateMiniMap();
      this.updateNavButtons();
      this.cameras.main.fadeIn(200);
    });
  }

  private addTurn(): void {
    this.turnCount++;
    this.turnText.setText(`Turns: ${this.turnCount}`);
  }

  // ── SEARCHING ────────────────────────────────
  private searchSpot(spotId: string): void {
    if (this.crownFound || this.moving) return;
    const room = this.room;
    const spot = room.searchSpots.find(s => s.id === spotId);
    if (!spot || spot.searched) return;

    spot.searched = true;
    this.addTurn();
    playSearch();

    if (spot.hasCrown) {
      this.crownFound = true;
      playCrownFound();
      this.time.delayedCall(400, () => {
        this.showMessage(`✨ Found in the ${spot.label}! ✨\nThe Crown is FOUND! 👑`, '#fde68a', 2000);
        this.time.delayedCall(2200, () => {
          this.scene.start('Win', {
            turns: this.turnCount,
            roomName: THEME_NAMES[room.theme],
            spotLabel: spot.label,
          });
        });
      });
    } else {
      playEmpty();
      const funnyMessages = [
        `Just some dust bunnies in the ${spot.label}… 🐰`,
        `Nothing in the ${spot.label} — only a lost sock! 🧦`,
        `The ${spot.label} is crown-free! 🔍`,
        `Didi sniffed the ${spot.label}… nope! 🐱`,
        `May checked the ${spot.label}… empty! 😅`,
      ];
      this.showMessage(funnyMessages[Math.floor(Math.random() * funnyMessages.length)], '#c4b5fd');
      this.time.delayedCall(300, () => this.renderRoom());
    }
  }

  private showMessage(text: string, color = '#fde68a', duration = 1600): void {
    this.messageTimer?.remove();
    this.message = { text, color };
    this.tweens.killTweensOf(this.messageText);
    this.messageText.setText(text).setColor(color).setAlpha(1).setY(this.L.messageY + 14);
    this.tweens.add({ targets: this.messageText, y: this.L.messageY, duration: 200, ease: 'Back.out' });
    this.messageTimer = this.time.delayedCall(duration, () => {
      this.message = undefined;
      this.tweens.add({ targets: this.messageText, alpha: 0, duration: 400 });
    });
  }
}

// ─────────────────────────────────────────────
//  WIN SCENE
// ─────────────────────────────────────────────
interface WinData { turns: number; roomName: string; spotLabel: string }

class WinScene extends ResponsiveScene {
  private result!: WinData;

  constructor() { super('Win'); }

  create(data: WinData): void {
    this.result = data;
    playWinFanfare();
    this.mount();
    this.input.keyboard?.on('keydown-SPACE', () => this.startGame());
  }

  protected draw(): void {
    const { W, H, mode } = view;
    const L = screenLayout(view);

    this.nightSky();

    // Confetti burst
    const colors = [0xfbbf24, 0xf472b6, 0x60a5fa, 0x4ade80, 0xe879f9, 0xfde68a];
    for (let i = 0; i < 60; i++) {
      const x = Phaser.Math.Between(0, W);
      const conf = this.add.rectangle(x, -20,
        Phaser.Math.Between(6, 14), Phaser.Math.Between(6, 14),
        colors[Phaser.Math.Between(0, colors.length - 1)]);
      this.tweens.add({
        targets: conf,
        y: H + 40,
        x: x + Phaser.Math.Between(-120, 120),
        angle: Phaser.Math.Between(-360, 360),
        duration: Phaser.Math.Between(1800, 3500),
        delay: Phaser.Math.Between(0, 1200),
        repeat: -1,
      });
    }

    // Stars
    for (let i = 0; i < 40; i++) {
      const s = this.label(
        Phaser.Math.Between(0, W), Phaser.Math.Between(0, H),
        '⭐', Phaser.Math.Between(14, 26), '#fff').setAlpha(0);
      this.tweens.add({
        targets: s, alpha: { from: 0, to: 0.9 },
        yoyo: true, repeat: -1,
        duration: Phaser.Math.Between(500, 1500),
        delay: Phaser.Math.Between(0, 1500),
      });
    }

    const crown = this.sprite(W / 2, L.crown.y, 'crown', L.crown.h);
    this.tweens.add({
      targets: crown, scale: crown.scale * 1.12,
      yoyo: true, repeat: -1, duration: 800, ease: 'Sine.easeInOut',
    });

    const title = this.label(W / 2, L.title.y + 5, '👑 Crown Found! 👑', L.title.size * 0.85, '#fbbf24', {
      stroke: '#7c2d12', strokeThickness: 8,
      shadow: { offsetX: 3, offsetY: 3, color: '#000', blur: 8, fill: true },
    }).setAlpha(0);
    this.tweens.add({ targets: title, alpha: 1, y: L.title.y, duration: 600, delay: 200, ease: 'Back.out' });

    // May + Didi celebrating
    const may = this.sprite(L.chars.mayX, L.chars.y, 'may', L.chars.mayH);
    const didi = this.sprite(L.chars.didiX, L.chars.y, 'didi', L.chars.didiH);
    this.tweens.add({ targets: may, y: may.y - 14, angle: { from: -8, to: 8 }, yoyo: true, repeat: -1, duration: 600 });
    this.tweens.add({ targets: didi, y: didi.y - 14, angle: { from: 8, to: -8 }, yoyo: true, repeat: -1, duration: 500 });

    const { roomName, spotLabel, turns } = this.result;
    this.label(W / 2, L.body.y,
      `May found her crown in the ${roomName} hiding inside the ${spotLabel}! 🎉\n\n🐾 Total turns taken: ${turns}`,
      L.body.size + 2, '#e9d5ff',
      { align: 'center', wordWrap: { width: L.body.width }, lineSpacing: 4 });

    this.bigButton('🔄 Play Again!', L.button, () => this.startGame());

    if (!IS_TOUCH && mode === 'regular') {
      const hint = this.label(W / 2, L.button.y + 48, 'Press SPACE to play again', 14, '#a78bfa');
      this.tweens.add({ targets: hint, alpha: { from: 0.4, to: 1 }, yoyo: true, repeat: -1, duration: 900 });
    }
  }
}

// ─────────────────────────────────────────────
//  STARTUP
// ─────────────────────────────────────────────
function launch(): void {
  view = measure();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    width: view.pxW,
    height: view.pxH,
    backgroundColor: '#0f0a1e',
    parent: container,
    scene: [BootScene, TitleScene, GameScene, WinScene],
    scale: {
      // Sized by hand: the canvas has one pixel per device pixel, scaled down by CSS
      mode: Phaser.Scale.NONE,
      zoom: 1 / view.dpr,
    },
  });

  const refit = () => {
    const next = measure();
    if (next.pxW === view.pxW && next.pxH === view.pxH && next.dpr === view.dpr) return;
    view = next;
    game.scale.setZoom(1 / view.dpr);
    // Phaser leaves the old CSS size in place when zoom is 1, so set it before it measures
    game.canvas.style.width = `${view.pxW / view.dpr}px`;
    game.canvas.style.height = `${view.pxH / view.dpr}px`;
    game.scale.resize(view.pxW, view.pxH);
    game.events.emit(RELAYOUT);
  };
  game.events.once('ready', () => {
    let pending = 0;
    // Coalesce the burst of sizes reported while a device rotates
    new ResizeObserver(() => {
      window.clearTimeout(pending);
      pending = window.setTimeout(refit, 80);
    }).observe(container);
  });

  if (import.meta.env.DEV) Object.assign(window, { game });
}

// Canvas text doesn't wait for web fonts, so load them first (but never block on them)
const fontsReady = Promise.all(['400', '700'].map(w => document.fonts.load(`${w} 20px Nunito`)));
const timeout = new Promise(resolve => window.setTimeout(resolve, 2000));
void Promise.race([fontsReady, timeout]).catch(() => {}).then(launch);
