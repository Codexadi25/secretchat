import React, { useState } from "react";

export default function TicTacToe() {
  const [board, setBoard] = useState(Array(9).fill(""));
  const [turn, setTurn] = useState("X");
  const [score, setScore] = useState({ X: 0, O: 0, draws: 0 });
  const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const winner = wins.map(line => line.every(i => board[i] && board[i] === board[line[0]]) ? board[line[0]] : null).find(Boolean);
  const draw = !winner && board.every(Boolean);
  const play = i => {
    if (board[i] || winner || draw) return;
    const next = [...board]; next[i] = turn; setBoard(next); setTurn(turn === "X" ? "O" : "X");
  };
  const reset = () => {
    if (winner) setScore(s => ({ ...s, [winner]: s[winner] + 1 }));
    else if (draw) setScore(s => ({ ...s, draws: s.draws + 1 }));
    setBoard(Array(9).fill("")); setTurn("X");
  };
  return (
    <div className="game-wrap panel">
      <div className="game-intro"><span className="eyebrow">MINI GAME</span><h1>Three in a row.</h1><p>A little friendly competition while you wait.</p></div>
      <div className="score-row"><span>X <b>{score.X}</b></span><span>Draws <b>{score.draws}</b></span><span>O <b>{score.O}</b></span></div>
      <div className="game-status">{winner ? `${winner} wins!` : draw ? "It's a draw." : `Player ${turn}'s turn`}</div>
      <div className="board">{board.map((v, i) => <button key={i} className={`cell ${v === "X" ? "x" : v === "O" ? "o" : ""}`} onClick={() => play(i)}>{v}</button>)}</div>
      <button className="primary" onClick={reset}>{winner || draw ? "Next round" : "Restart game"}</button>
    </div>
  );
}
