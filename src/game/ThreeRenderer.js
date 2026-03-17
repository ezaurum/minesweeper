import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const CELL = 1.0
const GAP = 0.08
const H = 0.28
const STEP = CELL + GAP

// Number glow colors per value
const NUM_COLORS = [
  null,
  '#4a9eff', // 1 blue
  '#22c55e', // 2 green
  '#ff5252', // 3 red
  '#9b59ff', // 4 purple
  '#ff7033', // 5 orange
  '#00e5ff', // 6 cyan
  '#f0f0f0', // 7 white
  '#888899', // 8 gray
]

function makeNumTexture(value) {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, size, size)
  const color = NUM_COLORS[value] || '#ffffff'
  ctx.fillStyle = color
  ctx.font = `bold 76px "Share Tech Mono", monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = color
  ctx.shadowBlur = 28
  ctx.fillText(String(value), size / 2, size / 2)
  ctx.shadowBlur = 12
  ctx.fillText(String(value), size / 2, size / 2)
  return new THREE.CanvasTexture(canvas)
}

function makeFlagTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = '#ffaa00'
  ctx.shadowColor = '#ff6600'
  ctx.shadowBlur = 20
  ctx.font = `bold 72px serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('⚑', size / 2, size / 2 + 4)
  return new THREE.CanvasTexture(canvas)
}

export class ThreeRenderer {
  constructor() {
    this.scene = null
    this.camera = null
    this.renderer = null
    this.controls = null
    this.cells = []
    this.raycaster = new THREE.Raycaster()
    this.pointer = new THREE.Vector2(-99, -99)
    this.hoveredCell = null
    this.rows = 0
    this.cols = 0
    this.onReveal = null
    this.onFlag = null
    this.particles = []
    this._raf = null
    this._canvas = null
    this._mouseDownPos = null
    this._observer = null
    this._clock = new THREE.Clock()
    this._accentLight = null
    this._flagTex = null
  }

  init(canvas, rows, cols) {
    this._canvas = canvas
    this.rows = rows
    this.cols = cols
    this._flagTex = makeFlagTexture()

    // Scene
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x050508)
    this.scene.fog = new THREE.FogExp2(0x050508, 0.025)

    // Camera
    this.camera = new THREE.PerspectiveCamera(
      50,
      canvas.clientWidth / canvas.clientHeight,
      0.1, 120
    )
    this._positionCamera(rows, cols)

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.0

    // Lights
    const ambient = new THREE.AmbientLight(0x0a0a1e, 10)
    this.scene.add(ambient)

    const sun = new THREE.DirectionalLight(0xffffff, 3.5)
    sun.position.set(5, 10, 7)
    sun.castShadow = true
    sun.shadow.mapSize.width = 2048
    sun.shadow.mapSize.height = 2048
    const sc = Math.max(rows, cols) * STEP * 0.7
    sun.shadow.camera.left = -sc
    sun.shadow.camera.right = sc
    sun.shadow.camera.top = sc
    sun.shadow.camera.bottom = -sc
    sun.shadow.camera.near = 0.5
    sun.shadow.camera.far = 60
    this.scene.add(sun)

    const fill = new THREE.DirectionalLight(0x1a2060, 2)
    fill.position.set(-4, 3, -6)
    this.scene.add(fill)

    this._accentLight = new THREE.PointLight(0x00d4ff, 2, 20)
    this._accentLight.position.set(0, 6, 0)
    this.scene.add(this._accentLight)

    // Ground
    const bw = (cols - 1) * STEP + CELL + 3
    const bh = (rows - 1) * STEP + CELL + 3
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(bw, bh),
      new THREE.MeshStandardMaterial({ color: 0x07070f, roughness: 0.95, metalness: 0.05 })
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.01
    ground.receiveShadow = true
    this.scene.add(ground)

    // Grid lines
    this._addGridLines(rows, cols)

    // Controls
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enablePan = false
    this.controls.minPolarAngle = Math.PI / 8
    this.controls.maxPolarAngle = Math.PI / 2.15
    this.controls.minDistance = 4
    this.controls.maxDistance = 40
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.07

    // Build board
    this.buildBoard(rows, cols)

    // Events
    canvas.addEventListener('pointermove', this._onPointerMove.bind(this))
    canvas.addEventListener('pointerdown', this._onPointerDown.bind(this))
    canvas.addEventListener('pointerup', this._onPointerUp.bind(this))
    canvas.addEventListener('contextmenu', e => e.preventDefault())

