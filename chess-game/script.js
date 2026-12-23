const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const BACK_ROW = ["rook", "knight", "bishop", "queen", "king", "bishop", "knight", "rook"];
const PIECE_SYMBOLS = {
    white: {
        king: "",
        queen: "",
        rook: "",
        bishop: "",
        knight: "",
        pawn: ""
    },
    black: {
        king: "",
        queen: "",
        rook: "",
        bishop: "",
        knight: "",
        pawn: ""
    }
};
const PIECE_NAMES = {
    king: "King",
    queen: "Queen",
    rook: "Rook",
    bishop: "Bishop",
    knight: "Knight",
    pawn: "Pawn"
};

const elements = {
    board: document.getElementById("board"),
    turnIndicator: document.getElementById("turn-indicator"),
    statusPill: document.getElementById("status-pill"),
    statusText: document.getElementById("status-text"),
    capturedWhite: document.getElementById("captured-white"),
    capturedBlack: document.getElementById("captured-black"),
    moveList: document.getElementById("move-list"),
    moveCount: document.getElementById("move-count"),
    resetBtn: document.getElementById("reset-btn"),
    hintBtn: document.getElementById("hint-btn"),
    promotionModal: document.getElementById("promotion-modal"),
    promotionOptions: document.getElementById("promotion-options"),
    hintModal: document.getElementById("hint-modal"),
    hintTitle: document.getElementById("hint-title"),
    hintText: document.getElementById("hint-text"),
    hintClose: document.getElementById("hint-close"),
    passwordModal: document.getElementById("password-modal"),
    passwordInput: document.getElementById("password-input"),
    passwordError: document.getElementById("password-error"),
    passwordSubmit: document.getElementById("password-submit"),
    passwordCancel: document.getElementById("password-cancel")
};

const pieceImageCache = new Map();
const undoStack = [];
let state = createInitialState();

const HINT_PASSWORD = "cheese";

elements.resetBtn.addEventListener("click", resetGame);
elements.hintBtn.addEventListener("click", showPasswordPrompt);
if (elements.hintClose) {
    elements.hintClose.addEventListener("click", hideHintModal);
}
if (elements.hintModal) {
    elements.hintModal.addEventListener("click", (event) => {
        if (event.target === elements.hintModal) {
            hideHintModal();
        }
    });
}
if (elements.passwordSubmit) {
    elements.passwordSubmit.addEventListener("click", submitPassword);
}
if (elements.passwordCancel) {
    elements.passwordCancel.addEventListener("click", hidePasswordModal);
}
if (elements.passwordInput) {
    elements.passwordInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            submitPassword();
        }
    });
}
if (elements.passwordModal) {
    elements.passwordModal.addEventListener("click", (event) => {
        if (event.target === elements.passwordModal) {
            hidePasswordModal();
        }
    });
}

// CPU opponent mode (null = not chosen, false = friend, true = CPU plays as black)
let isCPU = null;
let cpuElo = 200;
const modeFriendBtn = document.getElementById("mode-friend");
const modeCpuBtn = document.getElementById("mode-cpu");
const eloOptions = Array.from(document.querySelectorAll(".elo-option"));
const eloCurrent = document.getElementById("elo-current");
if (modeFriendBtn && modeCpuBtn) {
    modeFriendBtn.addEventListener("click", () => setMode(false));
    modeCpuBtn.addEventListener("click", () => setMode(true));
}
eloOptions.forEach((button) => {
    button.addEventListener("click", () => setMode(true, Number(button.dataset.elo)));
});
function updateEloSelection() {
    let activeOption = null;
    eloOptions.forEach((button) => {
        const active = Number(button.dataset.elo) === cpuElo;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
        if (active) {
            activeOption = button;
        }
    });
    if (eloCurrent) {
        eloCurrent.textContent = activeOption
            ? `${activeOption.dataset.name} · ${cpuElo}`
            : String(cpuElo);
    }
}
function setMode(cpu, elo) {
    isCPU = cpu;
    if (cpu && elo) {
        cpuElo = elo;
    }
    if (isCPU) {
        modeFriendBtn.style.opacity = "0.65";
        modeCpuBtn.style.opacity = "1";
    } else {
        modeFriendBtn.style.opacity = "1";
        modeCpuBtn.style.opacity = "0.65";
    }
    updateEloSelection();
    resetGame();
}
updateEloSelection();

render();

function createInitialState() {
    const board = Array.from({ length: 8 }, () => Array(8).fill(null));

    for (let col = 0; col < 8; col += 1) {
        board[0][col] = createPiece(BACK_ROW[col], "black");
        board[1][col] = createPiece("pawn", "black");
        board[6][col] = createPiece("pawn", "white");
        board[7][col] = createPiece(BACK_ROW[col], "white");
    }

    return {
        board,
        currentPlayer: "white",
        selected: null,
        legalMoves: [],
        pendingPromotion: null,
        enPassant: null,
        history: [],
        capturedByWhite: [],
        capturedByBlack: [],
        result: null,
        message: "Select a piece to see its legal moves."
    };
}

function createPiece(type, color) {
    return { type, color, hasMoved: false };
}

function resetGame() {
    undoStack.length = 0;
    state = createInitialState();
    hidePasswordModal();
    hideHintModal();
    render();
    saveChessState();
}

function showPasswordPrompt() {
    if (isCPU === null || state.result || state.pendingPromotion) {
        return;
    }
    if (isCPU && state.currentPlayer === "black") {
        return;
    }
    if (!elements.passwordModal) {
        return;
    }

    elements.passwordInput.value = "";
    elements.passwordError.textContent = "";
    elements.passwordModal.classList.remove("hidden");
    elements.passwordModal.setAttribute("aria-hidden", "false");
    elements.passwordInput.focus();
}

function hidePasswordModal() {
    if (!elements.passwordModal) {
        return;
    }
    elements.passwordModal.classList.add("hidden");
    elements.passwordModal.setAttribute("aria-hidden", "true");
    elements.passwordInput.value = "";
    elements.passwordError.textContent = "";
}

function submitPassword() {
    const value = String(elements.passwordInput.value || "").trim().toLowerCase();
    if (value !== HINT_PASSWORD) {
        elements.passwordError.textContent = "Wrong password. Try again.";
        elements.passwordInput.focus();
        elements.passwordInput.select();
        return;
    }

    hidePasswordModal();
    showBestMoveHint();
}

function showBestMoveHint() {
    if (isCPU === null || state.result || state.pendingPromotion) {
        return;
    }
    if (isCPU && state.currentPlayer === "black") {
        return;
    }

    state.selected = null;
    state.legalMoves = [];

    const descriptions = getBestMoveHintDescriptions(state, state.currentPlayer);
    if (!descriptions.length) {
        state.message = "No legal moves available.";
        render();
        return;
    }

    const joined = descriptions.join(" or ");
    state.message = `Best ${descriptions.length === 1 ? "move" : "moves"}: ${joined}`;

    if (elements.hintModal) {
        elements.hintTitle.textContent = descriptions.length === 1 ? "Best Move" : "Best Moves";
        elements.hintText.textContent = joined;
        elements.hintModal.classList.remove("hidden");
        elements.hintModal.setAttribute("aria-hidden", "false");
    }
    render();
}

