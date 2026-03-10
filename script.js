/* ═══════════════════════════════════════════════════════════════
   AHRI'S JOURNEY — script.js
   Mini ARAM — HTML5 Canvas + Vanilla JS
   ═══════════════════════════════════════════════════════════════

   STRUCTURE DU CODE :
   1. CONFIGURATION — modifie ici les textes, PV, dégâts, cooldowns, QCM
   2. ÉTAT DU JEU    — variables globales
   3. CLASSES        — Ahri, Warwick, Caitlyn, Structure, Projectile
   4. PHASES         — logique de progression
   5. BOUCLE DE JEU  — update / draw
   6. ENTRÉES        — clavier / souris
   7. UI             — HUD, narration, QCM, écrans

   ═══════════════════════════════════════════════════════════════ */

"use strict";

/* ───────────────────────────────────────────────
   1. CONFIGURATION — MODIFIE ICI TOUT CE QUI TE PLAÎT
─────────────────────────────────────────────── */

// Textes narratifs (modifie librement les valeurs)
const GAME_TEXTS = {
  warwick1Death   : "Warwick hurle et s'effondre. La voie est libre... pour l'instant.",
  tower1Destroyed : "La première tour s'écroule dans un fracas de pierre et de magie. Avance, Ahri !",
  caitlynDeath    : "Caitlyn recule, son chapeau à terre. Elle ne voulait pas finir ainsi.",
  tower2Destroyed : "La deuxième tour tombe. Le Nexus adverse est presque à portée.",
  warwickFinalDeath: "Warwick s'effondre une nouvelle fois — mais cette fois, il ne se relèvera plus.",
  caitlynFinalDeath: "Caitlyn lâche son fusil. La résistance est brisée.",
  nexusDestroyed  : "Le Nexus explose ! La victoire est totale. La lane est à Ahri.",
  finalText       : "Tu as traversé la lane de bout en bout, écrasé deux champions et rasé leurs défenses.\nMaintenant, prouve que tu as retenu la leçon."
};

// QCM — modifie les questions, options et l'index de la bonne réponse (0-based)
const QCM_QUESTIONS = [
  {
    question : "Quelle compétence d'Ahri fait un aller-retour ?",
    options  : ["Sortilège de Renard (Q)", "Souffles de Feu (W)", "Charme (E)", "Esprit de Renard (R)"],
    correct  : 0  // index de la bonne réponse
  },
  {
    question : "Quel ennemi est l'attaquant mêlée agressif dans ce jeu ?",
    options  : ["Caitlyn", "Warwick", "Le Nexus", "La Tour 1"],
    correct  : 1
  },
  {
    question : "Combien de charges possède le dash (R) d'Ahri dans ce jeu ?",
    options  : ["1", "2", "3", "4"],
    correct  : 2
  }
];

// Statistiques du joueur (Ahri)
const AHRI_STATS = {
  maxHp    : 550,
  speed    : 3.2,       // px/frame
  atkDmg   : 55,        // attaque de base
  atkRange : 380,       // portée attaque de base (px)
  atkCd    : 900,       // cooldown attaque de base (ms)
};

// Statistiques des compétences d'Ahri
const SPELL_STATS = {
  q : { dmg: 120, speed: 6,   range: 520, cd: 7000,  returnDmg: 80  }, // Orbe aller-retour
  w : { dmg: 45,  speed: 7,   range: 440, cd: 4000  },                  // Souffles (3 projectiles)
  e : { dmg: 40,  speed: 8,   range: 460, cd: 12000, slowDur: 2000, slowFactor: 0.3 }, // Charme
  r : { dashDist: 280, cd: 18000, maxCharges: 3 },                       // Dash
};

// Statistiques des ennemis
const ENEMY_STATS = {
  warwick : {
    maxHp : 620, speed : 1.6, dmg : 70, atkCd : 1200, atkRange : 75,
    aggroRange : 340, color : "#8060c0"
  },
  caitlyn : {
    maxHp : 560, speed : 1.2, dmg : 60, atkCd : 1400, atkRange : 520,
    kiteRange  : 380, retreatRange : 260, projSpeed : 8, color : "#40a0e8"
  }
};

// Statistiques des structures
const STRUCTURE_STATS = {
  tower : { maxHp : 1200, dmg : 90, atkCd : 2500, atkRange : 340, color : "#c09840" },
  nexus : { maxHp : 2000, dmg : 110, atkCd : 2000, atkRange : 380, color : "#e060a0" }
};

/* ───────────────────────────────────────────────
   2. ÉTAT DU JEU
─────────────────────────────────────────────── */

const canvas = document.getElementById('game-canvas');
const ctx    = canvas.getContext('2d');

// Dimensions de la lane (calculées au resize)
let LANE_W, LANE_H, LANE_TOP, LANE_BOT, LANE_MID_Y;

// Caméra X (scrolling horizontal)
let camX = 0;
const LANE_TOTAL_W = 3200; // largeur totale de la lane (monde)

const keys   = {};
let mousePos = { x: 0, y: 0 }; // position souris dans le monde

let lastTime = 0;
let gameRunning = false;

// Phase du jeu (1 à 7)
let phase = 1;

// Entités actives
let ahri      = null;
let enemies   = [];       // Warwick et/ou Caitlyn selon la phase
let structures = [];      // Tours + Nexus
let projectiles = [];     // Projectiles (joueur + ennemis)
let particles   = [];     // Effets visuels

// Verrou de transition (bloque le jeu pendant l'affichage du texte narratif)
let transitioning = false;

/* ───────────────────────────────────────────────
   3a. CLASSE : Entité de base
─────────────────────────────────────────────── */
class Entity {
  constructor(x, y, radius, color) {
    this.x = x; this.y = y;
    this.radius = radius;
    this.color  = color;
    this.hp  = 100; this.maxHp = 100;
    this.dead = false;
  }

  get alive() { return !this.dead && this.hp > 0; }

  takeDamage(amount) {
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) this.dead = true;
    // Petite particule rouge
    spawnHitParticles(this.x, this.y, '#e84040');
  }

  // Dessine la barre de vie au-dessus de l'entité
  drawHealthBar(ctx, camX) {
    const sx = this.x - camX;
    const barW = this.radius * 2.4;
    const barH = 6;
    const bx = sx - barW / 2;
    const by = this.y - this.radius - 14;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    // Fond rouge
    ctx.fillStyle = '#c02020';
    ctx.fillRect(bx, by, barW, barH);
    // Barre verte/orange selon ratio
    const ratio = Math.max(0, this.hp / this.maxHp);
    ctx.fillStyle = ratio > 0.5 ? '#40e880' : ratio > 0.25 ? '#e8a040' : '#e84040';
    ctx.fillRect(bx, by, barW * ratio, barH);
  }
}