    // Resize observer
    this._observer = new ResizeObserver(() => {
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (w === 0 || h === 0) return
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
      this.renderer.setSize(w, h, false)
    })
    this._observer.observe(canvas)

    this._clock.start()
    this._loop()
  }

  _positionCamera(rows, cols) {
    const size = Math.max(rows, cols)
    const dist = size * 1.25
    this.camera.position.set(0, dist * 0.95, dist * 0.85)
    this.camera.lookAt(0, 0, 0)
    if (this.controls) {
      this.controls.target.set(0, 0, 0)
      this.controls.update()
    }
  }

  _addGridLines(rows, cols) {
    const ox = -(cols - 1) * STEP / 2
    const oz = -(rows - 1) * STEP / 2
    const hw = (cols - 1) * STEP / 2 + CELL / 2 + GAP / 2
    const hh = (rows - 1) * STEP / 2 + CELL / 2 + GAP / 2
    const mat = new THREE.LineBasicMaterial({ color: 0x14142a, transparent: true, opacity: 0.7 })

    for (let r = 0; r <= rows; r++) {
      const z = oz + r * STEP - STEP / 2
      const pts = [new THREE.Vector3(-hw, 0.005, z), new THREE.Vector3(hw, 0.005, z)]
      this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat))
    }
    for (let c = 0; c <= cols; c++) {
      const x = ox + c * STEP - STEP / 2
      const pts = [new THREE.Vector3(x, 0.005, -hh), new THREE.Vector3(x, 0.005, hh)]
      this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat))
    }
  }

  buildBoard(rows, cols) {
    this.rows = rows
    this.cols = cols
    this.hoveredCell = null
    this.cells = []

    const ox = -(cols - 1) * STEP / 2
    const oz = -(rows - 1) * STEP / 2

    for (let r = 0; r < rows; r++) {
      this.cells[r] = []
      for (let c = 0; c < cols; c++) {
        const group = this._makeCell(r, c)
        const bx = ox + c * STEP
        const bz = oz + r * STEP
        group.position.set(bx, H / 2, bz)
        group.userData.baseX = bx
        group.userData.baseZ = bz
        group.userData.baseY = H / 2
        group.userData.targetY = H / 2
        this.scene.add(group)
        this.cells[r][c] = group
      }
    }
  }

  _makeCell(r, c) {
    const group = new THREE.Group()
    group.userData.row = r
    group.userData.col = c
    group.userData.state = 'unrevealed'

    const geo = new THREE.BoxGeometry(CELL, H, CELL)
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1c1c2e,
      roughness: 0.28,
      metalness: 0.72,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.userData.cellGroup = group
    group.add(mesh)
    group.userData.mesh = mesh

    // Top edge highlight
    const edgeGeo = new THREE.BoxGeometry(CELL * 0.94, 0.018, CELL * 0.94)
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0x383860, transparent: true, opacity: 0.9 })
    const edge = new THREE.Mesh(edgeGeo, edgeMat)
    edge.position.y = H / 2 + 0.009
    group.add(edge)
    group.userData.edge = edge

    return group
  }

  _onPointerMove(e) {
    const rect = this._canvas.getBoundingClientRect()
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
  }

  _onPointerDown(e) {
    if (e.button === 2) e.preventDefault()
    this._mouseDownPos = { x: e.clientX, y: e.clientY, button: e.button }
  }

  _onPointerUp(e) {
    if (!this._mouseDownPos) return
    const dx = e.clientX - this._mouseDownPos.x
    const dy = e.clientY - this._mouseDownPos.y
    const dist = Math.sqrt(dx * dx + dy * dy)

    if (dist < 5) {
      const cell = this._hitTest()
      if (cell) {
        if (this._mouseDownPos.button === 2) {
          if (this.onFlag) this.onFlag(cell.userData.row, cell.userData.col)
        } else if (this._mouseDownPos.button === 0) {
          if (this.onReveal) this.onReveal(cell.userData.row, cell.userData.col)
        }
      }
    }
    this._mouseDownPos = null
  }

  _hitTest() {
    this.raycaster.setFromCamera(this.pointer, this.camera)
    const meshes = []
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const g = this.cells[r]?.[c]
        if (g && (g.userData.state === 'unrevealed' || g.userData.state === 'flagged')) {
          meshes.push(g.userData.mesh)
        }
      }
    }
    const hits = this.raycaster.intersectObjects(meshes)
    return hits.length > 0 ? hits[0].object.userData.cellGroup : null
  }

  _updateHover() {
    const cell = this._hitTest()
    if (cell !== this.hoveredCell) {
      if (this.hoveredCell) {
        const { mesh, state } = this.hoveredCell.userData
        if (state === 'unrevealed') {
          mesh.material.color.setHex(0x1c1c2e)
          mesh.material.emissive.setHex(0x000000)
          mesh.material.emissiveIntensity = 0
        }
        this.hoveredCell.userData.targetY = this.hoveredCell.userData.baseY
      }
      this.hoveredCell = cell
      if (cell && cell.userData.state === 'unrevealed') {
        cell.userData.mesh.material.color.setHex(0x28284e)
        cell.userData.mesh.material.emissive.setHex(0x0a0a22)
        cell.userData.mesh.material.emissiveIntensity = 0.45
        cell.userData.targetY = cell.userData.baseY + 0.14
      }
    }
  }

  revealCell(row, col, value) {
    const group = this.cells[row]?.[col]
    if (!group) return
    group.userData.state = 'revealed'

    const { mesh, edge } = group.userData
    edge.visible = false

    if (value === -1) {
      mesh.material.color.setHex(0x2a0606)
      mesh.material.emissive.setHex(0xff1800)
      mesh.material.emissiveIntensity = 0.9
      mesh.material.roughness = 0.5
      group.userData.targetY = group.userData.baseY + 0.06
    } else {
      mesh.material.color.setHex(0x0b0b17)
      mesh.material.emissive.setHex(0x000000)
      mesh.material.emissiveIntensity = 0
      mesh.material.roughness = 0.92
      mesh.material.metalness = 0.05
      group.userData.targetY = 0.04

      if (value > 0) {
        setTimeout(() => this._addNumberSprite(group, value), 100)
      }
    }
  }

  _addNumberSprite(group, value) {
    const texture = makeNumTexture(value)
    const spriteMat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    })
    const sprite = new THREE.Sprite(spriteMat)
    sprite.scale.set(0.78, 0.78, 0.78)
    sprite.position.set(0, H / 2 + 0.18, 0)
    group.add(sprite)
    group.userData.sprite = sprite
  }

  flagCell(row, col, flagged) {
    const group = this.cells[row]?.[col]
    if (!group) return
    const { mesh, edge } = group.userData

    if (flagged) {
      group.userData.state = 'flagged'
      mesh.material.color.setHex(0x2a1400)
      mesh.material.emissive.setHex(0xff6600)
      mesh.material.emissiveIntensity = 0.55
      edge.material.color.setHex(0xffaa00)
      group.userData.targetY = group.userData.baseY + 0.2

      // Flag sprite
      if (!group.userData.flagSprite) {
        const spriteMat = new THREE.SpriteMaterial({
          map: this._flagTex,
          transparent: true,
          depthWrite: false,
        })
        const sprite = new THREE.Sprite(spriteMat)
        sprite.scale.set(0.7, 0.7, 0.7)
        sprite.position.set(0, H / 2 + 0.22, 0)
        group.add(sprite)
        group.userData.flagSprite = sprite
      }
      group.userData.flagSprite.visible = true
    } else {
      group.userData.state = 'unrevealed'
      mesh.material.color.setHex(0x1c1c2e)
      mesh.material.emissive.setHex(0x000000)
      mesh.material.emissiveIntensity = 0
      edge.material.color.setHex(0x383860)
      group.userData.targetY = group.userData.baseY
      if (group.userData.flagSprite) group.userData.flagSprite.visible = false
    }
  }

  triggerExplosion(row, col) {
    const group = this.cells[row]?.[col]
    if (!group) return

    group.userData.exploding = true
    group.userData.explodeTimer = 0

    // Flash light
    const flash = new THREE.PointLight(0xff4400, 25, 10)
    flash.position.copy(group.position).setY(group.position.y + 1.5)
    this.scene.add(flash)
    group.userData.flashLight = flash

    // Particles
    const origin = group.position.clone().setY(group.position.y + H)
    const PARTICLE_COUNT = 35
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const size = Math.random() * 0.08 + 0.025
      const geo = new THREE.SphereGeometry(size, 4, 4)
      const mat = new THREE.MeshBasicMaterial({
        color: Math.random() > 0.45 ? 0xff2200 : 0xffaa00,
        transparent: true,
      })
      const p = new THREE.Mesh(geo, mat)
      p.position.copy(origin)

      const theta = Math.random() * Math.PI * 2
      const phi = Math.random() * Math.PI
      const speed = 3 + Math.random() * 6
      p.userData.vel = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.abs(Math.cos(phi)) * speed * 1.8,
        Math.sin(phi) * Math.sin(theta) * speed
      )
      p.userData.life = 1.0
      p.userData.decay = 0.7 + Math.random() * 1.4
      this.scene.add(p)
      this.particles.push(p)
    }
  }

  winAnimation() {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const group = this.cells[r]?.[c]
        if (!group || group.userData.state === 'revealed') continue
        const delay = (r + c) * 35 + Math.random() * 40
        setTimeout(() => {
          const { mesh, edge } = group.userData
          mesh.material.emissive.setHex(0x004455)
          mesh.material.emissiveIntensity = 0.7
          mesh.material.color.setHex(0x001a26)
          edge.material.color.setHex(0x00aaff)
          group.userData.targetY = group.userData.baseY + 0.28
          setTimeout(() => { group.userData.targetY = group.userData.baseY - 0.05 }, 220)
          setTimeout(() => { group.userData.targetY = group.userData.baseY }, 380)
        }, delay)
      }
    }
  }

  reset(rows, cols) {
    // Clear cells
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const g = this.cells[r]?.[c]
        if (g) {
          g.traverse(obj => {
            if (obj.isMesh || obj.isSprite) {
              obj.geometry?.dispose()
              if (Array.isArray(obj.material)) {
                obj.material.forEach(m => { m.map?.dispose(); m.dispose() })
              } else {
                obj.material.map?.dispose()
                obj.material.dispose()
              }
            }
          })
          this.scene.remove(g)
        }
      }
    }
    this.cells = []

    // Clear particles
    for (const p of this.particles) {
      p.geometry.dispose()
      p.material.dispose()
      this.scene.remove(p)
    }
    this.particles = []
    this.hoveredCell = null

    this.buildBoard(rows, cols)
    this._positionCamera(rows, cols)
  }

  _loop() {
    this._raf = requestAnimationFrame(() => this._loop())
    const dt = Math.min(this._clock.getDelta(), 0.05)
    const t = this._clock.getElapsedTime()

    this._updateHover()

    // Animate cells
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const g = this.cells[r]?.[c]
        if (!g) continue

        // Y lerp
        const ty = g.userData.targetY ?? g.userData.baseY
        g.position.y += (ty - g.position.y) * 0.16

        // Explosion shake
        if (g.userData.exploding) {
          g.userData.explodeTimer += dt
          const et = g.userData.explodeTimer
          if (et < 0.35) {
            const shake = (0.35 - et) * 0.35
            g.position.x = g.userData.baseX + (Math.random() - 0.5) * shake
            g.position.z = g.userData.baseZ + (Math.random() - 0.5) * shake
          } else {
            g.userData.exploding = false
            g.position.x = g.userData.baseX
            g.position.z = g.userData.baseZ
          }
          if (g.userData.flashLight) {
            g.userData.flashLight.intensity = Math.max(0, 25 * (1 - et * 2.5))
            if (et > 0.55) {
              this.scene.remove(g.userData.flashLight)
              g.userData.flashLight = null
            }
          }
        }
      }
    }

    // Animate particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.userData.vel.y -= 14 * dt
      p.position.addScaledVector(p.userData.vel, dt)
      p.userData.life -= p.userData.decay * dt
      p.material.opacity = Math.max(0, p.userData.life)
      if (p.userData.life <= 0) {
        p.geometry.dispose()
        p.material.dispose()
        this.scene.remove(p)
        this.particles.splice(i, 1)
      }
    }

    // Accent light pulse
    if (this._accentLight) {
      this._accentLight.intensity = 1.5 + 0.5 * Math.sin(t * 1.8)
    }

    this.controls?.update()
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    if (this._raf) cancelAnimationFrame(this._raf)
    this._observer?.disconnect()
    this._flagTex?.dispose()
    this.renderer?.dispose()
  }
}