function hideHintModal() {
    if (!elements.hintModal) {
        return;
    }
    elements.hintModal.classList.add("hidden");
    elements.hintModal.setAttribute("aria-hidden", "true");
}

function render() {
    renderBoard();
    renderStatus();
    renderCaptured();
    renderMoveHistory();
    renderPromotionChoices();
}

function renderBoard() {
    elements.board.innerHTML = "";
    const checkedKing = getCheckedKingSquare(state);

    for (let row = 0; row < 8; row += 1) {
        for (let col = 0; col < 8; col += 1) {
            const square = document.createElement("button");
            const piece = state.board[row][col];
            const isDark = (row + col) % 2 === 1;
            const isSelected = state.selected && state.selected.row === row && state.selected.col === col;
            const matchingMove = state.legalMoves.find((move) => move.toRow === row && move.toCol === col);

            square.type = "button";
            square.className = `square ${isDark ? "dark" : "light"}`;
            square.setAttribute("role", "gridcell");
            square.setAttribute("aria-label", describeSquare(row, col, piece));

            if (isSelected) {
                square.classList.add("selected");
            }

            if (matchingMove) {
                square.classList.add(matchingMove.capture ? "capture" : "legal");
            }

            if (checkedKing && checkedKing.row === row && checkedKing.col === col) {
                square.classList.add("king-in-check");
            }

            square.addEventListener("click", () => handleSquareClick(row, col));

            if (piece) {
                const image = document.createElement("img");
                image.src = getPieceImage(piece);
                image.alt = `${capitalize(piece.color)} ${PIECE_NAMES[piece.type]}`;
                image.className = "piece-image";
                square.appendChild(image);
            }

            elements.board.appendChild(square);
        }
    }
}

function renderStatus() {
    const playerName = capitalize(state.currentPlayer);
    elements.turnIndicator.textContent = state.result ? state.result.title : `${playerName} to move`;
    elements.statusPill.textContent = state.result ? state.result.pill : getStatusPillText();
    if (isCPU === null && !state.result) {
        elements.statusText.textContent = "Choose opponent: Friend or CPU";
    } else {
        elements.statusText.textContent = state.message;
    }
    elements.hintBtn.disabled =
        isCPU === null ||
        Boolean(state.result) ||
        Boolean(state.pendingPromotion) ||
        (isCPU && state.currentPlayer === "black");
}

function renderCaptured() {
    renderCapturedStrip(elements.capturedWhite, state.capturedByWhite);
    renderCapturedStrip(elements.capturedBlack, state.capturedByBlack);
}

function renderCapturedStrip(container, pieces) {
    container.innerHTML = "";

    if (!pieces.length) {
        const empty = document.createElement("span");
        empty.textContent = "None";
        container.appendChild(empty);
        return;
    }

    pieces.forEach((piece) => {
        const image = document.createElement("img");
        image.src = getPieceImage(piece);
        image.alt = `${capitalize(piece.color)} ${PIECE_NAMES[piece.type]}`;
        image.className = "captured-token";
        container.appendChild(image);
    });
}

function renderMoveHistory() {
    elements.moveList.innerHTML = "";

    state.history.forEach((entry) => {
        const notation = typeof entry === "string" ? entry : entry.notation;
        const rating = typeof entry === "string" ? null : entry.rating;
        const item = document.createElement("li");

        const moveLabel = document.createElement("span");
        moveLabel.className = "move-notation";
        moveLabel.textContent = notation;
        item.appendChild(moveLabel);

        if (rating) {
            const badge = document.createElement("span");
            badge.className = `move-rating rating-${rating.key}`;
            badge.title = `${rating.label}: ${rating.description}`;

            const icon = document.createElement("img");
            icon.src = RATING_IMAGES[rating.key] || "";
            icon.alt = rating.label;
            icon.className = "move-rating-icon";
            badge.appendChild(icon);
            item.appendChild(badge);
        }

        elements.moveList.appendChild(item);
    });

    const label = state.history.length === 1 ? "move" : "moves";
    elements.moveCount.textContent = `${state.history.length} ${label}`;
}

function renderPromotionChoices() {
    if (!state.pendingPromotion) {
        elements.promotionModal.classList.add("hidden");
        elements.promotionModal.setAttribute("aria-hidden", "true");
        elements.promotionOptions.innerHTML = "";
        return;
    }

    elements.promotionModal.classList.remove("hidden");
    elements.promotionModal.setAttribute("aria-hidden", "false");
    elements.promotionOptions.innerHTML = "";

    ["queen", "rook", "bishop", "knight"].forEach((type) => {
        const button = document.createElement("button");
        const image = document.createElement("img");
        const label = document.createElement("span");

        button.type = "button";
        button.className = "promotion-btn";
        button.addEventListener("click", () => completePromotion(type));

        image.src = getPieceImage({ type, color: state.pendingPromotion.color });
        image.alt = `${capitalize(state.pendingPromotion.color)} ${PIECE_NAMES[type]}`;
        label.textContent = PIECE_NAMES[type];

        button.appendChild(image);
        button.appendChild(label);
        elements.promotionOptions.appendChild(button);
    });
}

function handleSquareClick(row, col) {
    // Don't allow moves until opponent is chosen
    if (isCPU === null) {
        state.message = "Choose opponent: Friend or CPU";
        render();
        return;
    }
    // If CPU mode and it's black's turn, ignore human clicks
    if (isCPU && state.currentPlayer === "black") {
        return;
    }
    if (state.pendingPromotion || state.result) {
        return;
    }

    const piece = state.board[row][col];
    const move = state.legalMoves.find((candidate) => candidate.toRow === row && candidate.toCol === col);

    if (move && state.selected) {
        commitMove(move);
        return;
    }

    if (!piece) {
        state.selected = null;
        state.legalMoves = [];
        state.message = "Select one of your pieces to move.";
        render();
        return;
    }

    if (piece.color !== state.currentPlayer) {
        state.message = `It is ${capitalize(state.currentPlayer)}'s turn.`;
        render();
        return;
    }

    if (state.selected && state.selected.row === row && state.selected.col === col) {
        state.selected = null;
        state.legalMoves = [];
        state.message = "Selection cleared.";
        render();
        return;
    }

    const legalMoves = getLegalMovesForPiece(state, row, col);
    state.selected = { row, col };
    state.legalMoves = legalMoves;
    state.message = legalMoves.length
        ? `${capitalize(piece.color)} ${PIECE_NAMES[piece.type]} selected.`
        : `${capitalize(piece.color)} ${PIECE_NAMES[piece.type]} has no legal moves.`;
    render();
}

function commitMove(move) {
    hideHintModal();
    undoStack.push(cloneState(state));
    applyMove(state, move, { simulation: false });

    state.selected = null;
    state.legalMoves = [];

    const movedPiece = state.board[move.toRow][move.toCol];
    if (movedPiece && movedPiece.type === "pawn" && (move.toRow === 0 || move.toRow === 7)) {
        state.pendingPromotion = {
            row: move.toRow,
            col: move.toCol,
            color: movedPiece.color,
            notationBase: move.notationBase,
            checkSuffix: move.checkSuffix,
            move
        };
        state.message = `${capitalize(movedPiece.color)} pawn reached the last rank. Choose a promotion piece.`;
        render();
        saveChessState();
        return;
    }

    finalizeTurn(move.notationBase + move.checkSuffix, move);
}