/* ───────────────────────────────────────────────
   3b. CLASSE : Ahri (joueur)
─────────────────────────────────────────────── */
class Ahri extends Entity {
  constructor(x, y) {
    super(x, y, 20, '#e880c0');
    this.hp = AHRI_STATS.maxHp;
    this.maxHp = AHRI_STATS.maxHp;

    // Cooldowns en ms (0 = prêt)
    this.cdAtk = 0;
    this.cdQ   = 0;
    this.cdW   = 0;
    this.cdE   = 0;
    this.cdR   = 0;
    this.rCharges = SPELL_STATS.r.maxCharges;

    // Animation
    this.tailAngle = 0;
    this.facing = 1; // 1 = droite, -1 = gauche

    // Invincibilité courte après dash
    this.iframes = 0;
  }

  update(dt) {
    if (!this.alive) return;

    // Réduction cooldowns
    this.cdAtk = Math.max(0, this.cdAtk - dt);
    this.cdQ   = Math.max(0, this.cdQ - dt);
    this.cdW   = Math.max(0, this.cdW - dt);
    this.cdE   = Math.max(0, this.cdE - dt);
    if (this.rCharges < SPELL_STATS.r.maxCharges) {
      this.cdR = Math.max(0, this.cdR - dt);
      if (this.cdR <= 0) {
        this.rCharges = Math.min(SPELL_STATS.r.maxCharges, this.rCharges + 1);
        if (this.rCharges < SPELL_STATS.r.maxCharges) this.cdR = SPELL_STATS.r.cd;
      }
    }
    this.iframes = Math.max(0, this.iframes - dt);

    // Déplacement clavier AZERTY (ZQSD + flèches)
    // Sur AZERTY : Z = KeyW, Q = KeyA, S = KeyS, D = KeyD
    let dx = 0, dy = 0;
    if (keys['KeyW'] || keys['ArrowUp'])    dy -= 1;  // touche Z (AZERTY)
    if (keys['KeyS'] || keys['ArrowDown'])  dy += 1;  // touche S
    if (keys['KeyA'] || keys['ArrowLeft'])  dx -= 1;  // touche Q (AZERTY)
    if (keys['KeyD'] || keys['ArrowRight']) dx += 1;  // touche D

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      this.x += (dx / len) * AHRI_STATS.speed;
      this.y += (dy / len) * AHRI_STATS.speed;
      if (dx > 0) this.facing = 1;
      if (dx < 0) this.facing = -1;
    }

    // Contraindre dans la lane (monde)
    this.x = Math.max(this.radius, Math.min(LANE_TOTAL_W - this.radius, this.x));
    this.y = Math.max(LANE_TOP + this.radius, Math.min(LANE_BOT - this.radius, this.y));

