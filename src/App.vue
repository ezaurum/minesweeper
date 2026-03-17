<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { MinesweeperGame } from './game/GameLogic.js'
import { ThreeRenderer } from './game/ThreeRenderer.js'

const DIFFICULTIES = [
  { label: 'RECON',  rows: 9,  cols: 9,  mines: 10 },
  { label: 'COMBAT', rows: 12, cols: 12, mines: 30 },
  { label: 'BREACH', rows: 16, cols: 16, mines: 60 },
]

const canvasRef   = ref(null)
const gameState   = ref('idle')
const mineCount   = ref(0)
const elapsed     = ref(0)
const diffIdx     = ref(0)
const bestTimes   = ref([null, null, null])

let game = null
let renderer = null
let timerInterval = null
let timerStart = null

const diff = computed(() => DIFFICULTIES[diffIdx.value])

function pad2(n) { return String(n).padStart(2, '0') }
function formatTime(ms) {
  const s = Math.floor(ms / 1000)
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`
}

function startTimer() {
  timerStart = Date.now()
  timerInterval = setInterval(() => { elapsed.value = Date.now() - timerStart }, 100)
}

function stopTimer() {
  if (timerInterval) { clearInterval(timerInterval); timerInterval = null }
}

function newGame() {
  stopTimer()
  elapsed.value = 0
  gameState.value = 'idle'

  const d = diff.value
  game = new MinesweeperGame(d.rows, d.cols, d.mines)
  mineCount.value = d.mines

  renderer?.reset(d.rows, d.cols)
}

function setDiff(idx) {
  diffIdx.value = idx
  newGame()
}

function handleReveal(row, col) {
  if (!game || gameState.value === 'won' || gameState.value === 'lost') return

  const wasIdle = game.gameState === 'idle'
  const cells = game.reveal(row, col)

  if (wasIdle && game.gameState === 'playing') {
    startTimer()
    gameState.value = 'playing'
  }

  const safe  = cells.filter(c => c.type !== 'mine')
  const mines = cells.filter(c => c.type === 'mine')

  // Stagger safe cell reveals
  safe.forEach((cell, i) => {
    setTimeout(() => renderer.revealCell(cell.row, cell.col, cell.value), i * 25)
  })

  if (game.gameState === 'lost') {
    stopTimer()
    mines.forEach((cell, i) => {
      const isClicked = cell.row === row && cell.col === col
      setTimeout(() => {
        renderer.revealCell(cell.row, cell.col, -1)
        if (isClicked) renderer.triggerExplosion(cell.row, cell.col)
      }, i * 70 + (isClicked ? 0 : 280))
    })
    setTimeout(() => { gameState.value = 'lost' }, mines.length * 70 + 550)
  } else if (game.gameState === 'won') {
    stopTimer()
    const time = elapsed.value
    if (bestTimes.value[diffIdx.value] === null || time < bestTimes.value[diffIdx.value]) {
      bestTimes.value[diffIdx.value] = time
    }
    setTimeout(() => {
      renderer.winAnimation()
      gameState.value = 'won'
    }, safe.length * 25 + 180)
  }

  mineCount.value = game.remainingMines
}

function handleFlag(row, col) {
  if (!game || gameState.value === 'won' || gameState.value === 'lost') return
  const flagged = game.toggleFlag(row, col)
  if (flagged !== undefined) {
    renderer.flagCell(row, col, flagged)
    mineCount.value = game.remainingMines
  }
}

onMounted(() => {
  renderer = new ThreeRenderer()
  renderer.onReveal = handleReveal
  renderer.onFlag = handleFlag

  const d = diff.value
  game = new MinesweeperGame(d.rows, d.cols, d.mines)
  mineCount.value = d.mines

  renderer.init(canvasRef.value, d.rows, d.cols)
})

onUnmounted(() => {
  stopTimer()
  renderer?.dispose()
})
</script>

<template>
  <div class="app">
    <canvas ref="canvasRef" class="canvas" />

    <!-- ─── HUD ─── -->
    <div class="hud">
      <div class="hud-panel">
        <span class="panel-label">THREATS</span>
        <span class="panel-value" :class="{ danger: mineCount < 0 }">
          {{ String(Math.max(0, Math.abs(mineCount))).padStart(3, '0') }}
        </span>
      </div>

      <div class="hud-center">
        <h1 class="title">MINE<span class="title-gap">&#8202;</span>SWEEP</h1>
        <div class="diff-bar">
          <button
            v-for="(d, i) in DIFFICULTIES"
            :key="d.label"
            :class="['diff-btn', { active: diffIdx === i }]"
            @click="setDiff(i)"
          >{{ d.label }}</button>
        </div>
      </div>

      <div class="hud-panel right">
        <span class="panel-label">ELAPSED</span>
        <span class="panel-value">{{ formatTime(elapsed) }}</span>
      </div>
    </div>

    <!-- ─── New Game ─── -->
    <button class="new-game-btn" @click="newGame">
      ◆&nbsp; NEW GAME
    </button>

    <!-- ─── Help ─── -->
    <div class="help-bar">
      <span>LMB REVEAL</span>
      <span class="dot">·</span>
      <span>RMB FLAG</span>
      <span class="dot">·</span>
      <span>DRAG ROTATE</span>
    </div>

    <!-- ─── Scanlines ─── -->
    <div class="scanlines" />

    <!-- ─── LOST overlay ─── -->
    <Transition name="fade">
      <div v-if="gameState === 'lost'" class="overlay red-overlay">
        <div class="overlay-card">
          <div class="overlay-eyebrow">MISSION FAILED</div>
          <div class="overlay-title flicker">DETONATED</div>
          <div class="overlay-time">{{ formatTime(elapsed) }}</div>
          <button class="overlay-btn red-btn" @click="newGame">RETRY MISSION</button>
        </div>
      </div>
    </Transition>

    <!-- ─── WON overlay ─── -->
    <Transition name="fade">
      <div v-if="gameState === 'won'" class="overlay cyan-overlay">
        <div class="overlay-card">
          <div class="overlay-eyebrow">MISSION COMPLETE</div>
          <div class="overlay-title">CLEARED</div>
          <div class="overlay-time">{{ formatTime(elapsed) }}</div>
          <div v-if="bestTimes[diffIdx] !== null" class="overlay-best">
            BEST&nbsp;&nbsp;{{ formatTime(bestTimes[diffIdx]) }}
          </div>
          <button class="overlay-btn cyan-btn" @click="newGame">NEXT MISSION</button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
/* ─── Layout ─── */
.app {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
}

.canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

/* ─── Scanlines ─── */
.scanlines {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: repeating-linear-gradient(
    to bottom,
    transparent 0px,
    transparent 3px,
    rgba(0, 0, 0, 0.06) 3px,
    rgba(0, 0, 0, 0.06) 4px
  );
  z-index: 5;
}

/* ─── HUD ─── */
.hud {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 82px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 28px;
  background: linear-gradient(180deg, rgba(5,5,8,0.96) 0%, rgba(5,5,8,0) 100%);
  pointer-events: none;
  z-index: 10;
}

.hud-panel {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 130px;
  pointer-events: none;
}
.hud-panel.right { align-items: flex-end; }

.panel-label {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 3px;
  color: var(--text-dim);
}

.panel-value {
  font-family: var(--font-mono);
  font-size: 38px;
  color: var(--accent);
  letter-spacing: 5px;
  text-shadow: 0 0 22px rgba(0, 212, 255, 0.65);
  line-height: 1;
}
.panel-value.danger {
  color: var(--danger);
  text-shadow: 0 0 22px rgba(255, 34, 34, 0.7);
}

.hud-center {
  text-align: center;
  pointer-events: all;
}

.title {
  font-family: var(--font-display);
  font-size: 34px;
  letter-spacing: 10px;
  color: var(--text);
  text-shadow: 0 0 30px rgba(200, 208, 224, 0.25);
  line-height: 1;
  margin-bottom: 7px;
  user-select: none;
}
.title-gap { letter-spacing: 2px; }

.diff-bar {
  display: flex;
  gap: 5px;
  justify-content: center;
}

.diff-btn {
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 2px;
  padding: 3px 11px;
  background: transparent;
  color: var(--text-dim);
  border: 1px solid #1a1a38;
  transition: color 0.2s, border-color 0.2s, background 0.2s;
}
.diff-btn:hover {
  color: var(--accent);
  border-color: var(--accent-dim);
}
.diff-btn.active {
  color: var(--accent);
  border-color: var(--accent);
  background: rgba(0, 212, 255, 0.07);
  text-shadow: 0 0 8px rgba(0, 212, 255, 0.5);
}

/* ─── New Game ─── */
.new-game-btn {
  position: absolute;
  bottom: 30px;
  left: 50%;
  transform: translateX(-50%);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 4px;
  padding: 10px 26px;
  background: transparent;
  color: var(--accent);
  border: 1px solid var(--accent);
  z-index: 10;
  transition: background 0.2s, box-shadow 0.2s;
  white-space: nowrap;
}
.new-game-btn:hover {
  background: rgba(0, 212, 255, 0.09);
  box-shadow: 0 0 22px rgba(0, 212, 255, 0.28);
}

/* ─── Help bar ─── */
.help-bar {
  position: absolute;
  bottom: 12px;
  left: 50%;
  transform: translateX(-50%);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 2px;
  color: var(--text-dim);
  white-space: nowrap;
  z-index: 10;
  pointer-events: none;
  display: flex;
  gap: 8px;
}
.dot { color: #1e1e38; }

/* ─── Overlays ─── */
.overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 20;
  backdrop-filter: blur(5px) saturate(0.8);
}

.red-overlay  { background: rgba(18, 2, 2, 0.72); }
.cyan-overlay { background: rgba(0, 18, 25, 0.72); }

.overlay-card {
  text-align: center;
  padding: 52px 70px;
  border: 1px solid;
  position: relative;
  max-width: 90vw;
}
.red-overlay  .overlay-card {
  border-color: var(--danger);
  box-shadow: 0 0 70px rgba(255, 34, 34, 0.25), inset 0 0 70px rgba(255, 34, 34, 0.04);
}
.cyan-overlay .overlay-card {
  border-color: var(--accent);
  box-shadow: 0 0 70px rgba(0, 212, 255, 0.22), inset 0 0 70px rgba(0, 212, 255, 0.04);
}

.overlay-eyebrow {
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 5px;
  margin-bottom: 10px;
}
.red-overlay  .overlay-eyebrow { color: rgba(255, 80, 80, 0.6); }
.cyan-overlay .overlay-eyebrow { color: rgba(0, 180, 220, 0.6); }

.overlay-title {
  font-family: var(--font-display);
  font-size: 80px;
  letter-spacing: 14px;
  line-height: 1;
  margin-bottom: 14px;
}
.red-overlay  .overlay-title { color: var(--danger); text-shadow: 0 0 50px rgba(255,34,34,0.8); }
.cyan-overlay .overlay-title { color: var(--accent); text-shadow: 0 0 50px rgba(0,212,255,0.75); }

.overlay-time {
  font-family: var(--font-mono);
  font-size: 16px;
  letter-spacing: 5px;
  margin-bottom: 6px;
}
.red-overlay  .overlay-time { color: rgba(255,120,120,0.7); }
.cyan-overlay .overlay-time { color: rgba(0,180,220,0.7); }

.overlay-best {
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 3px;
  color: var(--text-dim);
  margin-bottom: 10px;
}

.overlay-btn {
  margin-top: 30px;
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 4px;
  padding: 12px 34px;
  background: transparent;
  transition: background 0.2s, box-shadow 0.2s;
  display: inline-block;
}
.red-btn  { color: var(--danger); border: 1px solid var(--danger); }
.red-btn:hover  { background: rgba(255,34,34,0.1); box-shadow: 0 0 22px rgba(255,34,34,0.3); }
.cyan-btn { color: var(--accent); border: 1px solid var(--accent); }
.cyan-btn:hover { background: rgba(0,212,255,0.1); box-shadow: 0 0 22px rgba(0,212,255,0.3); }

/* ─── Flicker ─── */
@keyframes flicker {
  0%,100% { opacity: 1; }
  8%  { opacity: 0.85; }
  18% { opacity: 1; }
  32% { opacity: 0.55; }
  40% { opacity: 1; }
  65% { opacity: 0.9; }
  72% { opacity: 0.35; }
  80% { opacity: 1; }
}
.flicker { animation: flicker 2.2s infinite; }

/* ─── Transition ─── */
.fade-enter-active { transition: opacity 0.45s, backdrop-filter 0.45s; }
.fade-leave-active { transition: opacity 0.3s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
