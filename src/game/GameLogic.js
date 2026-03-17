export class MinesweeperGame {
  constructor(rows, cols, mines) {
    this.rows = rows
    this.cols = cols
    this.totalMines = mines
    this.board = []
    this.revealed = []
    this.flagged = []
    this.gameState = 'idle' // idle | playing | won | lost
    this._init()
  }

  _init() {
    this.board = Array.from({ length: this.rows }, () => Array(this.cols).fill(0))
    this.revealed = Array.from({ length: this.rows }, () => Array(this.cols).fill(false))
    this.flagged = Array.from({ length: this.rows }, () => Array(this.cols).fill(false))
    this.gameState = 'idle'
  }

  _placeMines(safeR, safeC) {
    const safe = new Set()
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const r = safeR + dr, c = safeC + dc
        if (r >= 0 && r < this.rows && c >= 0 && c < this.cols) {
          safe.add(`${r},${c}`)
        }
      }
    }

    let placed = 0
    while (placed < this.totalMines) {
      const r = Math.floor(Math.random() * this.rows)
      const c = Math.floor(Math.random() * this.cols)
      if (!safe.has(`${r},${c}`) && this.board[r][c] !== -1) {
        this.board[r][c] = -1
        placed++
      }
    }

    // Calculate adjacent numbers
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.board[r][c] === -1) continue
        let n = 0
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr, nc = c + dc
            if (nr >= 0 && nr < this.rows && nc >= 0 && nc < this.cols && this.board[nr][nc] === -1) n++
          }
        }
        this.board[r][c] = n
      }
    }
  }

  reveal(row, col) {
    if (this.gameState === 'won' || this.gameState === 'lost') return []
    if (this.revealed[row][col] || this.flagged[row][col]) return []

    if (this.gameState === 'idle') {
      this.gameState = 'playing'
      this._placeMines(row, col)
    }

    const cells = []
    this._flood(row, col, cells)

    if (this.board[row][col] === -1) {
      // Reveal all remaining mines
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          if (this.board[r][c] === -1 && !this.revealed[r][c]) {
            this.revealed[r][c] = true
            cells.push({ row: r, col: c, type: 'mine', value: -1 })
          }
        }
      }
      this.gameState = 'lost'
      return cells
    }

    this._checkWin()
    return cells
  }

  _flood(r, c, cells) {
    if (r < 0 || r >= this.rows || c < 0 || c >= this.cols) return
    if (this.revealed[r][c] || this.flagged[r][c]) return
    this.revealed[r][c] = true

    if (this.board[r][c] === -1) {
      cells.push({ row: r, col: c, type: 'mine', value: -1 })
      return
    }

    cells.push({ row: r, col: c, type: 'cell', value: this.board[r][c] })

    if (this.board[r][c] === 0) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr !== 0 || dc !== 0) this._flood(r + dr, c + dc, cells)
        }
      }
    }
  }

  toggleFlag(row, col) {
    if (this.gameState === 'won' || this.gameState === 'lost') return undefined
    if (this.revealed[row][col]) return undefined
    this.flagged[row][col] = !this.flagged[row][col]
    return this.flagged[row][col]
  }

  _checkWin() {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.board[r][c] !== -1 && !this.revealed[r][c]) return
      }
    }
    this.gameState = 'won'
  }

  get remainingMines() {
    let flags = 0
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.flagged[r][c]) flags++
      }
    }
    return this.totalMines - flags
  }
}