    // Animation queue
    this.tailAngle += 0.04;
  }

  draw(ctx, camX) {
    if (!this.alive) return;
    const sx = this.x - camX;
    const sy = this.y;

    // Ombre douce
    ctx.save();
    ctx.shadowBlur = 18; ctx.shadowColor = '#e860c080';

    // 9 queues simplifiées (3 triangles)
    for (let i = 0; i < 9; i++) {
      const angle = this.tailAngle + (i * Math.PI * 2 / 9);
      const tx = sx + Math.cos(angle) * 22 * this.facing;
      const ty = sy + Math.sin(angle) * 14 + 12;
      ctx.beginPath();
      ctx.moveTo(sx, sy + 6);
      ctx.quadraticCurveTo(sx + (tx - sx) * 0.6, ty, tx, ty);
      ctx.strokeStyle = `hsl(${310 + i * 8}, 70%, 65%)`;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.5;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Corps principal
    ctx.beginPath();
    ctx.arc(sx, sy, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.strokeStyle = '#fff8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Oreilles de renard
    ctx.beginPath();
    ctx.moveTo(sx - 10, sy - 16);
    ctx.lineTo(sx - 16, sy - 28);
    ctx.lineTo(sx - 4,  sy - 18);
    ctx.fillStyle = '#e860b0';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(sx + 10, sy - 16);
    ctx.lineTo(sx + 16, sy - 28);
    ctx.lineTo(sx + 4,  sy - 18);
    ctx.fill();

    // Yeux
    ctx.beginPath();
    ctx.arc(sx - 7, sy - 4, 3, 0, Math.PI * 2);
    ctx.arc(sx + 7, sy - 4, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe0f0';
    ctx.fill();

    ctx.restore();

    this.drawHealthBar(ctx, camX);
  }

  // ── ATTAQUE DE BASE ──
  basicAttack(target) {
    if (this.cdAtk > 0 || !target || !target.alive) return;
    const dx = target.x - this.x;
    const dy = target.y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist > AHRI_STATS.atkRange) return;
    this.cdAtk = AHRI_STATS.atkCd;
    const nx = dx / dist, ny = dy / dist;
    projectiles.push(new Projectile(
      this.x, this.y, nx * 10, ny * 10,
      AHRI_STATS.atkDmg, 'player', '#ffe0a0', 6, AHRI_STATS.atkRange, false
    ));
  }

  // ── SORT Q : Orbe aller-retour ──
  castQ(tx, ty) {
    if (this.cdQ > 0) return;
    this.cdQ = SPELL_STATS.q.cd;
    const dx = tx - this.x, dy = ty - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist, ny = dy / dist;
    spawnParticles(this.x, this.y, '#ff80e0', 6);
    projectiles.push(new Projectile(
      this.x, this.y, nx * SPELL_STATS.q.speed, ny * SPELL_STATS.q.speed,
      SPELL_STATS.q.dmg, 'player', '#ff60c0', 10, SPELL_STATS.q.range, true,
      { returnDmg: SPELL_STATS.q.returnDmg, owner: this }
    ));
  }

  // ── SORT W : Souffles de feu ──
  castW() {
    if (this.cdW > 0) return;
    this.cdW = SPELL_STATS.w.cd;
    // Trouve la cible la plus proche
    const target = closestAliveTarget(this.x, this.y);
    if (!target) return;
    spawnParticles(this.x, this.y, '#ff8020', 8);
    // 3 projectiles en éventail
    const baseAngle = Math.atan2(target.y - this.y, target.x - this.x);
    for (let i = -1; i <= 1; i++) {
      const angle = baseAngle + i * 0.25;
      projectiles.push(new Projectile(
        this.x, this.y,
        Math.cos(angle) * SPELL_STATS.w.speed,
        Math.sin(angle) * SPELL_STATS.w.speed,
        SPELL_STATS.w.dmg, 'player', '#ff8040', 7, SPELL_STATS.w.range, false
      ));
    }
  }

  // ── SORT E : Charme ──
  castE(tx, ty) {
    if (this.cdE > 0) return;
    this.cdE = SPELL_STATS.e.cd;
    const dx = tx - this.x, dy = ty - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist, ny = dy / dist;
    spawnParticles(this.x, this.y, '#ff40a0', 10);
    projectiles.push(new Projectile(
      this.x, this.y, nx * SPELL_STATS.e.speed, ny * SPELL_STATS.e.speed,
      SPELL_STATS.e.dmg, 'player', '#ff2080', 8, SPELL_STATS.e.range, false,
      { charm: true }
    ));
  }

  // ── SORT R : Dash ──
  castR() {
    if (this.rCharges <= 0) return;
    this.rCharges--;
    if (this.rCharges < SPELL_STATS.r.maxCharges && this.cdR <= 0) {
      this.cdR = SPELL_STATS.r.cd;
    }
    // Direction vers la souris
    const dx = mousePos.x - this.x, dy = mousePos.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist, ny = dy / dist;
    const dashDist = SPELL_STATS.r.dashDist;
    this.x += nx * dashDist;
    this.y += ny * dashDist;
    // Contraindre
    this.x = Math.max(this.radius, Math.min(LANE_TOTAL_W - this.radius, this.x));
    this.y = Math.max(LANE_TOP + this.radius, Math.min(LANE_BOT - this.radius, this.y));
    this.iframes = 200; // 200ms d'invincibilité
    spawnParticles(this.x, this.y, '#e060ff', 14);
  }
}

/* ───────────────────────────────────────────────
   3c. CLASSE : Warwick (ennemi mêlée)
─────────────────────────────────────────────── */
class Warwick extends Entity {
  constructor(x, y) {
    super(x, y, 22, ENEMY_STATS.warwick.color);
    this.hp = ENEMY_STATS.warwick.maxHp;
    this.maxHp = ENEMY_STATS.warwick.maxHp;
    this.cdAtk  = 0;
    this.howlTimer = 0; // rugissement périodique
    this.chargeSpeed = ENEMY_STATS.warwick.speed;
    this.slowedUntil = 0;
  }

  get effectiveSpeed() {
    if (Date.now() < this.slowedUntil) return this.chargeSpeed * SPELL_STATS.e.slowFactor;
    return this.chargeSpeed;
  }

  update(dt) {
    if (!this.alive || !ahri || !ahri.alive) return;
    this.cdAtk = Math.max(0, this.cdAtk - dt);

    const dx = ahri.x - this.x, dy = ahri.y - this.y;
    const dist = Math.hypot(dx, dy);

    // Toujours en chasse si Ahri est dans la portée d'agression
    if (dist < ENEMY_STATS.warwick.aggroRange || dist < ENEMY_STATS.warwick.atkRange * 3) {
      const spd = this.effectiveSpeed;
      this.x += (dx / dist) * spd;
      this.y += (dy / dist) * spd;
    }

    // Attaque si à portée
    if (dist <= ENEMY_STATS.warwick.atkRange && this.cdAtk <= 0 && ahri.iframes <= 0) {
      this.cdAtk = ENEMY_STATS.warwick.atkCd;
      ahri.takeDamage(ENEMY_STATS.warwick.dmg);
      spawnHitParticles(ahri.x, ahri.y, '#8060c0');
    }

    // Animation rugissement
    this.howlTimer += dt;
  }

  draw(ctx, camX) {
    if (!this.alive) return;
    const sx = this.x - camX, sy = this.y;

    ctx.save();
    ctx.shadowBlur = 14; ctx.shadowColor = '#8060c088';

    // Corps
    ctx.beginPath();
    ctx.arc(sx, sy, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.strokeStyle = '#c0a0ff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Oreilles de loup
    ctx.beginPath();
    ctx.moveTo(sx - 8, sy - 18);
    ctx.lineTo(sx - 14, sy - 32);
    ctx.lineTo(sx - 2, sy - 20);
    ctx.fillStyle = '#6040a0';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(sx + 8, sy - 18);
    ctx.lineTo(sx + 14, sy - 32);
    ctx.lineTo(sx + 2, sy - 20);
    ctx.fill();

    // Yeux rouges
    ctx.beginPath();
    ctx.arc(sx - 7, sy - 5, 4, 0, Math.PI * 2);
    ctx.arc(sx + 7, sy - 5, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#ff2020';
    ctx.fill();

    // Rugissement (effet de cercle pulsant)
    if (Math.sin(this.howlTimer * 0.003) > 0.8) {
      ctx.beginPath();
      ctx.arc(sx, sy, this.radius + 8, 0, Math.PI * 2);
      ctx.strokeStyle = '#ff202040';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.restore();

    // Indicateur ralenti
    if (Date.now() < this.slowedUntil) {
      ctx.save();
      ctx.fillStyle = '#40a0ff80';
      ctx.font = '12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('💙 RALENTI', sx, sy - this.radius - 20);
      ctx.restore();
    }

    this.drawHealthBar(ctx, camX);
  }
}

/* ───────────────────────────────────────────────
   3d. CLASSE : Caitlyn (ennemie distance)
─────────────────────────────────────────────── */
class Caitlyn extends Entity {
  constructor(x, y) {
    super(x, y, 18, ENEMY_STATS.caitlyn.color);
    this.hp = ENEMY_STATS.caitlyn.maxHp;
    this.maxHp = ENEMY_STATS.caitlyn.maxHp;
    this.cdAtk = 0;
    this.slowedUntil = 0;
    this.retreatTimer = 0;
  }

  get effectiveSpeed() {
    if (Date.now() < this.slowedUntil) return ENEMY_STATS.caitlyn.speed * SPELL_STATS.e.slowFactor;
    return ENEMY_STATS.caitlyn.speed;
  }

  update(dt) {
    if (!this.alive || !ahri || !ahri.alive) return;
    this.cdAtk = Math.max(0, this.cdAtk - dt);

    const dx = ahri.x - this.x, dy = ahri.y - this.y;
    const dist = Math.hypot(dx, dy);
    const spd = this.effectiveSpeed;

    // Kite : se recule si Ahri est trop proche
    if (dist < ENEMY_STATS.caitlyn.retreatRange) {
      this.x -= (dx / dist) * spd * 1.3;
      this.y -= (dy / dist) * spd * 0.6;
    } else if (dist > ENEMY_STATS.caitlyn.kiteRange) {
      // Se rapproche légèrement pour rester à portée de tir
      this.x += (dx / dist) * spd * 0.5;
    }

    // Contraindre dans la lane
    this.x = Math.max(this.radius, Math.min(LANE_TOTAL_W - this.radius, this.x));
    this.y = Math.max(LANE_TOP + this.radius, Math.min(LANE_BOT - this.radius, this.y));

    // Tir à distance
    if (dist <= ENEMY_STATS.caitlyn.atkRange && this.cdAtk <= 0) {
      this.cdAtk = ENEMY_STATS.caitlyn.atkCd;
      const nx = dx / dist, ny = dy / dist;
      projectiles.push(new Projectile(
        this.x, this.y,
        nx * ENEMY_STATS.caitlyn.projSpeed,
        ny * ENEMY_STATS.caitlyn.projSpeed,
        ENEMY_STATS.caitlyn.dmg, 'enemy', '#60c0ff', 6, ENEMY_STATS.caitlyn.atkRange, false
      ));
    }
  }

  draw(ctx, camX) {
    if (!this.alive) return;
    const sx = this.x - camX, sy = this.y;

    ctx.save();
    ctx.shadowBlur = 12; ctx.shadowColor = '#40a0e888';

    // Corps
    ctx.beginPath();
    ctx.arc(sx, sy, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.strokeStyle = '#80d0ff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Chapeau (rectangle stylisé)
    ctx.fillStyle = '#1a3060';
    ctx.fillRect(sx - 16, sy - this.radius - 14, 32, 8);
    ctx.fillRect(sx - 8,  sy - this.radius - 22, 16, 10);

    // Yeux
    ctx.beginPath();
    ctx.arc(sx - 6, sy - 4, 3, 0, Math.PI * 2);
    ctx.arc(sx + 6, sy - 4, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#b0e0ff';
    ctx.fill();

    // Canon de fusil
    ctx.beginPath();
    ctx.moveTo(sx + this.radius, sy);
    ctx.lineTo(sx + this.radius + 18, sy);
    ctx.strokeStyle = '#80c0ff';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.restore();

    if (Date.now() < this.slowedUntil) {
      ctx.save();
      ctx.fillStyle = '#40a0ff80';
      ctx.font = '12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('💙 RALENTI', sx, sy - this.radius - 20);
      ctx.restore();
    }

    this.drawHealthBar(ctx, camX);
  }
}

/* ───────────────────────────────────────────────
   3e. CLASSE : Structure (Tour / Nexus)
─────────────────────────────────────────────── */
class Structure extends Entity {
  constructor(x, y, type) {
    const cfg = type === 'nexus' ? STRUCTURE_STATS.nexus : STRUCTURE_STATS.tower;
    super(x, y, type === 'nexus' ? 38 : 28, cfg.color);
    this.type = type;
    this.hp = cfg.maxHp; this.maxHp = cfg.maxHp;
    this.cdAtk = 0;
    this.pulseTimer = 0;
  }

  update(dt) {
    if (!this.alive || !ahri || !ahri.alive) return;
    this.cdAtk = Math.max(0, this.cdAtk - dt);
    this.pulseTimer += dt;

    const cfg = this.type === 'nexus' ? STRUCTURE_STATS.nexus : STRUCTURE_STATS.tower;
    const dist = Math.hypot(ahri.x - this.x, ahri.y - this.y);

    if (dist <= cfg.atkRange && this.cdAtk <= 0 && ahri.iframes <= 0) {
      this.cdAtk = cfg.atkCd;
      ahri.takeDamage(cfg.dmg);
      // Flash de tour
      projectiles.push(new Projectile(
        this.x, this.y,
        (ahri.x - this.x) / dist * 12,
        (ahri.y - this.y) / dist * 12,
        0, 'tower-beam', '#ffe040', 5, cfg.atkRange, false
      ));
    }
  }

  draw(ctx, camX) {
    if (!this.alive) return;
    const sx = this.x - camX, sy = this.y;
    const pulse = Math.sin(this.pulseTimer * 0.003) * 0.15 + 0.85;

    ctx.save();
    ctx.shadowBlur = 20; ctx.shadowColor = this.color + '88';

    if (this.type === 'nexus') {
      // Nexus — diamant + cercles
      ctx.beginPath();
      ctx.moveTo(sx, sy - 38);
      ctx.lineTo(sx + 28, sy);
      ctx.lineTo(sx, sy + 38);
      ctx.lineTo(sx - 28, sy);
      ctx.closePath();
      ctx.fillStyle = this.color;
      ctx.globalAlpha = pulse;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ffb0e0';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Cercles de cristal
      for (let i = 1; i <= 2; i++) {
        ctx.beginPath();
        ctx.arc(sx, sy, 38 + i * 16, 0, Math.PI * 2);
        ctx.strokeStyle = this.color + '40';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('NEXUS', sx, sy + 5);

    } else {
      // Tour — carré + tour
      ctx.fillStyle = this.color;
      ctx.globalAlpha = pulse;
      ctx.fillRect(sx - 22, sy - 22, 44, 44);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#fff8';
      ctx.lineWidth = 2;
      ctx.strokeRect(sx - 22, sy - 22, 44, 44);

      // Créneau du haut
      ctx.fillStyle = this.color;
      ctx.fillRect(sx - 22, sy - 34, 10, 12);
      ctx.fillRect(sx - 4,  sy - 34, 10, 12);
      ctx.fillRect(sx + 12, sy - 34, 10, 12);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('TOUR', sx, sy + 5);
    }

    ctx.restore();
    this.drawHealthBar(ctx, camX);
  }
}

/* ───────────────────────────────────────────────
   3f. CLASSE : Projectile
─────────────────────────────────────────────── */
class Projectile {
  constructor(x, y, vx, vy, dmg, owner, color, radius, maxRange, returning, extra = {}) {
    this.x = x; this.y = y;
    this.vx = vx; this.vy = vy;
    this.dmg = dmg;
    this.owner = owner;  // 'player' | 'enemy' | 'tower-beam'
    this.color = color;
    this.radius = radius;
    this.maxRange = maxRange;
    this.traveledDist = 0;
    this.dead = false;

    // Orbe aller-retour
    this.returning = returning;
    this.extra = extra; // { returnDmg, owner, charm }
    this.hasHitOnWay = false; // évite double hit sur le trajet aller
  }

  update(dt) {
    if (this.dead) return;

    this.x += this.vx;
    this.y += this.vy;
    this.traveledDist += Math.hypot(this.vx, this.vy);

    // Retour de l'orbe Q
    if (this.returning && this.traveledDist >= this.maxRange && !this.isReturning) {
      this.isReturning = true;
      this.hasHitOnWay = false;
    }
    if (this.isReturning && this.extra.owner) {
      const ownerX = this.extra.owner.x, ownerY = this.extra.owner.y;
      const dx = ownerX - this.x, dy = ownerY - this.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 20) { this.dead = true; return; }
      const spd = Math.hypot(this.vx, this.vy);
      this.vx = (dx / dist) * spd;
      this.vy = (dy / dist) * spd;
    }

    // Hors portée (si pas de retour)
    if (!this.returning && this.traveledDist > this.maxRange) { this.dead = true; return; }

    // Hors lane
    if (this.x < -100 || this.x > LANE_TOTAL_W + 100) { this.dead = true; return; }

    // Collision
    if (this.owner === 'player') {
      // Touche les ennemis et les structures
      const targets = [...enemies, ...structures];
      for (const t of targets) {
        if (!t.alive) continue;
        const dist = Math.hypot(t.x - this.x, t.y - this.y);
        if (dist < t.radius + this.radius) {
          const dmg = (this.isReturning && this.extra.returnDmg) ? this.extra.returnDmg : this.dmg;
          if (!this.isReturning || !this.hasHitOnWay) {
            t.takeDamage(dmg);
            // Charme = ralentissement
            if (this.extra.charm && (t instanceof Warwick || t instanceof Caitlyn)) {
              t.slowedUntil = Date.now() + SPELL_STATS.e.slowDur;
            }
            if (!this.returning) { this.dead = true; return; }
            this.hasHitOnWay = true;
          }
        }
      }
    } else if (this.owner === 'enemy') {
      // Touche Ahri
      if (ahri && ahri.alive && ahri.iframes <= 0) {
        const dist = Math.hypot(ahri.x - this.x, ahri.y - this.y);
        if (dist < ahri.radius + this.radius) {
          ahri.takeDamage(this.dmg);
          this.dead = true;
        }
      }
    } else if (this.owner === 'tower-beam') {
      // Seulement visuel, pas de dégâts supplémentaires
      if (this.traveledDist > this.maxRange) this.dead = true;
    }
  }

  draw(ctx, camX) {
    if (this.dead) return;
    const sx = this.x - camX;
    ctx.save();
    ctx.shadowBlur = 10; ctx.shadowColor = this.color;
    ctx.beginPath();
    ctx.arc(sx, this.y, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.restore();
  }
}

/* ───────────────────────────────────────────────
   3g. Particules (effets visuels)
─────────────────────────────────────────────── */
class Particle {
  constructor(x, y, color) {
    this.x = x; this.y = y;
    this.vx = (Math.random() - 0.5) * 5;
    this.vy = (Math.random() - 0.5) * 5;
    this.alpha = 1;
    this.radius = Math.random() * 4 + 2;
    this.color = color;
  }
  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.alpha -= 0.04;
    this.vx *= 0.95; this.vy *= 0.95;
  }
  get dead() { return this.alpha <= 0; }
  draw(ctx, camX) {
    const sx = this.x - camX;
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.shadowBlur = 8; ctx.shadowColor = this.color;
    ctx.beginPath();
    ctx.arc(sx, this.y, this.radius, 0, Math.PI * 2);
    ctx.fillStyle = this.color;
    ctx.fill();
    ctx.restore();
  }
}

function spawnParticles(x, y, color, n = 8) {
  for (let i = 0; i < n; i++) particles.push(new Particle(x, y, color));
}
function spawnHitParticles(x, y, color) { spawnParticles(x, y, color, 5); }

/* ───────────────────────────────────────────────
   4. PHASES DE JEU
─────────────────────────────────────────────── */

// Positions dans le monde (monde = 3200px de large)
const WORLD_POSITIONS = {
  ahriStart : 200,
  warwick1  : 500,
  tower1    : 900,
  caitlyn   : 1350,
  tower2    : 1800,
  warwick2  : 2250,
  caitlyn2  : 2450,
  nexus     : 2900,
};

function initGame() {
  projectiles = [];
  enemies     = [];
  structures  = [];
  particles   = [];
  camX        = 0;
  phase       = 1;
  transitioning = false;

  // Dimensions de la lane
  resizeCanvas();

  const laneMiddle = (LANE_TOP + LANE_BOT) / 2;

  // Créer Ahri
  ahri = new Ahri(WORLD_POSITIONS.ahriStart, laneMiddle);

  // Phase 1 : Warwick
  spawnPhase1();

  updateHUD();
  setPhaseLabel('Phase 1', 'Affronte Warwick');
}

function spawnPhase1() {
  const mid = (LANE_TOP + LANE_BOT) / 2;
  enemies = [new Warwick(WORLD_POSITIONS.warwick1, mid)];
}

function spawnPhase3() {
  const mid = (LANE_TOP + LANE_BOT) / 2;
  enemies = [new Caitlyn(WORLD_POSITIONS.caitlyn, mid)];
}

function spawnPhase5() {
  const mid = (LANE_TOP + LANE_BOT) / 2;
  enemies = [
    new Warwick(WORLD_POSITIONS.warwick2, mid - 30),
    new Caitlyn(WORLD_POSITIONS.caitlyn2, mid + 30)
  ];
}

function spawnTower1() {
  const mid = (LANE_TOP + LANE_BOT) / 2;
  structures = [new Structure(WORLD_POSITIONS.tower1, mid, 'tower')];
}

function spawnTower2() {
  const mid = (LANE_TOP + LANE_BOT) / 2;
  structures = [new Structure(WORLD_POSITIONS.tower2, mid, 'tower')];
}

function spawnNexus() {
  const mid = (LANE_TOP + LANE_BOT) / 2;
  structures = [new Structure(WORLD_POSITIONS.nexus, mid, 'nexus')];
}

// Appelé à chaque frame pour vérifier les transitions de phase
function checkPhaseTransitions() {
  if (transitioning) return;

  switch (phase) {
    case 1:
      if (enemies.every(e => !e.alive)) {
        triggerTransition(1, GAME_TEXTS.warwick1Death, () => {
          phase = 2;
          enemies = [];
          spawnTower1();
          setPhaseLabel('Phase 2', 'Détruis la Tour 1');
          updateHUD();
        });
      }
      break;

    case 2:
      if (structures.every(s => !s.alive)) {
        triggerTransition(2, GAME_TEXTS.tower1Destroyed, () => {
          phase = 3;
          structures = [];
          spawnPhase3();
          setPhaseLabel('Phase 3', 'Affronte Caitlyn');
          updateHUD();
        });
      }
      break;

    case 3:
      if (enemies.every(e => !e.alive)) {
        triggerTransition(3, GAME_TEXTS.caitlynDeath, () => {
          phase = 4;
          enemies = [];
          spawnTower2();
          setPhaseLabel('Phase 4', 'Détruis la Tour 2');
          updateHUD();
        });
      }
      break;

    case 4:
      if (structures.every(s => !s.alive)) {
        triggerTransition(4, GAME_TEXTS.tower2Destroyed, () => {
          phase = 5;
          structures = [];
          spawnPhase5();
          setPhaseLabel('Phase 5', 'Combat final 1v2 !');
          updateHUD();
        });
      }
      break;

    case 5: {
      // Deux textes intermédiaires si chacun meurt
      const ww = enemies.find(e => e instanceof Warwick);
      const ca = enemies.find(e => e instanceof Caitlyn);

      if (ww && !ww.alive && !ww._textShown) {
        ww._textShown = true;
        showNarrativeText(GAME_TEXTS.warwickFinalDeath, null); // texte sans transition
      }
      if (ca && !ca.alive && !ca._textShown) {
        ca._textShown = true;
        showNarrativeText(GAME_TEXTS.caitlynFinalDeath, null);
      }

      if (enemies.every(e => !e.alive)) {
        triggerTransition(5, null, () => {
          phase = 6;
          enemies = [];
          spawnNexus();
          setPhaseLabel('Phase 6', 'Détruis le Nexus');
          updateHUD();
        });
      }
      break;
    }

    case 6:
      if (structures.every(s => !s.alive)) {
        triggerTransition(6, GAME_TEXTS.nexusDestroyed, () => {
          phase = 7;
          triggerVictory();
        });
      }
      break;
  }
}

/* ───────────────────────────────────────────────
   5. BOUCLE DE JEU
─────────────────────────────────────────────── */
function gameLoop(timestamp) {
  if (!gameRunning) return;

  const dt = Math.min(timestamp - lastTime, 50); // cap à 50ms pour éviter les sauts
  lastTime = timestamp;

  if (!transitioning) {
    update(dt);
  }

  draw();
  requestAnimationFrame(gameLoop);
}

function update(dt) {
  if (!ahri || !ahri.alive) {
    triggerGameOver();
    return;
  }

  ahri.update(dt);

  // Attaque de base auto sur la cible la plus proche dans la portée si clic maintenu
  if (mouseHeld) {
    const target = closestAliveTarget(ahri.x, ahri.y, AHRI_STATS.atkRange);
    if (target) ahri.basicAttack(target);
  }

  for (const e of enemies)     e.update(dt);
  for (const s of structures)  s.update(dt);
  for (const p of projectiles) p.update(dt);
  for (const p of particles)   p.update();

  // Nettoyer les morts
  projectiles = projectiles.filter(p => !p.dead);
  particles   = particles.filter(p => !p.dead);

  // Caméra suit Ahri (avec marge)
  const targetCamX = ahri.x - canvas.width / 2;
  camX += (targetCamX - camX) * 0.08; // lerp doux
  camX = Math.max(0, Math.min(LANE_TOTAL_W - canvas.width, camX));

  // Synchroniser mousePos avec camX
  updateMouseWorld();

  checkPhaseTransitions();
  updateHUD();
  updateSpellCooldownsHUD();
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Fond sombre
  ctx.fillStyle = '#080c18';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawLane();

  // Structures
  for (const s of structures) s.draw(ctx, camX);
  // Ennemis
  for (const e of enemies) e.draw(ctx, camX);
  // Projectiles
  for (const p of projectiles) p.draw(ctx, camX);
  // Particules
  for (const p of particles) p.draw(ctx, camX);
  // Ahri
  if (ahri) ahri.draw(ctx, camX);

  // Portée d'attaque (cercle discret)
  drawAttackRange();
}

// Dessine la lane (vue légèrement en biais)
function drawLane() {
  // Couleur de fond de lane
  ctx.fillStyle = '#161c2e';
  ctx.fillRect(0, LANE_TOP, canvas.width, LANE_BOT - LANE_TOP);

  // Bandes latérales (buissons/herbe)
  ctx.fillStyle = '#0e1420';
  ctx.fillRect(0, 0, canvas.width, LANE_TOP);
  ctx.fillRect(0, LANE_BOT, canvas.width, canvas.height - LANE_BOT);

  // Ligne centrale de lane
  ctx.strokeStyle = '#2a3450';
  ctx.lineWidth = 2;
  ctx.setLineDash([18, 12]);
  ctx.beginPath();
  ctx.moveTo(0, LANE_MID_Y);
  ctx.lineTo(canvas.width, LANE_MID_Y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Bordures de lane
  ctx.strokeStyle = '#3a4870';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, LANE_TOP);
  ctx.lineTo(canvas.width, LANE_TOP);
  ctx.moveTo(0, LANE_BOT);
  ctx.lineTo(canvas.width, LANE_BOT);
  ctx.stroke();

  // Dalles de lane (effet de profondeur)
  ctx.strokeStyle = '#1e2840';
  ctx.lineWidth = 1;
  for (let wx = 0; wx < LANE_TOTAL_W; wx += 120) {
    const sx = wx - camX;
    if (sx < -120 || sx > canvas.width + 120) continue;
    ctx.beginPath();
    ctx.moveTo(sx, LANE_TOP);
    ctx.lineTo(sx, LANE_BOT);
    ctx.stroke();
  }
}

function drawAttackRange() {
  if (!ahri || !ahri.alive) return;
  const sx = ahri.x - camX;
  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, ahri.y, AHRI_STATS.atkRange, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,220,180,0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/* ───────────────────────────────────────────────
   6. ENTRÉES CLAVIER / SOURIS
─────────────────────────────────────────────── */
let mouseHeld = false;
let rawMouseX = 0, rawMouseY = 0;

function updateMouseWorld() {
  mousePos.x = rawMouseX + camX;
  mousePos.y = rawMouseY;
}

canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  rawMouseX = e.clientX - rect.left;
  rawMouseY = e.clientY - rect.top;
  updateMouseWorld();
});

canvas.addEventListener('mousedown', (e) => {
  if (e.button === 0) {
    mouseHeld = true;
    // Attaque de base immédiate
    if (ahri && ahri.alive && !transitioning) {
      const target = closestAliveTarget(ahri.x, ahri.y, AHRI_STATS.atkRange);
      if (target) ahri.basicAttack(target);
    }
  }
});

canvas.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseHeld = false;
});

document.addEventListener('keydown', (e) => {
  keys[e.code] = true;

  if (!gameRunning || transitioning || !ahri || !ahri.alive) return;

  // Compétences — touches configurables via KEYBINDS
  if (e.code === KEYBINDS.q) ahri.castQ(mousePos.x, mousePos.y);
  if (e.code === KEYBINDS.w) ahri.castW();
  if (e.code === KEYBINDS.e) ahri.castE(mousePos.x, mousePos.y);
  if (e.code === KEYBINDS.r) ahri.castR();
});

document.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

/* ───────────────────────────────────────────────
   UTILITAIRE : Cible la plus proche
─────────────────────────────────────────────── */
function closestAliveTarget(x, y, maxRange = Infinity) {
  let best = null, bestDist = Infinity;
  const targets = [...enemies, ...structures];
  for (const t of targets) {
    if (!t.alive) continue;
    const d = Math.hypot(t.x - x, t.y - y);
    if (d < bestDist && d <= maxRange) {
      bestDist = d;
      best = t;
    }
  }
  return best;
}

/* ───────────────────────────────────────────────
   7. UI — HUD, Narration, Écrans
─────────────────────────────────────────────── */

// ── HUD ──
function updateHUD() {
  if (!ahri) return;
  // Barre de vie Ahri
  const ahriRatio = Math.max(0, ahri.hp / ahri.maxHp);
  document.getElementById('ahri-hp-bar').style.width = (ahriRatio * 100) + '%';
  document.getElementById('ahri-hp-text').textContent = `${Math.ceil(ahri.hp)} / ${ahri.maxHp}`;

  // Ennemi principal (premier vivant)
  const mainEnemy = [...enemies, ...structures].find(e => e.alive);
  const enemyHud = document.getElementById('enemy-hud');
  if (mainEnemy) {
    enemyHud.style.display = 'flex';
    let name = 'ENNEMI';
    if (mainEnemy instanceof Warwick)   name = 'WARWICK';
    else if (mainEnemy instanceof Caitlyn) name = 'CAITLYN';
    else if (mainEnemy.type === 'tower') name = 'TOUR';
    else if (mainEnemy.type === 'nexus') name = 'NEXUS';
    document.getElementById('enemy-name').textContent = name;
    const ratio = Math.max(0, mainEnemy.hp / mainEnemy.maxHp);
    document.getElementById('enemy-hp-bar').style.width = (ratio * 100) + '%';
    document.getElementById('enemy-hp-text').textContent = `${Math.ceil(mainEnemy.hp)} / ${mainEnemy.maxHp}`;
  } else {
    enemyHud.style.display = 'none';
  }
}

function setPhaseLabel(phase, desc) {
  document.getElementById('phase-label').textContent = phase;
  document.getElementById('phase-desc').textContent  = desc;
}

// ── Cooldowns HUD ──
function updateSpellCooldownsHUD() {
  if (!ahri) return;
  updateSpellCD('q', ahri.cdQ, SPELL_STATS.q.cd);
  updateSpellCD('w', ahri.cdW, SPELL_STATS.w.cd);
  updateSpellCD('e', ahri.cdE, SPELL_STATS.e.cd);
  updateSpellCD('r', ahri.cdR, SPELL_STATS.r.cd);
  document.getElementById('r-charges').textContent = ahri.rCharges;
}

function updateSpellCD(spell, remaining, total) {
  const el = document.getElementById(`cd-${spell}`);
  if (!el) return;
  const pct = total > 0 ? (remaining / total) * 100 : 0;
  el.style.height = pct + '%';
}

// ── Narration ──
let narrativeQueue = [];
let narrativeCallback = null;

function showNarrativeText(text, callback) {
  if (!text) { if (callback) callback(); return; }
  transitioning = true;
  document.getElementById('narrative-text').innerHTML = text.replace(/\n/g, '<br>');
  document.getElementById('narrative-overlay').classList.remove('hidden');
  narrativeCallback = callback;
}

document.getElementById('btn-continue').addEventListener('click', () => {
  document.getElementById('narrative-overlay').classList.add('hidden');
  transitioning = false;
  if (narrativeCallback) {
    const cb = narrativeCallback;
    narrativeCallback = null;
    cb();
  }
});

function triggerTransition(phaseNum, text, callback) {
  transitioning = true;
  projectiles = []; // nettoyer les projectiles pendant la transition
  if (text) {
    showNarrativeText(text, callback);
  } else {
    callback();
    transitioning = false;
  }
}

// ── Game Over ──
function triggerGameOver() {
  gameRunning = false;
  showScreen('screen-gameover');
}

// ── Victoire ──
function triggerVictory() {
  gameRunning = false;
  showScreen('screen-victory');
  document.getElementById('victory-text').innerHTML = GAME_TEXTS.finalText.replace(/\n/g, '<br>');
  buildQCM();
}

// ── QCM ──
function buildQCM() {
  const container = document.getElementById('qcm-questions');
  container.innerHTML = '';

  QCM_QUESTIONS.forEach((q, qi) => {
    const div = document.createElement('div');
    div.className = 'qcm-question';
    const p = document.createElement('p');
    p.textContent = `${qi + 1}. ${q.question}`;
    div.appendChild(p);

    q.options.forEach((opt, oi) => {
      const label = document.createElement('label');
      label.className = 'qcm-option';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = `q${qi}`;
      input.value = oi;
      const span = document.createElement('label');
      span.textContent = opt;
      label.appendChild(input);
      label.appendChild(span);
      div.appendChild(label);
    });

    container.appendChild(div);
  });
}

document.getElementById('btn-submit-qcm').addEventListener('click', () => {
  let score = 0;
  QCM_QUESTIONS.forEach((q, qi) => {
    const sel = document.querySelector(`input[name="q${qi}"]:checked`);
    if (sel && parseInt(sel.value) === q.correct) score++;
  });

  const total = QCM_QUESTIONS.length;
  const resultEl = document.getElementById('qcm-result');
  resultEl.classList.remove('hidden', 'success', 'partial', 'fail');

  if (score === total) {
    resultEl.textContent = `🏆 Parfait ! ${score} / ${total} — Tu maîtrises le sujet !`;
    resultEl.classList.add('success');
  } else if (score >= Math.ceil(total / 2)) {
    resultEl.textContent = `✔️ ${score} / ${total} — Bien joué, quelques révisions et c'est parfait !`;
    resultEl.classList.add('partial');
  } else {
    resultEl.textContent = `❌ ${score} / ${total} — Il faut réviser un peu...`;
    resultEl.classList.add('fail');
  }

  document.getElementById('btn-submit-qcm').classList.add('hidden');
  document.getElementById('btn-restart-win').classList.remove('hidden');
});

// ── Écrans ──
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

// ── Resize ──
function resizeCanvas() {
  const gameScreen = document.getElementById('screen-game');
  const hud = document.getElementById('hud');
  const spellBar = document.getElementById('spell-bar');
  const hudH = hud.offsetHeight + spellBar.offsetHeight;

  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight - hudH;

  // Lane occupe 55% de la hauteur du canvas, centrée
  const laneHeight = Math.min(canvas.height * 0.55, 320);
  LANE_MID_Y = canvas.height * 0.5;
  LANE_TOP   = LANE_MID_Y - laneHeight / 2;
  LANE_BOT   = LANE_MID_Y + laneHeight / 2;
  LANE_W     = canvas.width;
  LANE_H     = laneHeight;
}

window.addEventListener('resize', () => {
  if (gameRunning) resizeCanvas();
});

/* ───────────────────────────────────────────────
   TOUCHES CONFIGURABLES
   Valeurs = e.code (position physique, indépendant AZERTY/QWERTY)
   AZERTY par défaut : A=KeyQ, C=KeyC, E=KeyE, R=KeyR
─────────────────────────────────────────────── */
const KEYBINDS = {
  q: 'KeyQ',  // touche A sur AZERTY
  w: 'KeyC',  // touche C
  e: 'KeyE',  // touche E
  r: 'KeyR',  // touche R
};

// Touches de déplacement réservées (ne peuvent pas être assignées aux sorts)
const MOVEMENT_CODES = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);

// Convertit un e.code en lettre lisible sur clavier AZERTY
function codeToAzerty(code) {
  const map = {
    'KeyQ':'A','KeyW':'Z','KeyE':'E','KeyR':'R','KeyT':'T','KeyY':'Y',
    'KeyU':'U','KeyI':'I','KeyO':'O','KeyP':'P',
    'KeyA':'Q','KeyS':'S','KeyD':'D','KeyF':'F','KeyG':'G','KeyH':'H',
    'KeyJ':'J','KeyK':'K','KeyL':'L','KeyM':'M',
    'KeyZ':'W','KeyX':'X','KeyC':'C','KeyV':'V','KeyB':'B','KeyN':'N',
    'Digit1':'1','Digit2':'2','Digit3':'3','Digit4':'4','Digit5':'5',
    'Digit6':'6','Digit7':'7','Digit8':'8','Digit9':'9','Digit0':'0',
    'Space':'ESPACE','Tab':'TAB',
    'F1':'F1','F2':'F2','F3':'F3','F4':'F4','F5':'F5',
    'F6':'F6','F7':'F7','F8':'F8','F9':'F9','F10':'F10',
  };
  return map[code] || code.replace('Key','').replace('Digit','');
}

// Met à jour tous les affichages de touches (HUD spell bar + écran intro + écran keybinds)
function refreshKeybindDisplays() {
  // Intro screen
  ['q','w','e','r'].forEach(s => {
    const el = document.getElementById(`display-spell-${s}`);
    if (el) el.textContent = codeToAzerty(KEYBINDS[s]);
  });
  // Spell bar en jeu
  const spellKeyEls = {
    q: document.querySelector('#spell-q .spell-key'),
    w: document.querySelector('#spell-w .spell-key'),
    e: document.querySelector('#spell-e .spell-key'),
    r: document.querySelector('#spell-r .spell-key'),
  };
  ['q','w','e','r'].forEach(s => {
    if (spellKeyEls[s]) spellKeyEls[s].textContent = codeToAzerty(KEYBINDS[s]);
  });
  // Boutons écran keybinds
  ['q','w','e','r'].forEach(s => {
    const btn = document.getElementById(`kb-${s}`);
    if (btn) btn.textContent = codeToAzerty(KEYBINDS[s]);
  });
}

// Logique de l'écran de configuration
let listeningSpell = null; // quel sort est en attente de touche

document.querySelectorAll('.keybind-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    // Désélectionner tous les autres
    document.querySelectorAll('.keybind-btn').forEach(b => b.classList.remove('listening'));
    listeningSpell = btn.dataset.spell;
    btn.classList.add('listening');
    btn.textContent = '...';
    document.getElementById('keybind-conflict').textContent = '';
  });
});