function completePromotion(type) {
    const { row, col, color, notationBase, checkSuffix, move } = state.pendingPromotion;
    state.board[row][col] = {
        type,
        color,
        hasMoved: true
    };
    state.pendingPromotion = null;
    finalizeTurn(`${notationBase}=${notationLetter(type)}${checkSuffix}`, move);
}

function finalizeTurn(notation, move) {
    const rating = classifyMove(notation, move, state.currentPlayer);
    state.history.push({ notation, rating });
    state.currentPlayer = state.currentPlayer === "white" ? "black" : "white";

    const availableMoves = getAllLegalMoves(state, state.currentPlayer);
    const inCheck = isKingInCheck(state, state.currentPlayer);

    if (!availableMoves.length && inCheck) {
        const winner = state.currentPlayer === "white" ? "Black" : "White";
        state.result = {
            title: `${winner} wins`,
            pill: "Checkmate"
        };
        state.message = `Checkmate. ${winner} wins the game.`;
    } else if (!availableMoves.length) {
        state.result = {
            title: "Draw",
            pill: "Stalemate"
        };
        state.message = "Stalemate. No legal moves remain.";
    } else if (inCheck) {
        state.result = null;
        state.message = `${capitalize(state.currentPlayer)} is in check.`;
    } else {
        state.result = null;
        state.message = `It is ${capitalize(state.currentPlayer)}'s turn.`;
    }

    if (state.result) {
        applyPlayerEloResult();
    }

    // If CPU mode and now it's black's turn, trigger CPU move
    if (isCPU && state.currentPlayer === "black" && !state.result && !state.pendingPromotion) {
        setTimeout(() => {
            makeCpuMove();
        }, 500);
    }

    render();
    saveChessState();
}

function applyPlayerEloResult() {
    if (!state.result || !isCPU) {
        return;
    }
    if (!window.CoolplaySave || typeof window.CoolplaySave.getPlayerElo !== "function") {
        return;
    }
    const playerElo = window.CoolplaySave.getPlayerElo();
    const expected = 1 / (1 + Math.pow(10, (cpuElo - playerElo) / 400));
    let score = 0.5;
    if (state.result.title === "White wins") {
        score = 1;
    } else if (state.result.title === "Black wins") {
        score = 0;
    }
    const newElo = window.CoolplaySave.setPlayerElo(playerElo + 32 * (score - expected));
    state.message += ` Player ELO: ${playerElo} → ${newElo}.`;
}

const PIECE_VALUES = {
    pawn: 100,
    knight: 320,
    bishop: 330,
    rook: 500,
    queen: 900,
    king: 20000
};

function makeCpuMove() {
    if (!isCPU || state.currentPlayer !== "black" || state.result || state.pendingPromotion) return;

    const allMoves = getAllLegalMoves(state, "black");
    if (allMoves.length === 0) return;

    const chosen = chooseCpuMove(allMoves);

    state.selected = { row: chosen.fromRow, col: chosen.fromCol };
    state.legalMoves = getLegalMovesForPiece(state, chosen.fromRow, chosen.fromCol);
    state.message = "CPU is thinking...";

    const moveToCommit = state.legalMoves.find(
        (m) => m.toRow === chosen.toRow && m.toCol === chosen.toCol
    );
    if (moveToCommit) {
        commitMove(moveToCommit);
        if (state.pendingPromotion && state.pendingPromotion.color === "black") {
            completePromotion("queen");
        }
    }
}

function createCpuLevel(elo) {
    const progress = Math.max(0, Math.min(1, (elo - 100) / 2900));
    const blunderChance = Math.max(0, 0.45 - ((elo - 100) / 1500) * 0.45);
    const noise = Math.max(0, 60 - ((elo - 100) / 1900) * 60);
    let shortlist = 1;
    if (elo <= 700) {
        shortlist = 3;
    } else if (elo <= 1200) {
        shortlist = 2;
    }
    let searchDepth = 0;
    if (elo >= 700) {
        searchDepth = 1;
    }
    if (elo >= 1400) {
        searchDepth = 2;
    }
    if (elo >= 2400) {
        searchDepth = 3;
    }
    return {
        blunderChance: Number(blunderChance.toFixed(3)),
        noise: Math.round(noise),
        shortlist,
        searchDepth,
        captureWeight: Number((0.9 + 0.1 * progress).toFixed(2)),
        hangWeight: Number((0.85 + 0.15 * Math.min(1, (elo - 100) / 1400)).toFixed(2))
    };
}

const CPU_LEVELS = {};
for (let elo = 100; elo <= 3000; elo += 100) {
    CPU_LEVELS[elo] = createCpuLevel(elo);
}

// TIMMY — the hardest opponent in chess ever.
CPU_LEVELS[3500] = {
    blunderChance: 0,
    noise: 0,
    shortlist: 1,
    searchDepth: 4,
    captureWeight: 1.2,
    hangWeight: 1.2,
    nodeBudget: 5000
};

function chooseCpuMove(moves) {
    const level = CPU_LEVELS[cpuElo] || CPU_LEVELS[200];
    const blundering = Math.random() < level.blunderChance;

    searchNodes = 0;

    if (level.searchDepth >= 2 && !blundering) {
        return chooseSearchCpuMove(moves, level);
    }

    const scored = moves.map((move) => ({
        move,
        score: scoreCpuMove(move, level, blundering) + Math.random() * level.noise
    }));

    scored.sort((a, b) => b.score - a.score);

    const shortlist = scored.slice(0, Math.min(level.shortlist, scored.length));
    return shortlist[Math.floor(Math.random() * shortlist.length)].move;
}