document.addEventListener('keydown', (e) => {
  if (!listeningSpell) return;

  e.preventDefault();

  const conflictEl = document.getElementById('keybind-conflict');

  // Refuser Échap
  if (e.code === 'Escape') {
    document.querySelectorAll('.keybind-btn').forEach(b => b.classList.remove('listening'));
    refreshKeybindDisplays();
    listeningSpell = null;
    conflictEl.textContent = '';
    return;
  }

  // Refuser les touches de déplacement
  if (MOVEMENT_CODES.has(e.code)) {
    conflictEl.textContent = `⚠️ "${codeToAzerty(e.code)}" est réservée au déplacement !`;
    document.getElementById(`kb-${listeningSpell}`).textContent = codeToAzerty(KEYBINDS[listeningSpell]);
    document.getElementById(`kb-${listeningSpell}`).classList.remove('listening');
    listeningSpell = null;
    return;
  }

  // Détecter les conflits avec les autres sorts
  const conflict = ['q','w','e','r'].find(s => s !== listeningSpell && KEYBINDS[s] === e.code);
  if (conflict) {
    const names = { q:'Orbe', w:'Souffles', e:'Charme', r:'Dash' };
    conflictEl.textContent = `⚠️ "${codeToAzerty(e.code)}" est déjà utilisée par ${names[conflict]} !`;
    document.getElementById(`kb-${listeningSpell}`).textContent = codeToAzerty(KEYBINDS[listeningSpell]);
    document.getElementById(`kb-${listeningSpell}`).classList.remove('listening');
    listeningSpell = null;
    return;
  }

  // Assigner la nouvelle touche
  KEYBINDS[listeningSpell] = e.code;
  conflictEl.textContent = `✅ ${codeToAzerty(e.code)} assignée !`;
  document.getElementById(`kb-${listeningSpell}`).classList.remove('listening');
  listeningSpell = null;
  refreshKeybindDisplays();
});

document.getElementById('btn-keybinds').addEventListener('click', () => {
  refreshKeybindDisplays();
  showScreen('screen-keybinds');
});

document.getElementById('btn-keybinds-back').addEventListener('click', () => {
  listeningSpell = null;
  document.querySelectorAll('.keybind-btn').forEach(b => b.classList.remove('listening'));
  refreshKeybindDisplays();
  showScreen('screen-intro');
});

/* ───────────────────────────────────────────────
   BOUTONS DES ÉCRANS
─────────────────────────────────────────────── */
document.getElementById('btn-start').addEventListener('click', () => {
  showScreen('screen-game');
  initGame();
  gameRunning = true;
  lastTime = performance.now();
  requestAnimationFrame(gameLoop);
});

document.getElementById('btn-restart-over').addEventListener('click', () => {
  showScreen('screen-game');
  initGame();
  gameRunning = true;
  lastTime = performance.now();
  requestAnimationFrame(gameLoop);
});

document.getElementById('btn-restart-win').addEventListener('click', () => {
  // Reset QCM
  document.getElementById('btn-submit-qcm').classList.remove('hidden');
  document.getElementById('btn-restart-win').classList.add('hidden');
  document.getElementById('qcm-result').classList.add('hidden');

  showScreen('screen-game');
  initGame();
  gameRunning = true;
  lastTime = performance.now();
  requestAnimationFrame(gameLoop);
});

/* ───────────────────────────────────────────────
   DÉMARRAGE
─────────────────────────────────────────────── */
// Afficher l'écran d'intro au chargement
showScreen('screen-intro');
refreshKeybindDisplays();