function chooseSearchCpuMove(moves, level) {
    const ordered = moves.slice().sort((a, b) => getMoveOrderScore(b, state) - getMoveOrderScore(a, state));
    let bestScore = -Infinity;
    let bestMoves = [];

    for (const move of ordered) {
        const simulated = cloneForSearch(state);
        applyMove(simulated, move, { simulation: true, promotionType: "queen" });
        simulated.currentPlayer = "white";
        const score = -searchPosition(
            simulated,
            level.searchDepth,
            -Infinity,
            -bestScore,
            "white",
            level.nodeBudget || SEARCH_NODE_BUDGET
        );

        if (score > bestScore) {
            bestScore = score;
            bestMoves = [move];
        } else if (score === bestScore) {
            bestMoves.push(move);
        }
    }

    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function getMoveOrderScore(move, currentState = state) {
    if (move.capture) {
        return 1000 + getCapturedValue(move, currentState);
    }
    if (move.castle) {
        return 900;
    }
    return 0;
}

function scoreCpuMove(move, level, blundering) {
    if (level.searchDepth > 0 && !blundering) {
        const simulated = cloneForSearch(state);
        applyMove(simulated, move, { simulation: true, promotionType: "queen" });
        simulated.currentPlayer = "white";
        return -searchPosition(
            simulated,
            level.searchDepth,
            -Infinity,
            Infinity,
            "white",
            level.nodeBudget || SEARCH_NODE_BUDGET
        );
    }

    const piece = state.board[move.fromRow][move.fromCol];
    let score = scorePiecePlacement(move, piece);

    if (blundering) {
        // Even while distracted it will grab material every so often.
        if (move.capture && Math.random() < 0.35) {
            score += getCapturedValue(move) * 0.5;
        }
        return score;
    }

    if (move.capture) {
        score += getCapturedValue(move) * level.captureWeight;
    }

    score -= getOpponentBestCaptureValue(move) * level.hangWeight;

    return score;
}

function searchPosition(currentState, depth, alpha, beta, color, nodeBudget = SEARCH_NODE_BUDGET) {
    if (depth === 0 || searchNodes >= nodeBudget) {
        return evaluatePosition(currentState, color);
    }

    searchNodes += 1;
    const moves = getAllLegalMoves(currentState, color);
    if (!moves.length) {
        return isKingInCheck(currentState, color) ? -100000 - depth : 0;
    }

    moves.sort((a, b) => Number(b.capture) - Number(a.capture));

    const nextColor = color === "white" ? "black" : "white";
    let best = -Infinity;

    for (const move of moves) {
        const nextState = cloneForSearch(currentState);
        applyMove(nextState, move, { simulation: true, promotionType: "queen" });
        nextState.currentPlayer = nextColor;
        const score = -searchPosition(nextState, depth - 1, -beta, -alpha, nextColor, nodeBudget);
        if (score > best) {
            best = score;
        }
        if (best > alpha) {
            alpha = best;
        }
        if (alpha >= beta) {
            break;
        }
    }

    return best;
}

function evaluatePosition(currentState, color) {
    let score = 0;

    for (let row = 0; row < 8; row += 1) {
        for (let col = 0; col < 8; col += 1) {
            const piece = currentState.board[row][col];
            if (!piece) {
                continue;
            }

            const value = PIECE_VALUES[piece.type] + getPiecePlacementValue(piece, row, col);
            score += piece.color === color ? value : -value;
        }
    }

    return score;
}

function getPiecePlacementValue(piece, row, col) {
    const centerDistance = Math.abs(3.5 - row) + Math.abs(3.5 - col);

    switch (piece.type) {
        case "pawn":
            return (6 - centerDistance) * 3 + (piece.color === "black" ? row : 7 - row) * 4;
        case "knight":
        case "bishop":
            return (6 - centerDistance) * 3;
        case "rook":
        case "queen":
            return (6 - centerDistance) * 1;
        case "king":
            return -(6 - centerDistance) * 2;
        default:
            return 0;
    }
}

const MATE_SCORE = 90000;
const ANALYSIS_DEPTH = 2;
const SEARCH_NODE_BUDGET = 1500;
let searchNodes = 0;

const RATING_INFO = {
    brilliant: { key: "brilliant", label: "Brilliant", description: "A winning sacrifice that is also the best move." },
    great: { key: "great", label: "Great", description: "A critical move that is clearly the best." },
    tricky: { key: "tricky", label: "Tricky", description: "A tricky move that is hard for the opponent to answer." },
    best: { key: "best", label: "Best", description: "The best move in the position." },
    excellent: { key: "excellent", label: "Excellent", description: "Nearly as good as the best move." },
    good: { key: "good", label: "Good", description: "A solid move." },
    book: { key: "book", label: "Book", description: "A known opening theory move." },
    missedWin: { key: "missedWin", label: "Missed Win", description: "A forced win or checkmate was available and was missed." },
    forced: { key: "forced", label: "Forced", description: "The only legal move in the position." },
    inaccuracy: { key: "inaccuracy", label: "Inaccuracy", description: "A slightly imprecise move." },
    mistake: { key: "mistake", label: "Mistake", description: "A weak move that loses ground." },
    miss: { key: "miss", label: "Miss", description: "A missed chance to win material." },
    blunder: { key: "blunder", label: "Blunder", description: "A serious error." }
};

const RATING_IMAGES = {
    brilliant: "images/ratings/brilliant.png",
    great: "images/ratings/great.png",
    tricky: "images/ratings/tricky.png",
    best: "images/ratings/best.png",
    excellent: "images/ratings/excellent.png",
    good: "images/ratings/good.png",
    book: "images/ratings/book.png",
    missedWin: "images/ratings/missed-win.png",
    forced: "images/ratings/forced.png",
    inaccuracy: "images/ratings/inaccuracy.png",
    mistake: "images/ratings/mistake.png",
    miss: "images/ratings/miss.png",
    blunder: "images/ratings/blunder.png"
};

const OPENING_BOOK_LINES = [
    ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Ba4", "Nf6", "O-O", "Be7"],
    ["e4", "e5", "Nf3", "Nc6", "Bb5", "Nf6", "O-O", "Nxe4"],
    ["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3", "Nf6", "d4", "exd4"],
    ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "d3", "Bc5"],
    ["e4", "e5", "Nf3", "Nc6", "d4", "exd4", "Nxd4", "Nf6", "Nc3", "Bb4"],
    ["e4", "e5", "Nf3", "Nc6", "Nc3", "Nf6", "Bb5", "Bb4"],
    ["e4", "e5", "Nf3", "Nf6", "Nxe5", "d6", "Nf3", "Nxe4"],
    ["e4", "e5", "Nf3", "d6", "d4", "exd4"],
    ["e4", "e5", "Nc3", "Nf6", "f4", "d5", "fxe5", "Nxe4"],
    ["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qf3", "d6"],
    ["e4", "e5", "f4", "exf4", "Nf3", "g5", "h4", "g4"],
    ["e4", "c5", "Nf3", "d6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "a6"],
    ["e4", "c5", "Nf3", "Nc6", "d4", "cxd4", "Nxd4", "Nf6", "Nc3", "e5"],
    ["e4", "c5", "Nf3", "e6", "d4", "cxd4", "Nxd4", "Nc6"],
    ["e4", "c5", "Nc3", "Nc6", "g3", "g6", "Bg2", "Bg7"],
    ["e4", "e6", "d4", "d5", "Nc3", "Nf6", "e5", "Nfd7"],
    ["e4", "e6", "d4", "d5", "exd5", "exd5", "Nf3", "Nf6"],
    ["e4", "c6", "d4", "d5", "Nc3", "dxe4", "Nxe4", "Bf5"],
    ["e4", "c6", "d4", "d5", "e5", "Bf5", "Nf3", "e6"],
    ["e4", "d5", "exd5", "Qxd5", "Nc3", "Qa5", "d4", "Nf6"],
    ["e4", "Nf6", "e5", "Nd5", "d4", "d6", "Nf3", "Bg4"],
    ["e4", "d6", "d4", "Nf6", "Nc3", "g6", "Nf3", "Bg7"],
    ["e4", "g6", "d4", "Bg7", "Nc3", "d6", "Nf3", "Nf6"],
    ["d4", "d5", "c4", "e6", "Nc3", "Nf6", "Bg5", "Be7"],
    ["d4", "d5", "c4", "e6", "Nf3", "Nf6", "Nc3", "Be7"],
    ["d4", "d5", "c4", "c6", "Nf3", "Nf6", "Nc3", "dxc4"],
    ["d4", "d5", "c4", "dxc4", "Nf3", "Nf6", "e3", "e6"],
    ["d4", "d5", "c4", "Nf6", "cxd5", "Nxd5", "Nf3", "Nc6"],
    ["d4", "Nf6", "c4", "e6", "Nc3", "Bb4", "e3", "O-O"],
    ["d4", "Nf6", "c4", "e6", "Nf3", "b6", "g3", "Bb7"],
    ["d4", "Nf6", "c4", "g6", "Nc3", "Bg7", "e4", "d6"],
    ["d4", "f5", "g3", "Nf6", "Bg2", "g6", "Nf3", "Bg7"],
    ["d4", "d5", "Nf3", "Nf6", "e3", "e6", "Bd3", "c5"],
    ["Nf3", "d5", "g3", "Nf6", "Bg2", "g6", "O-O", "Bg7"],
    ["Nf3", "Nf6", "c4", "e6", "Nc3", "d5", "d4", "Be7"],
    ["c4", "e5", "Nc3", "Nf6", "g3", "d5", "cxd5", "Nxd5"],
    ["c4", "c5", "Nf3", "Nf6", "d4", "cxd4", "Nxd4", "e6"],
    ["g3", "d5", "Bg2", "Nf6", "Nf3", "e6"]
];

function classifyMove(notation, move, moverColor) {
    const beforeState = undoStack.length ? undoStack[undoStack.length - 1] : null;
    if (!beforeState || !move) {
        return RATING_INFO.good;
    }

    if (isBookMove(state.history, notation)) {
        return RATING_INFO.book;
    }

    if (getAllLegalMoves(beforeState, moverColor).length === 1) {
        return RATING_INFO.forced;
    }

    const opponentColor = moverColor === "white" ? "black" : "white";
    searchNodes = 0;
    const bestScore = getBestMoveScore(beforeState, moverColor, ANALYSIS_DEPTH);
    const playedScore = -searchPosition(state, ANALYSIS_DEPTH, -Infinity, Infinity, opponentColor);
    const loss = getEvalLoss(bestScore, playedScore);

    if (bestScore >= MATE_SCORE && playedScore < MATE_SCORE) {
        return playedScore <= -200 ? RATING_INFO.blunder : RATING_INFO.missedWin;
    }

    if (loss <= 15) {
        const promotion = isPromotionMove(beforeState, move);
        const sacrifice = getSacrificeInfo(beforeState, move, opponentColor);
        const staticBefore = evaluatePosition(beforeState, moverColor);

        if (!promotion && sacrifice.offers >= 200 && sacrifice.canCaptureGain >= 200 && playedScore >= -50) {
            return RATING_INFO.brilliant;
        }

        if (
            !promotion &&
            ((sacrifice.offers >= 100 && sacrifice.canCaptureGain >= 100 && playedScore >= -100) ||
                (playedScore >= 200 && playedScore - staticBefore >= 200))
        ) {
            return RATING_INFO.great;
        }

        return RATING_INFO.best;
    }

    if (bestScore >= 300 && playedScore < 150 && loss >= 150) {
        return playedScore <= -200 ? RATING_INFO.blunder : RATING_INFO.miss;
    }

    if (loss <= 180 && isTrickyMove(beforeState, move, opponentColor)) {
        return RATING_INFO.tricky;
    }

    if (loss <= 40) {
        return RATING_INFO.excellent;
    }
    if (loss <= 90) {
        return RATING_INFO.good;
    }
    if (loss <= 180) {
        return RATING_INFO.inaccuracy;
    }
    if (loss <= 350) {
        return RATING_INFO.mistake;
    }
    return RATING_INFO.blunder;
}

function getEvalLoss(bestScore, playedScore) {
    if (bestScore >= MATE_SCORE) {
        return playedScore >= MATE_SCORE ? 0 : 2000;
    }
    if (bestScore <= -MATE_SCORE) {
        return 0;
    }
    if (playedScore <= -MATE_SCORE) {
        return 2000;
    }
    if (playedScore >= MATE_SCORE) {
        return 0;
    }
    return Math.max(0, bestScore - playedScore);
}

function getBestMoveScore(currentState, color, depth) {
    const moves = getAllLegalMoves(currentState, color);
    if (!moves.length) {
        return isKingInCheck(currentState, color) ? -100000 : 0;
    }

    const ordered = moves.slice().sort((a, b) => getMoveOrderScore(b, currentState) - getMoveOrderScore(a, currentState));
    const nextColor = color === "white" ? "black" : "white";
    let best = -Infinity;

    for (const move of ordered) {
        const nextState = cloneForSearch(currentState);
        applyMove(nextState, move, { simulation: true, promotionType: "queen" });
        nextState.currentPlayer = nextColor;
        const score = -searchPosition(nextState, depth, -Infinity, -best, nextColor);
        if (score > best) {
            best = score;
        }
    }

    return best;
}

function getBestMoveHintDescriptions(currentState, color) {
    const moves = getAllLegalMoves(currentState, color);
    if (!moves.length) {
        return [];
    }

    const depth = ANALYSIS_DEPTH;
    const tolerance = 5;
    const nextColor = color === "white" ? "black" : "white";

    searchNodes = 0;
    const bestScore = getBestMoveScore(currentState, color, depth);
    const threshold = bestScore - tolerance;

    searchNodes = 0;
    const bestMoves = [];
    for (const move of moves) {
        const nextState = cloneForSearch(currentState);
        applyMove(nextState, move, { simulation: true, promotionType: "queen" });
        nextState.currentPlayer = nextColor;
        const opponentScore = searchPosition(nextState, depth, -Infinity, -threshold, nextColor);
        // Strict: values equal to the cutoff are only fail-high bounds, not real matches.
        if (-opponentScore > threshold) {
            bestMoves.push(move);
        }
    }

    if (!bestMoves.length) {
        return [];
    }

    bestMoves.sort((a, b) => {
        const orderDiff = getMoveOrderScore(b, currentState) - getMoveOrderScore(a, currentState);
        if (orderDiff !== 0) {
            return orderDiff;
        }
        const aPiece = currentState.board[a.fromRow][a.fromCol];
        const bPiece = currentState.board[b.fromRow][b.fromCol];
        return scorePiecePlacement(b, bPiece) - scorePiecePlacement(a, aPiece);
    });

    return bestMoves.slice(0, 3).map((move) => describeHintMove(currentState, move));
}

function describeHintMove(currentState, move) {
    const piece = currentState.board[move.fromRow][move.fromCol];
    if (!piece) {
        return "";
    }

    if (move.castle === "king") {
        return "Castle kingside (O-O)";
    }
    if (move.castle === "queen") {
        return "Castle queenside (O-O-O)";
    }

    const destination = `${FILES[move.toCol]}${8 - move.toRow}`;
    const captured = move.enPassant
        ? currentState.board[move.capturedRow][move.capturedCol]
        : currentState.board[move.toRow][move.toCol];
    const opponentColor = piece.color === "white" ? "black" : "white";

    let description;
    if (move.enPassant) {
        description = `Pawn takes en passant on ${destination}`;
    } else if (piece.type === "pawn") {
        description = captured
            ? `Pawn takes ${PIECE_NAMES[captured.type].toLowerCase()} on ${destination}`
            : `Pawn to ${destination}`;
        if (move.toRow === 0 || move.toRow === 7) {
            description += ", promotes to a Queen";
        }
    } else if (captured) {
        description = `${PIECE_NAMES[piece.type]} takes ${PIECE_NAMES[captured.type].toLowerCase()} on ${destination}`;
    } else {
        description = `${PIECE_NAMES[piece.type]} to ${destination}`;
    }

    const nextState = cloneForSearch(currentState);
    applyMove(nextState, move, { simulation: true, promotionType: "queen" });
    if (isKingInCheck(nextState, opponentColor)) {
        description += getAllLegalMoves(nextState, opponentColor).length ? " (check)" : " (checkmate!)";
    }

    return description;
}

function isPromotionMove(beforeState, move) {
    const movedBefore = beforeState.board[move.fromRow][move.fromCol];
    return Boolean(movedBefore && movedBefore.type === "pawn" && (move.toRow === 0 || move.toRow === 7));
}

function isTrickyMove(beforeState, move, opponentColor) {
    if (isPromotionMove(beforeState, move)) {
        return false;
    }

    const sacrifice = getSacrificeInfo(beforeState, move, opponentColor);
    if (sacrifice.offers >= 100 && sacrifice.canCaptureGain >= 100) {
        return true;
    }

    const targets = new Set();
    getPseudoMoves(state, move.toRow, move.toCol, false).forEach((attack) => {
        const target = attack.enPassant
            ? state.board[attack.capturedRow][attack.capturedCol]
            : state.board[attack.toRow][attack.toCol];
        if (target && target.color === opponentColor && PIECE_VALUES[target.type] >= 300) {
            targets.add(attack.toRow * 8 + attack.toCol);
        }
    });
    if (targets.size >= 2) {
        return true;
    }

    // A forcing check that leaves the opponent very few replies is also tricky.
    if (isKingInCheck(state, opponentColor)) {
        return getAllLegalMoves(state, opponentColor).length <= 2;
    }

    return false;
}

function getSacrificeInfo(beforeState, move, opponentColor) {
    const movedPiece = state.board[move.toRow][move.toCol];
    if (!movedPiece) {
        return { offers: 0, canCaptureGain: 0 };
    }

    return {
        offers: PIECE_VALUES[movedPiece.type] - getCapturedValue(move, beforeState),
        canCaptureGain: getCaptureGainOnSquare(state, move.toRow, move.toCol, opponentColor)
    };
}

function getCaptureGainOnSquare(currentState, row, col, byColor) {
    const victim = currentState.board[row][col];
    if (!victim || victim.color === byColor) {
        return 0;
    }

    let bestGain = 0;

    for (let boardRow = 0; boardRow < 8; boardRow += 1) {
        for (let boardCol = 0; boardCol < 8; boardCol += 1) {
            const attacker = currentState.board[boardRow][boardCol];
            if (!attacker || attacker.color !== byColor) {
                continue;
            }

            const attacks = getPseudoMoves(currentState, boardRow, boardCol, false);
            const canCapture = attacks.some((attack) =>
                attack.capture && !attack.enPassant && attack.toRow === row && attack.toCol === col
            );
            if (!canCapture) {
                continue;
            }

            const defended = isSquareAttacked(currentState, row, col, victim.color);
            const gain = defended ? PIECE_VALUES[victim.type] - PIECE_VALUES[attacker.type] : PIECE_VALUES[victim.type];
            if (gain > bestGain) {
                bestGain = gain;
            }
        }
    }

    return bestGain;
}

function normalizeMoveNotation(notation) {
    return notation
        .replace(/^([KQRBN])-(?=[a-h])/, "$1")
        .replace(/[+#]/g, "")
        .split("=")[0];
}

function isBookMove(historyEntries, notation) {
    const played = historyEntries
        .map((entry) => normalizeMoveNotation(typeof entry === "string" ? entry : entry.notation))
        .concat(normalizeMoveNotation(notation));

    if (played.length > 12) {
        return false;
    }

    return OPENING_BOOK_LINES.some((line) =>
        played.every((move, index) => line[index] === move)
    );
}

function scorePiecePlacement(move, piece) {
    if (move.castle) {
        return 25;
    }

    const centerDistance = Math.abs(3.5 - move.toRow) + Math.abs(3.5 - move.toCol);
    let score = 0;

    switch (piece.type) {
        case "pawn":
            score += (6 - centerDistance) * 4;
            score += (move.toRow - move.fromRow) * 5;
            break;
        case "knight":
        case "bishop":
            if (!piece.hasMoved) {
                score += 15;
            }
            score += (6 - centerDistance) * 3;
            break;
        case "rook":
        case "queen":
            if (!piece.hasMoved) {
                score -= 15;
            }
            score += (6 - centerDistance) * 1;
            break;
        case "king":
            score -= 10;
            break;
    }

    return score;
}

function getCapturedValue(move, currentState = state) {
    const captured = move.enPassant
        ? currentState.board[move.capturedRow][move.capturedCol]
        : currentState.board[move.toRow][move.toCol];
    return captured ? PIECE_VALUES[captured.type] : 0;
}

function getOpponentBestCaptureValue(move) {
    const simulated = cloneForSearch(state);
    applyMove(simulated, move, { simulation: true, promotionType: "queen" });
    simulated.currentPlayer = "white";

    let bestGain = 0;

    for (let row = 0; row < 8; row += 1) {
        for (let col = 0; col < 8; col += 1) {
            const attacker = simulated.board[row][col];
            if (!attacker || attacker.color !== "white") {
                continue;
            }

            const attacks = getPseudoMoves(simulated, row, col, false);
            attacks.forEach((attack) => {
                if (!attack.capture) {
                    return;
                }

                const victim = attack.enPassant
                    ? simulated.board[attack.capturedRow][attack.capturedCol]
                    : simulated.board[attack.toRow][attack.toCol];
                if (!victim) {
                    return;
                }

                const victimValue = PIECE_VALUES[victim.type];
                const defended = isSquareAttacked(simulated, attack.toRow, attack.toCol, "black");
                const gain = defended ? victimValue - PIECE_VALUES[attacker.type] : victimValue;

                if (gain > bestGain) {
                    bestGain = gain;
                }
            });
        }
    }

    return bestGain;
}

function getStatusPillText() {
    if (state.pendingPromotion) {
        return "Promotion";
    }

    if (isKingInCheck(state, state.currentPlayer)) {
        return "Check";
    }

    return "Match in progress";
}

function getLegalMovesForPiece(currentState, row, col) {
    const piece = currentState.board[row][col];
    if (!piece || piece.color !== currentState.currentPlayer) {
        return [];
    }

    const pseudoMoves = getPseudoMoves(currentState, row, col, false);

    return pseudoMoves
        .filter((move) => {
            const simulated = cloneForSearch(currentState);
            applyMove(simulated, move, { simulation: true, promotionType: "queen" });
            return !isKingInCheck(simulated, piece.color);
        })
        .map((move) => enrichMoveNotation(currentState, move, piece));
}

function getAllLegalMoves(currentState, color) {
    const moves = [];

    for (let row = 0; row < 8; row += 1) {
        for (let col = 0; col < 8; col += 1) {
            const piece = currentState.board[row][col];
            if (!piece || piece.color !== color) {
                continue;
            }

            const pseudoMoves = getPseudoMoves(currentState, row, col, false);
            pseudoMoves.forEach((move) => {
                const simulated = cloneForSearch(currentState);
                applyMove(simulated, move, { simulation: true, promotionType: "queen" });
                if (!isKingInCheck(simulated, color)) {
                    moves.push(move);
                }
            });
        }
    }

    return moves;
}

function getPseudoMoves(currentState, row, col, attackOnly) {
    const piece = currentState.board[row][col];
    if (!piece) {
        return [];
    }

    switch (piece.type) {
        case "pawn":
            return getPawnMoves(currentState, row, col, attackOnly);
        case "knight":
            return getKnightMoves(currentState, row, col);
        case "bishop":
            return getSlidingMoves(currentState, row, col, [[1, 1], [1, -1], [-1, 1], [-1, -1]]);
        case "rook":
            return getSlidingMoves(currentState, row, col, [[1, 0], [-1, 0], [0, 1], [0, -1]]);
        case "queen":
            return getSlidingMoves(currentState, row, col, [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]);
        case "king":
            return getKingMoves(currentState, row, col, attackOnly);
        default:
            return [];
    }
}

function getPawnMoves(currentState, row, col, attackOnly) {
    const piece = currentState.board[row][col];
    const direction = piece.color === "white" ? -1 : 1;
    const startRow = piece.color === "white" ? 6 : 1;
    const moves = [];

    [[direction, -1], [direction, 1]].forEach(([rowDelta, colDelta]) => {
        const targetRow = row + rowDelta;
        const targetCol = col + colDelta;
        if (!isInsideBoard(targetRow, targetCol)) {
            return;
        }

        const occupant = currentState.board[targetRow][targetCol];
        if (attackOnly) {
            moves.push({ fromRow: row, fromCol: col, toRow: targetRow, toCol: targetCol, capture: Boolean(occupant) });
            return;
        }

        if (occupant && occupant.color !== piece.color) {
            moves.push({ fromRow: row, fromCol: col, toRow: targetRow, toCol: targetCol, capture: true });
            return;
        }

        if (currentState.enPassant && currentState.enPassant.row === targetRow && currentState.enPassant.col === targetCol) {
            moves.push({
                fromRow: row,
                fromCol: col,
                toRow: targetRow,
                toCol: targetCol,
                capture: true,
                enPassant: true,
                capturedRow: currentState.enPassant.capturedRow,
                capturedCol: currentState.enPassant.capturedCol
            });
        }
    });

    if (attackOnly) {
        return moves;
    }

    const oneStepRow = row + direction;
    if (isInsideBoard(oneStepRow, col) && !currentState.board[oneStepRow][col]) {
        moves.push({ fromRow: row, fromCol: col, toRow: oneStepRow, toCol: col, capture: false });

        const twoStepRow = row + direction * 2;
        if (row === startRow && !currentState.board[twoStepRow][col]) {
            moves.push({
                fromRow: row,
                fromCol: col,
                toRow: twoStepRow,
                toCol: col,
                capture: false,
                doubleStep: true
            });
        }
    }

    return moves;
}

function getKnightMoves(currentState, row, col) {
    const piece = currentState.board[row][col];
    const moves = [];
    const offsets = [[2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]];

    offsets.forEach(([rowDelta, colDelta]) => {
        const targetRow = row + rowDelta;
        const targetCol = col + colDelta;
        if (!isInsideBoard(targetRow, targetCol)) {
            return;
        }

        const occupant = currentState.board[targetRow][targetCol];
        if (!occupant || occupant.color !== piece.color) {
            moves.push({ fromRow: row, fromCol: col, toRow: targetRow, toCol: targetCol, capture: Boolean(occupant) });
        }
    });

    return moves;
}

function getSlidingMoves(currentState, row, col, directions) {
    const piece = currentState.board[row][col];
    const moves = [];

    directions.forEach(([rowDelta, colDelta]) => {
        let targetRow = row + rowDelta;
        let targetCol = col + colDelta;

        while (isInsideBoard(targetRow, targetCol)) {
            const occupant = currentState.board[targetRow][targetCol];
            if (!occupant) {
                moves.push({ fromRow: row, fromCol: col, toRow: targetRow, toCol: targetCol, capture: false });
            } else {
                if (occupant.color !== piece.color) {
                    moves.push({ fromRow: row, fromCol: col, toRow: targetRow, toCol: targetCol, capture: true });
                }
                break;
            }

            targetRow += rowDelta;
            targetCol += colDelta;
        }
    });

    return moves;
}

function getKingMoves(currentState, row, col, attackOnly) {
    const piece = currentState.board[row][col];
    const moves = [];

    for (let rowDelta = -1; rowDelta <= 1; rowDelta += 1) {
        for (let colDelta = -1; colDelta <= 1; colDelta += 1) {
            if (rowDelta === 0 && colDelta === 0) {
                continue;
            }

            const targetRow = row + rowDelta;
            const targetCol = col + colDelta;
            if (!isInsideBoard(targetRow, targetCol)) {
                continue;
            }

            const occupant = currentState.board[targetRow][targetCol];
            if (!occupant || occupant.color !== piece.color) {
                moves.push({ fromRow: row, fromCol: col, toRow: targetRow, toCol: targetCol, capture: Boolean(occupant) });
            }
        }
    }

    if (attackOnly || piece.hasMoved || isKingInCheck(currentState, piece.color)) {
        return moves;
    }

    const enemyColor = piece.color === "white" ? "black" : "white";
    const castleChecks = [
        {
            side: "king",
            rookCol: 7,
            throughCols: [5, 6],
            emptyCols: [5, 6],
            destinationCol: 6
        },
        {
            side: "queen",
            rookCol: 0,
            throughCols: [3, 2],
            emptyCols: [1, 2, 3],
            destinationCol: 2
        }
    ];

    castleChecks.forEach((castle) => {
        const rook = currentState.board[row][castle.rookCol];
        if (!rook || rook.type !== "rook" || rook.color !== piece.color || rook.hasMoved) {
            return;
        }

        const pathIsClear = castle.emptyCols.every((pathCol) => !currentState.board[row][pathCol]);
        if (!pathIsClear) {
            return;
        }

        const safeSquares = [col, ...castle.throughCols].every((safeCol) => !isSquareAttacked(currentState, row, safeCol, enemyColor));
        if (!safeSquares) {
            return;
        }

        moves.push({
            fromRow: row,
            fromCol: col,
            toRow: row,
            toCol: castle.destinationCol,
            capture: false,
            castle: castle.side
        });
    });

    return moves;
}

function applyMove(currentState, move, options) {
    const { simulation, promotionType } = options;
    const piece = currentState.board[move.fromRow][move.fromCol];
    let capturedPiece = null;

    currentState.enPassant = null;

    if (move.enPassant) {
        capturedPiece = currentState.board[move.capturedRow][move.capturedCol];
        currentState.board[move.capturedRow][move.capturedCol] = null;
    } else {
        capturedPiece = currentState.board[move.toRow][move.toCol];
    }

    currentState.board[move.toRow][move.toCol] = {
        ...piece,
        hasMoved: true
    };
    currentState.board[move.fromRow][move.fromCol] = null;

    if (move.castle) {
        const rookFromCol = move.castle === "king" ? 7 : 0;
        const rookToCol = move.castle === "king" ? 5 : 3;
        const rook = currentState.board[move.toRow][rookFromCol];
        currentState.board[move.toRow][rookToCol] = {
            ...rook,
            hasMoved: true
        };
        currentState.board[move.toRow][rookFromCol] = null;
    }

    if (piece.type === "pawn" && Math.abs(move.toRow - move.fromRow) === 2) {
        currentState.enPassant = {
            row: (move.fromRow + move.toRow) / 2,
            col: move.fromCol,
            capturedRow: move.toRow,
            capturedCol: move.toCol
        };
    }

    if (piece.type === "pawn" && (move.toRow === 0 || move.toRow === 7) && (simulation || promotionType)) {
        currentState.board[move.toRow][move.toCol] = {
            type: promotionType || "queen",
            color: piece.color,
            hasMoved: true
        };
    }

    if (!simulation && capturedPiece) {
        if (piece.color === "white") {
            currentState.capturedByWhite.push({ ...capturedPiece });
        } else {
            currentState.capturedByBlack.push({ ...capturedPiece });
        }
    }
}

function enrichMoveNotation(currentState, move, piece) {
    const notationBase = getNotationBase(move, piece);
    const simulated = cloneForSearch(currentState);
    applyMove(simulated, move, { simulation: true, promotionType: "queen" });
    simulated.currentPlayer = piece.color === "white" ? "black" : "white";
    const opponentColor = simulated.currentPlayer;
    const opponentMoves = getAllLegalMoves(simulated, opponentColor);
    const opponentInCheck = isKingInCheck(simulated, opponentColor);

    let checkSuffix = "";
    if (opponentInCheck && !opponentMoves.length) {
        checkSuffix = "#";
    } else if (opponentInCheck) {
        checkSuffix = "+";
    }

    return {
        ...move,
        notationBase,
        checkSuffix
    };
}

function getNotationBase(move, piece) {
    if (move.castle === "king") {
        return "O-O";
    }

    if (move.castle === "queen") {
        return "O-O-O";
    }

    const destination = `${FILES[move.toCol]}${8 - move.toRow}`;
    const captureMark = move.capture ? "x" : "-";

    if (piece.type === "pawn") {
        const fromFile = FILES[move.fromCol];
        return move.capture
            ? `${fromFile}${captureMark}${destination}`
            : destination;
    }

    return `${notationLetter(piece.type)}${captureMark}${destination}`;
}

function notationLetter(type) {
    switch (type) {
        case "king":
            return "K";
        case "queen":
            return "Q";
        case "rook":
            return "R";
        case "bishop":
            return "B";
        case "knight":
            return "N";
        default:
            return "";
    }
}

function isKingInCheck(currentState, color) {
    const kingSquare = findKing(currentState.board, color);
    if (!kingSquare) {
        return false;
    }

    const enemyColor = color === "white" ? "black" : "white";
    return isSquareAttacked(currentState, kingSquare.row, kingSquare.col, enemyColor);
}

function getCheckedKingSquare(currentState) {
    const whiteInCheck = isKingInCheck(currentState, "white");
    if (whiteInCheck) {
        return findKing(currentState.board, "white");
    }

    const blackInCheck = isKingInCheck(currentState, "black");
    if (blackInCheck) {
        return findKing(currentState.board, "black");
    }

    return null;
}

function isSquareAttacked(currentState, row, col, byColor) {
    for (let boardRow = 0; boardRow < 8; boardRow += 1) {
        for (let boardCol = 0; boardCol < 8; boardCol += 1) {
            const piece = currentState.board[boardRow][boardCol];
            if (!piece || piece.color !== byColor) {
                continue;
            }

            const attackMoves = getPseudoMoves(currentState, boardRow, boardCol, true);
            if (attackMoves.some((move) => move.toRow === row && move.toCol === col)) {
                return true;
            }
        }
    }

    return false;
}

function findKing(board, color) {
    for (let row = 0; row < 8; row += 1) {
        for (let col = 0; col < 8; col += 1) {
            const piece = board[row][col];
            if (piece && piece.color === color && piece.type === "king") {
                return { row, col };
            }
        }
    }

    return null;
}

function getPieceImage(piece) {
    const colorCode = piece.color === "white" ? "w" : "b";
    let typeCode = "";
    switch (piece.type) {
        case "king": typeCode = "K"; break;
        case "queen": typeCode = "Q"; break;
        case "rook": typeCode = "R"; break;
        case "bishop": typeCode = "B"; break;
        case "knight": typeCode = "N"; break;
        case "pawn": typeCode = "P"; break;
        default: typeCode = "";
    }

    return `images/pixel/${colorCode}${typeCode}.svg`;
}

function describeSquare(row, col, piece) {
    const coordinate = `${FILES[col]}${8 - row}`;
    if (!piece) {
        return `Empty square ${coordinate}`;
    }

    return `${capitalize(piece.color)} ${PIECE_NAMES[piece.type]} on ${coordinate}`;
}

function cloneForSearch(currentState) {
    return {
        board: currentState.board.map((row) => row.map((piece) => (piece ? { ...piece } : null))),
        currentPlayer: currentState.currentPlayer,
        selected: null,
        legalMoves: [],
        pendingPromotion: null,
        enPassant: currentState.enPassant ? { ...currentState.enPassant } : null,
        history: [],
        capturedByWhite: [],
        capturedByBlack: [],
        result: null,
        message: ""
    };
}

function cloneState(currentState) {
    return {
        board: currentState.board.map((row) => row.map((piece) => piece ? { ...piece } : null)),
        currentPlayer: currentState.currentPlayer,
        selected: currentState.selected ? { ...currentState.selected } : null,
        legalMoves: currentState.legalMoves.map((move) => ({ ...move })),
        pendingPromotion: currentState.pendingPromotion ? { ...currentState.pendingPromotion } : null,
        enPassant: currentState.enPassant ? { ...currentState.enPassant } : null,
        history: currentState.history.map((entry) => (typeof entry === "string" ? entry : { ...entry })),
        capturedByWhite: currentState.capturedByWhite.map((piece) => ({ ...piece })),
        capturedByBlack: currentState.capturedByBlack.map((piece) => ({ ...piece })),
        result: currentState.result ? { ...currentState.result } : null,
        message: currentState.message
    };
}

function isInsideBoard(row, col) {
    return row >= 0 && row < 8 && col >= 0 && col < 8;
}

function capitalize(value) {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

const CHESS_SAVE_KEY = "chessGameSave";

function saveChessState() {
    if (!window.CoolplaySave) return;
    try {
        window.CoolplaySave.setJson(CHESS_SAVE_KEY, {
            state: cloneState(state),
            isCPU: isCPU,
            cpuElo: cpuElo
        });
    } catch (error) {
        console.warn("Could not save chess state:", error);
    }
}

(function restoreChessState() {
    const saved = window.CoolplaySave ? window.CoolplaySave.getJson(CHESS_SAVE_KEY, null) : null;
    if (!saved || !saved.state || !Array.isArray(saved.state.board) || saved.state.board.length !== 8) return;

    state = Object.assign(createInitialState(), saved.state);
    if (saved.isCPU === true || saved.isCPU === false) isCPU = saved.isCPU;
    if (typeof saved.cpuElo === "number") cpuElo = saved.cpuElo;

    if (isCPU !== null) {
        modeFriendBtn.style.opacity = isCPU ? "0.65" : "1";
        modeCpuBtn.style.opacity = isCPU ? "1" : "0.65";
    }
    updateEloSelection();

    render();

    if (isCPU && state.currentPlayer === "black" && !state.result && !state.pendingPromotion) {
        setTimeout(() => makeCpuMove(), 500);
    }
})();